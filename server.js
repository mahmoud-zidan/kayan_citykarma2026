const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { AsyncLocalStorage } = require('async_hooks');
const crypto = require('crypto');

const app = express();
let rtspProxy = null;

try {
  require('express-ws')(app);
  const { proxy } = require('rtsp-relay')(app);
  rtspProxy = proxy;
} catch (e) {
  console.warn('RTSP Relay Module Note:', e.message);
}

const PORT = process.env.PORT || 3001;
const DEFAULT_MONTHLY_FEE = 100;
const DB_FILE = path.join(__dirname, 'data', 'database.json');
const UPLOADS_DIR = path.join(__dirname, 'public', 'uploads');
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
const requestDatabase = new AsyncLocalStorage();
const SESSION_COOKIE = 'bldg_session';
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const SESSION_SECRET = process.env.APP_SESSION_SECRET || (USE_SUPABASE
  ? SUPABASE_SERVICE_ROLE_KEY
  : crypto.randomBytes(32).toString('hex'));

function signSession(userId) {
  const payload = Buffer.from(JSON.stringify({
    userId: String(userId),
    expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function readSession(req, db = readData()) {
  const cookies = String(req.headers.cookie || '').split(';');
  const sessionCookie = cookies.map(item => item.trim()).find(item => item.startsWith(`${SESSION_COOKIE}=`));
  if (!sessionCookie) return null;
  const token = sessionCookie.slice(SESSION_COOKIE.length + 1);
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;

  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest();
  let received;
  try { received = Buffer.from(signature, 'base64url'); } catch { return null; }
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;

  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!session.userId || Number(session.expiresAt) <= Date.now()) return null;
    const user = (db.users || []).find(item => String(item.id) === String(session.userId));
    if (!user || user.approved === false || user.status === 'pending') return null;
    return user;
  } catch { return null; }
}

function canAccessCameras(user) {
  return Boolean(user && (user.role === 'admin' || (user.permissions || []).includes('cameras')));
}

function requireCameraAccess(req, res, next) {
  const user = readSession(req);
  if (!user) return res.status(401).json({ error: 'سجّل الدخول لعرض الكاميرات' });
  if (!canAccessCameras(user)) return res.status(403).json({ error: 'ليست لديك صلاحية عرض الكاميرات' });
  req.authenticatedUser = user;
  next();
}

function sessionCookie(req, token, maxAge = SESSION_TTL_SECONDS) {
  const forwardedProtocol = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const secure = req.secure || forwardedProtocol === 'https';
  return `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

// Local development uses the JSON file and local uploads. Vercel uses Supabase.
if (!USE_SUPABASE && !process.env.VERCEL) {
  if (!fs.existsSync(path.join(__dirname, 'data'))) fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function supabaseHeaders(extra = {}) {
  return { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, ...extra };
}

async function loadSupabaseState() {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/app_state?id=eq.primary&select=data,version`, { headers: supabaseHeaders() });
  if (!response.ok) throw new Error(`Supabase state read failed (${response.status}): ${await response.text()}`);
  const rows = await response.json();
  if (rows.length) return { data: rows[0].data, version: Number(rows[0].version) || 0 };
  const seed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  const version = await saveSupabaseState(seed, 0);
  return { data: seed, version };
}

async function saveSupabaseState(data, expectedVersion) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/save_app_state`, {
    method: 'POST',
    headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ p_data: data, p_expected_version: expectedVersion })
  });
  if (!response.ok) throw new Error(`Supabase state save failed (${response.status}): ${await response.text()}`);
  const result = await response.json();
  const row = Array.isArray(result) ? result[0] : result;
  if (!row || row.version === undefined) {
    const error = new Error('Database changed during this request; retry the operation.');
    error.code = 'STATE_VERSION_CONFLICT';
    throw error;
  }
  return Number(row.version);
}

async function persistUploadedFile(file) {
  if (!file) return '';
  if (!USE_SUPABASE) return `/uploads/${file.filename}`;
  const ext = path.extname(file.originalname || '');
  const objectName = `receipt-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/receipts/${encodeURIComponent(objectName)}`, {
    method: 'POST',
    headers: supabaseHeaders({ 'Content-Type': file.mimetype || 'application/octet-stream', 'x-upsert': 'true' }),
    body: file.buffer || fs.readFileSync(file.path)
  });
  if (!response.ok) throw new Error(`Supabase upload failed (${response.status}): ${await response.text()}`);
  return `${SUPABASE_URL}/storage/v1/object/public/receipts/${encodeURIComponent(objectName)}`;
}

async function supabaseDatabaseMiddleware(req, res, next) {
  try {
    const state = await loadSupabaseState();
    const context = { data: state.data, version: state.version, dirty: false, savePromise: null };
    const originalEnd = res.end.bind(res);
    res.end = function (...args) {
      if (!context.dirty) return originalEnd(...args);
      if (!context.savePromise) {
        context.savePromise = saveSupabaseState(context.data, context.version)
          .then(version => { context.version = version; })
          .catch(error => { context.saveError = error; });
      }
      context.savePromise.then(() => {
        if (context.saveError) {
          console.error('Supabase persistence error:', context.saveError);
          if (!res.headersSent) {
            res.statusCode = context.saveError.code === 'STATE_VERSION_CONFLICT' ? 409 : 503;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            return originalEnd(JSON.stringify({ error: context.saveError.message }));
          }
        }
        originalEnd(...args);
      });
      return res;
    };
    requestDatabase.run(context, () => next());
  } catch (error) {
    console.error('Supabase initialization error:', error);
    res.status(503).json({ error: 'Database is unavailable. Check the Supabase configuration.' });
  }
}

// Middleware
app.use(cors());
app.use((req, res, next) => {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; img-src 'self' data: blob: https:; connect-src 'self' ws: wss: https: http:;"
  );
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  // Bypass ngrok browser warning interstitial page when tunneling
  res.setHeader('ngrok-skip-browser-warning', 'true');
  next();
});
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
if (USE_SUPABASE) app.use('/api', supabaseDatabaseMiddleware);
else if (process.env.VERCEL) {
  app.use('/api', (req, res) => res.status(503).json({
    error: 'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel to enable the API.'
  }));
}
app.use(express.static(path.join(__dirname, 'public')));
// Serve rtsp-relay browser client script
app.use('/js/rtsp-relay', express.static(path.join(__dirname, 'node_modules/rtsp-relay/browser')));

// WebSocket RTSP Stream Proxy Route for Hikvision Cameras
if (app.ws && rtspProxy) {
  app.ws('/api/cameras/live', (ws, req) => {
    const cameraId = String(req.query.cameraId || '');
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const db = readData();
    const user = readSession(req, db);
    if (!canAccessCameras(user)) {
      console.warn(`[Camera WS] AUTH FAILED for cameraId=${cameraId} from IP=${ip} — not logged in or no camera permission`);
      ws.close(1008, 'Camera permission required');
      return;
    }
    const camera = (db.cameras || []).find(item => String(item.id) === cameraId && item.enabled !== false);
    if (!camera) {
      console.warn(`[Camera WS] Camera not found: cameraId=${cameraId}`);
      ws.close();
      return;
    }

    let streamUrl;
    try {
      const parsed = new URL(camera.streamUrl);
      if (parsed.protocol !== 'rtsp:') {
        console.warn(`[Camera WS] Invalid protocol in streamUrl: ${camera.streamUrl}`);
        ws.close();
        return;
      }
      const embeddedUsername = decodeURIComponent(parsed.username || '');
      const embeddedPassword = decodeURIComponent(parsed.password || '');
      parsed.username = camera.username || embeddedUsername;
      parsed.password = camera.password || embeddedPassword;
      streamUrl = parsed.toString();
    } catch (err) {
      console.error(`[Camera WS] Failed to parse streamUrl for camera ${cameraId}:`, err.message);
      ws.close();
      return;
    }

    // Log the safe (password-redacted) URL for debugging
    const safeUrl = streamUrl.replace(/:([^@]+)@/, ':***@');
    console.log(`[Camera WS] Connecting user=${user.username || user.id} to ${safeUrl} from IP=${ip}`);

    ws.on('error', (err) => console.error(`[Camera WS] WebSocket error for ${camera.title}:`, err.message));
    ws.on('close', (code) => console.log(`[Camera WS] Stream closed for ${camera.title}, code=${code}`));

    return rtspProxy({
      url: streamUrl,
      verbose: true,
      transport: 'tcp',
      additionalFlags: ['-q', '1']
    })(ws);
  });
}

// File upload setup
const storage = USE_SUPABASE ? multer.memoryStorage() : multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    cb(null, 'receipt-' + uniqueSuffix + ext);
  }
});
const upload = multer({ storage });
const asyncRoute = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

// Helper to read DB
function readData() {
  try {
    const context = requestDatabase.getStore();
    const parsed = context ? context.data : JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    const monthsReconciled = reconcileLegacyCollectionMonths(parsed);
    const recurringInstallmentsAdded = materializeRecurringLevies(parsed);
    const approvedPaymentsReconciled = reconcileApprovedMonthlyPayments(parsed);
    const orphanedLeviesRemoved = removeOrphanedUnpaidLevies(parsed);
    if (monthsReconciled || recurringInstallmentsAdded || approvedPaymentsReconciled || orphanedLeviesRemoved) writeData(parsed);
    if (!parsed.buildingInfo) {
      parsed.buildingInfo = {
        name: 'عمارة الياسمين (242)',
        address: 'الكيان سيتي، القاهرة',
        totalUnits: 24,
        treasuryInitial: 10000,
        boardTitle: 'اتحاد الملاك',
        treasurerName: 'عقيد محمد توفيق'
      };
    }
    return parsed;
  } catch (err) {
    console.error('Error reading database file:', err);
    return {
      buildingInfo: {
        name: 'عمارة الياسمين (242)',
        address: 'الكيان سيتي، القاهرة',
        totalUnits: 24,
        treasuryInitial: 10000,
        boardTitle: 'اتحاد الملاك',
        treasurerName: 'عقيد محمد توفيق'
      },
      users: [],
      apartments: [],
      collections: [],
      expenses: [],
      paymentSubmissions: []
    };
  }
}

// Helper to write DB
function writeData(data) {
  try {
    const context = requestDatabase.getStore();
    if (context) {
      context.data = data;
      context.dirty = true;
      return true;
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error writing database file:', err);
    return false;
  }
}
// Ensure cameras array exists in database

// Accept both the YYYY-MM keys used by the system and legacy Arabic month labels.
function canonicalMonthYear(value) {
  const raw = String(value || '').trim();
  if (/^\d{4}-\d{2}$/.test(raw)) return raw;

  const match = raw.match(/^(.+)\s+(\d{4})$/);
  if (!match) return '';
  const monthIndex = [
    'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
  ].indexOf(match[1]);
  return monthIndex < 0 ? '' : `${match[2]}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function maintenanceStartMonth(db) {
  return canonicalMonthYear(db.buildingInfo?.maintenanceStartMonth) || '2026-08';
}

// Create one installment per configured unit/month only after its due date.
function materializeRecurringLevies(db) {
  if (!Array.isArray(db.expenses) || !Array.isArray(db.collections)) return false;
  const plans = [
    ...(Array.isArray(db.levyPlans) ? db.levyPlans.filter(plan => plan.active !== false).map(plan => ({
      ...plan, id: plan.id, levyUnitNumbers: plan.unitNumbers || [],
      levyAmountPerUnit: plan.amountPerUnit, recurringStartMonth: plan.startMonth,
      levyDueDay: plan.dueDay, isRecurringLevy: true, levyPlanId: plan.id
    })) : []),
    ...db.expenses.filter(expense => expense.isRecurringLevy && !expense.levyPlanInactive).map(expense => ({
      ...expense, levyPlanId: null, legacyExpenseId: expense.id
    }))
  ];
  const localNow = new Date();
  const today = `${localNow.getFullYear()}-${String(localNow.getMonth() + 1).padStart(2, '0')}-${String(localNow.getDate()).padStart(2, '0')}`;
  const existing = new Set(db.collections.map(c => c.id));
  let added = false;

  for (const expense of plans) {
    if (!expense.isRecurringLevy || !Array.isArray(expense.levyUnitNumbers)) continue;
    const startMonth = canonicalMonthYear(expense.recurringStartMonth || expense.date?.slice(0, 7));
    if (!startMonth) continue;
    const dueDay = Math.min(31, Math.max(1, Number(expense.levyDueDay) || 1));
    const amount = Number(expense.levyAmountPerUnit) || 0;
    const [todayYear, todayMonthNumber] = today.slice(0, 7).split('-').map(Number);
    let month = startMonth;

    while (month <= `${todayYear}-${String(todayMonthNumber).padStart(2, '0')}`) {
      const [year, monthNumber] = month.split('-').map(Number);
      const day = Math.min(dueDay, new Date(Date.UTC(year, monthNumber, 0)).getUTCDate());
      const dueDate = `${month}-${String(day).padStart(2, '0')}`;
      if (dueDate <= today) {
        for (const unitNumber of expense.levyUnitNumbers) {
          const id = `recurring-${expense.id}-${unitNumber}-${month}`;
          const deletedSet = new Set(db.deletedCollectionIds || []);
          if (existing.has(id) || deletedSet.has(id)) continue;
          const apt = db.apartments.find(a => String(a.unitNumber) === String(unitNumber));
          db.collections.push({
            id, apartmentId: apt?.id || '', unitNumber: String(unitNumber),
            ownerName: apt?.ownerName || '', monthYear: month, amount,
            status: 'معلق', paymentDate: '', paymentMethod: '', receiptNumber: '',
            notes: `التزام شهري: ${expense.title}`, isSpecialLevy: true,
            isRecurringLevy: true, dueDate, levyTitle: expense.title,
            ...(expense.levyPlanId ? { levyPlanId: expense.levyPlanId } : { expenseId: expense.legacyExpenseId || expense.id }), createdAt: today
          });
          existing.add(id);
          added = true;
        }
      }
      const next = new Date(Date.UTC(year, monthNumber, 1));
      month = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
    }
  }
  return added;
}

// Older receipt submissions did not identify their target. Treat approved
// legacy submissions as monthly maintenance payments, never as special levies.
function reconcileApprovedMonthlyPayments(db) {
  if (!Array.isArray(db.paymentSubmissions) || !Array.isArray(db.collections)) return false;
  let changed = false;
  for (const submission of db.paymentSubmissions) {
    if (!['مقبول', 'تم الاعتماد'].includes(submission.status)) continue;
    const month = canonicalMonthYear(submission.monthYear);
    if (!month || month < maintenanceStartMonth(db)) continue;
    // Linked submissions have already been applied. Preserve later admin reversals.
    if (submission.collectionId && db.collections.some(c => String(c.id) === String(submission.collectionId))) continue;
    let item = submission.collectionId
      ? db.collections.find(c => String(c.id) === String(submission.collectionId))
      : db.collections.find(c => !c.isSpecialLevy && String(c.unitNumber) === String(submission.unitNumber) && canonicalMonthYear(c.monthYear) === month);
    if (!item) {
      const apt = db.apartments.find(a => String(a.unitNumber) === String(submission.unitNumber));
      if (!apt || Number(submission.amount) !== Number(apt.monthlyFee || DEFAULT_MONTHLY_FEE)) continue;
      const id = `col-${month}-${submission.unitNumber}`;
      db.deletedCollectionIds = (db.deletedCollectionIds || []).filter(deletedId => deletedId !== id);
      item = {
        id, apartmentId: apt.id, unitNumber: String(apt.unitNumber), ownerName: apt.ownerName,
        monthYear: month, amount: Number(apt.monthlyFee || DEFAULT_MONTHLY_FEE),
        status: 'معلق', paymentDate: '', paymentMethod: '', receiptNumber: '', notes: ''
      };
      db.collections.push(item);
      changed = true;
    }
    if (item.isSpecialLevy || Number(item.amount) !== Number(submission.amount)) continue;
    if (item.status !== 'تم الدفع') {
      item.status = 'تم الدفع';
      item.paymentDate = submission.submittedAt ? String(submission.submittedAt).slice(0, 10) : new Date().toISOString().slice(0, 10);
      item.paymentMethod = submission.paymentMethod || 'تحويل بنكي';
      item.receiptNumber = item.receiptNumber || `REC-${month.replace('-', '')}-${submission.unitNumber}`;
      item.notes = `تم السداد واعتماد الإيصال (${submission.id})`;
      changed = true;
    }
    if (submission.collectionId !== item.id) {
      submission.collectionId = item.id;
      submission.collectionTitle = item.isSpecialLevy
        ? `${item.levyTitle || 'التزام خاص'} - ${month}`
        : `الاشتراك الشهري - ${month}`;
      changed = true;
    }
  }
  return changed;
}

function removeOrphanedUnpaidLevies(db) {
  if (!Array.isArray(db.expenses) || !Array.isArray(db.collections)) return false;
  const expenseIds = new Set(db.expenses.map(expense => String(expense.id)));
  const removed = db.collections.filter(item => item.isSpecialLevy
    && item.expenseId
    && !expenseIds.has(String(item.expenseId))
    && item.status !== 'تم الدفع');
  if (!removed.length) return false;

  const removedIds = new Set(removed.map(item => String(item.id)));
  db.collections = db.collections.filter(item => !removedIds.has(String(item.id)));
  db.deletedCollectionIds = db.deletedCollectionIds || [];
  for (const id of removedIds) {
    if (!db.deletedCollectionIds.includes(id)) db.deletedCollectionIds.push(id);
  }
  db.paymentSubmissions = (db.paymentSubmissions || []).filter(submission =>
    !removedIds.has(String(submission.collectionId || '')) || ['مقبول', 'مرفوض'].includes(submission.status)
  );
  return true;
}

// Merge legacy Arabic month labels with their YYYY-MM counterparts. A recorded
// payment wins over an unpaid duplicate so the cleanup never erases payment history.
function reconcileLegacyCollectionMonths(db) {
  if (!Array.isArray(db.collections)) return false;

  const groups = new Map();
  for (const collection of db.collections) {
    if (collection.isSpecialLevy) continue;
    const month = canonicalMonthYear(collection.monthYear);
    if (!month) continue;

    const key = `${String(collection.unitNumber)}|${month}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ collection, month });
  }

  let changed = false;
  const winnerForKey = new Map();
  for (const [key, entries] of groups) {
    const paid = entries.filter(({ collection }) =>
      collection.status === 'تم الدفع' || Boolean(collection.paymentDate) || Boolean(collection.receiptNumber)
    );
    const winnerEntry = paid[0] || entries.find(({ collection, month }) => collection.monthYear === month) || entries[0];
    const winner = winnerEntry.collection;

    // Keep useful payment and apartment metadata when merging duplicate rows.
    for (const { collection } of entries) {
      if (collection === winner) continue;
      for (const field of ['apartmentId', 'ownerName', 'paymentDate', 'paymentMethod', 'receiptNumber', 'notes']) {
        if ((winner[field] === undefined || winner[field] === null || winner[field] === '') && collection[field]) {
          winner[field] = collection[field];
        }
      }
    }

    if (winner.monthYear !== winnerEntry.month) {
      winner.monthYear = winnerEntry.month;
      changed = true;
    }
    if (entries.length > 1) changed = true;
    winnerForKey.set(key, winner);
  }

  if (changed) {
    const kept = [];
    const emitted = new Set();
    for (const collection of db.collections) {
      if (collection.isSpecialLevy) {
        kept.push(collection);
        continue;
      }
      const month = canonicalMonthYear(collection.monthYear);
      if (!month) {
        kept.push(collection);
        continue;
      }
      const key = `${String(collection.unitNumber)}|${month}`;
      const winner = winnerForKey.get(key);
      if (collection !== winner || emitted.has(key)) continue;
      collection.monthYear = month;
      emitted.add(key);
      kept.push(collection);
    }
    db.collections = kept;
  }

  return changed;
}

// Helper: Ensure collections exist for a given month/year
function ensureMonthCollections(db, monthYear, persist = true) {
  if (monthYear < maintenanceStartMonth(db)) return false;
  if (!db.deletedCollectionIds) db.deletedCollectionIds = [];
  const deletedSet = new Set(db.deletedCollectionIds);

  const existingForMonth = db.collections.filter(c => !c.isSpecialLevy && canonicalMonthYear(c.monthYear) === monthYear);
  const existingAptIds = new Set(existingForMonth.map(c => c.apartmentId));
  const existingUnitNumbers = new Set(existingForMonth.map(c => String(c.unitNumber)));

  let addedCount = 0;
  db.apartments.forEach(apt => {
    const colId = `col-${monthYear}-${apt.unitNumber}`;
    if (!existingAptIds.has(apt.id) && !existingUnitNumbers.has(String(apt.unitNumber)) && !deletedSet.has(colId)) {
      db.collections.push({
        id: colId,
        apartmentId: apt.id,
        unitNumber: apt.unitNumber,
        ownerName: apt.ownerName,
        monthYear: monthYear,
        amount: apt.monthlyFee || DEFAULT_MONTHLY_FEE,
        status: 'معلق',
        paymentDate: '',
        paymentMethod: '',
        receiptNumber: '',
        notes: ''
      });
      addedCount++;
    }
  });

  if (addedCount > 0 && persist) writeData(db);
  return addedCount > 0;
}

// Materialize regular monthly dues for every apartment when the billing start month is saved.
function ensureMaintenanceCollectionsThroughCurrentMonth(db) {
  const startMonth = maintenanceStartMonth(db);
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let changed = false;

  for (let month = startMonth; month <= currentMonth;) {
    if (ensureMonthCollections(db, month, false)) changed = true;
    const [year, monthNumber] = month.split('-').map(Number);
    const next = new Date(Date.UTC(year, monthNumber, 1));
    month = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  return changed;
}

// --- REST API ENDPOINTS ---

// 1. Dashboard Stats
app.get('/api/dashboard/stats', (req, res) => {
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const db = readData();
  const firstMonth = maintenanceStartMonth(db);

  let monthCollections = [];
  let monthExpenses = [];

  if (month === 'all') {
    monthCollections = db.collections.filter(c => c.isSpecialLevy || canonicalMonthYear(c.monthYear) >= firstMonth);
    monthExpenses = db.expenses;
  } else {
    if (month >= firstMonth) ensureMonthCollections(db, month);
    monthCollections = db.collections.filter(c => canonicalMonthYear(c.monthYear) === month
      && (c.isSpecialLevy || month >= firstMonth));
    monthExpenses = db.expenses.filter(e => e.date && e.date.startsWith(month));
  }

  const totalCollectedCurrentMonth = monthCollections
    .filter(c => c.status === 'تم الدفع')
    .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

  const totalExpensesCurrentMonth = monthExpenses
    .filter(e => !e.isLevy)
    .reduce((sum, e) => sum + (Number(e.cost) || 0), 0);

  // All-time calculation for Treasury Balance
  const totalAllTimeCollections = db.collections
    .filter(c => c.status === 'تم الدفع' && (c.isSpecialLevy || canonicalMonthYear(c.monthYear) >= firstMonth))
    .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

  const totalAllTimeExpenses = db.expenses
    .filter(e => !e.isLevy)
    .reduce((sum, e) => sum + (Number(e.cost) || 0), 0);

  const initialTreasury = Number(db.buildingInfo.treasuryInitial) || 0;
  const treasuryBalance = initialTreasury + totalAllTimeCollections - totalAllTimeExpenses;

  const activeUnitNumbers = new Set(db.apartments.map(a => String(a.unitNumber)));
  const distinctUnits = items => new Set(items.map(c => String(c.unitNumber)).filter(unit => activeUnitNumbers.has(unit))).size;
  const paidCount = distinctUnits(monthCollections.filter(c => c.status === 'تم الدفع' && !c.isSpecialLevy));
  const unpaidCount = distinctUnits(monthCollections.filter(c => c.status === 'معلق'));
  const totalUnits = db.apartments.length;

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const oneMonthAgoDate = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
  const oneMonthAgo = `${oneMonthAgoDate.getFullYear()}-${String(oneMonthAgoDate.getMonth() + 1).padStart(2, '0')}-${String(oneMonthAgoDate.getDate()).padStart(2, '0')}`;
  const overdueByUnit = new Map();
  for (const item of db.collections.filter(c => c.status === 'معلق')) {
    const itemMonth = canonicalMonthYear(item.monthYear);
    if (!item.isSpecialLevy && itemMonth < firstMonth) continue;
    const monthEnd = itemMonth ? new Date(`${itemMonth}-01T00:00:00`) : null;
    if (monthEnd) monthEnd.setMonth(monthEnd.getMonth() + 1, 0);
    const inferredDueDate = item.dueDate || (item.isSpecialLevy ? item.createdAt : '') || (monthEnd ? `${itemMonth}-${String(monthEnd.getDate()).padStart(2, '0')}` : '');
    if (!inferredDueDate || inferredDueDate >= oneMonthAgo || inferredDueDate > today) continue;
    const unitNumber = String(item.unitNumber || '');
    if (!unitNumber) continue;
    const apt = db.apartments.find(a => String(a.unitNumber) === unitNumber);
    if (!apt) continue;
    if (!overdueByUnit.has(unitNumber)) {
      overdueByUnit.set(unitNumber, {
        unitNumber,
        ownerName: apt?.ownerName || item.ownerName || '',
        overdueItemsCount: 0,
        oldestDueDate: inferredDueDate
      });
    }
    const unit = overdueByUnit.get(unitNumber);
    unit.overdueItemsCount++;
    if (inferredDueDate < unit.oldestDueDate) unit.oldestDueDate = inferredDueDate;
  }
  const overOneMonthOverdueApartments = Array.from(overdueByUnit.values())
    .sort((a, b) => Number(a.unitNumber) - Number(b.unitNumber));

  res.json({
    month,
    buildingInfo: db.buildingInfo,
    stats: {
      totalCollectedCurrentMonth,
      totalExpensesCurrentMonth,
      treasuryBalance,
      paidCount,
      unpaidCount,
      overOneMonthOverdueCount: overOneMonthOverdueApartments.length,
      overOneMonthOverdueApartments,
      totalUnits,
      collectionRate: totalUnits > 0 ? Math.round((paidCount / totalUnits) * 100) : 0
    }
  });
});

// 2. Apartments API
app.get('/api/apartments', (req, res) => {
  const db = readData();
  const sorted = [...db.apartments].sort((a, b) => {
    return Number(a.unitNumber) - Number(b.unitNumber);
  });
  res.json(sorted);
});

app.post('/api/apartments', (req, res) => {
  const db = readData();
  const { unitNumber, floor, ownerName, phone, tenantName, tenantPhone, monthlyFee, notes } = req.body;

  if (!unitNumber || !ownerName) {
    return res.status(400).json({ error: 'يرجى تزويد رقم الشقة واسم الماللك' });
  }

  const existing = db.apartments.find(a => a.unitNumber === String(unitNumber));
  if (existing) {
    return res.status(400).json({ error: 'رقم الشقة موجود بالفعل' });
  }

  const newApt = {
    id: `apt-${Date.now()}`,
    unitNumber: String(unitNumber),
    floor: Number(floor) || 1,
    ownerName,
    phone: phone || '',
    tenantName: tenantName || '',
    tenantPhone: tenantPhone || '',
    monthlyFee: Number(monthlyFee) || DEFAULT_MONTHLY_FEE,
    notes: notes || ''
  };

  db.apartments.push(newApt);
  db.buildingInfo.totalUnits = db.apartments.length;
  writeData(db);

  res.status(201).json(newApt);
});

app.post('/api/apartments/bulk', (req, res) => {
  const db = readData();
  const incoming = Array.isArray(req.body && req.body.apartments) ? req.body.apartments : [];

  if (!incoming.length) {
    return res.status(400).json({ error: 'لا توجد بيانات شقق لاستيرادها' });
  }

  const created = [];
  const skipped = [];

  incoming.forEach(item => {
    const unitNumber = String(item?.unitNumber ?? item?.unit ?? '').trim();
    const ownerName = String(item?.ownerName ?? item?.owner ?? '').trim();

    if (!unitNumber || !ownerName) {
      skipped.push({ unitNumber: unitNumber || 'غير محدد', error: 'رقم الشقة واسم المالك مطلوبان' });
      return;
    }

    const alreadyExists = db.apartments.some(a => String(a.unitNumber) === unitNumber);
    if (alreadyExists) {
      skipped.push({ unitNumber, error: 'رقم الشقة موجود بالفعل' });
      return;
    }

    const newApt = {
      id: `apt-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      unitNumber,
      floor: Number(item?.floor) || 1,
      ownerName,
      phone: String(item?.phone ?? ''),
      tenantName: String(item?.tenantName ?? ''),
      tenantPhone: String(item?.tenantPhone ?? ''),
      monthlyFee: Number(item?.monthlyFee) || DEFAULT_MONTHLY_FEE,
      notes: String(item?.notes ?? '')
    };

    db.apartments.push(newApt);
    created.push(newApt);
  });

  db.buildingInfo.totalUnits = db.apartments.length;
  writeData(db);

  res.json({
    success: true,
    created: created.length,
    skipped: skipped.length,
    skippedDetails: skipped.slice(0, 10)
  });
});

app.put('/api/apartments/:id', (req, res) => {
  const db = readData();
  const targetId = req.params.id;
  const index = db.apartments.findIndex(a => a.id === targetId || String(a.unitNumber) === String(targetId));
  if (index === -1) return res.status(404).json({ error: 'الشقة غير موجودة' });

  const { unitNumber, floor, ownerName, phone, tenantName, tenantPhone, monthlyFee, notes } = req.body;

  db.apartments[index] = {
    ...db.apartments[index],
    unitNumber: unitNumber ? String(unitNumber) : db.apartments[index].unitNumber,
    floor: floor !== undefined ? Number(floor) : db.apartments[index].floor,
    ownerName: ownerName || db.apartments[index].ownerName,
    phone: phone !== undefined ? phone : db.apartments[index].phone,
    tenantName: tenantName !== undefined ? tenantName : (db.apartments[index].tenantName || ''),
    tenantPhone: tenantPhone !== undefined ? tenantPhone : (db.apartments[index].tenantPhone || ''),
    monthlyFee: monthlyFee !== undefined ? Number(monthlyFee) : db.apartments[index].monthlyFee,
    notes: notes !== undefined ? notes : db.apartments[index].notes
  };

  // Sync owner names across collections
  const realId = db.apartments[index].id;
  const realUnit = db.apartments[index].unitNumber;
  db.collections.forEach(c => {
    if (c.apartmentId === realId || String(c.unitNumber) === String(realUnit)) {
      c.ownerName = db.apartments[index].ownerName;
      c.unitNumber = db.apartments[index].unitNumber;
    }
  });

  writeData(db);
  res.json(db.apartments[index]);
});

app.delete('/api/apartments/:id', (req, res) => {
  const db = readData();
  const targetId = req.params.id;
  const initialLength = db.apartments.length;

  if (!targetId || targetId === 'undefined') {
    return res.status(400).json({ error: 'المعرف المطلوب للحذف غير صالح' });
  }

  const targetApt = db.apartments.find(a => String(a.id) === String(targetId) || String(a.unitNumber) === String(targetId));

  if (targetApt) {
    const aptId = String(targetApt.id || '');
    const unitNum = String(targetApt.unitNumber || '');
    db.apartments = db.apartments.filter(a => String(a.id) !== aptId && String(a.unitNumber) !== unitNum);
    if (db.collections) {
      db.collections = db.collections.filter(c => String(c.apartmentId) !== aptId && String(c.unitNumber) !== unitNum);
    }
    if (db.paymentSubmissions) {
      db.paymentSubmissions = db.paymentSubmissions.filter(s => String(s.apartmentId) !== aptId && String(s.unitNumber) !== unitNum);
    }
  } else {
    db.apartments = db.apartments.filter(a => String(a.id) !== String(targetId) && String(a.unitNumber) !== String(targetId));
  }

  db.buildingInfo.totalUnits = db.apartments.length;
  writeData(db);
  res.json({ success: true, deleted: db.apartments.length < initialLength });
});

// 3. Collections API
app.get('/api/collections', (req, res) => {
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const status = req.query.status;
  const search = req.query.search;
  const type = req.query.type || 'monthly';

  const db = readData();
  const firstMonth = maintenanceStartMonth(db);
  let filtered = [];

  if (month === 'all') {
    filtered = db.collections.filter(c => c.isSpecialLevy || canonicalMonthYear(c.monthYear) >= firstMonth);
  } else {
    if (month >= firstMonth) ensureMonthCollections(db, month);
    filtered = db.collections.filter(c => canonicalMonthYear(c.monthYear) === month
      && (c.isSpecialLevy || month >= firstMonth));
  }

  if (type === 'monthly') filtered = filtered.filter(c => !c.isSpecialLevy);
  else if (type === 'special') filtered = filtered.filter(c => c.isSpecialLevy);

  if (status && status !== 'الكل') {
    filtered = filtered.filter(c => c.status === status);
  }

  if (search) {
    const s = search.trim().toLowerCase();
    filtered = filtered.filter(c =>
      c.unitNumber.includes(s) ||
      c.ownerName.toLowerCase().includes(s)
    );
  }

  filtered.sort((a, b) => Number(a.unitNumber) - Number(b.unitNumber));

  res.json({
    month,
    type,
    collections: filtered
  });
});

app.post('/api/collections/pay', (req, res) => {
  const { id, monthYear, unitNumber, paymentMethod, notes, amount } = req.body;
  const db = readData();

  let collectionItem = null;
  if (id) {
    collectionItem = db.collections.find(c => c.id === id);
  } else if (monthYear && unitNumber) {
    collectionItem = db.collections.find(c => canonicalMonthYear(c.monthYear) === canonicalMonthYear(monthYear) && c.unitNumber === String(unitNumber));
  }

  if (!collectionItem) {
    return res.status(404).json({ error: 'سجل التحصيل غير موجود' });
  }
  if (!collectionItem.isSpecialLevy && canonicalMonthYear(collectionItem.monthYear) < maintenanceStartMonth(db)) {
    return res.status(404).json({ error: 'الاشتراك الشهري خارج فترة التحصيل المعتمدة' });
  }

  if (collectionItem.status === 'تم الدفع') {
    return res.status(409).json({ error: 'هذا الالتزام مسجل كمدفوع بالفعل' });
  }
  if (amount !== undefined && amount !== null && String(amount).trim() !== '') {
    const enteredAmount = Number(amount);
    if (!Number.isFinite(enteredAmount) || enteredAmount !== Number(collectionItem.amount)) {
      return res.status(400).json({ error: `يجب سداد قيمة الالتزام كاملة (${collectionItem.amount} ج.م). السداد الجزئي غير متاح` });
    }
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const monthClean = (collectionItem.monthYear || '2026-10').replace('-', '');

  collectionItem.status = 'تم الدفع';
  collectionItem.paymentDate = dateStr;
  collectionItem.paymentMethod = paymentMethod || 'كاش';
  collectionItem.receiptNumber = collectionItem.receiptNumber || `REC-${monthClean}-${collectionItem.unitNumber}`;
  collectionItem.notes = notes !== undefined ? notes : collectionItem.notes;
  collectionItem.paymentSubmissionId = null;

  if (!writeData(db)) return res.status(500).json({ error: 'تعذر حفظ السداد' });
  res.json({ success: true, collection: collectionItem });
});

app.post('/api/collections/unpay', (req, res) => {
  const { id, reason } = req.body;
  const db = readData();

  const item = db.collections.find(c => c.id === id);
  if (!item) return res.status(404).json({ error: 'السجل غير موجود' });
  if (!item.isSpecialLevy && canonicalMonthYear(item.monthYear) < maintenanceStartMonth(db)) {
    return res.status(404).json({ error: 'الاشتراك الشهري خارج فترة التحصيل المعتمدة' });
  }

  const acceptedSubmission = (db.paymentSubmissions || []).find(s =>
    String(s.collectionId || '') === String(item.id) && ['مقبول', 'تم الاعتماد'].includes(s.status));
  if (acceptedSubmission && !String(reason || '').trim()) {
    return res.status(400).json({ error: 'اكتب سبب إلغاء اعتماد الإيصال' });
  }

  item.status = 'معلق';
  item.paymentDate = '';
  item.paymentMethod = '';
  item.receiptNumber = '';
  item.paymentSubmissionId = null;
  if (acceptedSubmission) {
    acceptedSubmission.status = 'مرفوض';
    acceptedSubmission.rejectionReason = String(reason).trim();
    acceptedSubmission.reviewedAt = new Date().toISOString();
    item.notes = `تم رفض إيصال السداد (${acceptedSubmission.id}): ${acceptedSubmission.rejectionReason}`;
  }

  if (!writeData(db)) return res.status(500).json({ error: 'تعذر حفظ التغييرات' });
  res.json({ success: true, collection: item });
});

app.delete('/api/collections/:id', (req, res) => {
  const db = readData();
  const targetId = req.params.id;
  if (!db.deletedCollectionIds) db.deletedCollectionIds = [];
  const target = (db.collections || []).find(c => String(c.id) === String(targetId));
  if (!target) return res.status(404).json({ success: false, error: 'سجل التحصيل غير موجود أو تم حذفه بالفعل' });

  const monthlySuppressionId = target.isSpecialLevy
    ? null
    : `col-${canonicalMonthYear(target.monthYear)}-${target.unitNumber}`;
  for (const suppressionId of [String(targetId), monthlySuppressionId].filter(Boolean)) {
    if (!db.deletedCollectionIds.includes(suppressionId)) db.deletedCollectionIds.push(suppressionId);
  }
  db.collections = db.collections.filter(c => String(c.id) !== String(targetId));
  if (db.paymentSubmissions) {
    db.paymentSubmissions = db.paymentSubmissions.filter(s => String(s.collectionId || '') !== String(targetId));
  }
  if (!writeData(db)) return res.status(500).json({ success: false, error: 'تعذر حفظ حذف سجل التحصيل' });
  res.json({ success: true, deleted: true, remaining: db.collections.length });
});

function clearDataByMode(mode) {
  const db = readData();

  if (mode === 'full_reset' || mode === 'all') {
    db.collections = [];
    db.expenses = [];
    db.apartments = [];
    db.paymentSubmissions = [];
    db.cameras = [];
    db.deletedCollectionIds = [];
    db.expenseCategories = [
      'صيانة المصعد',
      'نظافة ورعاية',
      'حراسة وأمن',
      'كهرباء ومرافق',
      'سباكة ومياه',
      'إصلاحات طارئة'
    ];

    if (db.buildingInfo) {
      db.buildingInfo = {
        ...db.buildingInfo,
        totalUnits: 0,
        treasuryInitial: 0
      };
    }

    db.users = [
      {
        id: 'usr-admin',
        username: 'admin',
        password: '123',
        fullName: 'مدير النظام (أمين الصندوق)',
        role: 'admin',
        permissions: ['dashboard', 'collections', 'expenses', 'apartments', 'reports', 'users', 'resident_portal', 'cameras'],
        createdAt: new Date().toISOString().slice(0, 10)
      }
    ];

    writeData(db);
    return { success: true, message: 'تم مسح جميع بيانات التطبيق وإعادة ضبط المصنع بنجاح' };
  }

  const currentMonth = new Date().toISOString().slice(0, 7);
  db.collections = (db.collections || []).filter(c => canonicalMonthYear(c.monthYear) !== currentMonth);
  db.expenses = (db.expenses || []).filter(e => !e.date || !e.date.startsWith(currentMonth));
  db.paymentSubmissions = (db.paymentSubmissions || []).filter(s => s.monthYear !== currentMonth);
  writeData(db);
  return { success: true, message: 'تم مسح حركات التحصيل والمصروفات للشهر الحالي بنجاح' };
}

app.post('/api/clear-data', (req, res) => {
  const { mode } = req.body;
  const result = clearDataByMode(mode || 'transactions');
  return res.json(result);
});


// 4. Building Expenses API
app.get('/api/expenses', (req, res) => {
  const { category, status, search, startDate, endDate } = req.query;
  const db = readData();

  let list = db.expenses.filter(e => !e.isLevy);

  if (category && category !== 'الكل') {
    list = list.filter(e => e.category === category);
  }

  if (status && status !== 'الكل') {
    list = list.filter(e => e.status === status);
  }

  if (startDate) {
    list = list.filter(e => e.date >= startDate);
  }

  if (endDate) {
    list = list.filter(e => e.date <= endDate);
  }

  if (search) {
    const s = search.trim().toLowerCase();
    list = list.filter(e =>
      e.title.toLowerCase().includes(s) ||
      (e.contractor && e.contractor.toLowerCase().includes(s))
    );
  }

  list.sort((a, b) => new Date(b.date) - new Date(a.date));

  res.json(list);
});

app.get('/api/levy-plans', (req, res) => {
  const db = readData();
  const plans = [
    ...(db.levyPlans || []),
    ...db.expenses.filter(expense => expense.isRecurringLevy).map(expense => ({
      id: expense.id, title: expense.title, amountPerUnit: expense.levyAmountPerUnit,
      unitNumbers: expense.levyUnitNumbers || [], startMonth: expense.recurringStartMonth,
      active: !expense.levyPlanInactive, createdAt: expense.date, legacy: true
    }))
  ];
  res.json(plans.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))));
});

app.post('/api/levy-plans/:id/deactivate', (req, res) => {
  const db = readData();
  let plan = (db.levyPlans || []).find(item => String(item.id) === String(req.params.id));
  if (!plan) {
    plan = db.expenses.find(item => String(item.id) === String(req.params.id) && item.isRecurringLevy);
    if (plan) plan.levyPlanInactive = true;
  } else {
    plan.active = false;
    plan.endedAt = new Date().toISOString().slice(0, 10);
  }
  if (!plan) return res.status(404).json({ error: 'Levy plan not found' });
  if (!writeData(db)) return res.status(500).json({ error: 'Could not save plan' });
  res.json({ success: true, plan });
});

// Dynamic Expense Categories API
app.get('/api/expense-categories', (req, res) => {
  const db = readData();
  const categories = db.expenseCategories || [
    'صيانة المصعد',
    'نظافة ورعاية',
    'حراسة وأمن',
    'كهرباء ومرافق',
    'سباكة ومياه',
    'إصلاحات طارئة'
  ];
  res.json(categories);
});

app.post('/api/expense-categories', (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'اسم الفئة مطلوب' });

  const db = readData();
  db.expenseCategories = db.expenseCategories || [
    'صيانة المصعد',
    'نظافة ورعاية',
    'حراسة وأمن',
    'كهرباء ومرافق',
    'سباكة ومياه',
    'إصلاحات طارئة'
  ];

  const trimmed = name.trim();
  if (!db.expenseCategories.includes(trimmed)) {
    db.expenseCategories.push(trimmed);
    writeData(db);
  }

  res.status(201).json({ success: true, categories: db.expenseCategories });
});

app.delete('/api/expense-categories/:name', (req, res) => {
  const catName = req.params.name;
  const db = readData();
  db.expenseCategories = db.expenseCategories || [];
  db.expenseCategories = db.expenseCategories.filter(c => c !== catName);
  writeData(db);
  res.json({ success: true, categories: db.expenseCategories });
});

app.post('/api/expenses', upload.single('receiptImage'), asyncRoute(async (req, res) => {
  const db = readData();
  const { title, category, cost, date, contractor, status, notes, receiptUrl, collectFromOwners, levyAmountPerUnit, levyTarget, selectedUnits, recurringMonthly, levyDueDay } = req.body;

  if (!title || !cost) {
    return res.status(400).json({ error: 'يرجى إدخال بيان المصروف والتكلفة' });
  }

  let finalReceiptUrl = receiptUrl || '';
  if (req.file) {
    finalReceiptUrl = await persistUploadedFile(req.file);
  }

  const numericCost = Number(cost);

  let unitList = [];
  if (selectedUnits) {
    unitList = Array.isArray(selectedUnits) ? selectedUnits : String(selectedUnits).split(',').map(s => s.trim()).filter(Boolean);
  }
  const selectedTargets = unitList.length > 0 && !unitList.includes('all')
    ? db.apartments.filter(a => unitList.includes(String(a.unitNumber)))
    : (levyTarget && levyTarget !== 'all' ? db.apartments.filter(a => String(a.unitNumber) === String(levyTarget)) : db.apartments);
  if ((collectFromOwners === 'true' || collectFromOwners === true) && selectedTargets.length === 0) {
    return res.status(400).json({ error: 'اختر شقة واحدة على الأقل لتحميلها الالتزام' });
  }
  const calculatedPerUnit = Number(levyAmountPerUnit) > 0
    ? Number(levyAmountPerUnit)
    : Math.ceil(numericCost / (selectedTargets.length || 1));
  const isRecurring = (collectFromOwners === 'true' || collectFromOwners === true) && (recurringMonthly === 'true' || recurringMonthly === true);

  const newExpense = {
    id: `exp-${Date.now()}`,
    title,
    category: category || 'صيانة عامة',
    cost: numericCost,
    date: date || new Date().toISOString().slice(0, 10),
    contractor: contractor || '',
    receiptUrl: finalReceiptUrl,
    status: status || 'تم التنفيذ',
    notes: notes || '',
    isLevy: collectFromOwners === 'true' || collectFromOwners === true,
    ...(isRecurring ? {
      isRecurringLevy: true,
      levyAmountPerUnit: calculatedPerUnit,
      levyUnitNumbers: selectedTargets.map(a => String(a.unitNumber)),
      levyDueDay: Math.min(31, Math.max(1, Number(levyDueDay) || 1)),
      recurringStartMonth: (date || new Date().toISOString().slice(0, 10)).slice(0, 7)
    } : {})
  };

  // A one-time owner levy is a receivable, not a building expense. Store only
  // the per-apartment obligations until owners actually pay them; paid rows
  // then increase the treasury through the collections balance calculation.
  const isOwnerLevy = collectFromOwners === 'true' || collectFromOwners === true;
  const recordAsExpense = !isOwnerLevy;
  if (recordAsExpense) db.expenses.push(newExpense);

  let levyPlan = null;
  if (isOwnerLevy && isRecurring) {
    db.levyPlans = Array.isArray(db.levyPlans) ? db.levyPlans : [];
    levyPlan = {
      id: `levy-plan-${Date.now()}`,
      title,
      category: category || 'ØµÙŠØ§Ù†Ø© Ø¹Ø§Ù…Ø©',
      amountPerUnit: calculatedPerUnit,
      unitNumbers: selectedTargets.map(a => String(a.unitNumber)),
      dueDay: Math.min(31, Math.max(1, Number(levyDueDay) || 1)),
      startMonth: (date || new Date().toISOString().slice(0, 10)).slice(0, 7),
      createdAt: date || new Date().toISOString().slice(0, 10),
      active: true
    };
    db.levyPlans.push(levyPlan);
  }

  if (isOwnerLevy && !isRecurring) {
    const targets = selectedTargets;

    const calculatedPerUnit = (Number(levyAmountPerUnit) > 0)
      ? Number(levyAmountPerUnit)
      : Math.ceil(numericCost / (targets.length || 1));

    const dateStr = date || new Date().toISOString().slice(0, 10);
    const monthYearStr = dateStr.slice(0, 7);

    targets.forEach(apt => {
      const levyId = `col-levy-${Date.now()}-${apt.unitNumber}-${Math.floor(Math.random() * 1000)}`;
      db.collections.push({
        id: levyId,
        apartmentId: apt.id,
        unitNumber: apt.unitNumber,
        ownerName: apt.ownerName,
        monthYear: monthYearStr,
        amount: calculatedPerUnit,
        status: 'معلق',
        paymentDate: '',
        paymentMethod: '',
        receiptNumber: '',
        notes: `التزام خاص: ${title}`,
        isSpecialLevy: true,
        levyTitle: title,
        createdAt: dateStr
      });
    });
  }

  if (!writeData(db)) return res.status(500).json({ error: 'تعذر حفظ السجل' });
  res.status(201).json(recordAsExpense
    ? newExpense
    : { success: true, type: isRecurring ? 'owner-obligation-plan' : 'owner-obligation', title,
      obligationsCreated: isRecurring ? 0 : selectedTargets.length, planId: levyPlan?.id || null });
}));

app.put('/api/expenses/:id', upload.single('receiptImage'), asyncRoute(async (req, res) => {
  const db = readData();
  const index = db.expenses.findIndex(e => e.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'سجل المصروف غير موجود' });

  const { title, category, cost, date, contractor, status, notes } = req.body;
  let finalReceiptUrl = db.expenses[index].receiptUrl;
  if (req.file) {
    finalReceiptUrl = await persistUploadedFile(req.file);
  } else if (req.body.receiptUrl !== undefined) {
    finalReceiptUrl = req.body.receiptUrl;
  }

  db.expenses[index] = {
    ...db.expenses[index],
    title: title || db.expenses[index].title,
    category: category || db.expenses[index].category,
    cost: cost !== undefined ? Number(cost) : db.expenses[index].cost,
    date: date || db.expenses[index].date,
    contractor: contractor !== undefined ? contractor : db.expenses[index].contractor,
    status: status || db.expenses[index].status,
    notes: notes !== undefined ? notes : db.expenses[index].notes,
    receiptUrl: finalReceiptUrl
  };

  writeData(db);
  res.json(db.expenses[index]);
}));

app.delete('/api/expenses/:id', (req, res) => {
  const db = readData();
  const expense = db.expenses.find(e => String(e.id) === String(req.params.id));
  if (!expense) return res.status(404).json({ success: false, error: 'سجل الصيانة غير موجود أو تم حذفه بالفعل' });
  const removedLevyIds = (db.collections || [])
    .filter(c => String(c.expenseId || '') === String(expense.id) && c.status !== 'تم الدفع')
    .map(c => String(c.id));
  db.collections = (db.collections || []).filter(c => !removedLevyIds.includes(String(c.id)));
  db.deletedCollectionIds = db.deletedCollectionIds || [];
  for (const id of removedLevyIds) {
    if (!db.deletedCollectionIds.includes(id)) db.deletedCollectionIds.push(id);
  }
  db.paymentSubmissions = (db.paymentSubmissions || []).filter(s =>
    !removedLevyIds.includes(String(s.collectionId || '')) || ['مقبول', 'مرفوض'].includes(s.status)
  );
  db.expenses = db.expenses.filter(e => String(e.id) !== String(expense.id));
  if (!writeData(db)) return res.status(500).json({ success: false, error: 'تعذر حفظ حذف سجل الصيانة' });
  res.json({ success: true, removedPendingLevies: removedLevyIds.length });
});

// 5. Single Receipt API Details
app.get('/api/receipt/:collectionId', (req, res) => {
  const db = readData();
  const col = db.collections.find(c => c.id === req.params.collectionId);
  if (!col) return res.status(404).json({ error: 'إيصال غير موجود' });
  if (!col.isSpecialLevy && canonicalMonthYear(col.monthYear) < maintenanceStartMonth(db)) {
    return res.status(404).json({ error: 'الاشتراك الشهري خارج فترة التحصيل المعتمدة' });
  }

  const apt = db.apartments.find(a => a.id === col.apartmentId) || {};

  res.json({
    buildingInfo: db.buildingInfo,
    receipt: col,
    apartment: apt
  });
});

// 6. Export Collections Report to CSV
app.get('/api/export/collections/csv', (req, res) => {
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const db = readData();
  const firstMonth = maintenanceStartMonth(db);

  let monthCollections = [];
  if (month === 'all') {
    monthCollections = db.collections.filter(c => c.isSpecialLevy || canonicalMonthYear(c.monthYear) >= firstMonth);
  } else {
    if (month >= firstMonth) ensureMonthCollections(db, month);
    monthCollections = db.collections.filter(c => canonicalMonthYear(c.monthYear) === month
      && (c.isSpecialLevy || month >= firstMonth));
  }

  let csvContent = '\uFEFF';
  csvContent += 'رقم الشقة,الدور,اسم المالك,الشهر/السنة,المبلغ (ج.م),حالة السداد,تاريخ السداد,طريقة الدفع,رقم الإيصال,ملاحظات\n';

  monthCollections.forEach(c => {
    const apt = db.apartments.find(a => a.id === c.apartmentId) || {};
    csvContent += `"${c.unitNumber}","${apt.floor || ''}","${c.ownerName}","${c.monthYear}","${c.amount}","${c.status}","${c.paymentDate || '-'}","${c.paymentMethod || '-'}","${c.receiptNumber || '-'}","${c.notes || ''}"\n`;
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename=maintenance-report-${month}.csv`);
  res.send(csvContent);
});

// Unit Financial Statement Endpoint (For Resident & Admin)
app.get('/api/reports/unit-statement', (req, res) => {
  const unitNumber = req.query.unitNumber || '101';
  const db = readData();

  let apt = db.apartments.find(a => String(a.unitNumber) === String(unitNumber));
  if (!apt) {
    apt = { id: `apt-${unitNumber}`, unitNumber: String(unitNumber), floor: 1, ownerName: `ساكن شقة (${unitNumber})`, monthlyFee: DEFAULT_MONTHLY_FEE };
  }

  const startMonth = canonicalMonthYear(db.buildingInfo?.maintenanceStartMonth) || '2026-08';
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  for (let month = startMonth; month <= currentMonth;) {
    ensureMonthCollections(db, month);
    const [year, monthNumber] = month.split('-').map(Number);
    const next = new Date(Date.UTC(year, monthNumber, 1));
    month = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  const unitCollections = (db.collections || [])
    .filter(c => {
      const month = canonicalMonthYear(c.monthYear);
      return String(c.unitNumber) === String(unitNumber) && month >= startMonth && month <= currentMonth;
    })
    .sort((a, b) => canonicalMonthYear(b.monthYear).localeCompare(canonicalMonthYear(a.monthYear)));

  const unitSubmissions = (db.paymentSubmissions || [])
    .filter(s => {
      if (String(s.unitNumber) !== String(unitNumber)) return false;
      const linkedCollection = db.collections.find(c => String(c.id) === String(s.collectionId || ''));
      return linkedCollection?.isSpecialLevy || canonicalMonthYear(s.monthYear) >= startMonth;
    });

  const totalPaid = unitCollections.filter(c => c.status === 'تم الدفع').reduce((sum, c) => sum + Number(c.amount || 0), 0);
  const totalArrears = unitCollections.filter(c => c.status === 'معلق').reduce((sum, c) => sum + Number(c.amount || 0), 0);
  const paidCount = unitCollections.filter(c => c.status === 'تم الدفع').length;
  const arrearsCount = unitCollections.filter(c => c.status === 'معلق').length;

  res.json({
    buildingInfo: db.buildingInfo || {},
    apartment: apt,
    collections: unitCollections,
    submissions: unitSubmissions,
    summary: {
      totalPaid,
      totalArrears,
      paidCount,
      arrearsCount,
      monthlyFee: apt.monthlyFee || DEFAULT_MONTHLY_FEE,
      generatedAt: new Date().toLocaleDateString('ar-EG')
    }
  });
});

// Delete single payment submission
app.delete('/api/payment-submissions/:id', (req, res) => {
  const db = readData();
  if (db.paymentSubmissions) {
    db.paymentSubmissions = db.paymentSubmissions.filter(s => s.id !== req.params.id);
    writeData(db);
  }
  res.json({ success: true });
});

// 8. Auth & User Management Endpoints
app.post('/api/auth/signup', (req, res) => {
  const db = readData();
  const {
    username,
    password,
    fullName,
    phone,
    unitNumber,
    ownerName,
    tenantName,
    tenantPhone,
    floor,
    notes,
    role
  } = req.body;

  if (!username || !password || !fullName) {
    return res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور والاسم الكامل' });
  }

  if (!db.users) db.users = [];
  const existing = db.users.find(u => u.username && u.username.toLowerCase() === String(username).trim().toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'اسم المستخدم موجود بالفعل، اختر اسم مستخدم آخر' });
  }

  const newUser = {
    id: `usr-${Date.now()}`,
    username: String(username).trim(),
    password: String(password),
    fullName: String(fullName).trim(),
    phone: phone || '',
    unitNumber: unitNumber ? String(unitNumber) : '',
    role: role === 'admin' ? 'admin' : 'resident',
    permissions: ['dashboard', 'resident_portal'],
    approved: false,
    status: 'pending',
    ownerName: ownerName || '',
    tenantName: tenantName || '',
    tenantPhone: tenantPhone || '',
    floor: floor ? Number(floor) : 1,
    notes: notes || '',
    createdAt: new Date().toISOString().slice(0, 10)
  };

  db.users.push(newUser);
  writeData(db);

  res.status(201).json({
    success: true,
    message: 'تم إرسال طلب التسجيل بنجاح، وسيتم تفعيله من قبل الإدارة بعد الموافقة.',
    user: {
      id: newUser.id,
      username: newUser.username,
      fullName: newUser.fullName,
      role: newUser.role,
      approved: false,
      status: 'pending'
    }
  });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const db = readData();

  if (!db.users || db.users.length === 0) {
    db.users = [
      {
        id: 'usr-admin',
        username: 'admin',
        password: '123',
        fullName: 'مدير النظام (أمين الصندوق)',
        role: 'admin',
        permissions: ['dashboard', 'collections', 'expenses', 'apartments', 'reports', 'users', 'resident_portal', 'cameras'],
        approved: true,
        status: 'approved',
        createdAt: new Date().toISOString().slice(0, 10)
      }
    ];
    writeData(db);
  }

  const user = db.users.find(u => u.username.toLowerCase() === String(username).toLowerCase() && u.password === password);
  if (!user) {
    return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
  }

  if (user.approved === false || user.status === 'pending') {
    return res.status(403).json({ error: 'حسابك قيد الموافقة من الإدارة، سيتم تفعيله بعد مراجعة طلب التسجيل.' });
  }

  const cleanUser = {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    unitNumber: user.unitNumber || '',
    permissions: user.permissions || ['dashboard']
  };

  res.setHeader('Set-Cookie', sessionCookie(req, signSession(user.id)));
  res.json({ success: true, user: cleanUser });
});

app.post('/api/auth/logout', (req, res) => {
  res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
  res.json({ success: true });
});

app.get('/api/auth/session', (req, res) => {
  const db = readData();
  const user = readSession(req, db);
  if (!user) return res.status(401).json({ error: 'سجّل الدخول مرة أخرى' });
  res.json({
    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      unitNumber: user.unitNumber || '',
      permissions: user.permissions || ['dashboard']
    }
  });
});

// 9. RESIDENT PORTAL & REVIEW ENDPOINTS

// Submit Payment Proof (Resident)
app.post('/api/resident/submit-payment', upload.single('proofImage'), asyncRoute(async (req, res) => {
  const db = readData();
  let { unitNumber, monthYear, amount, paymentMethod, userId, collectionId } = req.body;

  if (!unitNumber && userId) {
    const user = (db.users || []).find(u => u.id === userId);
    if (user) unitNumber = user.unitNumber;
  }

  if (!monthYear) {
    monthYear = new Date().toISOString().slice(0, 7);
  }

  if (!unitNumber || !monthYear) {
    return res.status(400).json({ error: 'يرجى إدخال رقم الشقة والشهر' });
  }

  let apt = db.apartments.find(a => String(a.unitNumber) === String(unitNumber));
  if (!apt) {
    const user = (db.users || []).find(u => String(u.unitNumber) === String(unitNumber) || u.id === userId);
    apt = {
      id: user?.apartmentId || `apt-${unitNumber}-${Date.now()}`,
      unitNumber: String(unitNumber),
      floor: Number(user?.floor) || 1,
      ownerName: user?.ownerName || user?.fullName || `ساكن شقة (${unitNumber})`,
      phone: user?.phone || '',
      tenantName: user?.tenantName || '',
      tenantPhone: user?.tenantPhone || '',
      monthlyFee: Number(user?.monthlyFee) || DEFAULT_MONTHLY_FEE,
      notes: user?.notes || ''
    };

    db.apartments.push(apt);
    if (db.buildingInfo && typeof db.buildingInfo.totalUnits === 'number') {
      db.buildingInfo.totalUnits = db.apartments.length;
    }
  }

  const normalizedMonth = canonicalMonthYear(monthYear);
  const paymentAmount = Number(amount);
  if (!collectionId) {
    return res.status(400).json({ error: 'اختر الالتزام المستحق الذي تريد إرسال إيصال سداده' });
  }
  let targetCollection = null;
  if (collectionId) {
    targetCollection = db.collections.find(c => String(c.id) === String(collectionId)
      && String(c.unitNumber) === String(unitNumber)
      && canonicalMonthYear(c.monthYear) === normalizedMonth
      && c.status !== 'تم الدفع');
    if (!targetCollection) return res.status(404).json({ error: 'الالتزام المحدد غير موجود أو تم سداده بالفعل' });
    if (paymentAmount !== Number(targetCollection.amount)) {
      return res.status(400).json({ error: `يجب أن يساوي المبلغ قيمة الالتزام المحدد (${targetCollection.amount} ج.م)` });
    }
    const duplicateSubmission = db.paymentSubmissions.some(s => String(s.collectionId || '') === String(collectionId)
      && !['مقبول', 'مرفوض'].includes(s.status));
    if (duplicateSubmission) return res.status(409).json({ error: 'يوجد إيصال قيد المراجعة لهذا الالتزام بالفعل' });
  }
  if (normalizedMonth && normalizedMonth < maintenanceStartMonth(db) && !targetCollection?.isSpecialLevy) {
    return res.status(400).json({ error: 'لا يمكن رفع إيصال لاشتراك شهري قبل بداية التحصيل المعتمدة' });
  }

  let proofImageUrl = '';
  if (req.file) {
    proofImageUrl = await persistUploadedFile(req.file);
  } else if (req.body.proofImageUrl) {
    proofImageUrl = req.body.proofImageUrl;
  } else {
    proofImageUrl = 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=500&auto=format&fit=crop';
  }

  if (!db.paymentSubmissions) db.paymentSubmissions = [];

  const newSub = {
    id: `sub-${unitNumber}-${Date.now()}`,
    apartmentId: apt.id,
    unitNumber: String(unitNumber),
    ownerName: apt.ownerName,
    monthYear,
    amount: paymentAmount || apt.monthlyFee || DEFAULT_MONTHLY_FEE,
    collectionId: targetCollection?.id || null,
    collectionTitle: targetCollection
      ? `${targetCollection.levyTitle || 'الاشتراك الشهري'} - ${normalizedMonth}`
      : `الاشتراك الشهري - ${normalizedMonth}`,
    paymentMethod: paymentMethod || 'إيصال مرفق',
    proofImageUrl,
    status: 'قيد المراجعة',
    rejectionReason: '',
    submittedAt: new Date().toISOString()
  };

  db.paymentSubmissions.push(newSub);

  let colItem = targetCollection || db.collections.find(c => !c.isSpecialLevy && c.unitNumber === String(unitNumber) && canonicalMonthYear(c.monthYear) === normalizedMonth);
  if (!colItem) {
    colItem = {
      id: `col-${monthYear}-${unitNumber}`,
      apartmentId: apt.id,
      unitNumber: String(unitNumber),
      ownerName: apt.ownerName,
      monthYear,
      amount: Number(amount) || apt.monthlyFee || DEFAULT_MONTHLY_FEE,
      status: 'معلق',
      paymentDate: '',
      paymentMethod: paymentMethod || 'تحويل بنكي',
      receiptNumber: '',
      notes: 'تم رفع إيصال الدفع - قيد مراجعة المحصل'
    };
    db.collections.push(colItem);
  } else if (colItem.status !== 'تم الدفع') {
    colItem.notes = 'تم رفع إيصال الدفع - قيد مراجعة المحصل';
  }

  writeData(db);
  res.status(201).json({ success: true, submission: newSub, apartment: apt });
}));

// Resident Self-Registration & Profile Update Endpoint
app.post('/api/resident/update-profile', (req, res) => {
  const { unitNumber, ownerName, phone, tenantName, tenantPhone, floor, notes, userId } = req.body;
  if (!unitNumber) {
    return res.status(400).json({ error: 'رقم الشقة مطلوب' });
  }

  const db = readData();
  let apt = db.apartments.find(a => a.unitNumber === String(unitNumber));

  if (!apt) {
    apt = {
      id: `apt-${unitNumber}`,
      unitNumber: String(unitNumber),
      floor: floor ? Number(floor) : 1,
      ownerName: ownerName || `ساكن شقة (${unitNumber})`,
      phone: phone || '',
      tenantName: tenantName || '',
      tenantPhone: tenantPhone || '',
      monthlyFee: DEFAULT_MONTHLY_FEE,
      notes: notes || ''
    };
    db.apartments.push(apt);
  } else {
    if (ownerName !== undefined) apt.ownerName = ownerName;
    if (phone !== undefined) apt.phone = phone;
    if (tenantName !== undefined) apt.tenantName = tenantName;
    if (tenantPhone !== undefined) apt.tenantPhone = tenantPhone;
    if (floor !== undefined) apt.floor = Number(floor);
    if (notes !== undefined) apt.notes = notes;
  }

  if (db.users) {
    const user = db.users.find(u => (userId && u.id === userId) || u.unitNumber === String(unitNumber));
    if (user) {
      if (ownerName) user.fullName = `${ownerName} (ساكن ${unitNumber})`;
      user.unitNumber = String(unitNumber);
      if (phone) user.phone = phone;
    }
  }

  if (db.collections) {
    db.collections.forEach(c => {
      if (c.unitNumber === String(unitNumber)) {
        c.ownerName = apt.ownerName;
      }
    });
  }

  if (db.paymentSubmissions) {
    db.paymentSubmissions.forEach(s => {
      if (s.unitNumber === String(unitNumber)) {
        s.ownerName = apt.ownerName;
      }
    });
  }

  writeData(db);
  res.json({ success: true, apartment: apt, message: 'تم تحديث بيانات الساكن والوحدة بنجاح' });
});

// Get Resident Status (My Unit Status & History)
app.get('/api/resident/my-status', (req, res) => {
  const unitNumber = req.query.unitNumber;
  if (!unitNumber) return res.status(400).json({ error: 'رقم الشقة مطلوب' });

  const db = readData();
  let apt = db.apartments.find(a => a.unitNumber === String(unitNumber));
  if (!apt) {
    apt = { id: `apt-${unitNumber}`, unitNumber: String(unitNumber), floor: 1, ownerName: `ساكن شقة (${unitNumber})`, monthlyFee: DEFAULT_MONTHLY_FEE };
  }

  const startMonth = canonicalMonthYear(db.buildingInfo?.maintenanceStartMonth) || '2026-08';
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  for (let month = startMonth; month <= currentMonth;) {
    ensureMonthCollections(db, month);
    const [year, monthNumber] = month.split('-').map(Number);
    const next = new Date(Date.UTC(year, monthNumber, 1));
    month = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  const submissions = (db.paymentSubmissions || []).filter(s => {
    if (s.unitNumber !== String(unitNumber)) return false;
    const linkedCollection = db.collections.find(c => String(c.id) === String(s.collectionId || ''));
    return linkedCollection?.isSpecialLevy || canonicalMonthYear(s.monthYear) >= startMonth;
  });
  const collections = (db.collections || []).filter(c => {
    if (String(c.unitNumber) !== String(unitNumber)) return false;
    if (c.isSpecialLevy) return true;
    const month = canonicalMonthYear(c.monthYear);
    return month >= startMonth && month <= currentMonth;
  });

  const totalPaid = collections.filter(c => c.status === 'تم الدفع').reduce((sum, c) => sum + Number(c.amount), 0);
  const totalPending = collections.filter(c => c.status === 'معلق').reduce((sum, c) => sum + Number(c.amount), 0);
  const unpaidItems = collections.filter(c => c.status === 'معلق');

  res.json({
    apartment: apt,
    submissions,
    collections,
    unpaidItems,
    stats: {
      totalPaid,
      totalPending,
      unpaidMonthsCount: collections.filter(c => c.status === 'معلق').length,
      hasUnpaidAlert: unpaidItems.length > 0
    }
  });
});

// Get Pending Submissions for Collector
app.get('/api/collector/pending-submissions', (req, res) => {
  const db = readData();
  const submissions = (db.paymentSubmissions || []).map(submission => {
    const collectionStatus = db.collections.find(c => String(c.id) === String(submission.collectionId))?.status || null;
    const linkedCollection = db.collections.find(c => String(c.id) === String(submission.collectionId || ''));
    const inBillingPeriod = linkedCollection?.isSpecialLevy || canonicalMonthYear(submission.monthYear) >= maintenanceStartMonth(db);
    const requiresReversal = ['مقبول', 'تم الاعتماد'].includes(submission.status) && collectionStatus === 'معلق';
    const isAwaitingReview = ['قيد المراجعة', 'pending'].includes(submission.status) && collectionStatus !== 'تم الدفع';
    return { ...submission, collectionStatus, requiresReversal, reviewableByCollector: inBillingPeriod && (requiresReversal || isAwaitingReview) };
  }).sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
  res.json(submissions);
});

// Review Submission (Accept or Reject with Reason)
app.post('/api/collector/review-submission', (req, res) => {
  const { submissionId, status, rejectionReason } = req.body;
  if (!submissionId || !status) {
    return res.status(400).json({ error: 'مطلوب معرف الطلب والحالة' });
  }

  const db = readData();
  if (!db.paymentSubmissions) db.paymentSubmissions = [];

  const submission = db.paymentSubmissions.find(s => s.id === submissionId);
  if (!submission) {
    return res.status(404).json({ error: 'طلب السداد غير موجود' });
  }

  const isApproval = status === 'مقبول' || status === 'تم الاعتماد';
  if (!isApproval && status !== 'مرفوض') return res.status(400).json({ error: 'حالة مراجعة غير صالحة' });
  if (isApproval && !['قيد المراجعة', 'pending'].includes(submission.status)) {
    return res.status(409).json({ error: 'لا يمكن اعتماد إيصال تمت مراجعته بالفعل' });
  }

  const month = canonicalMonthYear(submission.monthYear);
  let collectionItem = submission.collectionId
    ? db.collections.find(c => String(c.id) === String(submission.collectionId)
      && String(c.unitNumber) === String(submission.unitNumber)
      && canonicalMonthYear(c.monthYear) === month)
    : db.collections.find(c => !c.isSpecialLevy
      && String(c.unitNumber) === String(submission.unitNumber)
      && canonicalMonthYear(c.monthYear) === month);

  if (isApproval) {
    if (month < maintenanceStartMonth(db) && !collectionItem?.isSpecialLevy) {
      return res.status(409).json({ error: 'الاشتراك الشهري خارج فترة التحصيل المعتمدة' });
    }
    if (!collectionItem && !submission.collectionId) {
      const apartment = db.apartments.find(a => String(a.unitNumber) === String(submission.unitNumber));
      const regularAmount = Number(apartment?.monthlyFee || DEFAULT_MONTHLY_FEE);
      if (Number(submission.amount) === regularAmount) {
        const id = `col-${month}-${submission.unitNumber}`;
        db.deletedCollectionIds = (db.deletedCollectionIds || []).filter(deletedId => deletedId !== id);
        collectionItem = {
          id, apartmentId: submission.apartmentId, unitNumber: String(submission.unitNumber),
          ownerName: submission.ownerName, monthYear: month, amount: regularAmount,
          status: 'معلق', paymentDate: '', paymentMethod: '', receiptNumber: '', notes: ''
        };
        db.collections.push(collectionItem);
      }
    }

    if (!collectionItem) return res.status(404).json({ error: 'لم يتم العثور على الالتزام الذي يطابق إيصال السداد' });
    if (Number(submission.amount) !== Number(collectionItem.amount)) {
      return res.status(409).json({ error: `مبلغ الإيصال لا يطابق الالتزام المحدد (${collectionItem.amount} ج.م)` });
    }
    if (collectionItem.status === 'تم الدفع') return res.status(409).json({ error: 'تم تسجيل هذا الالتزام كمدفوع بالفعل' });
  }

  if (status === 'مرفوض' && !String(rejectionReason || '').trim()) {
    return res.status(400).json({ error: 'اكتب سبب رفض الإيصال لإبلاغ الساكن' });
  }

  submission.status = isApproval ? 'مقبول' : 'مرفوض';
  submission.reviewedAt = new Date().toISOString();
  if (status === 'مرفوض') submission.rejectionReason = String(rejectionReason).trim();

  if (status === 'مرفوض' && collectionItem) {
    const paidByThisSubmission = String(collectionItem.paymentSubmissionId || '') === String(submission.id)
      || String(collectionItem.notes || '').includes(`(${submission.id})`);
    if (collectionItem.status !== 'تم الدفع' || paidByThisSubmission) {
      collectionItem.status = 'معلق';
      collectionItem.paymentDate = '';
      collectionItem.paymentMethod = '';
      collectionItem.receiptNumber = '';
      collectionItem.paymentSubmissionId = null;
      collectionItem.notes = `تم رفض إيصال السداد (${submission.id}): ${submission.rejectionReason}`;
    }
  }

  if (isApproval) {
    submission.collectionId = collectionItem.id;
    submission.collectionTitle = collectionItem.isSpecialLevy
      ? `${collectionItem.levyTitle || 'التزام خاص'} - ${collectionItem.monthYear}`
      : `الاشتراك الشهري - ${collectionItem.monthYear}`;
    const dateStr = new Date().toISOString().slice(0, 10);
    const monthClean = (collectionItem.monthYear || '').replace('-', '');
    collectionItem.status = 'تم الدفع';
    collectionItem.paymentDate = dateStr;
    collectionItem.paymentMethod = submission.paymentMethod || 'تحويل بنكي';
    collectionItem.receiptNumber = `REC-${monthClean}-${submission.unitNumber}`;
    collectionItem.notes = `تم السداد أونلاين واعتماد الإيصال (${submission.id})`;
    collectionItem.paymentSubmissionId = submission.id;
  }

  if (!writeData(db)) return res.status(500).json({ error: 'تعذر حفظ مراجعة الإيصال' });
  res.json({ success: true, submission });
});

// 5. Building Info API Endpoints
app.get('/api/building-info', (req, res) => {
  const db = readData();
  res.json(db.buildingInfo || {
    name: 'عمارة الياسمين (242)',
    address: 'الكيان سيتي، القاهرة',
    totalUnits: 24,
    treasuryInitial: 10000,
    boardTitle: 'اتحاد الملاك',
    treasurerName: 'عقيد محمد توفيق'
  });
});

app.post('/api/building-info', (req, res) => {
  const db = readData();
  db.buildingInfo = {
    ...db.buildingInfo,
    ...req.body
  };
  ensureMaintenanceCollectionsThroughCurrentMonth(db);
  writeData(db);
  res.json({ success: true, buildingInfo: db.buildingInfo });
});

// 6. Users API Endpoints
app.get('/api/users', (req, res) => {
  const db = readData();
  res.json(db.users || []);
});

app.post('/api/users', (req, res) => {
  const db = readData();
  const { username, password, fullName, role, permissions } = req.body;
  if (!username) return res.status(400).json({ error: 'يرجى تزويد اسم المستخدم' });

  const newUser = {
    id: `usr-${Date.now()}`,
    username,
    password: password || '123456',
    fullName: fullName || username,
    role: role || 'user',
    permissions: permissions || [],
    approved: true,
    status: 'approved',
    createdAt: new Date().toISOString().slice(0, 10)
  };

  db.users = db.users || [];
  db.users.push(newUser);
  writeData(db);
  res.status(201).json(newUser);
});

app.post('/api/users/:id/approve', (req, res) => {
  const db = readData();
  const user = (db.users || []).find(u => u.id === req.params.id);

  if (!user) {
    return res.status(404).json({ error: 'المستخدم غير موجود' });
  }

  user.approved = true;
  user.status = 'approved';
  user.role = user.role || 'resident';
  user.permissions = user.permissions && user.permissions.length ? user.permissions : ['dashboard', 'resident_portal'];

  if (user.unitNumber) {
    const existingApartment = db.apartments.find(a => String(a.unitNumber) === String(user.unitNumber));
    if (existingApartment) {
      existingApartment.ownerName = existingApartment.ownerName || user.ownerName || user.fullName;
      existingApartment.phone = existingApartment.phone || user.phone || '';
      existingApartment.tenantName = existingApartment.tenantName || user.tenantName || '';
      existingApartment.tenantPhone = existingApartment.tenantPhone || user.tenantPhone || '';
      existingApartment.notes = existingApartment.notes || user.notes || '';
      existingApartment.floor = Number(existingApartment.floor) || Number(user.floor) || 1;
    } else {
      db.apartments.push({
        id: `apt-${user.unitNumber}-${Date.now()}`,
        unitNumber: String(user.unitNumber),
        floor: Number(user.floor) || 1,
        ownerName: user.ownerName || user.fullName,
        phone: user.phone || '',
        tenantName: user.tenantName || '',
        tenantPhone: user.tenantPhone || '',
        monthlyFee: DEFAULT_MONTHLY_FEE,
        notes: user.notes || '',
      });
    }
  }

  writeData(db);
  res.json({ success: true, user });
});

app.put('/api/users/:id', (req, res) => {
  const db = readData();
  const id = req.params.id;
  const index = (db.users || []).findIndex(u => u.id === id);
  if (index === -1) return res.status(404).json({ error: 'المستخدم غير موجود' });

  db.users[index] = {
    ...db.users[index],
    ...req.body
  };
  writeData(db);
  res.json(db.users[index]);
});

app.delete('/api/users/:id', (req, res) => {
  const db = readData();
  const id = req.params.id;
  if (id === 'usr-admin') {
    return res.status(400).json({ error: 'لا يمكن حذف حساب المدير الرئيسي' });
  }
  db.users = (db.users || []).filter(u => u.id !== id);
  writeData(db);
  res.json({ success: true });
});

// 7. Hikvision Cameras API Endpoints
function publicCamera(camera) {
  const { password, ...safeCamera } = camera;
  try {
    const stream = new URL(safeCamera.streamUrl);
    stream.username = '';
    stream.password = '';
    safeCamera.streamUrl = stream.toString();
  } catch { /* Keep legacy non-URL values unchanged. */ }
  return safeCamera;
}

function normalizeCameraCredentials(camera) {
  const normalized = { ...camera };
  try {
    const stream = new URL(normalized.streamUrl);
    if (stream.username || stream.password) {
      normalized.username = normalized.username || decodeURIComponent(stream.username);
      normalized.password = normalized.password || decodeURIComponent(stream.password);
      stream.username = '';
      stream.password = '';
      normalized.streamUrl = stream.toString();
    }
  } catch { /* Other supported stream URL formats are kept as entered. */ }
  return normalized;
}

app.get('/api/cameras', requireCameraAccess, (req, res) => {
  const db = readData();
  if (!db.cameras || db.cameras.length === 0) {
    db.cameras = [
      {
        id: 'cam-101',
        title: 'كاميرا المدخل الرئيسي (Hikvision Main Entrance)',
        location: 'المدخل الرئيسي - البوابة',
        type: 'hikvision_isapi',
        streamUrl: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=800&auto=format&fit=crop&q=80',
        username: 'admin',
        enabled: true,
        channel: 1,
        status: 'online',
        fps: 30
      },
      {
        id: 'cam-102',
        title: 'كاميرا الجراج والمصعد (Garage & Elevator)',
        location: 'الجراج والدور الأرضي',
        type: 'hikvision_isapi',
        streamUrl: 'https://images.unsplash.com/photo-1541888946425-d0fbb186a5b7?w=800&auto=format&fit=crop&q=80',
        username: 'admin',
        enabled: true,
        channel: 2,
        status: 'online',
        fps: 25
      },
      {
        id: 'cam-103',
        title: 'كاميرا السطح والخزانات (Roof & Water Tanks)',
        location: 'السطح وخزانات المياه',
        type: 'hikvision_isapi',
        streamUrl: 'https://images.unsplash.com/photo-1508873696983-2df5057d0256?w=800&auto=format&fit=crop&q=80',
        username: 'admin',
        enabled: true,
        channel: 3,
        status: 'online',
        fps: 30
      }
    ];
    writeData(db);
  }
  res.json(db.cameras.map(publicCamera));
});

app.post('/api/cameras', requireCameraAccess, (req, res) => {
  const db = readData();
  const { title, location, type, streamUrl, username, password, enabled, channel } = req.body;
  if (!title || !streamUrl) {
    return res.status(400).json({ error: 'مطلوب اسم الكاميرا ورابط البث' });
  }

  const newCam = normalizeCameraCredentials({
    id: `cam-${Date.now()}`,
    title,
    location: location || 'داخل العمارة',
    type: type || 'hikvision_isapi',
    streamUrl,
    username: username || '',
    password: password || '',
    enabled: enabled !== undefined ? Boolean(enabled) : true,
    channel: Number(channel) || (db.cameras ? db.cameras.length + 1 : 1),
    status: 'online',
    fps: 30
  });
  newCam.username = newCam.username || 'admin';

  if (!db.cameras) db.cameras = [];
  db.cameras.push(newCam);
  writeData(db);
  res.status(201).json(publicCamera(newCam));
});

app.put('/api/cameras/:id', requireCameraAccess, (req, res) => {
  const db = readData();
  const id = req.params.id;
  const index = (db.cameras || []).findIndex(c => c.id === id);
  if (index === -1) return res.status(404).json({ error: 'الكاميرا غير موجودة' });

  const update = { ...req.body };
  if (!update.password) delete update.password;
  db.cameras[index] = normalizeCameraCredentials({
    ...db.cameras[index],
    ...update
  });
  writeData(db);
  res.json(publicCamera(db.cameras[index]));
});

app.delete('/api/cameras/:id', requireCameraAccess, (req, res) => {
  const db = readData();
  const id = req.params.id;
  db.cameras = (db.cameras || []).filter(c => c.id !== id);
  writeData(db);
  res.json({ success: true });
});

// Vercel imports this file as a serverless function; local development starts
// the same Express app as a long-running server.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
