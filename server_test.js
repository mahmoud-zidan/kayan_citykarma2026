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
app.use('/js/rtsp-relay', express.static(path.join(__dirname, 'node_modules/rtsp-relay/browser')));

// WebSocket RTSP Stream Proxy Route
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
                treasuryInitial: 0,
                boardTitle: 'اتحاد الملاك',
                treasurerName: 'عقيد محمد توفيق',
                maintenanceStartMonth: '2026-08'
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
                treasuryInitial: 0,
                boardTitle: 'اتحاد الملاك',
                treasurerName: 'عقيد محمد توفيق',
                maintenanceStartMonth: '2026-08'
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

// Helper: Ensure collections exist for a given month/year strictly from maintenanceStartMonth onwards
function ensureMonthCollections(db, monthYear) {
    const startMonth = db.buildingInfo?.maintenanceStartMonth || '2026-08';
    if (monthYear < startMonth) return;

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
                amount: apt.monthlyFee || 100,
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
    const sorted = [...db.apartments].sort((a, b) => Number(a.unitNumber) - Number(b.unitNumber));
    res.json(sorted);
});

app.post('/api/apartments', (req, res) => {
    const db = readData();
    const { unitNumber, floor, ownerName, phone, tenantName, tenantPhone, monthlyFee, notes } = req.body;

    if (!unitNumber || !ownerName) {
        return res.status(400).json({ error: 'يرجى تزويد رقم الشقة واسم المالك' });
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
        monthlyFee: Number(monthlyFee) || 100,
        notes: notes || ''
    };

    db.apartments.push(newApt);
    db.buildingInfo.totalUnits = db.apartments.length;
    writeData(db);

    res.status(201).json(newApt);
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

    const targetApt = db.apartments.find(a => String(a.id) === String(targetId) || String(a.unitNumber) === String(targetId));

    if (targetApt) {
        const aptId = String(targetApt.id || '');
        const unitNum = String(targetApt.unitNumber || '');
        db.apartments = db.apartments.filter(a => String(a.id) !== aptId && String(a.unitNumber) !== unitNum);
        if (db.collections) {
            db.collections = db.collections.filter(c => String(c.apartmentId) !== aptId && String(c.unitNumber) !== unitNum);
        }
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

// 4. Building Expenses API
app.get('/api/expenses', (req, res) => {
    const db = readData();
    res.json(db.expenses || []);
});

app.post('/api/expenses', upload.single('receiptImage'), (req, res) => {
    const db = readData();
    const { title, category, cost, date, contractor, status, notes } = req.body;

    if (!title || !cost) {
        return res.status(400).json({ error: 'يرجى إدخال بيان المصروف والتكلفة' });
    }

    let finalReceiptUrl = '';
    if (req.file) {
        finalReceiptUrl = `/uploads/${req.file.filename}`;
    }

    const newExpense = {
        id: `exp-${Date.now()}`,
        title,
        category: category || 'صيانة عامة',
        cost: Number(cost),
        date: date || new Date().toISOString().slice(0, 10),
        contractor: contractor || '',
        receiptUrl: finalReceiptUrl,
        status: status || 'تم التنفيذ',
        notes: notes || ''
    };

    db.expenses.push(newExpense);
    writeData(db);
    res.status(201).json(newExpense);
});

// Unit Financial Statement Endpoint (Filtered strictly from maintenanceStartMonth)
app.get('/api/reports/unit-statement', (req, res) => {
    const unitNumber = req.query.unitNumber || '1';
    const db = readData();

    let apt = db.apartments.find(a => String(a.unitNumber) === String(unitNumber));
    if (!apt) {
        apt = { id: `apt-${unitNumber}`, unitNumber: String(unitNumber), floor: 1, ownerName: `ساكن شقة (${unitNumber})`, monthlyFee: 100 };
    }

    const startMonth = db.buildingInfo?.maintenanceStartMonth || '2026-08';
    const startDate = new Date(startMonth + '-01');
    const now = new Date();

    let curr = new Date(startDate);
    while (curr <= now) {
        const m = curr.toISOString().slice(0, 7);
        ensureMonthCollections(db, m);
        curr.setMonth(curr.getMonth() + 1);
    }

    const unitCollections = (db.collections || [])
        .filter(c => String(c.unitNumber) === String(unitNumber) && c.monthYear >= startMonth)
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
            monthlyFee: apt.monthlyFee || 100,
            generatedAt: new Date().toLocaleDateString('ar-EG')
        }
    });
});

// 5. Building Info API Endpoints
app.get('/api/building-info', (req, res) => {
    const db = readData();
    res.json(db.buildingInfo);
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

app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body;
    const db = readData();

    const user = (db.users || []).find(u => u.username.toLowerCase() === String(username).toLowerCase() && u.password === password);
    if (!user) {
        return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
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

// Start Server
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});