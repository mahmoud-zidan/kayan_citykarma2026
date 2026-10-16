const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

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
const DB_FILE = path.join(__dirname, 'data', 'database.json');
const UPLOADS_DIR = path.join(__dirname, 'public', 'uploads');

// Ensure directories exist
if (!fs.existsSync(path.join(__dirname, 'data'))) {
  fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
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
  next();
});
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
// Serve rtsp-relay browser client script
app.use('/js/rtsp-relay', express.static(path.join(__dirname, 'node_modules/rtsp-relay/browser')));

// WebSocket RTSP Stream Proxy Route for Hikvision Cameras
if (app.ws && rtspProxy) {
  app.ws('/api/cameras/live', (ws, req) => {
    const streamUrl = req.query.url;
    if (!streamUrl) {
      ws.close();
      return;
    }
    return rtspProxy({
      url: streamUrl,
      verbose: true,
      transport: 'tcp',
      additionalFlags: ['-q', '1']
    })(ws);
  });
}

// File upload setup
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    cb(null, 'receipt-' + uniqueSuffix + ext);
  }
});
const upload = multer({ storage });

// Helper to read DB
function readData() {
  try {
    const data = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(data);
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
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error writing database file:', err);
    return false;
  }
}
// Ensure cameras array exists in database

// Helper: Ensure collections exist for a given month/year
function ensureMonthCollections(db, monthYear) {
  if (!db.deletedCollectionIds) db.deletedCollectionIds = [];
  const deletedSet = new Set(db.deletedCollectionIds);

  const existingForMonth = db.collections.filter(c => c.monthYear === monthYear);
  const existingAptIds = new Set(existingForMonth.map(c => c.apartmentId));

  let addedCount = 0;
  db.apartments.forEach(apt => {
    const colId = `col-${monthYear}-${apt.unitNumber}`;
    if (!existingAptIds.has(apt.id) && !deletedSet.has(colId)) {
      db.collections.push({
        id: colId,
        apartmentId: apt.id,
        unitNumber: apt.unitNumber,
        ownerName: apt.ownerName,
        monthYear: monthYear,
        amount: apt.monthlyFee || 500,
        status: 'معلق',
        paymentDate: '',
        paymentMethod: '',
        receiptNumber: '',
        notes: ''
      });
      addedCount++;
    }
  });

  if (addedCount > 0) {
    writeData(db);
  }
}

// --- REST API ENDPOINTS ---

// 1. Dashboard Stats
app.get('/api/dashboard/stats', (req, res) => {
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const db = readData();

  let monthCollections = [];
  let monthExpenses = [];

  if (month === 'all') {
    monthCollections = db.collections;
    monthExpenses = db.expenses;
  } else {
    ensureMonthCollections(db, month);
    monthCollections = db.collections.filter(c => c.monthYear === month);
    monthExpenses = db.expenses.filter(e => e.date && e.date.startsWith(month));
  }

  const totalCollectedCurrentMonth = monthCollections
    .filter(c => c.status === 'تم الدفع')
    .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

  const totalExpensesCurrentMonth = monthExpenses
    .reduce((sum, e) => sum + (Number(e.cost) || 0), 0);

  // All-time calculation for Treasury Balance
  const totalAllTimeCollections = db.collections
    .filter(c => c.status === 'تم الدفع')
    .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

  const totalAllTimeExpenses = db.expenses
    .reduce((sum, e) => sum + (Number(e.cost) || 0), 0);

  const initialTreasury = Number(db.buildingInfo.treasuryInitial) || 0;
  const treasuryBalance = initialTreasury + totalAllTimeCollections - totalAllTimeExpenses;

  const paidCount = monthCollections.filter(c => c.status === 'تم الدفع').length;
  const unpaidCount = monthCollections.filter(c => c.status === 'معلق').length;
  const totalUnits = db.apartments.length;

  res.json({
    month,
    buildingInfo: db.buildingInfo,
    stats: {
      totalCollectedCurrentMonth,
      totalExpensesCurrentMonth,
      treasuryBalance,
      paidCount,
      unpaidCount,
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
    monthlyFee: Number(monthlyFee) || 500,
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
      monthlyFee: Number(item?.monthlyFee) || 500,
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

  const db = readData();
  let filtered = [];

  if (month === 'all') {
    filtered = [...db.collections];
  } else {
    ensureMonthCollections(db, month);
    filtered = db.collections.filter(c => c.monthYear === month);
  }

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
    collectionItem = db.collections.find(c => c.monthYear === monthYear && c.unitNumber === String(unitNumber));
  }

  if (!collectionItem) {
    return res.status(404).json({ error: 'سجل التحصيل غير موجود' });
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const monthClean = (collectionItem.monthYear || '2026-10').replace('-', '');

  collectionItem.status = 'تم الدفع';
  collectionItem.paymentDate = dateStr;
  collectionItem.paymentMethod = paymentMethod || 'كاش';
  collectionItem.receiptNumber = collectionItem.receiptNumber || `REC-${monthClean}-${collectionItem.unitNumber}`;
  collectionItem.notes = notes !== undefined ? notes : collectionItem.notes;
  if (amount) collectionItem.amount = Number(amount);

  writeData(db);
  res.json({ success: true, collection: collectionItem });
});

app.post('/api/collections/unpay', (req, res) => {
  const { id } = req.body;
  const db = readData();

  const item = db.collections.find(c => c.id === id);
  if (!item) return res.status(404).json({ error: 'السجل غير موجود' });

  item.status = 'معلق';
  item.paymentDate = '';
  item.paymentMethod = '';

  writeData(db);
  res.json({ success: true, collection: item });
});

app.delete('/api/collections/:id', (req, res) => {
  const db = readData();
  const targetId = req.params.id;
  if (!db.deletedCollectionIds) db.deletedCollectionIds = [];

  const initialLen = db.collections ? db.collections.length : 0;

  if (db.collections) {
    db.collections = db.collections.filter(c => c.id !== targetId);
    if (!db.deletedCollectionIds.includes(targetId)) {
      db.deletedCollectionIds.push(targetId);
    }
    if (db.paymentSubmissions) {
      db.paymentSubmissions = db.paymentSubmissions.filter(s => {
        const matchesCollectionId = s.collectionId && s.collectionId === targetId;
        return !matchesCollectionId;
      });
    }
    writeData(db);
  }
  const remaining = db.collections ? db.collections.length : 0;
  res.json({ success: true, deleted: remaining < initialLen, remaining });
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
  db.collections = (db.collections || []).filter(c => c.monthYear !== currentMonth);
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

  let list = [...db.expenses];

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

app.post('/api/expenses', upload.single('receiptImage'), (req, res) => {
  const db = readData();
  const { title, category, cost, date, contractor, status, notes, receiptUrl, collectFromOwners, levyAmountPerUnit, levyTarget, selectedUnits } = req.body;

  if (!title || !cost) {
    return res.status(400).json({ error: 'يرجى إدخال بيان المصروف والتكلفة' });
  }

  let finalReceiptUrl = receiptUrl || '';
  if (req.file) {
    finalReceiptUrl = `/uploads/${req.file.filename}`;
  }

  const numericCost = Number(cost);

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
    isLevy: collectFromOwners === 'true' || collectFromOwners === true
  };

  db.expenses.push(newExpense);

  if (collectFromOwners === 'true' || collectFromOwners === true) {
    let targets = db.apartments;

    let unitList = [];
    if (selectedUnits) {
      if (Array.isArray(selectedUnits)) {
        unitList = selectedUnits;
      } else if (typeof selectedUnits === 'string') {
        unitList = selectedUnits.split(',').map(s => s.trim()).filter(Boolean);
      }
    }

    if (unitList.length > 0 && !unitList.includes('all')) {
      targets = db.apartments.filter(a => unitList.includes(a.unitNumber));
    } else if (levyTarget && levyTarget !== 'all') {
      targets = db.apartments.filter(a => a.unitNumber === String(levyTarget));
    }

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
        expenseId: newExpense.id,
        createdAt: dateStr
      });
    });
  }

  writeData(db);
  res.status(201).json(newExpense);
});

app.put('/api/expenses/:id', upload.single('receiptImage'), (req, res) => {
  const db = readData();
  const index = db.expenses.findIndex(e => e.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'سجل المصروف غير موجود' });

  const { title, category, cost, date, contractor, status, notes } = req.body;
  let finalReceiptUrl = db.expenses[index].receiptUrl;
  if (req.file) {
    finalReceiptUrl = `/uploads/${req.file.filename}`;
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
});

app.delete('/api/expenses/:id', (req, res) => {
  const db = readData();
  db.expenses = db.expenses.filter(e => e.id !== req.params.id);
  writeData(db);
  res.json({ success: true });
});

// 5. Single Receipt API Details
app.get('/api/receipt/:collectionId', (req, res) => {
  const db = readData();
  const col = db.collections.find(c => c.id === req.params.collectionId);
  if (!col) return res.status(404).json({ error: 'إيصال غير موجود' });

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

  let monthCollections = [];
  if (month === 'all') {
    monthCollections = [...db.collections];
  } else {
    ensureMonthCollections(db, month);
    monthCollections = db.collections.filter(c => c.monthYear === month);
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
    apt = { id: `apt-${unitNumber}`, unitNumber: String(unitNumber), floor: 1, ownerName: `ساكن شقة (${unitNumber})`, monthlyFee: 500 };
  }

  const now = new Date();
  for (let i = -5; i <= 0; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const m = d.toISOString().slice(0, 7);
    ensureMonthCollections(db, m);
  }

  const unitCollections = (db.collections || [])
    .filter(c => String(c.unitNumber) === String(unitNumber))
    .sort((a, b) => b.monthYear.localeCompare(a.monthYear));

  const unitSubmissions = (db.paymentSubmissions || [])
    .filter(s => String(s.unitNumber) === String(unitNumber));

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
      monthlyFee: apt.monthlyFee || 500,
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

  res.json({ success: true, user: cleanUser });
});

// 9. RESIDENT PORTAL & REVIEW ENDPOINTS

// Submit Payment Proof (Resident)
app.post('/api/resident/submit-payment', upload.single('proofImage'), (req, res) => {
  const db = readData();
  let { unitNumber, monthYear, amount, paymentMethod, userId } = req.body;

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
      monthlyFee: Number(user?.monthlyFee) || 500,
      notes: user?.notes || ''
    };

    db.apartments.push(apt);
    if (db.buildingInfo && typeof db.buildingInfo.totalUnits === 'number') {
      db.buildingInfo.totalUnits = db.apartments.length;
    }
  }

  let proofImageUrl = '';
  if (req.file) {
    proofImageUrl = `/uploads/${req.file.filename}`;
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
    amount: Number(amount) || apt.monthlyFee || 500,
    paymentMethod: paymentMethod || 'تحويل بنكي',
    proofImageUrl,
    status: 'قيد المراجعة',
    rejectionReason: '',
    submittedAt: new Date().toLocaleString('ar-EG')
  };

  db.paymentSubmissions.push(newSub);

  let colItem = db.collections.find(c => c.unitNumber === String(unitNumber) && c.monthYear === monthYear);
  if (!colItem) {
    colItem = {
      id: `col-${monthYear}-${unitNumber}`,
      apartmentId: apt.id,
      unitNumber: String(unitNumber),
      ownerName: apt.ownerName,
      monthYear,
      amount: Number(amount) || apt.monthlyFee || 500,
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
});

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
      monthlyFee: 500,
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
    apt = { id: `apt-${unitNumber}`, unitNumber: String(unitNumber), floor: 1, ownerName: `ساكن شقة (${unitNumber})`, monthlyFee: 500 };
  }

  const now = new Date();
  for (let i = -5; i <= 0; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const m = d.toISOString().slice(0, 7);
    ensureMonthCollections(db, m);
  }

  const submissions = (db.paymentSubmissions || []).filter(s => s.unitNumber === String(unitNumber));
  const collections = (db.collections || []).filter(c => c.unitNumber === String(unitNumber));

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
  const submissions = (db.paymentSubmissions || []).sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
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

  submission.status = status;
  if (status === 'مرفوض') {
    submission.rejectionReason = rejectionReason || 'تم رفض الإيصال من قبل أمين الصندوق';
  }

  // If approved, sync collection state
  if (status === 'مقبول' || status === 'تم الاعتماد') {
    submission.status = 'مقبول';
    let collectionItem = db.collections.find(c =>
      c.unitNumber === String(submission.unitNumber) && c.monthYear === submission.monthYear
    );

    if (!collectionItem) {
      collectionItem = {
        id: `col-${submission.monthYear}-${submission.unitNumber}`,
        apartmentId: submission.apartmentId,
        unitNumber: submission.unitNumber,
        ownerName: submission.ownerName,
        monthYear: submission.monthYear,
        amount: submission.amount,
        status: 'معلق',
        paymentDate: '',
        paymentMethod: '',
        receiptNumber: '',
        notes: ''
      };
      db.collections.push(collectionItem);
    }

    const dateStr = new Date().toISOString().slice(0, 10);
    const monthClean = (submission.monthYear || '').replace('-', '');

    collectionItem.status = 'تم الدفع';
    collectionItem.paymentDate = dateStr;
    collectionItem.paymentMethod = submission.paymentMethod || 'تحويل بنكي';
    collectionItem.receiptNumber = `REC-${monthClean}-${submission.unitNumber}`;
    collectionItem.notes = `تم السداد أونلاين واعتماد الإيصال (${submission.id})`;
  }

  writeData(db);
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
        monthlyFee: 500,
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
app.get('/api/cameras', (req, res) => {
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
  res.json(db.cameras);
});

app.post('/api/cameras', (req, res) => {
  const db = readData();
  const { title, location, type, streamUrl, username, password, enabled, channel } = req.body;
  if (!title || !streamUrl) {
    return res.status(400).json({ error: 'مطلوب اسم الكاميرا ورابط البث' });
  }

  const newCam = {
    id: `cam-${Date.now()}`,
    title,
    location: location || 'داخل العمارة',
    type: type || 'hikvision_isapi',
    streamUrl,
    username: username || 'admin',
    password: password || '',
    enabled: enabled !== undefined ? Boolean(enabled) : true,
    channel: Number(channel) || (db.cameras ? db.cameras.length + 1 : 1),
    status: 'online',
    fps: 30
  };

  if (!db.cameras) db.cameras = [];
  db.cameras.push(newCam);
  writeData(db);
  res.status(201).json(newCam);
});

app.put('/api/cameras/:id', (req, res) => {
  const db = readData();
  const id = req.params.id;
  const index = (db.cameras || []).findIndex(c => c.id === id);
  if (index === -1) return res.status(404).json({ error: 'الكاميرا غير موجودة' });

  db.cameras[index] = {
    ...db.cameras[index],
    ...req.body
  };
  writeData(db);
  res.json(db.cameras[index]);
});

app.delete('/api/cameras/:id', (req, res) => {
  const db = readData();
  const id = req.params.id;
  db.cameras = (db.cameras || []).filter(c => c.id !== id);
  writeData(db);
  res.json({ success: true });
});

// Start Server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});