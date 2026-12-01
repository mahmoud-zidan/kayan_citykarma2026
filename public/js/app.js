/**
 * Main Application Logic for Building Maintenance & Expenses System
 */

const AppState = {
  selectedMonth: new Date().toISOString().slice(0, 7), // Default 'YYYY-MM'
  currentTab: 'dashboard',
  currentUser: null, // Logged in user object
  apartments: [],
  collections: [],
  expenses: [],
  levyPlans: [],
  users: [],
  cameras: [],
  cameraGridMode: '2x2',
  stats: {},
  filterStatus: 'الكل',
  collectionType: 'monthly',
  searchQuery: '',
  expenseCategoryFilter: 'الكل',
  expenseStatusFilter: 'الكل'
};

const DEFAULT_MONTHLY_FEE = 100;

// --- DOM ELEMENTS ---
const elements = {
  monthSelector: document.getElementById('monthSelector'),
  tabButtons: document.querySelectorAll('.tab-btn'),
  tabContents: document.querySelectorAll('.tab-content'),
  mobileMenuBtn: document.getElementById('mobileMenuBtn'),
  mobileSidebarOverlay: document.getElementById('mobileSidebarOverlay'),
  sidebar: document.getElementById('sidebar'),
  apartmentBulkExportBtn: document.getElementById('apartmentBulkExportBtn'),
  apartmentBulkImportBtn: document.getElementById('apartmentBulkImportBtn'),
  apartmentImportInput: document.getElementById('apartmentImportInput'),
  loginModal: document.getElementById('loginModal'),
  loginForm: document.getElementById('loginForm'),
  userModal: document.getElementById('userModal'),
  userForm: document.getElementById('userForm'),
  usersTableBody: document.getElementById('usersTableBody'),

  // Dashboard KPI cards
  kpiTotalCollected: document.getElementById('kpiTotalCollected'),
  kpiTotalExpenses: document.getElementById('kpiTotalExpenses'),
  kpiTreasuryBalance: document.getElementById('kpiTreasuryBalance'),
  kpiUnpaidCount: document.getElementById('kpiUnpaidCount'),
  kpiPaidCount: document.getElementById('kpiPaidCount'),
  kpiCollectionProgress: document.getElementById('kpiCollectionProgress'),

  // Tables
  collectionsTableBody: document.getElementById('collectionsTableBody'),
  expensesTableBody: document.getElementById('expensesTableBody'),
  apartmentsTableBody: document.getElementById('apartmentsTableBody'),

  // Filters
  collectionStatusFilter: document.getElementById('collectionStatusFilter'),
  collectionTypeFilter: document.getElementById('collectionTypeFilter'),
  collectionSearchInput: document.getElementById('collectionSearchInput'),
  expenseCategoryFilter: document.getElementById('expenseCategoryFilter'),
  expenseStatusFilter: document.getElementById('expenseStatusFilter'),
  expenseSearchInput: document.getElementById('expenseSearchInput'),

  // Modals
  payModal: document.getElementById('payModal'),
  payForm: document.getElementById('payForm'),
  expenseModal: document.getElementById('expenseModal'),
  expenseForm: document.getElementById('expenseForm'),
  apartmentModal: document.getElementById('apartmentModal'),
  apartmentForm: document.getElementById('apartmentForm'),
  receiptModal: document.getElementById('receiptModal'),
  receiptContainer: document.getElementById('receiptContainer'),

  // Quick Filters
  filterUnpaidQuickBtn: document.getElementById('filterUnpaidQuickBtn')
};

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  initMonthSelector();
  checkSession();
});

// Setup All UI Event Handlers
function fillExistingApartmentData(unitNumber, mapping) {
  const value = String(unitNumber || '').trim();
  if (!value) return;

  const apt = AppState.apartments.find(item => String(item.unitNumber) === value);
  if (!apt) return;

  if (mapping.floor) mapping.floor.value = apt.floor || 1;
  if (mapping.owner) mapping.owner.value = apt.ownerName || '';
  if (mapping.phone) mapping.phone.value = apt.phone || '';
  if (mapping.tenantName) mapping.tenantName.value = apt.tenantName || '';
  if (mapping.tenantPhone) mapping.tenantPhone.value = apt.tenantPhone || '';
  if (mapping.monthlyFee) mapping.monthlyFee.value = apt.monthlyFee || DEFAULT_MONTHLY_FEE;
  if (mapping.notes) mapping.notes.value = apt.notes || '';
}

function bindUnitAutoFill(unitInputId, mapping) {
  const unitInput = document.getElementById(unitInputId);
  if (!unitInput) return;

  const update = () => fillExistingApartmentData(unitInput.value, mapping);
  unitInput.addEventListener('input', update);
  unitInput.addEventListener('change', update);
}

// ============================================================
// APARTMENT AUTOCOMPLETE HELPERS
// ============================================================

/**
 * Build a filtered list of apartments matching a query string
 * (matches unit number OR owner name, case-insensitive)
 */
function searchApartments(query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return AppState.apartments || [];
  return (AppState.apartments || []).filter(apt =>
    String(apt.unitNumber || '').includes(q) ||
    (apt.ownerName || '').toLowerCase().includes(q) ||
    (apt.tenantName || '').toLowerCase().includes(q)
  );
}

// ---- payModal autocomplete ----
function handlePayAptSearch(query) {
  const dropdown = document.getElementById('payAptDropdown');
  if (!dropdown) return;
  const results = searchApartments(query);
  if (!results.length || !query.trim()) {
    dropdown.classList.add('hidden');
    dropdown.innerHTML = '';
    return;
  }
  dropdown.innerHTML = results.slice(0, 8).map(apt => {
    const col = (AppState.collections || []).find(c =>
      (c.apartmentId === apt.id || String(c.unitNumber) === String(apt.unitNumber)) &&
      c.monthYear === AppState.selectedMonth
    );
    const statusBadge = col
      ? `<span class="text-[10px] px-1.5 py-0.5 rounded-full font-bold ${col.status === 'مدفوع' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-600'}">${col.status}</span>`
      : '<span class="text-[10px] text-slate-400">لا توجد دفعة</span>';
    return `<li
      class="px-3 py-2.5 hover:bg-emerald-50 cursor-pointer flex items-center justify-between gap-2 border-b border-slate-100 last:border-0 transition"
      onmousedown="selectPayApt('${apt.id}')"
    >
      <span>
        <span class="font-bold text-slate-800">شقة ${apt.unitNumber}</span>
        <span class="text-slate-500 text-xs mx-1">—</span>
        <span class="text-slate-700 text-xs">${apt.ownerName || ''}</span>
      </span>
      ${statusBadge}
    </li>`;
  }).join('');
  dropdown.classList.remove('hidden');
}

function selectPayApt(aptId) {
  const apt = (AppState.apartments || []).find(a => a.id === aptId);
  if (!apt) return;

  // Find existing collection for this month
  const col = (AppState.collections || []).find(c =>
    (c.apartmentId === apt.id || String(c.unitNumber) === String(apt.unitNumber)) &&
    c.monthYear === AppState.selectedMonth
  );

  // Update hidden collection ID
  const payId = document.getElementById('payCollectionId');
  if (payId) payId.value = col ? col.id : '';

  // Update displayed info
  const ownerText = document.getElementById('payUnitOwnerText');
  const feeText = document.getElementById('payAptFeeText');
  const badge = document.getElementById('payAptSelectedBadge');
  if (ownerText) ownerText.textContent = `شقة (${apt.unitNumber}) — ${apt.ownerName || ''}`;
  if (feeText) feeText.textContent = col
    ? `الشهر: ${col.monthYear} · المبلغ: ${col.amount || apt.monthlyFee || 0} ج.م · الحالة: ${col.status}`
    : `الرسوم الشهرية: ${apt.monthlyFee || 0} ج.م`;
  if (badge) badge.classList.remove('hidden');

  // Auto-fill amount
  const amountInput = document.getElementById('payAmountInput');
  if (amountInput) amountInput.value = col ? (col.amount || apt.monthlyFee || 0) : (apt.monthlyFee || 0);

  // Update search input text and close dropdown
  const searchInput = document.getElementById('payAptSearchInput');
  if (searchInput) searchInput.value = `شقة ${apt.unitNumber} — ${apt.ownerName || ''}`;
  const dropdown = document.getElementById('payAptDropdown');
  if (dropdown) dropdown.classList.add('hidden');
}

// ---- expense levy autocomplete ----
function handleLevyAptSearch(query) {
  const dropdown = document.getElementById('levyAptDropdown');
  if (!dropdown) return;
  const results = searchApartments(query);
  if (!results.length || !query.trim()) {
    dropdown.classList.add('hidden');
    dropdown.innerHTML = '';
    return;
  }
  dropdown.innerHTML = results.slice(0, 8).map(apt => `
    <li
      class="px-3 py-2 hover:bg-emerald-50 cursor-pointer flex items-center justify-between gap-2 border-b border-slate-100 last:border-0 transition"
      onmousedown="selectLevyApt('${apt.id}')"
    >
      <span class="font-bold text-slate-800">شقة ${apt.unitNumber}</span>
      <span class="text-slate-600 truncate">${apt.ownerName || ''}</span>
    </li>
  `).join('');
  dropdown.classList.remove('hidden');
}

function selectLevyApt(aptId) {
  const apt = (AppState.apartments || []).find(a => a.id === aptId);
  if (!apt) return;

  // Find the matching checkbox in the grid and check it
  const checkbox = document.querySelector(`#unitCheckboxesGrid input[value="${apt.unitNumber}"]`);
  if (checkbox) {
    checkbox.checked = true;
    // Scroll the checkbox card into view smoothly
    checkbox.closest('label')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // Visual highlight flash
    const card = checkbox.closest('label');
    if (card) {
      card.classList.add('ring-2', 'ring-emerald-500', 'bg-emerald-50');
      setTimeout(() => card.classList.remove('ring-2', 'ring-emerald-500', 'bg-emerald-50'), 1500);
    }
    recalculateLevyBreakdown();
  }

  // Clear search and close dropdown
  const input = document.getElementById('levyAptSearchInput');
  if (input) input.value = '';
  const dropdown = document.getElementById('levyAptDropdown');
  if (dropdown) dropdown.classList.add('hidden');
}

function toggleLevyFields(enabled) {
  document.getElementById('levyOptionsContainer')?.classList.toggle('hidden', !enabled);
  if (enabled) {
    renderLevyUnitCheckboxes();
    recalculateLevyBreakdown();
  }
}

function renderLevyUnitCheckboxes() {
  const grid = document.getElementById('unitCheckboxesGrid');
  if (!grid) return;
  const selected = new Set(Array.from(grid.querySelectorAll('input[type="checkbox"]:checked')).map(input => input.value));
  const hadItems = grid.querySelectorAll('input[type="checkbox"]').length > 0;
  grid.innerHTML = (AppState.apartments || []).map(apt => {
    const unit = String(apt.unitNumber);
    const checked = hadItems ? selected.has(unit) : true;
    const occupant = apt.tenantName ? `مستأجر: ${apt.tenantName}` : (apt.ownerName || '');
    return `<label class="flex items-center gap-2 p-2 rounded-lg border border-slate-200 cursor-pointer hover:border-emerald-300">
      <input type="checkbox" name="selectedUnits" value="${Formatter.escapeHtml(unit)}" ${checked ? 'checked' : ''} onchange="recalculateLevyBreakdown()" class="w-3.5 h-3.5 rounded text-emerald-600">
      <span class="min-w-0"><span class="font-bold">شقة ${Formatter.escapeHtml(unit)}</span><span class="block text-[10px] text-slate-500 truncate">${Formatter.escapeHtml(occupant)}</span></span>
    </label>`;
  }).join('');
  recalculateLevyBreakdown();
}

function selectPresetUnits(preset) {
  const boxes = Array.from(document.querySelectorAll('#unitCheckboxesGrid input[type="checkbox"]'));
  boxes.forEach(box => {
    const apt = (AppState.apartments || []).find(item => String(item.unitNumber) === box.value);
    box.checked = preset === 'all' || (preset === 'occupied' && Boolean(apt?.tenantName));
  });
  recalculateLevyBreakdown();
}

function recalculateLevyBreakdown() {
  const selected = Array.from(document.querySelectorAll('#unitCheckboxesGrid input[type="checkbox"]:checked'));
  const amountInput = document.getElementById('levyAmountInput');
  const amount = Number(amountInput?.value) || 0;
  const count = document.getElementById('selectedUnitsCountBadge');
  const breakdown = document.getElementById('levyCalcBreakdownBadge');
  if (count) count.textContent = `${selected.length} شقة محددة`;
  if (breakdown) breakdown.textContent = `الحصة: ${amount || 0} ج.م / شقة${amount ? ` · الإجمالي: ${amount * selected.length} ج.م` : ''}`;
}

// Close dropdowns on outside click
document.addEventListener('click', (e) => {
  if (!e.target.closest('#payAptSearchWrapper')) {
    const d = document.getElementById('payAptDropdown');
    if (d) d.classList.add('hidden');
  }
  if (!e.target.closest('#levyAptSearchWrapper')) {
    const d = document.getElementById('levyAptDropdown');
    if (d) d.classList.add('hidden');
  }
  if (!e.target.closest('#aptUnitSearchWrapper')) {
    const d = document.getElementById('aptUnitDropdown');
    if (d) d.classList.add('hidden');
  }
});

// ---- apartment modal unit autocomplete ----
function handleAptUnitSearch(query) {
  const dropdown = document.getElementById('aptUnitDropdown');
  if (!dropdown) return;

  const q = (query || '').trim().toLowerCase();
  const results = q
    ? (AppState.apartments || []).filter(apt =>
      String(apt.unitNumber || '').includes(q) ||
      (apt.ownerName || '').toLowerCase().includes(q)
    )
    : (AppState.apartments || []);

  if (!results.length) {
    dropdown.classList.add('hidden');
    dropdown.innerHTML = '';
    return;
  }

  dropdown.innerHTML = results.slice(0, 10).map(apt => `
    <li
      class="px-3 py-2.5 hover:bg-emerald-50 cursor-pointer flex items-center justify-between gap-2 border-b border-slate-100 last:border-0 transition"
      onmousedown="selectAptUnit('${apt.id}')"
    >
      <span>
        <span class="font-black text-slate-800">شقة ${apt.unitNumber}</span>
        <span class="text-slate-400 text-xs mx-1">—</span>
        <span class="text-slate-600 text-xs">${apt.ownerName || 'بدون مالك'}</span>
      </span>
      <span class="text-[10px] text-slate-400">دور ${apt.floor || 1}</span>
    </li>
  `).join('');
  dropdown.classList.remove('hidden');
}

function selectAptUnit(aptId) {
  const apt = (AppState.apartments || []).find(a => a.id === aptId);
  if (!apt) return;

  // Fill hidden ID (edit mode)
  const idInput = document.getElementById('aptIdInput');
  if (idInput) idInput.value = apt.id;

  // Fill all form fields
  const unitInput = document.getElementById('aptUnitInput');
  const floorInput = document.getElementById('aptFloorInput');
  const ownerInput = document.getElementById('aptOwnerInput');
  const phoneInput = document.getElementById('aptPhoneInput');
  const tenantName = document.getElementById('aptTenantNameInput');
  const tenantPhone = document.getElementById('aptTenantPhoneInput');
  const feeInput = document.getElementById('aptFeeInput');
  const notesInput = document.getElementById('aptNotesInput');

  if (unitInput) unitInput.value = apt.unitNumber || '';
  if (floorInput) floorInput.value = apt.floor || 1;
  if (ownerInput) ownerInput.value = apt.ownerName || '';
  if (phoneInput) phoneInput.value = apt.phone || '';
  if (tenantName) tenantName.value = apt.tenantName || '';
  if (tenantPhone) tenantPhone.value = apt.tenantPhone || '';
  if (feeInput) feeInput.value = apt.monthlyFee || DEFAULT_MONTHLY_FEE;
  if (notesInput) notesInput.value = apt.notes || '';

  // Close dropdown
  const dropdown = document.getElementById('aptUnitDropdown');
  if (dropdown) dropdown.classList.add('hidden');

  // Move focus to owner field for quick edit
  if (ownerInput) ownerInput.focus();
}

function setupEventListeners() {
  // Login Form Submit
  if (elements.loginForm) {
    elements.loginForm.addEventListener('submit', handleLoginSubmit);
  }

  bindUnitAutoFill('aptUnitInput', {
    floor: document.getElementById('aptFloorInput'),
    owner: document.getElementById('aptOwnerInput'),
    phone: document.getElementById('aptPhoneInput'),
    tenantName: document.getElementById('aptTenantNameInput'),
    tenantPhone: document.getElementById('aptTenantPhoneInput'),
    monthlyFee: document.getElementById('aptFeeInput'),
    notes: document.getElementById('aptNotesInput')
  });

  bindUnitAutoFill('signupUnitNumber', {
    floor: document.getElementById('signupFloor'),
    owner: document.getElementById('signupOwnerName'),
    phone: document.getElementById('signupPhone'),
    tenantName: document.getElementById('signupTenantName'),
    tenantPhone: document.getElementById('signupTenantPhone'),
    notes: document.getElementById('signupNotes')
  });

  // User Form Submit (Admin)
  if (elements.userForm) {
    elements.userForm.addEventListener('submit', handleUserSubmit);
  }

  // Navigation Tabs
  elements.tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.getAttribute('data-tab');
      switchTab(targetTab);
    });
  });

  // Mobile Menu Toggle
  if (elements.mobileMenuBtn) {
    elements.mobileMenuBtn.addEventListener('click', () => {
      toggleMobileSidebar();
    });
  }

  if (elements.mobileSidebarOverlay) {
    elements.mobileSidebarOverlay.addEventListener('click', () => {
      closeMobileSidebar();
    });
  }

  if (elements.apartmentImportInput) {
    elements.apartmentImportInput.addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) {
        await importApartmentSheet(file);
      }
    });
  }

  // Month Selector Change
  if (elements.monthSelector) {
    elements.monthSelector.addEventListener('change', async (e) => {
      AppState.selectedMonth = e.target.value;
      await refreshAllData();
      Toast.show(`تم تغيير الشهر إلى: ${Formatter.monthYearArabic(AppState.selectedMonth)}`, 'info');
    });
  }

  // Collection Search & Filter
  if (elements.collectionStatusFilter) {
    elements.collectionStatusFilter.addEventListener('change', (e) => {
      AppState.filterStatus = e.target.value;
      renderCollectionsTable();
    });
  }
  if (elements.collectionTypeFilter) {
    elements.collectionTypeFilter.addEventListener('change', async (e) => {
      AppState.collectionType = e.target.value;
      await refreshAllData();
    });
  }

  if (elements.collectionSearchInput) {
    elements.collectionSearchInput.addEventListener('input', (e) => {
      AppState.searchQuery = e.target.value;
      renderCollectionsTable();
    });
  }

  // Expense Search & Filter
  if (elements.expenseCategoryFilter) {
    elements.expenseCategoryFilter.addEventListener('change', (e) => {
      AppState.expenseCategoryFilter = e.target.value;
      renderExpensesTable();
    });
  }

  if (elements.expenseStatusFilter) {
    elements.expenseStatusFilter.addEventListener('change', (e) => {
      AppState.expenseStatusFilter = e.target.value;
      renderExpensesTable();
    });
  }

  if (elements.expenseSearchInput) {
    elements.expenseSearchInput.addEventListener('input', () => {
      renderExpensesTable();
    });
  }

  // Quick Filter Unpaid Units button on Dashboard
  if (elements.filterUnpaidQuickBtn) {
    elements.filterUnpaidQuickBtn.addEventListener('click', () => {
      switchTab('collections');
      if (elements.collectionStatusFilter) {
        elements.collectionStatusFilter.value = 'معلق';
        AppState.filterStatus = 'معلق';
        renderCollectionsTable();
      }
    });
  }

  // Resident Payment Form Submit
  const residentPaymentForm = document.getElementById('residentPaymentForm');
  if (residentPaymentForm) {
    residentPaymentForm.addEventListener('submit', handleResidentPaymentSubmit);
  }
  document.getElementById('resMonthSelect')?.addEventListener('change', () => {
    const amountInput = document.getElementById('resAmountInput');
    if (amountInput) amountInput.value = '';
    updateResidentPaymentTargets();
  });
  document.getElementById('resAmountInput')?.addEventListener('input', updateResidentPaymentAmount);

  // Reject Form Submit
  const rejectForm = document.getElementById('rejectForm');
  if (rejectForm) {
    rejectForm.addEventListener('submit', handleRejectFormSubmit);
  }

  // Building Settings Form Submit
  const buildingSettingsForm = document.getElementById('buildingSettingsForm');
  if (buildingSettingsForm) {
    buildingSettingsForm.addEventListener('submit', handleBuildingSettingsSubmit);
  }

  // Payment Modal Submit
  if (elements.payForm) {
    elements.payForm.addEventListener('submit', handlePaymentSubmit);
  }

  // Expense Modal Submit
  if (elements.expenseForm) {
    elements.expenseForm.addEventListener('submit', handleExpenseSubmit);
  }

  // Apartment Modal Submit
  if (elements.apartmentForm) {
    elements.apartmentForm.addEventListener('submit', handleApartmentSubmit);
  }

  // Camera Modal Submit
  const cameraForm = document.getElementById('cameraForm');
  if (cameraForm) {
    cameraForm.addEventListener('submit', handleCameraSubmit);
  }

  // CSV Export Buttons
  const exportCollectionsBtn = document.getElementById('exportCollectionsBtn');
  if (exportCollectionsBtn) {
    exportCollectionsBtn.addEventListener('click', exportCollectionsCSV);
  }

  const signupForm = document.getElementById('signupForm');
  if (signupForm) {
    signupForm.addEventListener('submit', handleSignupSubmit);
  }
}

// --- AUTH & PRIVILEGE GUARD FUNCTIONS ---

async function checkSession() {
  try {
    const res = await fetch('/api/auth/session');
    if (res.ok) {
      const data = await res.json();
      AppState.currentUser = data.user;
      sessionStorage.setItem('bldg_user', JSON.stringify(data.user));
      applyUserPermissions();
      if (elements.loginModal) elements.loginModal.classList.add('hidden');
      await refreshAllData();
      return;
    }
  } catch (err) { }

  sessionStorage.removeItem('bldg_user');
  AppState.currentUser = null;
  if (elements.loginModal) elements.loginModal.classList.remove('hidden');
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;
  await performLogin(username, password);
}

async function quickLogin(username, password) {
  if (document.getElementById('loginUsername')) document.getElementById('loginUsername').value = username;
  if (document.getElementById('loginPassword')) document.getElementById('loginPassword').value = password;
  await performLogin(username, password);
}

async function performLogin(username, password) {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();

    if (res.ok && data.user) {
      AppState.currentUser = data.user;
      sessionStorage.setItem('bldg_user', JSON.stringify(data.user));
      if (elements.loginModal) elements.loginModal.classList.add('hidden');
      Toast.show(`مرحباً بك يا ${data.user.fullName}`, 'success');
      applyUserPermissions();
      await refreshAllData();
    } else {
      Toast.show(data.error || 'فشل في تسجيل الدخول', 'error');
    }
  } catch (err) {
    Toast.show('تعذر الاتصال بسيرفر التسجيل', 'error');
  }
}

async function logout() {
  try { await fetch('/api/auth/logout', { method: 'POST' }); } catch (err) { }
  sessionStorage.removeItem('bldg_user');
  AppState.currentUser = null;
  location.reload();
}

function openSignupModal() {
  const modal = document.getElementById('signupModal');
  if (modal) modal.classList.remove('hidden');
}

function closeSignupModal() {
  const modal = document.getElementById('signupModal');
  if (modal) modal.classList.add('hidden');
  const form = document.getElementById('signupForm');
  if (form) form.reset();
}

function applyUserPermissions() {
  if (!AppState.currentUser) return;

  const { fullName, role, permissions } = AppState.currentUser;

  const nameEl = document.getElementById('currentUserName');
  const roleEl = document.getElementById('currentUserRole');
  if (nameEl) nameEl.textContent = fullName;
  if (roleEl) roleEl.textContent = role === 'admin' ? '👑 مدير النظام' : (role === 'resident' ? '🏠 مالك شقة' : 'مستخدم مصرح');

  const clearBtn = document.getElementById('clearDataHeaderBtn');
  const addExpBtn = document.getElementById('addExpenseHeaderBtn');
  const exportBtn = document.getElementById('exportCsvHeaderBtn');
  const apartmentBulkExportBtn = document.getElementById('apartmentBulkExportBtn');
  const apartmentBulkImportBtn = document.getElementById('apartmentBulkImportBtn');

  const isAdmin = role === 'admin';
  const canAddExpense = (isAdmin || (permissions || []).includes('expenses')) && role !== 'resident';
  const canManageApartments = isAdmin || (permissions || []).includes('apartments');

  if (clearBtn) clearBtn.classList.toggle('hidden', !isAdmin);
  if (exportBtn) exportBtn.classList.toggle('hidden', !isAdmin);
  if (apartmentBulkExportBtn) apartmentBulkExportBtn.classList.toggle('hidden', !canManageApartments);
  if (apartmentBulkImportBtn) apartmentBulkImportBtn.classList.toggle('hidden', !canManageApartments);

  if (addExpBtn) {
    if (!canAddExpense) {
      addExpBtn.classList.add('hidden');
      addExpBtn.style.setProperty('display', 'none', 'important');
    } else {
      addExpBtn.classList.remove('hidden');
      addExpBtn.style.removeProperty('display');
    }
  }

  elements.tabButtons.forEach(btn => {
    const tabName = btn.getAttribute('data-tab');
    const isAllowed = (permissions || []).includes(tabName) || role === 'admin';
    btn.classList.toggle('hidden', !isAllowed);
  });

  const allowedTabs = permissions || [];
  if (allowedTabs.length > 0 && !allowedTabs.includes(AppState.currentTab) && role !== 'admin') {
    switchTab(allowedTabs[0]);
  }
}

function buildMonthOptions(selectedValue = AppState.selectedMonth, includeAll = true) {
  const options = includeAll ? [{ val: 'all', label: 'عرض جميع الشهور (كل الفترات)' }] : [];
  const currentYear = new Date().getFullYear();

  for (let m = 1; m <= 12; m++) {
    const monthStr = m < 10 ? `0${m}` : `${m}`;
    const val = `${currentYear}-${monthStr}`;
    options.push({ val, label: Formatter.monthYearArabic(val) });
  }

  return options.map(opt => {
    const el = document.createElement('option');
    el.value = opt.val;
    el.textContent = opt.label;
    el.className = 'text-slate-900 bg-white font-bold py-1';
    if (selectedValue && opt.val === selectedValue) el.selected = true;
    return el;
  });
}

function initMonthSelector() {
  if (!elements.monthSelector) return;
  elements.monthSelector.innerHTML = '';
  buildMonthOptions(AppState.selectedMonth, true).forEach(el => elements.monthSelector.appendChild(el));

  const residentMonthSelect = document.getElementById('resMonthSelect');
  if (residentMonthSelect) {
    residentMonthSelect.innerHTML = '';
    buildMonthOptions(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`, false).forEach(el => residentMonthSelect.appendChild(el));
  }
}

function toggleMobileSidebar(forceOpen) {
  if (!elements.sidebar) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !elements.sidebar.classList.contains('translate-x-0');

  if (shouldOpen) {
    elements.sidebar.classList.remove('translate-x-full');
    elements.sidebar.classList.add('translate-x-0');
    if (elements.mobileSidebarOverlay) elements.mobileSidebarOverlay.classList.remove('hidden');
  } else {
    elements.sidebar.classList.remove('translate-x-0');
    elements.sidebar.classList.add('translate-x-full');
    if (elements.mobileSidebarOverlay) elements.mobileSidebarOverlay.classList.add('hidden');
  }
}

function closeMobileSidebar() {
  toggleMobileSidebar(false);
}

function switchTab(tabName) {
  if (AppState.currentUser) {
    const perms = AppState.currentUser.permissions || [];
    if (!perms.includes(tabName) && AppState.currentUser.role !== 'admin') {
      Toast.show('عذراً، ليس لديك صلاحية للوصول إلى هذه الصفحة', 'error');
      return;
    }
  }

  AppState.currentTab = tabName;

  elements.tabButtons.forEach(btn => {
    const isTarget = btn.getAttribute('data-tab') === tabName;
    btn.classList.toggle('bg-emerald-600', isTarget);
    btn.classList.toggle('text-white', isTarget);
    btn.classList.toggle('text-slate-600', !isTarget);
    btn.classList.toggle('hover:bg-slate-100', !isTarget);
  });

  elements.tabContents.forEach(content => {
    const isTarget = content.id === `tab-${tabName}`;
    content.classList.toggle('hidden', !isTarget);
  });

  if (tabName === 'dashboard') {
    renderDashboardCharts();
  } else if (tabName === 'collections') {
    renderCollectionsTable();
    renderCollectorPendingQueue();
  } else if (tabName === 'expenses') {
    renderExpensesTable();
  } else if (tabName === 'apartments') {
    renderApartmentsTable();
  } else if (tabName === 'reports') {
    renderReportsView();
  } else if (tabName === 'users') {
    renderUsersTable();
    loadBuildingSettings();
  } else if (tabName === 'resident_portal') {
    renderResidentPortal();
  } else if (tabName === 'cameras') {
    renderCamerasGrid();
  }

  if (window.innerWidth < 1024) {
    closeMobileSidebar();
  }
}

function triggerApartmentImport() {
  if (elements.apartmentImportInput) {
    elements.apartmentImportInput.value = '';
    elements.apartmentImportInput.click();
  }
}

function exportApartmentTemplateCSV() {
  const headers = ['unitNumber', 'floor', 'ownerName', 'phone', 'tenantName', 'tenantPhone', 'monthlyFee', 'notes'];
  const sampleRow = ['101', '1', 'اسم المالك', '0500000000', 'اسم المستأجر', '0500000001', '100', 'ملاحظات'];
  const rows = [headers, sampleRow];
  const csv = rows.map(row => row.map(val => `"${String(val ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'apartments_template.csv';
  a.click();
  URL.revokeObjectURL(url);
  Toast.show('تم تنزيل قالب استيراد الشقق بنجاح', 'success');
}

function parseCsvLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      values.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  values.push(current.trim());
  return values;
}

function normalizeApartmentHeader(value) {
  const clean = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]/g, '');

  const aliases = {
    unitnumber: 'unitNumber',
    unit: 'unitNumber',
    رقمالشقة: 'unitNumber',
    رقمالوحدة: 'unitNumber',
    floor: 'floor',
    الدور: 'floor',
    ownername: 'ownerName',
    owner: 'ownerName',
    اسمالمالك: 'ownerName',
    المالك: 'ownerName',
    phone: 'phone',
    الهاتف: 'phone',
    mobilenumber: 'phone',
    tenantname: 'tenantName',
    اسمالمستأجر: 'tenantName',
    المستأجر: 'tenantName',
    tenantphone: 'tenantPhone',
    هاتفالمستأجر: 'tenantPhone',
    monthlyfee: 'monthlyFee',
    القيمةالشهري: 'monthlyFee',
    القيمهالشهري: 'monthlyFee',
    رسومالصيانة: 'monthlyFee',
    fee: 'monthlyFee',
    notes: 'notes',
    الملاحظات: 'notes',
    note: 'notes'
  };

  return aliases[clean] || clean;
}

function mapApartmentImportRow(row) {
  if (!row || !row.length) return null;

  const headerCells = row.map(cell => String(cell ?? '').trim());
  if (headerCells.every(cell => !cell)) return null;

  const normalizedHeaders = headerCells.map(normalizeApartmentHeader);
  const item = {};

  for (let index = 0; index < normalizedHeaders.length; index++) {
    const key = normalizedHeaders[index];
    if (!key) continue;
    const rawValue = row[index] ?? '';
    item[key] = typeof rawValue === 'string' ? rawValue.trim() : rawValue;
  }

  const unitNumber = item.unitNumber || item.unit || '';
  const ownerName = item.ownerName || item.owner || '';
  if (!unitNumber || !ownerName) return null;

  const monthlyFeeValue = Number(String(item.monthlyFee || DEFAULT_MONTHLY_FEE).replace(/[^\d.]/g, '')) || DEFAULT_MONTHLY_FEE;

  return {
    unitNumber: String(unitNumber),
    floor: Number(item.floor) || 1,
    ownerName: String(ownerName),
    phone: String(item.phone || ''),
    tenantName: String(item.tenantName || ''),
    tenantPhone: String(item.tenantPhone || ''),
    monthlyFee: monthlyFeeValue,
    notes: String(item.notes || '')
  };
}

async function importApartmentSheet(file) {
  if (!file) return;

  const isCsv = /\.csv$/i.test(file.name);
  if (!isCsv) {
    Toast.show('يرجى اختيار ملف CSV فقط، أو استخدم القالب المرفق', 'warning');
    return;
  }

  try {
    const text = await file.text();
    const cleaned = text.replace(/^\uFEFF/, '').trim();
    if (!cleaned) {
      Toast.show('الملف فارغ ولا توجد بيانات للاستيراد', 'warning');
      return;
    }

    const lines = cleaned.split(/\r\n|\n|\r/).filter(line => line.trim());
    const rows = lines.map(parseCsvLine);
    if (rows.length < 2) {
      Toast.show('ملف الاستيراد يجب أن يحتوي على رأس جدول وبيانات على الأقل', 'warning');
      return;
    }

    const headerRow = rows[0];
    const dataRows = rows.slice(1).map((row, idx) => {
      const mapped = {};
      headerRow.forEach((header, colIndex) => {
        const normalizedKey = normalizeApartmentHeader(header);
        if (normalizedKey) mapped[normalizedKey] = row[colIndex] || '';
      });
      return mapped;
    }).filter(row => Object.keys(row).length > 0 && (row.unitNumber || row.ownerName || row.unit || row.owner));

    const apartments = dataRows.map(row => {
      const unitNumber = row.unitNumber || row.unit || '';
      const ownerName = row.ownerName || row.owner || '';
      if (!unitNumber || !ownerName) return null;
      return {
        unitNumber: String(unitNumber),
        floor: Number(row.floor) || 1,
        ownerName: String(ownerName),
        phone: String(row.phone || ''),
        tenantName: String(row.tenantName || ''),
        tenantPhone: String(row.tenantPhone || ''),
        monthlyFee: Number(String(row.monthlyFee || DEFAULT_MONTHLY_FEE).replace(/[^\d.]/g, '')) || DEFAULT_MONTHLY_FEE,
        notes: String(row.notes || '')
      };
    }).filter(Boolean);

    if (!apartments.length) {
      Toast.show('لم يتم العثور على بيانات قابلة للاستيراد في الملف', 'warning');
      return;
    }

    const response = await fetch('/api/apartments/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apartments })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'فشل في استيراد بيانات الشقق');
    }

    Toast.show(`تم استيراد ${data.created || 0} شقة بنجاح${data.skipped ? ` • تم تخطي ${data.skipped}` : ''}`, 'success');
    if (elements.apartmentImportInput) elements.apartmentImportInput.value = '';
    await refreshAllData();
  } catch (error) {
    console.error('Apartment import failed:', error);
    Toast.show(error.message || 'حدث خطأ أثناء استيراد ملف الشقق', 'error');
  }
}

// --- DATA FETCHING & STATE SYNC ---
async function refreshAllData() {
  try {
    loadBuildingSettings();

    const statsRes = await fetch(`/api/dashboard/stats?month=${AppState.selectedMonth}`);
    const statsData = await statsRes.json();
    AppState.stats = statsData.stats || {};

    const colRes = await fetch(`/api/collections?month=${AppState.selectedMonth}&type=${AppState.collectionType}`);
    const colData = await colRes.json();
    AppState.collections = colData.collections || [];

    const expRes = await fetch(`/api/expenses`);
    AppState.expenses = await expRes.json();

    const plansRes = await fetch('/api/levy-plans');
    AppState.levyPlans = plansRes.ok ? await plansRes.json() : [];

    const aptRes = await fetch(`/api/apartments`);
    AppState.apartments = await aptRes.json();
    renderLevyUnitCheckboxes();

    const hasCameraAccess = AppState.currentUser?.role === 'admin'
      || (AppState.currentUser?.permissions || []).includes('cameras');
    if (hasCameraAccess) {
      try {
        const camRes = await fetch('/api/cameras');
        if (camRes.ok) AppState.cameras = await camRes.json();
        else AppState.cameras = [];
      } catch (camErr) {
        console.error('Error fetching cameras:', camErr);
        AppState.cameras = [];
      }
    } else {
      AppState.cameras = [];
    }

    if (AppState.currentUser && (AppState.currentUser.role === 'admin' || (AppState.currentUser.permissions || []).includes('users'))) {
      const usrRes = await fetch('/api/users');
      AppState.users = await usrRes.json();
    }

    updateKpiCards();
    renderCollectionsTable();
    renderCollectorPendingQueue();
    renderExpensesTable();
    renderOwnerLevyPlans();
    renderApartmentsTable();
    renderDashboardCharts();
    loadExpenseCategories(); // Populate category select & filter from API

    if (AppState.currentTab === 'users') {
      renderUsersTable();
      loadBuildingSettings();
    } else if (AppState.currentTab === 'resident_portal') {
      renderResidentPortal();
    } else if (AppState.currentTab === 'cameras') {
      renderCamerasGrid();
    }

  } catch (err) {
    console.error('Error fetching data from API:', err);
    Toast.show('تعذر الاتصال بالسيرفر، جار استبدال البيانات', 'error');
  }
}

function updateKpiCards() {
  const { totalCollectedCurrentMonth, totalExpensesCurrentMonth, treasuryBalance, unpaidCount, paidCount, totalUnits, collectionRate } = AppState.stats;

  if (elements.kpiTotalCollected) elements.kpiTotalCollected.textContent = Formatter.currency(totalCollectedCurrentMonth || 0);
  if (elements.kpiTotalExpenses) elements.kpiTotalExpenses.textContent = Formatter.currency(totalExpensesCurrentMonth || 0);
  if (elements.kpiTreasuryBalance) elements.kpiTreasuryBalance.textContent = Formatter.currency(treasuryBalance || 0);
  if (elements.kpiUnpaidCount) elements.kpiUnpaidCount.textContent = unpaidCount !== undefined ? `${unpaidCount} شقق` : '0';
  if (elements.kpiPaidCount) elements.kpiPaidCount.textContent = paidCount !== undefined ? `${paidCount} / ${totalUnits || 0}` : '0';

  if (elements.kpiCollectionProgress) {
    elements.kpiCollectionProgress.style.width = `${collectionRate || 0}%`;
  }
}

// --- TAB RENDERING FUNCTIONS ---

function renderCollectionsTable() {
  if (!elements.collectionsTableBody) return;
  elements.collectionsTableBody.innerHTML = '';

  let list = [...AppState.collections];

  if (AppState.filterStatus && AppState.filterStatus !== 'الكل') {
    list = list.filter(c => c.status === AppState.filterStatus);
  }

  if (AppState.searchQuery) {
    const q = AppState.searchQuery.trim().toLowerCase();
    list = list.filter(c =>
      c.unitNumber.includes(q) ||
      (c.ownerName && c.ownerName.toLowerCase().includes(q))
    );
  }

  if (list.length === 0) {
    elements.collectionsTableBody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center py-8 text-slate-400">
          <i data-lucide="inbox" class="w-8 h-8 mx-auto mb-2 opacity-50"></i>
          لا توجد سجلات تحصيل مطابقة في هذا الشهر
        </td>
      </tr>
    `;
    if (window.lucide) lucide.createIcons();
    return;
  }

  list.forEach(item => {
    const isPaid = item.status === 'تم الدفع';
    const tr = document.createElement('tr');
    tr.className = 'table-row-hover border-b border-slate-100 text-sm';

    const aptObj = AppState.apartments.find(a => a.id === item.apartmentId || String(a.unitNumber) === String(item.unitNumber));
    const phone = (aptObj ? aptObj.phone : null) || item.phone;

    tr.innerHTML = `
      <td class="px-4 py-3 font-bold text-slate-900">
        <span class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 font-extrabold text-xs ml-2">
          ${item.unitNumber}
        </span>
      </td>
      <td class="px-4 py-3">
        <span class="font-medium text-slate-800 block mb-0.5">${item.ownerName}</span>
        ${phone ? `<div>${Formatter.phoneCallLink(phone)}</div>` : ''}
      </td>
      <td class="px-4 py-3 font-semibold text-slate-700">
        ${Formatter.currency(item.amount)}
        ${item.isSpecialLevy ? `<span class="block text-[10px] text-indigo-600">${Formatter.escapeHtml(item.levyTitle || 'التزام صيانة')}</span>` : ''}
      </td>
      <td class="px-4 py-3">
        <span class="px-3 py-1 rounded-full text-xs font-bold ${isPaid ? 'badge-paid' : 'badge-pending'}">
          ${item.status}
        </span>
      </td>
      <td class="px-4 py-3 text-xs text-slate-500">
        ${isPaid ? `
          <span class="block text-slate-700 font-medium">${Formatter.dateArabic(item.paymentDate)}</span>
          <span class="text-[11px] text-emerald-600">${item.paymentMethod || 'كاش'}</span>
        ` : '<span class="text-slate-400">-</span>'}
      </td>
      <td class="px-4 py-3 text-xs text-slate-500 font-mono">
        ${item.receiptNumber || '-'}
      </td>
      <td class="px-4 py-3 text-left">
        <div class="flex items-center justify-end space-x-2 space-x-reverse">
          ${isPaid ? `
            <button onclick="openReceiptModal('${item.id}')" title="معاينة وطباعة وصل الاستلام" class="px-2.5 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 rounded-lg text-xs font-semibold flex items-center gap-1 transition">
              <i data-lucide="receipt" class="w-3.5 h-3.5"></i>
              وصل استلام
            </button>
            <button onclick="markUnpaid('${item.id}')" title="إلغاء التثبيت كمسدد" class="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition">
              <i data-lucide="rotate-ccw" class="w-4 h-4"></i>
            </button>
          ` : `
            <button onclick="quickPayCollection('${item.id}')" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-sm flex items-center gap-1 transition">
              <i data-lucide="check" class="w-3.5 h-3.5"></i>
              تسديد بنقرة
            </button>
            <button onclick="openPayModal('${item.id}')" class="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-slate-100 rounded-lg transition" title="تفاصيل السداد">
              <i data-lucide="edit-3" class="w-4 h-4"></i>
            </button>
          `}
          <button onclick="deleteCollection('${item.id}')" class="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition" title="حذف سجل التحصيل">
            <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
          </button>
        </div>
      </td>
    `;
    elements.collectionsTableBody.appendChild(tr);
  });

  if (window.lucide) lucide.createIcons();
}

function renderExpensesTable() {
  if (!elements.expensesTableBody) return;
  elements.expensesTableBody.innerHTML = '';

  let list = [...AppState.expenses];

  const catVal = elements.expenseCategoryFilter ? elements.expenseCategoryFilter.value : 'الكل';
  const statusVal = elements.expenseStatusFilter ? elements.expenseStatusFilter.value : 'الكل';
  const searchVal = elements.expenseSearchInput ? elements.expenseSearchInput.value.trim().toLowerCase() : '';

  if (catVal !== 'الكل') list = list.filter(e => e.category === catVal);
  if (statusVal !== 'الكل') list = list.filter(e => e.status === statusVal);
  if (searchVal) {
    list = list.filter(e =>
      e.title.toLowerCase().includes(searchVal) ||
      (e.contractor && e.contractor.toLowerCase().includes(searchVal))
    );
  }

  if (list.length === 0) {
    elements.expensesTableBody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center py-8 text-slate-400">
          <i data-lucide="file-minus" class="w-8 h-8 mx-auto mb-2 opacity-50"></i>
          لا توجد مصروفات مسجلة بهذه الفلاتر
        </td>
      </tr>
    `;
    if (window.lucide) lucide.createIcons();
    return;
  }

  list.forEach(exp => {
    const isCompleted = exp.status === 'تم التنفيذ';
    const tr = document.createElement('tr');
    tr.className = 'table-row-hover border-b border-slate-100 text-sm';
    tr.innerHTML = `
      <td class="px-4 py-3">
        <span class="font-bold text-slate-900 block">${exp.title}</span>
        ${exp.notes ? `<span class="text-xs text-slate-400 block mt-0.5">${exp.notes}</span>` : ''}
      </td>
      <td class="px-4 py-3">
        <span class="px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
          ${exp.category}
        </span>
      </td>
      <td class="px-4 py-3 font-extrabold text-rose-600">${Formatter.currency(exp.cost)}</td>
      <td class="px-4 py-3 text-xs text-slate-600">${Formatter.dateArabic(exp.date)}</td>
      <td class="px-4 py-3 text-xs text-slate-700">${exp.contractor || '-'}</td>
      <td class="px-4 py-3">
        <span class="px-2.5 py-1 rounded-full text-xs font-bold ${isCompleted ? 'badge-completed' : 'badge-progress'}">
          ${exp.status}
        </span>
      </td>
      <td class="px-4 py-3 text-left">
        <div class="flex items-center justify-end space-x-2 space-x-reverse">
          ${exp.receiptUrl ? `
            <a href="${exp.receiptUrl}" target="_blank" class="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition" title="عرض الفاتورة / المرفق">
              <i data-lucide="image" class="w-4 h-4"></i>
            </a>
          ` : ''}
          <button onclick="deleteExpense('${exp.id}')" class="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition" title="حذف المصروف">
            <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
          </button>
        </div>
      </td>
    `;
    elements.expensesTableBody.appendChild(tr);
  });

  if (window.lucide) lucide.createIcons();
}

function renderOwnerLevyPlans() {
  const panel = document.getElementById('ownerLevyPlansPanel');
  if (!panel) return;
  const activePlans = (AppState.levyPlans || []).filter(plan => plan.active !== false);
  const title = '\u0627\u0644\u062a\u0632\u0627\u0645\u0627\u062a \u0627\u0644\u0645\u0644\u0627\u0643 \u0627\u0644\u062f\u0648\u0631\u064a\u0629';
  const help = '\u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062a\u0632\u0627\u0645\u0627\u062a \u0641\u0642\u0637. \u0644\u0627 \u062a\u064f\u0633\u062c\u0651\u0644 \u0645\u0635\u0631\u0648\u0641\u0627\u064b \u0648\u0644\u0627 \u062a\u062e\u0635\u0645 \u0645\u0646 \u0627\u0644\u062e\u0632\u0646\u0629 \u062d\u062a\u0649 \u064a\u064f\u0639\u062a\u0645\u062f \u0627\u0644\u062f\u0641\u0639.';
  panel.innerHTML = `<div class="p-4 border-b border-slate-100"><h3 class="font-bold text-slate-800">${title}</h3><p class="text-xs text-slate-500 mt-1">${help}</p></div>` +
    (activePlans.length ? `<div class="overflow-x-auto"><table class="w-full text-right text-sm"><thead class="bg-slate-50 text-slate-600"><tr><th class="p-3">\u0628\u064a\u0627\u0646 \u0627\u0644\u0627\u0644\u062a\u0632\u0627\u0645</th><th class="p-3">\u0646\u0635\u064a\u0628 \u0627\u0644\u0634\u0642\u0629</th><th class="p-3">\u0627\u0644\u0634\u0642\u0642</th><th class="p-3">\u0628\u062f\u0627\u064a\u0629 \u0627\u0644\u062a\u0643\u0631\u0627\u0631</th><th class="p-3">\u0627\u0644\u0625\u062c\u0631\u0627\u0621</th></tr></thead><tbody>${activePlans.map(plan => `<tr class="border-t border-slate-100"><td class="p-3 font-semibold">${Formatter.escapeHtml(plan.title)}</td><td class="p-3">${Formatter.currency(plan.amountPerUnit)}</td><td class="p-3">${(plan.unitNumbers || []).length}</td><td class="p-3">${Formatter.escapeHtml(plan.startMonth || '')}</td><td class="p-3"><button onclick="deactivateLevyPlan('${Formatter.escapeHtml(plan.id)}')" class="text-rose-600 hover:text-rose-800 font-bold">\u0625\u064a\u0642\u0627\u0641 \u0627\u0644\u062a\u0643\u0631\u0627\u0631</button></td></tr>`).join('')}</tbody></table></div>` : `<p class="p-5 text-sm text-slate-400">\u0644\u0627 \u062a\u0648\u062c\u062f \u0627\u0644\u062a\u0632\u0627\u0645\u0627\u062a \u062f\u0648\u0631\u064a\u0629 \u0646\u0634\u0637\u0629.</p>`);
}

async function deactivateLevyPlan(id) {
  if (!confirm('\u0633\u064a\u062a\u0648\u0642\u0641 \u0625\u0646\u0634\u0627\u0621 \u0627\u0644\u0627\u0644\u062a\u0632\u0627\u0645\u0627\u062a \u0627\u0644\u0634\u0647\u0631\u064a\u0629 \u0627\u0644\u062c\u062f\u064a\u062f\u0629\u060c \u0645\u0639 \u0628\u0642\u0627\u0621 \u0627\u0644\u0645\u062f\u064a\u0648\u0646\u064a\u0627\u062a \u0627\u0644\u0633\u0627\u0628\u0642\u0629. \u0645\u062a\u0623\u0643\u062f\u061f')) return;
  const res = await fetch(`/api/levy-plans/${encodeURIComponent(id)}/deactivate`, { method: 'POST' });
  if (!res.ok) return Toast.show('\u062a\u0639\u0630\u0631 \u0625\u064a\u0642\u0627\u0641 \u0627\u0644\u0627\u0644\u062a\u0632\u0627\u0645', 'error');
  Toast.show('\u062a\u0645 \u0625\u064a\u0642\u0627\u0641 \u0627\u0644\u062a\u0643\u0631\u0627\u0631', 'success');
  await refreshAllData();
}

function renderApartmentsTable() {
  if (!elements.apartmentsTableBody) return;
  elements.apartmentsTableBody.innerHTML = '';

  const list = [...AppState.apartments].sort((a, b) => Number(a.unitNumber) - Number(b.unitNumber));

  list.forEach(apt => {
    const tr = document.createElement('tr');
    tr.className = 'table-row-hover border-b border-slate-100 text-sm';

    const ownerInfo = `
      <div>
        <div class="font-semibold text-slate-800 mb-0.5">${apt.ownerName}</div>
        <div>${Formatter.phoneCallLink(apt.phone)}</div>
      </div>
    `;

    const tenantInfo = apt.tenantName ? `
      <div>
        <div class="font-semibold text-blue-700 flex items-center gap-1 mb-0.5">
          <i data-lucide="user-check" class="w-3.5 h-3.5 text-blue-500"></i>
          ${apt.tenantName}
        </div>
        <div>${Formatter.phoneCallLink(apt.tenantPhone)}</div>
      </div>
    ` : `<span class="text-xs text-slate-400 italic opacity-75">لا يوجد مستأجر</span>`;

    tr.innerHTML = `
      <td class="px-4 py-3 font-bold text-slate-900">شقة (${apt.unitNumber})</td>
      <td class="px-4 py-3 text-slate-600">الدور (${apt.floor})</td>
      <td class="px-4 py-3">${ownerInfo}</td>
      <td class="px-4 py-3">${tenantInfo}</td>
      <td class="px-4 py-3 font-bold text-emerald-700">${Formatter.currency(apt.monthlyFee)}</td>
      <td class="px-4 py-3 text-xs text-slate-500">${apt.notes || '-'}</td>
      <td class="px-4 py-3 text-left">
        <div class="flex items-center justify-end space-x-2 space-x-reverse">
          <button onclick="openApartmentModal('${apt.id || apt.unitNumber}')" class="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg transition" title="تعديل الشقة">
            <i data-lucide="edit" class="w-4 h-4 pointer-events-none"></i>
          </button>
          <button onclick="deleteApartment('${apt.id || apt.unitNumber}')" class="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition" title="حذف الشقة">
            <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
          </button>
        </div>
      </td>
    `;
    elements.apartmentsTableBody.appendChild(tr);
  });

  if (window.lucide) lucide.createIcons();
}

function renderDashboardCharts() {
  const categories = {};
  const currentMonthExpenses = AppState.expenses.filter(e => e.date && e.date.startsWith(AppState.selectedMonth));

  currentMonthExpenses.forEach(e => {
    const cat = e.category || 'صيانة عامة';
    categories[cat] = (categories[cat] || 0) + Number(e.cost);
  });

  if (typeof ChartEngine !== 'undefined' && ChartEngine.initCharts) {
    ChartEngine.initCharts(AppState.stats, categories);
  }
}

async function renderReportsView() {
  const container = document.getElementById('reportsContentArea');
  if (!container) return;

  const user = AppState.currentUser;
  const isResidentOnly = user && (user.role === 'resident' || (user.unitNumber && user.role !== 'admin' && !(user.permissions || []).includes('dashboard')));

  if (isResidentOnly) {
    const unitNum = user.unitNumber || '101';
    container.innerHTML = `
      <div class="glass-card p-6 rounded-2xl max-w-3xl mx-auto space-y-4">
        <div class="flex justify-between items-center pb-4 border-b border-slate-200">
          <div>
            <h2 class="text-lg font-bold text-slate-800 flex items-center gap-2">
              <i data-lucide="file-text" class="w-5 h-5 text-emerald-600"></i>
              كشف حساب الشقة المالي (الخاص بالمالك / الساكن)
            </h2>
            <p class="text-xs text-slate-500">يتضمن كافة اشتراكات الصيانة المسددة ومتأخرات لشقتك فقط</p>
          </div>
          <button onclick="window.print()" class="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-sm transition">
            <i data-lucide="printer" class="w-4 h-4"></i>
            طباعة كشف الحساب
          </button>
        </div>
        <div id="residentReportStatementArea" class="flex justify-center pt-2">
          <div class="animate-pulse text-sm text-slate-400">جاري تحميل كشف الحساب...</div>
        </div>
      </div>
    `;
    if (window.lucide) lucide.createIcons();

    try {
      const res = await fetch(`/api/reports/unit-statement?unitNumber=${unitNum}`);
      if (res.ok) {
        const statementData = await res.json();
        const html = UnitStatementBuilder.render(statementData);
        const area = document.getElementById('residentReportStatementArea');
        if (area) {
          area.innerHTML = html;
          if (window.lucide) lucide.createIcons();
        }
      }
    } catch (err) {
      console.error('Error fetching resident unit statement:', err);
    }
    return;
  }

  const currentMonthCollections = AppState.collections.filter(c => c.monthYear === AppState.selectedMonth);
  const currentMonthDueUnitCount = new Set(currentMonthCollections.map(c => String(c.unitNumber)).filter(Boolean)).size;
  const currentMonthExpenses = AppState.expenses.filter(e => e.date && e.date.startsWith(AppState.selectedMonth));
  const agedOverdueUnits = AppState.stats.overOneMonthOverdueApartments || [];

  const aptOptions = AppState.apartments
    .sort((a, b) => Number(a.unitNumber) - Number(b.unitNumber))
    .map(a => `<option value="${a.unitNumber}" class="text-slate-900 bg-white font-bold">شقة ${a.unitNumber} - ${a.ownerName} (دور ${a.floor})</option>`)
    .join('');

  container.innerHTML = `
    <div class="space-y-6">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div class="glass-card p-5 rounded-2xl">
          <h3 class="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
            <i data-lucide="file-spreadsheet" class="w-5 h-5 text-emerald-600"></i>
            ملخص التحصيلات لشهر ${Formatter.monthYearArabic(AppState.selectedMonth)}
          </h3>
          <div class="space-y-3 text-sm">
            <div class="flex justify-between py-2 border-b border-slate-100">
              <span class="text-slate-600">إجمالي الوحدات المستحقة:</span>
              <span class="font-bold text-slate-800">${currentMonthDueUnitCount} شقة</span>
            </div>
            <div class="flex justify-between py-2 border-b border-slate-100">
              <span class="text-slate-600">عدد الشقق المسددة:</span>
              <span class="font-bold text-emerald-600">${AppState.stats.paidCount || 0} شقة</span>
            </div>
            <div class="flex justify-between py-2 border-b border-slate-100">
              <span class="text-slate-600">عدد الشقق المتأخرة:</span>
              <span class="font-bold text-rose-600">${AppState.stats.unpaidCount || 0} شقة</span>
            </div>
            <div class="flex justify-between py-2 font-bold text-base">
              <span class="text-slate-800">إجمالي المقبوضات:</span>
              <span class="text-emerald-700">${Formatter.currency(AppState.stats.totalCollectedCurrentMonth || 0)}</span>
            </div>
          </div>
          <button onclick="exportCollectionsCSV()" class="mt-5 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl shadow-sm text-sm flex items-center justify-center gap-2 transition">
            <i data-lucide="download" class="w-4 h-4"></i>
            تصدير التقرير المالي إلى Excel / CSV
          </button>
        </div>

        <div class="glass-card p-5 rounded-2xl">
          <h3 class="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
            <i data-lucide="wallet" class="w-5 h-5 text-rose-600"></i>
            ملخص المصروفات والخزينة
          </h3>
          <div class="space-y-3 text-sm">
            <div class="flex justify-between py-2 border-b border-slate-100">
              <span class="text-slate-600">مصروفات الشهر الجاري:</span>
              <span class="font-bold text-rose-600">${Formatter.currency(AppState.stats.totalExpensesCurrentMonth || 0)}</span>
            </div>
            <div class="flex justify-between py-2 border-b border-slate-100">
              <span class="text-slate-600">عدد عمليات الصيانة:</span>
              <span class="font-bold text-slate-800">${currentMonthExpenses.length} عملية</span>
            </div>
            <div class="flex justify-between py-2 border-b border-slate-100">
              <span class="text-slate-600">رصيد الخزينة الحالي:</span>
              <span class="font-bold text-indigo-600">${Formatter.currency(AppState.stats.treasuryBalance || 0)}</span>
            </div>
          </div>
          <button onclick="window.print()" class="mt-5 w-full bg-slate-800 hover:bg-slate-900 text-white font-bold py-2.5 rounded-xl shadow-sm text-sm flex items-center justify-center gap-2 transition">
            <i data-lucide="printer" class="w-4 h-4"></i>
            طباعة التقرير الشامل للعمارة
          </button>
        </div>
      </div>

      <div class="glass-card p-6 rounded-2xl border border-amber-200">
        <div class="flex items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-100">
          <div>
            <h3 class="text-base font-bold text-slate-800 flex items-center gap-2">
              <i data-lucide="calendar-clock" class="w-5 h-5 text-amber-600"></i>
              الشقق التي تجاوزت مديونيتها شهرًا
            </h3>
            <p class="text-xs text-slate-500 mt-1">كل شقة تظهر مرة واحدة، حتى لو كان عليها أكثر من قسط متأخر.</p>
          </div>
          <span class="rounded-full bg-amber-100 text-amber-800 px-3 py-1 text-xs font-black">${agedOverdueUnits.length} من ${AppState.stats.totalUnits || AppState.apartments.length} شقة</span>
        </div>
        ${agedOverdueUnits.length ? `
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="text-xs text-slate-500 bg-slate-50">
                <tr><th class="p-3 text-right">الشقة</th><th class="p-3 text-right">المالك</th><th class="p-3 text-right">عدد الأقساط المتأخرة</th><th class="p-3 text-right">أقدم استحقاق</th></tr>
              </thead>
              <tbody>${agedOverdueUnits.map(unit => `
                <tr class="border-t border-slate-100">
                  <td class="p-3 font-bold">${Formatter.escapeHtml(unit.unitNumber)}</td>
                  <td class="p-3">${Formatter.escapeHtml(unit.ownerName || '—')}</td>
                  <td class="p-3 text-amber-700 font-bold">${unit.overdueItemsCount}</td>
                  <td class="p-3">${Formatter.escapeHtml(unit.oldestDueDate)}</td>
                </tr>`).join('')}</tbody>
            </table>
          </div>` : '<p class="text-center text-sm text-slate-400 py-5">لا توجد شقق عليها مديونية أقدم من شهر.</p>'}
      </div>

      <div class="glass-card p-6 rounded-2xl border border-slate-200">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 mb-4 border-b border-slate-100">
          <div>
            <h3 class="text-base font-bold text-slate-800 flex items-center gap-2">
              <i data-lucide="user-check" class="w-5 h-5 text-indigo-600"></i>
              استعلام وتصدير كشف حساب شقة مخصص (للمالك)
            </h3>
            <p class="text-xs text-slate-500">اختر الشقة لاستعراض التقرير المالي التفصيلي وتصديره</p>
          </div>
          <div class="flex items-center gap-2">
            <select id="adminReportUnitSelect" class="bg-slate-50 border border-slate-200 text-slate-800 text-sm font-bold rounded-xl px-3 py-2">
              ${aptOptions}
            </select>
            <button onclick="fetchAdminUnitStatement()" class="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-sm transition">
              <i data-lucide="search" class="w-4 h-4"></i>
              عرض الكشف
            </button>
          </div>
        </div>
        <div id="adminUnitStatementContainer" class="pt-2">
          <p class="text-center text-xs text-slate-400 py-6">اختر رقم الشقة وانقر "عرض الكشف" للبدء</p>
        </div>
      </div>
    </div>
  `;
  if (window.lucide) lucide.createIcons();
}

// --- HELPER STUBS & PLACEHOLDERS FOR COMPLETER LOGIC ---

async function fetchAdminUnitStatement() {
  const select = document.getElementById('adminReportUnitSelect');
  if (!select) return;
  const unitNum = select.value;
  const container = document.getElementById('adminUnitStatementContainer');
  if (container) {
    container.innerHTML = `<div class="text-center py-4 text-xs text-slate-400 animate-pulse">جاري جلب البيانات...</div>`;
  }
  try {
    const res = await fetch(`/api/reports/unit-statement?unitNumber=${unitNum}`);
    if (res.ok) {
      const data = await res.json();
      if (container && typeof UnitStatementBuilder !== 'undefined') {
        container.innerHTML = UnitStatementBuilder.render(data);
        if (window.lucide) lucide.createIcons();
      }
    }
  } catch (err) {
    Toast.show('فشل في جلب كشف حساب الشقة', 'error');
  }
}

function renderDashboardCharts() {
  if (typeof ChartEngine !== 'undefined' && ChartEngine.initCharts) {
    const categories = {};
    const currentMonthExpenses = (AppState.expenses || []).filter(e => e.date && e.date.startsWith(AppState.selectedMonth));
    currentMonthExpenses.forEach(e => {
      const cat = e.category || 'صيانة عامة';
      categories[cat] = (categories[cat] || 0) + Number(e.cost || e.amount || 0);
    });
    ChartEngine.initCharts(AppState.stats, categories);
  }
}

async function loadBuildingSettings() {
  try {
    const res = await fetch('/api/building-info');
    if (res.ok) {
      const info = await res.json();
      if (document.getElementById('settingBoardTitle')) document.getElementById('settingBoardTitle').value = info.boardTitle || 'اتحاد الملاك';
      if (document.getElementById('settingTreasurerName')) document.getElementById('settingTreasurerName').value = info.treasurerName || 'عقيد محمد توفيق';
      if (document.getElementById('settingTotalUnits')) document.getElementById('settingTotalUnits').value = info.totalUnits || 24;
      if (document.getElementById('settingTreasuryInitial')) document.getElementById('settingTreasuryInitial').value = info.treasuryInitial ?? 10000;
      if (document.getElementById('settingBuildingAddress')) document.getElementById('settingBuildingAddress').value = info.address || 'الكيان سيتي، القاهرة';
      if (document.getElementById('settingMaintenanceStartMonth')) document.getElementById('settingMaintenanceStartMonth').value = info.maintenanceStartMonth || '';
      updateMaintenanceStartBadge(info.maintenanceStartMonth);

      // Cache globally so other functions can read it
      AppState.buildingInfo = info;

      updateSidebarBuildingInfo(info);
    }
  } catch (e) {
    console.error('Error loading building settings:', e);
  }
}

function updateSidebarBuildingInfo(info) {
  const titleEl = document.getElementById('sidebarBoardTitle');
  const treasurerEl = document.getElementById('sidebarTreasurerName');
  const unitsEl = document.getElementById('sidebarTotalUnits');

  if (titleEl) titleEl.innerHTML = `<i data-lucide="shield-check" class="w-4 h-4 text-emerald-600"></i> ${info.boardTitle || 'اتحاد الملاك'}`;
  if (treasurerEl) treasurerEl.textContent = `أمين الصندوق: ${info.treasurerName || 'عقيد محمد توفيق'}`;
  if (unitsEl) unitsEl.textContent = `عدد الوحدات: ${info.totalUnits || 24} شقة مسجلة`;

  if (window.lucide) lucide.createIcons();
}

async function renderCollectorPendingQueue() {
  const container = document.getElementById('collectorQueueTab') || document.getElementById('collectorPendingQueue');

  try {
    const res = await fetch('/api/collector/pending-submissions');
    if (!res.ok) return;
    const submissions = await res.json();
    const reviewableSubmissions = submissions.filter(sub => sub.reviewableByCollector);

    // Also update the collections-tab pending table
    await renderPendingSubmissionsTable(reviewableSubmissions);

    if (!container) return;

    if (reviewableSubmissions.length === 0) {
      container.innerHTML = `
        <div class="glass-card p-12 text-center rounded-2xl border border-slate-200">
          <div class="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3">
            <i data-lucide="check-check" class="w-6 h-6"></i>
          </div>
          <h3 class="text-base font-bold text-slate-800">لا توجد إشعارات سداد بانتظار المراجعة</h3>
          <p class="text-xs text-slate-400 mt-1">تمت مراجعة والاعتماد لكافة التحويلات وإشعارات السكان</p>
        </div>
      `;
      if (window.lucide) lucide.createIcons();
      return;
    }

    container.innerHTML = `
      <div class="glass-card p-6 rounded-2xl border border-slate-200">
        <h3 class="text-base font-bold text-slate-800 mb-1 flex items-center gap-2">
          <i data-lucide="inbox" class="w-5 h-5 text-indigo-600"></i>
          إشعارات السداد السكنية قيد التدقيق والاعتماد (${reviewableSubmissions.length})
        </h3>
        <p class="text-xs text-slate-500 mb-6">قم بمراجعة التحويلات المرفوعة من السكان ثم اضغط قبول لإصدار الإيصال وتحديث المالية تلقائياً</p>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          ${reviewableSubmissions.map(sub => {
            const approvedButUnpaid = sub.requiresReversal;
            return `
            <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div class="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h4 class="text-sm font-extrabold text-slate-800">شقة ${sub.unitNumber} - ${sub.ownerName}</h4>
                  <p class="text-xs text-slate-400 mt-0.5">تاريخ الإرسال: ${sub.submittedAt || 'اليوم'}</p>
                </div>
                <span class="px-3 py-1 rounded-full text-xs font-extrabold ${approvedButUnpaid ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-amber-50 text-amber-600 border border-amber-200'}">
                  ${approvedButUnpaid ? 'إيصال معتمد والالتزام معلق' : (sub.collectionTitle || (sub.isSpecialLevy ? (sub.levyTitle || 'التزام خاص') : `اشتراك الصيانة - ${Formatter.monthYearArabic(sub.monthYear)}`))}
                </span>
              </div>

              <div class="grid grid-cols-2 gap-2 text-xs">
                <div class="bg-slate-50 p-2.5 rounded-xl">
                  <span class="text-slate-400 block text-[10px]">المبلغ المحول</span>
                  <span class="font-extrabold text-indigo-600 text-sm">${Formatter.currency(sub.amount)}</span>
                </div>
                <div class="bg-slate-50 p-2.5 rounded-xl">
                  <span class="text-slate-400 block text-[10px]">طريقة السداد</span>
                  <span class="font-bold text-slate-700">${sub.paymentMethod}</span>
                </div>
              </div>

              <div class="flex items-center gap-2 pt-2">
                ${approvedButUnpaid ? '' : `<button onclick="approveSubmission('${sub.id}')" class="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 shadow-sm">
                  <i data-lucide="check-circle" class="w-4 h-4"></i> قبول واعتماد الإيصال
                </button>`}
                <button onclick="openRejectModal('${sub.id}')" class="${approvedButUnpaid ? 'flex-1' : 'px-3'} py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-xs rounded-xl transition flex items-center gap-1">
                  <i data-lucide="x-circle" class="w-4 h-4"></i> ${approvedButUnpaid ? 'إلغاء الاعتماد وإعادة الشهر معلقًا' : 'رفض'}
                </button>
              </div>
            </div>
          `;
          }).join('')}
        </div>
      </div>
    `;
    if (window.lucide) lucide.createIcons();
  } catch (err) {
    console.error('Error rendering collector pending queue:', err);
  }
}

// ── Render the "pending submissions" table in the Collections tab ──
async function renderPendingSubmissionsTable(submissions) {
  const tbody = document.getElementById('pendingSubmissionsTableBody');
  const badge = document.getElementById('pendingSubmissionsBadge');
  const section = document.getElementById('pendingSubmissionsSection');

  // Fetch if not already passed
  if (!submissions) {
    try {
      const res = await fetch('/api/collector/pending-submissions');
      if (!res.ok) return;
      submissions = await res.json();
    } catch (e) { return; }
  }

  // Filter to show only pending/قيد المراجعة items
  const pending = submissions.filter(s => s.reviewableByCollector);

  // Update badge
  if (badge) badge.textContent = `${pending.length} طلبات`;

  // Show/hide section
  if (section) section.classList.toggle('hidden', pending.length === 0);

  if (!tbody) return;

  if (pending.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="text-center py-8 text-slate-400 text-xs">
          <i data-lucide="check-check" class="w-6 h-6 mx-auto mb-2 opacity-50"></i>
          لا توجد طلبات سداد معلقة — كل الطلبات تمت مراجعتها
        </td>
      </tr>`;
    if (window.lucide) lucide.createIcons();
    return;
  }

  tbody.innerHTML = pending.map(sub => {
    const approvedButUnpaid = sub.requiresReversal;
    // proofImageUrl can be a local /uploads/... path or an external https URL
    const proofUrl = sub.proofImageUrl || null;
    const isExternal = proofUrl && (proofUrl.startsWith('http://') || proofUrl.startsWith('https://'));

    return `
      <tr class="hover:bg-emerald-50/40 transition">
        <td class="px-4 py-3">
          <span class="font-black text-slate-800">شقة (${sub.unitNumber})</span>
          <span class="block text-[11px] text-slate-500">${sub.ownerName || ''}</span>
          ${sub.phone ? `<span class="block text-[10px] text-emerald-600">📞 ${sub.phone}</span>` : ''}
        </td>
        <td class="px-4 py-3 text-xs font-semibold text-slate-700">
          ${sub.collectionTitle || (sub.isSpecialLevy ? (sub.levyTitle || 'التزام خاص') : `اشتراك الصيانة - ${Formatter.monthYearArabic(sub.monthYear)}`)}
        </td>
        <td class="px-4 py-3">
          <span class="font-black text-indigo-600">${Formatter.currency(sub.amount)}</span>
          <span class="block text-[11px] text-slate-400">${sub.paymentMethod || ''}</span>
        </td>
        <td class="px-4 py-3">
          ${proofUrl
        ? `<div class="flex flex-col items-center gap-2">
                <!-- Thumbnail (click → lightbox) -->
                <div class="relative group cursor-pointer"
                  onclick="openProofImageLightbox('${proofUrl}', 'شقة ${sub.unitNumber} — إيصال التحويل', '${Formatter.monthYearArabic(sub.monthYear)} • ${sub.ownerName || ''}')"
                >
                  <img src="${proofUrl}" alt="إيصال"
                    class="w-[72px] h-[72px] object-cover rounded-2xl border-2 border-slate-200 shadow-md group-hover:border-emerald-400 group-hover:shadow-emerald-100 transition-all duration-200"
                    onerror="this.closest('.relative').innerHTML='<div class=\'w-[72px] h-[72px] rounded-2xl bg-rose-50 border border-rose-200 flex flex-col items-center justify-center gap-1\'><svg xmlns=\'http://www.w3.org/2000/svg\' width=\'18\' height=\'18\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'#f43f5e\' stroke-width=\'2\'><circle cx=\'12\' cy=\'12\' r=\'10\'/><line x1=\'12\' y1=\'8\' x2=\'12\' y2=\'12\'/><line x1=\'12\' y1=\'16\' x2=\'12.01\' y2=\'16\'/></svg><span class=\'text-[9px] text-rose-400 font-bold\'>غير متاح</span></div>'"
                  />
                  <!-- hover overlay -->
                  <div class="absolute inset-0 rounded-2xl bg-black/0 group-hover:bg-black/30 transition-all duration-200 flex items-center justify-center">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"
                      class="opacity-0 group-hover:opacity-100 transition-opacity drop-shadow">
                      <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                      <line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>
                    </svg>
                  </div>
                </div>
                <span class="text-[10px] font-semibold text-slate-400">عرض</span>
              </div>`
        : `<div class="w-[72px] h-[72px] rounded-2xl bg-slate-100 border border-slate-200 flex flex-col items-center justify-center gap-1">
                <i data-lucide="image-off" class="w-5 h-5 text-slate-300"></i>
                <span class="text-[9px] text-slate-400">لا صورة</span>
               </div>`}
        </td>

        <td class="px-4 py-3 text-xs text-slate-500">${sub.submittedAt ? sub.submittedAt.slice(0, 10) : '—'}</td>
        <td class="px-4 py-3 text-left">
          <div class="flex items-center gap-1.5 justify-end">
            ${approvedButUnpaid ? '' : `<button onclick="approveSubmission('${sub.id}')"
              class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-xl transition flex items-center gap-1 shadow-sm">
              <i data-lucide="check-circle" class="w-3.5 h-3.5"></i> موافقة
            </button>`}
            <button onclick="openRejectModal('${sub.id}')"
              class="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-bold rounded-xl transition border border-rose-200 flex items-center gap-1">
              <i data-lucide="x-circle" class="w-3.5 h-3.5"></i> ${approvedButUnpaid ? 'إلغاء الاعتماد' : 'رفض'}
            </button>
          </div>
        </td>
      </tr>`;
  }).join('');

  if (window.lucide) lucide.createIcons();
}



function renderUsersTable() {
  if (!elements.usersTableBody) return;
  elements.usersTableBody.innerHTML = '';

  (AppState.users || []).forEach(usr => {
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-50/80 transition text-xs border-b border-slate-100';

    const isAppAdmin = usr.role === 'admin';
    const isResidentUser = usr.role === 'resident';
    const isPending = usr.approved === false || usr.status === 'pending';

    let roleBadge = '';
    if (isAppAdmin) {
      roleBadge = `<span class="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-bold">👑 مدير النظام</span>`;
    } else if (isResidentUser) {
      roleBadge = `<span class="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold">🏠 مالك شقة</span>`;
    } else {
      roleBadge = `<span class="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-bold">مستخدم مصرح</span>`;
    }

    const approvalBadge = isPending
      ? '<span class="px-2 py-1 rounded-full bg-amber-100 text-amber-700 font-bold">قيد الموافقة</span>'
      : '<span class="px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 font-bold">مفعل</span>';

    tr.innerHTML = `
      <td class="px-4 py-3 font-bold text-slate-800">${usr.fullName || usr.username}</td>
      <td class="px-4 py-3 font-mono text-slate-600">${usr.username}</td>
      <td class="px-4 py-3">${roleBadge}</td>
      <td class="px-4 py-3 text-xs text-slate-500">${approvalBadge}</td>
      <td class="px-4 py-3 text-xs text-slate-500">${usr.createdAt || '-'}</td>
      <td class="px-4 py-3 text-left">
        <div class="flex items-center justify-end space-x-2 space-x-reverse">
          ${isPending && usr.id !== 'usr-admin' ? `
            <button onclick="approveUser('${usr.id}')" class="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold transition" title="موافقة">
              موافقة
            </button>
          ` : ''}
          <button onclick="openUserModal('${usr.id}')" class="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg transition" title="تعديل">
            <i data-lucide="edit" class="w-4 h-4"></i>
          </button>
          ${usr.id !== 'usr-admin' ? `
            <button onclick="deleteUser('${usr.id}')" class="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition" title="حذف">
              <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
            </button>
          ` : ''}
        </div>
      </td>
    `;
    elements.usersTableBody.appendChild(tr);
  });

  if (window.lucide) lucide.createIcons();
}

async function renderResidentPortal() {
  const residentMonthSelect = document.getElementById('resMonthSelect');
  const unitInput = document.getElementById('resUnitNumberInput');
  const currentMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  // Get unit number from current user (no hardcoded fallback)
  const user = AppState.currentUser;
  const unitNum = user ? (user.unitNumber || '') : '';

  if (residentMonthSelect) {
    if (residentMonthSelect.options.length === 0) {
      residentMonthSelect.innerHTML = '';
      buildMonthOptions(currentMonth, false).forEach(el => residentMonthSelect.appendChild(el));
    }
    if (!residentMonthSelect.value) residentMonthSelect.value = currentMonth;
  }

  if (unitInput) unitInput.value = unitNum;

  // ── Update the header banner with real apartment data ──
  const headerTitle = document.getElementById('resUnitOwnerName');
  const headerFee = document.getElementById('resUnitMonthlyFee');

  if (unitNum && AppState.apartments && AppState.apartments.length) {
    // Find apartment by unit number
    const apt = AppState.apartments.find(a => String(a.unitNumber) === String(unitNum));
    if (apt) {
      const displayName = apt.ownerName || user.fullName || user.username || '';
      if (headerTitle) headerTitle.textContent = `شقة (${apt.unitNumber}) — ${displayName}`;
      if (headerFee) headerFee.textContent = `${apt.monthlyFee || 0} ج.م`;
    } else {
      // Apartment not registered yet – show user name only
      if (headerTitle) headerTitle.textContent = user.fullName || user.username || 'مستخدم غير معرّف';
      if (headerFee) headerFee.textContent = '— ج.م';
    }
  } else if (user) {
    // Resident has no unit number set
    if (headerTitle) headerTitle.textContent = user.fullName || user.username || '';
    if (headerFee) headerFee.textContent = '— ج.م';
  }

  // ── Fetch resident dashboard data ──
  const container = document.getElementById('tab-resident_portal');
  if (!container) return;


  if (!unitNum) return;

  try {
    const res = await fetch(`/api/resident/my-status?unitNumber=${unitNum}`);
    if (res.ok) {
      const data = await res.json();
      AppState.residentData = data;
      updateResidentPaymentTargets();
      renderResidentSubmissionsHistory(data.submissions || []);
      filterResidentPortal(document.getElementById('resFilterSelect')?.value || 'all');
    } else {
      console.error(`Resident status request failed: ${res.status}`);
    }
  } catch (err) {
    console.error('Error rendering resident portal:', err);
  }
}

// ── Render resident's past payment submission history ──────────────────
function updateResidentPaymentTargets() {
  const select = document.getElementById('resCollectionSelect');
  const monthSelect = document.getElementById('resMonthSelect');
  if (!select || !monthSelect) return;
  const submissions = AppState.residentData?.submissions || [];
  const awaitingReview = new Set(submissions
    .filter(s => s.collectionId && !['\u0645\u0642\u0628\u0648\u0644', '\u0645\u0631\u0641\u0648\u0636'].includes(s.status))
    .map(s => String(s.collectionId)));
  const payableItems = (AppState.residentData?.collections || [])
    .filter(item => item.status !== '\u062a\u0645 \u0627\u0644\u062f\u0641\u0639' && !awaitingReview.has(String(item.id)));
  const availableMonths = [...new Set(payableItems.map(item => item.monthYear).filter(Boolean))]
    .sort((a, b) => b.localeCompare(a));
  const currentMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const selectedMonth = availableMonths.includes(monthSelect.value) ? monthSelect.value : (availableMonths[0] || '');
  monthSelect.innerHTML = availableMonths.length
    ? availableMonths.map(month => `<option value="${Formatter.escapeHtml(month)}">${Formatter.escapeHtml(Formatter.monthYearArabic(month))}</option>`).join('')
    : `<option value="">${Formatter.escapeHtml(Formatter.monthYearArabic(currentMonth))} - \u0644\u0627 \u062a\u0648\u062c\u062f \u0645\u062f\u064a\u0648\u0646\u064a\u0627\u062a</option>`;
  monthSelect.value = selectedMonth;
  updateResidentPaymentAmount();
}
function updateResidentPaymentAmount() {
  const collectionInput = document.getElementById('resCollectionSelect');
  const monthSelect = document.getElementById('resMonthSelect');
  const amountInput = document.getElementById('resAmountInput');
  if (!collectionInput || !monthSelect || !amountInput) return;
  const amount = Number(amountInput.value);
  const submissions = AppState.residentData?.submissions || [];
  const awaitingReview = new Set(submissions
    .filter(s => s.collectionId && !['\u0645\u0642\u0628\u0648\u0644', '\u0645\u0631\u0641\u0648\u0636'].includes(s.status))
    .map(s => String(s.collectionId)));
  const matches = (AppState.residentData?.collections || []).filter(item =>
    item.monthYear === monthSelect.value
    && item.status !== '\u062a\u0645 \u0627\u0644\u062f\u0641\u0639'
    && !awaitingReview.has(String(item.id))
    && Number(item.amount) === amount
  );
  collectionInput.value = matches.length === 1 ? matches[0].id : '';
}
function filterResidentPortal(filter = 'all') {
  const container = document.getElementById('resCollectionsContainer');
  if (!container) return;

  const collections = AppState.residentData?.collections || [];
  const filtered = collections.filter(item => {
    if (filter === 'paid') return item.status === 'تم الدفع';
    if (filter === 'unpaid') return item.status !== 'تم الدفع' && (!item.isSpecialLevy || item.isRecurringLevy);
    if (filter === 'levies') return Boolean(item.isSpecialLevy);
    return true;
  }).sort((a, b) => (b.monthYear || '').localeCompare(a.monthYear || ''));

  if (!filtered.length) {
    container.innerHTML = '<p class="p-6 text-center text-sm text-slate-400">لا توجد مستحقات مطابقة لهذا الاختيار.</p>';
    return;
  }

  container.innerHTML = `
    <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="bg-slate-50 text-slate-500 text-xs">
          <tr>
            <th class="px-4 py-3 text-right">الشهر / البند</th>
            <th class="px-4 py-3 text-right">المبلغ</th>
            <th class="px-4 py-3 text-right">الحالة</th>
            <th class="px-4 py-3 text-right">تاريخ الدفع</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map(item => {
            const paid = item.status === 'تم الدفع';
            const label = item.isSpecialLevy
              ? `${item.levyTitle || 'التزام خاص'}${item.isRecurringLevy ? ` - ${Formatter.monthYearArabic(item.monthYear)}` : ''}`
              : Formatter.monthYearArabic(item.monthYear);
            return `<tr class="border-t border-slate-100">
              <td class="px-4 py-3 font-semibold text-slate-700">${Formatter.escapeHtml(label)}</td>
              <td class="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">${Formatter.currency(item.amount)}</td>
              <td class="px-4 py-3"><span class="rounded-full px-2 py-1 text-xs font-bold ${paid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}">${Formatter.escapeHtml(item.status || 'معلق')}</span></td>
              <td class="px-4 py-3 text-slate-500">${Formatter.escapeHtml(item.paymentDate || item.dueDate || '—')}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderResidentSubmissionsHistory(submissions) {
  const container = document.getElementById('resSubmissionsContainer');
  if (!container) return;

  if (!submissions || submissions.length === 0) {
    container.innerHTML = `
      <div class="flex flex-col items-center justify-center py-10 gap-3 text-center">
        <div class="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center">
          <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
          </svg>
        </div>
        <p class="font-bold text-slate-500 text-sm">لا توجد طلبات سابقة</p>
        <p class="text-xs text-slate-400">أرسل إيصال تحويل وسيظهر هنا مع حالة المراجعة</p>
      </div>`;
    return;
  }

  // Sort newest first — handle both ISO and legacy Arabic date strings safely
  const sorted = [...submissions].sort((a, b) => {
    const da = new Date(a.submittedAt);
    const db2 = new Date(b.submittedAt);
    const ta = isNaN(da.getTime()) ? 0 : da.getTime();
    const tb = isNaN(db2.getTime()) ? 0 : db2.getTime();
    return tb - ta;
  });

  container.innerHTML = sorted.map((sub, idx) => {
    // Status config
    const statusMap = {
      'قيد المراجعة': { color: 'amber', icon: 'clock', label: 'قيد المراجعة' },
      'مقبول': { color: 'emerald', icon: 'check-circle', label: 'تمت الموافقة' },
      'مرفوض': { color: 'rose', icon: 'x-circle', label: 'مرفوض' },
    };
    const st = statusMap[sub.status] || statusMap['قيد المراجعة'];

    const statusColors = {
      amber: { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', dot: 'bg-amber-400', badge: 'bg-amber-100 text-amber-700' },
      emerald: { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700' },
      rose: { bg: 'bg-rose-50', border: 'border-rose-200', text: 'text-rose-700', dot: 'bg-rose-500', badge: 'bg-rose-100 text-rose-700' },
    };
    const c = statusColors[st.color];

    // Parse date safely — handles both ISO and legacy Arabic locale strings
    const parsedDate = sub.submittedAt ? (() => {
      const d = new Date(sub.submittedAt);
      return isNaN(d.getTime()) ? null : d;
    })() : null;
    const dateStr = parsedDate
      ? parsedDate.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })
      : (sub.submittedAt ? String(sub.submittedAt).slice(0, 16) : '—');
    const timeStr = parsedDate
      ? parsedDate.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
      : '';
    const monthLbl = sub.collectionTitle || (sub.isSpecialLevy ? (sub.levyTitle || 'التزام خاص') : (sub.monthYear ? (() => {
      const [y, m] = sub.monthYear.split('-');
      return new Date(Number(y), Number(m) - 1).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });
    })() : '—'));

    const proofThumb = sub.proofImageUrl
      ? `<div class="shrink-0 cursor-pointer group/thumb" onclick="openProofImageLightbox('${sub.proofImageUrl}', 'إيصال — ${monthLbl}', '${dateStr}')">
          <div class="relative w-14 h-14 rounded-xl overflow-hidden border-2 ${c.border} shadow-sm group-hover/thumb:shadow-md transition">
            <img src="${sub.proofImageUrl}" alt="إيصال" class="w-full h-full object-cover group-hover/thumb:scale-110 transition duration-200"
              onerror="this.closest('.relative').innerHTML='<div class=\\'w-full h-full bg-slate-100 flex items-center justify-center\\'><svg width=\\'18\\' height=\\'18\\' viewBox=\\'0 0 24 24\\' fill=\\'none\\' stroke=\\'#94a3b8\\' stroke-width=\\'2\\'><path d=\\'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z\\'/></svg></div>'"
            />
            <div class="absolute inset-0 bg-black/0 group-hover/thumb:bg-black/25 transition flex items-center justify-center">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" class="opacity-0 group-hover/thumb:opacity-100 transition">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>
              </svg>
            </div>
          </div>
         </div>`
      : `<div class="shrink-0 w-14 h-14 rounded-xl bg-slate-100 border-2 border-slate-200 flex items-center justify-center">
           <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#cbd5e1" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
         </div>`;

    return `
      <div class="flex gap-3 p-4 rounded-2xl border ${c.border} ${c.bg} transition-all hover:shadow-sm group" style="animation: fadeInUp 0.3s ease ${idx * 0.07}s both;">

        <!-- Status Dot + Line -->
        <div class="flex flex-col items-center gap-1 pt-1 shrink-0">
          <div class="w-3 h-3 rounded-full ${c.dot} shadow-sm ring-2 ring-white"></div>
          ${idx < sorted.length - 1 ? `<div class="w-0.5 flex-1 bg-slate-200 rounded-full min-h-[20px]"></div>` : ''}
        </div>

        <!-- Proof Thumbnail -->
        ${proofThumb}

        <!-- Main Content -->
        <div class="flex-1 min-w-0">
          <div class="flex items-start justify-between gap-2 flex-wrap">
            <div>
              <p class="font-black text-slate-800 text-sm">${monthLbl}</p>
              <p class="text-[11px] text-slate-400 mt-0.5">
                ${dateStr}
                ${timeStr ? `<span class="text-slate-300 mx-1">•</span>${timeStr}` : ''}
              </p>
            </div>
            <!-- Status Badge -->
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black ${c.badge} shrink-0">
              <span class="w-1.5 h-1.5 rounded-full ${c.dot}"></span>
              ${st.label}
            </span>
          </div>

          <!-- Amount + Method -->
          <div class="flex items-center gap-3 mt-2 flex-wrap">
            <span class="inline-flex items-center gap-1 text-xs font-bold text-slate-700 bg-white rounded-lg px-2.5 py-1 border border-slate-200 shadow-sm">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
              ${Number(sub.amount || 0).toLocaleString('ar-EG')} ج.م
            </span>
            ${sub.paymentMethod ? `
            <span class="text-[11px] text-slate-500 bg-white rounded-lg px-2 py-1 border border-slate-100">
              ${sub.paymentMethod}
            </span>` : ''}
          </div>

          <!-- Rejection Reason -->
          ${sub.status === 'مرفوض' && sub.rejectionReason ? `
          <div class="mt-2.5 flex items-start gap-2 p-2.5 bg-rose-50 border border-rose-200 rounded-xl">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#e11d48" stroke-width="2.5" class="mt-0.5 shrink-0"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <div>
              <p class="text-[10px] font-black text-rose-600 mb-0.5">سبب الرفض:</p>
              <p class="text-[11px] text-rose-700">${sub.rejectionReason}</p>
            </div>
          </div>` : ''}

          <!-- Approved success note -->
          ${sub.status === 'مقبول' ? `
          <div class="mt-2.5 flex items-center gap-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.5" class="shrink-0"><polyline points="20 6 9 17 4 12"/></svg>
            <p class="text-[11px] text-emerald-700 font-semibold">تمت الموافقة على هذا الإيصال وتسجيله في السجلات</p>
          </div>` : ''}
        </div>
      </div>`;
  }).join('');

  // Re-init lucide icons
  if (window.lucide) lucide.createIcons();
}
window.renderResidentSubmissionsHistory = renderResidentSubmissionsHistory;

// ── Resident Profile Update Modal ─────────────────────────────────────
function openResidentProfileModal() {
  const user = AppState.currentUser;
  if (!user) return Toast.show('يرجى تسجيل الدخول أولاً', 'error');

  const unitNum = user.unitNumber || '';
  const apt = (AppState.apartments || []).find(a => String(a.unitNumber) === String(unitNum)) || {};

  // Remove existing
  document.getElementById('residentProfileModal')?.remove();

  const modal = document.createElement('div');
  modal.id = 'residentProfileModal';
  modal.className = 'fixed inset-0 z-[9998] flex items-center justify-center p-4';
  modal.style.cssText = 'background:rgba(0,0,0,0.6);backdrop-filter:blur(8px);';
  modal.innerHTML = `
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-5 max-h-[90vh] overflow-y-auto" onclick="event.stopPropagation()">
      <div class="flex items-center gap-3 pb-4 border-b border-slate-100">
        <div class="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
        </div>
        <div>
          <h3 class="font-black text-slate-800 text-base">تحديث بيانات الشقة</h3>
          <p class="text-xs text-slate-400 mt-0.5">شقة (${unitNum}) — تعديل بيانات المالك والمستأجر</p>
        </div>
      </div>

      <div class="space-y-4">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="text-xs font-bold text-slate-700 mb-1 block">رقم الشقة</label>
            <input id="rpUnitNumber" type="text" value="${unitNum}" disabled class="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-slate-50 text-slate-500 font-bold">
          </div>
          <div>
            <label class="text-xs font-bold text-slate-700 mb-1 block">الدور</label>
            <input id="rpFloor" type="number" value="${apt.floor || user.floor || 1}" min="1" max="30" class="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-emerald-500">
          </div>
        </div>

        <div class="p-3 bg-emerald-50 rounded-xl border border-emerald-100 space-y-3">
          <p class="text-xs font-black text-emerald-700 flex items-center gap-1.5">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            بيانات المالك
          </p>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-[11px] text-slate-600 mb-0.5 block">اسم المالك *</label>
              <input id="rpOwnerName" type="text" value="${apt.ownerName || user.fullName || ''}" class="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-emerald-500">
            </div>
            <div>
              <label class="text-[11px] text-slate-600 mb-0.5 block">هاتف المالك</label>
              <input id="rpPhone" type="text" value="${apt.phone || user.phone || ''}" class="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-emerald-500 dir-ltr text-right">
            </div>
          </div>
        </div>

        <div class="p-3 bg-blue-50 rounded-xl border border-blue-100 space-y-3">
          <p class="text-xs font-black text-blue-700 flex items-center gap-1.5">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg>
            بيانات المستأجر (إن وجد)
          </p>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-[11px] text-slate-600 mb-0.5 block">اسم المستأجر</label>
              <input id="rpTenantName" type="text" value="${apt.tenantName || ''}" class="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500">
            </div>
            <div>
              <label class="text-[11px] text-slate-600 mb-0.5 block">هاتف المستأجر</label>
              <input id="rpTenantPhone" type="text" value="${apt.tenantPhone || ''}" class="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 dir-ltr text-right">
            </div>
          </div>
        </div>

        <div>
          <label class="text-xs font-bold text-slate-700 mb-1 block">ملاحظات</label>
          <textarea id="rpNotes" rows="2" class="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-emerald-500 resize-none">${apt.notes || ''}</textarea>
        </div>
      </div>

      <div class="flex items-center gap-3 pt-2">
        <button onclick="submitResidentProfile()"
          class="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-sm transition flex items-center justify-center gap-2 shadow-sm">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
          حفظ التحديثات
        </button>
        <button onclick="document.getElementById('residentProfileModal').remove()"
          class="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm transition">
          إلغاء
        </button>
      </div>
    </div>
  `;
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
  document.body.appendChild(modal);
}

async function submitResidentProfile() {
  const user = AppState.currentUser;
  if (!user) return;
  const payload = {
    unitNumber: user.unitNumber,
    userId: user.id,
    ownerName: document.getElementById('rpOwnerName')?.value.trim(),
    phone: document.getElementById('rpPhone')?.value.trim(),
    floor: document.getElementById('rpFloor')?.value.trim(),
    tenantName: document.getElementById('rpTenantName')?.value.trim(),
    tenantPhone: document.getElementById('rpTenantPhone')?.value.trim(),
    notes: document.getElementById('rpNotes')?.value.trim(),
  };
  try {
    const res = await fetch('/api/resident/update-profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok) {
      Toast.show('✅ تم تحديث البيانات بنجاح', 'success');
      document.getElementById('residentProfileModal')?.remove();
      await refreshAllData();
    } else {
      Toast.show(data.error || 'حدث خطأ أثناء التحديث', 'error');
    }
  } catch (err) {
    Toast.show('تعذر الاتصال بالسيرفر', 'error');
  }
}

window.openResidentProfileModal = openResidentProfileModal;
window.submitResidentProfile = submitResidentProfile;

// ── My Unit Full Statement Modal ──────────────────────────────────────
function openMyUnitStatementModal() {
  const user = AppState.currentUser;
  if (!user) return Toast.show('يرجى تسجيل الدخول أولاً', 'error');
  const unitNum = user.unitNumber || '';
  if (!unitNum) return Toast.show('لا يوجد رقم شقة مسجل', 'error');

  const data = AppState.residentData;
  if (!data) return Toast.show('جار تحميل البيانات...', 'info');

  const collections = data.collections || [];
  const apt = data.apartment || {};
  const paid = collections.filter(c => c.status === 'تم الدفع');
  const unpaid = collections.filter(c => c.status !== 'تم الدفع');
  const totalPaid = paid.reduce((s, c) => s + Number(c.amount || 0), 0);
  const totalUnpaid = unpaid.reduce((s, c) => s + Number(c.amount || 0), 0);

  document.getElementById('unitStatementModal')?.remove();

  const modal = document.createElement('div');
  modal.id = 'unitStatementModal';
  modal.className = 'fixed inset-0 z-[9998] flex items-center justify-center p-4';
  modal.style.cssText = 'background:rgba(0,0,0,0.6);backdrop-filter:blur(8px);';
  modal.innerHTML = `
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto" onclick="event.stopPropagation()">

      <div class="flex items-center justify-between pb-4 border-b border-slate-100">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#4338ca" stroke-width="2.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          </div>
          <div>
            <h3 class="font-black text-slate-800 text-base">كشف حساب شقة (${unitNum})</h3>
            <p class="text-xs text-slate-400">${apt.ownerName || user.fullName || ''}</p>
          </div>
        </div>
        <button onclick="document.getElementById('unitStatementModal').remove()"
          class="w-8 h-8 rounded-xl bg-slate-100 hover:bg-rose-100 flex items-center justify-center transition">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>

      <!-- Summary Cards -->
      <div class="grid grid-cols-3 gap-3">
        <div class="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-center">
          <p class="text-[10px] text-emerald-600 font-bold">إجمالي المدفوع</p>
          <p class="text-lg font-black text-emerald-700">${Number(totalPaid).toLocaleString('ar-EG')} <span class="text-xs">ج.م</span></p>
        </div>
        <div class="p-3 bg-rose-50 rounded-xl border border-rose-200 text-center">
          <p class="text-[10px] text-rose-600 font-bold">إجمالي المتبقي</p>
          <p class="text-lg font-black text-rose-700">${Number(totalUnpaid).toLocaleString('ar-EG')} <span class="text-xs">ج.م</span></p>
        </div>
        <div class="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
          <p class="text-[10px] text-slate-600 font-bold">عدد الأشهر</p>
          <p class="text-lg font-black text-slate-700">${collections.length}</p>
        </div>
      </div>

      <!-- Table -->
      <div class="overflow-x-auto rounded-xl border border-slate-200">
        <table class="w-full text-sm">
          <thead class="bg-slate-50 text-slate-600 text-xs">
            <tr>
              <th class="px-3 py-2 text-right font-bold">الشهر</th>
              <th class="px-3 py-2 text-right font-bold">المبلغ</th>
              <th class="px-3 py-2 text-right font-bold">الحالة</th>
              <th class="px-3 py-2 text-right font-bold">تاريخ الدفع</th>
              <th class="px-3 py-2 text-right font-bold">طريقة الدفع</th>
            </tr>
          </thead>
          <tbody>
            ${collections.length === 0
      ? `<tr><td colspan="5" class="px-4 py-8 text-center text-slate-400 text-xs">لا توجد سجلات بعد</td></tr>`
      : [...collections].sort((a, b) => (b.monthYear || '').localeCompare(a.monthYear || '')).map(c => {
        const isPaid = c.status === 'تم الدفع';
        return `<tr class="border-t border-slate-100 ${isPaid ? 'bg-emerald-50/30' : 'bg-rose-50/30'}">
                    <td class="px-3 py-2 font-bold text-slate-800">${c.monthYear || '—'}</td>
                    <td class="px-3 py-2 font-bold text-slate-700">${Number(c.amount || 0).toLocaleString('ar-EG')} ج.م</td>
                    <td class="px-3 py-2">
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${isPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}">${c.status}</span>
                    </td>
                    <td class="px-3 py-2 text-xs text-slate-500">${c.paymentDate || '—'}</td>
                    <td class="px-3 py-2 text-xs text-slate-500">${c.paymentMethod || '—'}</td>
                  </tr>`;
      }).join('')
    }
          </tbody>
        </table>
      </div>
    </div>
  `;
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
  document.body.appendChild(modal);
}

window.openMyUnitStatementModal = openMyUnitStatementModal;

async function quickPayCollection(id) {
  try {
    const res = await fetch('/api/collections/pay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, paymentMethod: 'كاش' })
    });
    const data = await res.json();
    if (res.ok) {
      Toast.show(`تم تسديد الاشتراك بنجاح`, 'success');
      await refreshAllData();
      openReceiptModal(id);
    } else {
      Toast.show(data.error || 'خطأ في عملية التسديد', 'error');
    }
  } catch (err) {
    Toast.show('تعذر الاتصال بالسيرفر', 'error');
  }
}

async function markUnpaid(id) {
  try {
    const submissionsRes = await fetch('/api/collector/pending-submissions');
    if (submissionsRes.ok) {
      const submissions = await submissionsRes.json();
      const acceptedSubmission = submissions.find(sub => String(sub.collectionId || '') === String(id)
        && ['مقبول', 'تم الاعتماد'].includes(sub.status));
      if (acceptedSubmission) {
        openRejectModal(acceptedSubmission.id);
        return;
      }
    }
  } catch (err) {
    Toast.show('تعذر تحميل بيانات الإيصال المرتبط', 'error');
    return;
  }

  if (!window.confirm('هل أنت تأكد من إلغاء سداد هذا الاشتراك وإعادته كمعلق؟')) return;
  try {
    const res = await fetch('/api/collections/unpay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      Toast.show(data.error || 'تعذر إلغاء السداد', 'error');
      return;
    }
    Toast.show('تمت إعادة الاشتراك إلى حالة معلق', 'success');
    await refreshAllData();
  } catch (err) {
    Toast.show('حدث خطأ أثناء العملية', 'error');
  }
}

async function deleteUser(id) {
  if (!window.confirm('هل أنت تأكد من حذف هذا المستخدم؟')) return;
  try {
    const res = await fetch(`/api/users/${id}`, { method: 'DELETE' });
    if (res.ok) {
      Toast.show('تم حذف المستخدم بنجاح', 'info');
      await refreshAllData();
      renderUsersTable();
    } else {
      const err = await res.json();
      Toast.show(err.error || 'تعذر حذف المستخدم', 'error');
    }
  } catch (err) {
    Toast.show('حدث خطأ أثناء الاتصال بالسيرفر', 'error');
  }
}

async function deleteCollection(id) {
  if (!window.confirm('هل أنت تأكد من حذف سجل التحصيل هذا نهائياً؟')) return;
  try {
    const res = await fetch(`/api/collections/${id}`, { method: 'DELETE' });
    if (res.ok) {
      const result = await res.json();
      if (!result.deleted) {
        Toast.show(result.error || 'لم يتم حذف سجل التحصيل', 'error');
        return;
      }
      Toast.show('تم حذف سجل التحصيل بنجاح', 'info');
      await refreshAllData();
    } else {
      const err = await res.json();
      Toast.show(err.error || 'تعذر الحذف', 'error');
    }
  } catch (err) {
    Toast.show('حدث خطأ أثناء الاتصال بالسيرفر', 'error');
  }
}

async function deleteExpense(id) {
  if (!window.confirm('هل أنت تأكد من حذف هذا المصروف؟')) return;
  try {
    const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
    if (res.ok) {
      Toast.show('تم حذف المصروف بنجاح', 'info');
      await refreshAllData();
    } else {
      const err = await res.json();
      Toast.show(err.error || 'تعذر الحذف', 'error');
    }
  } catch (err) {
    Toast.show('حدث خطأ أثناء الاتصال بالسيرفر', 'error');
  }
}

async function deleteApartment(id) {
  if (!window.confirm('هل أنت تأكد من حذف بيانات هذه الشقة؟')) return;
  try {
    const res = await fetch(`/api/apartments/${id}`, { method: 'DELETE' });
    if (res.ok) {
      Toast.show('تم حذف بيانات الشقة بنجاح', 'info');
      await refreshAllData();
    } else {
      const err = await res.json();
      Toast.show(err.error || 'تعذر الحذف', 'error');
    }
  } catch (err) {
    Toast.show('حدث خطأ أثناء الاتصال بالسيرفر', 'error');
  }
}

function exportCollectionsCSV() {
  if (!AppState.collections || AppState.collections.length === 0) {
    Toast.show('لا توجد بيانات تحصيل للتصدير', 'warning');
    return;
  }
  let csv = 'رقم الشقة,اسم المالك,الشهر,المبلغ,الحالة,تاريخ السداد,طريقة السداد\n';
  AppState.collections.forEach(c => {
    csv += `"${c.unitNumber}","${c.ownerName || ''}","${c.monthYear || ''}","${c.amount || 0}","${c.status || ''}","${c.paymentDate || ''}","${c.paymentMethod || ''}"\n`;
  });
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `collections_${AppState.selectedMonth}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  Toast.show('تم تصدير تقرير التحصيلات بنجاح', 'success');
}

function openReceiptModal(id) {
  const item = (AppState.collections || []).find(c => c.id === id);
  if (!item) return;

  const container = document.getElementById('receiptContainer');
  const modal = document.getElementById('receiptModal');

  if (container) {
    container.innerHTML = `
      <div class="p-6 bg-white rounded-2xl text-slate-800 space-y-4 border border-slate-200">
        <div class="flex items-center justify-between pb-4 border-b border-slate-200">
          <div>
            <h3 class="font-black text-lg text-emerald-700">إيصال استلام اشتراك صيانة</h3>
            <p class="text-xs text-slate-500">اتحاد ملاك عمارة الياسمين (242)</p>
          </div>
          <span class="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full font-bold text-xs">سند رسمي</span>
        </div>
        <div class="grid grid-cols-2 gap-4 text-xs">
          <div>
            <span class="text-slate-500 block">رقم الإيصال:</span>
            <span class="font-mono font-bold">${item.receiptNumber || 'REC-2026-10'}</span>
          </div>
          <div>
            <span class="text-slate-500 block">تاريخ الدفع:</span>
            <span class="font-bold">${item.paymentDate || Formatter.dateArabic(new Date())}</span>
          </div>
          <div>
            <span class="text-slate-500 block">رقم الشقة:</span>
            <span class="font-bold text-base">شقة (${item.unitNumber})</span>
          </div>
          <div>
            <span class="text-slate-500 block">اسم المالك:</span>
            <span class="font-bold">${item.ownerName || '-'}</span>
          </div>
          <div>
            <span class="text-slate-500 block">الشهر المستهدف:</span>
            <span class="font-bold">${Formatter.monthYearArabic(item.monthYear)}</span>
          </div>
          <div>
            <span class="text-slate-500 block">المبلغ المسدد:</span>
            <span class="font-black text-emerald-700 text-base">${Formatter.currency(item.amount)}</span>
          </div>
        </div>
        <div class="pt-4 border-t border-slate-200 flex justify-between items-center">
          <span class="text-[11px] text-slate-400">طريقة السداد: ${item.paymentMethod || 'كاش'}</span>
          <button onclick="window.print()" class="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5">
            <i data-lucide="printer" class="w-4 h-4"></i> طباعة الإيصال
          </button>
        </div>
      </div>
    `;
    if (window.lucide) lucide.createIcons();
  }
  if (modal) modal.classList.remove('hidden');
}

function closeReceiptModal() {
  const modal = document.getElementById('receiptModal');
  if (modal) modal.classList.add('hidden');
}

function printReceipt() {
  const container = document.getElementById('receiptContainer');
  if (!container) { window.print(); return; }

  // Open a minimal print window with just the receipt HTML
  const printWin = window.open('', '_blank', 'width=700,height=900');
  if (!printWin) { window.print(); return; }

  printWin.document.write(`
<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="UTF-8">
  <title>إيصال استلام اشتراك صيانة</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap');
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Cairo', sans-serif; background: #fff; color: #1e293b; padding: 32px; direction: rtl; }
    .receipt { max-width: 600px; margin: auto; border: 2px solid #e2e8f0; border-radius: 16px; padding: 32px; }
    h3 { color: #059669; font-size: 1.25rem; font-weight: 900; }
    p.sub { font-size: 0.75rem; color: #64748b; margin-top: 4px; }
    .badge { display:inline-block; padding: 3px 12px; background:#d1fae5; color:#065f46; border-radius:999px; font-size:0.7rem; font-weight:700; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 16px; border-bottom: 1px solid #e2e8f0; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; font-size: 0.8rem; }
    .label { color: #94a3b8; display: block; margin-bottom: 2px; }
    .value { font-weight: 700; }
    .amount { color: #059669; font-size: 1rem; font-weight: 900; }
    .footer { margin-top: 20px; padding-top: 16px; border-top: 1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; font-size:0.75rem; color:#64748b; }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  ${container.innerHTML}
  <script>window.onload = function() { window.print(); setTimeout(() => window.close(), 500); }<\/script>
</body>
</html>`);
  printWin.document.close();
}

function openPayModal(id) {
  const item = id ? (AppState.collections || []).find(c => c.id === id) : null;
  const modal = document.getElementById('payModal');
  const payForm = document.getElementById('payForm');
  if (payForm) payForm.reset();

  // Reset autocomplete UI
  const searchInput = document.getElementById('payAptSearchInput');
  const badge = document.getElementById('payAptSelectedBadge');
  const dropdown = document.getElementById('payAptDropdown');
  if (searchInput) searchInput.value = '';
  if (badge) badge.classList.add('hidden');
  if (dropdown) dropdown.classList.add('hidden');

  if (item) {
    // Opened from table row — pre-fill everything
    const payId = document.getElementById('payCollectionId');
    const payOwner = document.getElementById('payUnitOwnerText');
    const payAptFee = document.getElementById('payAptFeeText');
    const payAmount = document.getElementById('payAmountInput');
    const payMethod = document.getElementById('payMethodSelect');
    const payNotes = document.getElementById('payNotesInput');

    if (payId) payId.value = item.id;
    if (payOwner) payOwner.textContent = `شقة (${item.unitNumber}) — ${item.ownerName || ''}`;
    if (payAptFee) payAptFee.textContent = `الشهر: ${item.monthYear} · المبلغ: ${item.amount || 0} ج.م · الحالة: ${item.status}`;
    if (searchInput) searchInput.value = `شقة ${item.unitNumber} — ${item.ownerName || ''}`;
    if (badge) badge.classList.remove('hidden');
    if (payAmount) payAmount.value = item.amount || DEFAULT_MONTHLY_FEE;
    if (payMethod) payMethod.value = item.paymentMethod || 'كاش';
    if (payNotes) payNotes.value = item.notes || '';
  }

  if (modal) modal.classList.remove('hidden');
  // Focus search input after open
  setTimeout(() => { if (searchInput && !item) searchInput.focus(); }, 100);
}

function closePayModal() {
  const modal = document.getElementById('payModal');
  if (modal) modal.classList.add('hidden');
  // Reset search state
  const badge = document.getElementById('payAptSelectedBadge');
  if (badge) badge.classList.add('hidden');
}

function openApartmentModal(aptId = null) {
  const modal = document.getElementById('apartmentModal');
  const form = document.getElementById('apartmentForm');
  if (form) form.reset();

  // Reset autocomplete state
  const dropdown = document.getElementById('aptUnitDropdown');
  if (dropdown) dropdown.classList.add('hidden');

  const idInput = document.getElementById('aptIdInput') || document.getElementById('apartmentIdInput');
  const unitInput = document.getElementById('aptUnitInput') || document.getElementById('aptUnitNumberInput') || document.getElementById('apartmentUnitInput');
  const floorInput = document.getElementById('aptFloorInput') || document.getElementById('apartmentFloorInput');
  const ownerInput = document.getElementById('aptOwnerInput') || document.getElementById('aptOwnerNameInput') || document.getElementById('apartmentOwnerInput');
  const phoneInput = document.getElementById('aptPhoneInput') || document.getElementById('apartmentPhoneInput');
  const tenantNameInput = document.getElementById('aptTenantNameInput');
  const tenantPhoneInput = document.getElementById('aptTenantPhoneInput');
  const feeInput = document.getElementById('aptFeeInput') || document.getElementById('aptMonthlyFeeInput') || document.getElementById('apartmentFeeInput');
  const notesInput = document.getElementById('aptNotesInput');

  if (aptId && AppState.apartments) {
    const apt = AppState.apartments.find(a => a.id === aptId || String(a.unitNumber) === String(aptId));
    if (apt) {
      if (idInput) idInput.value = apt.id;
      if (unitInput) unitInput.value = apt.unitNumber;
      if (floorInput) floorInput.value = apt.floor || 1;
      if (ownerInput) ownerInput.value = apt.ownerName || '';
      if (phoneInput) phoneInput.value = apt.phone || '';
      if (tenantNameInput) tenantNameInput.value = apt.tenantName || '';
      if (tenantPhoneInput) tenantPhoneInput.value = apt.tenantPhone || '';
      if (feeInput) feeInput.value = apt.monthlyFee || DEFAULT_MONTHLY_FEE;
      if (notesInput) notesInput.value = apt.notes || '';
    }
  } else {
    if (idInput) idInput.value = '';
    // Focus the search/unit input for quick entry
    setTimeout(() => { if (unitInput) unitInput.focus(); }, 100);
  }

  if (modal) modal.classList.remove('hidden');
}

function closeApartmentModal() {
  const modal = document.getElementById('apartmentModal');
  if (modal) modal.classList.add('hidden');
}

function openExpenseModal(expId = null) {
  const modal = document.getElementById('expenseModal');
  const form = document.getElementById('expenseForm');
  if (form) form.reset();

  const idInput = document.getElementById('expenseIdInput');
  const titleInput = document.getElementById('expenseTitleInput');
  const amountInput = document.getElementById('expenseCostInput') || document.getElementById('expenseAmountInput');
  const dateInput = document.getElementById('expenseDateInput');
  const notesInput = document.getElementById('expenseNotesInput');

  if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);

  // Load categories first, then set value if editing
  loadExpenseCategories().then(() => {
    const categorySelect = document.getElementById('expenseCategorySelect');
    if (expId && AppState.expenses) {
      const exp = AppState.expenses.find(e => e.id === expId);
      if (exp) {
        if (idInput) idInput.value = exp.id;
        if (titleInput) titleInput.value = exp.title || '';
        if (amountInput) amountInput.value = exp.cost || exp.amount || '';
        if (categorySelect) categorySelect.value = exp.category || '';
        if (dateInput) dateInput.value = exp.date || new Date().toISOString().slice(0, 10);
        if (notesInput) notesInput.value = exp.notes || '';
      }
    } else if (idInput) {
      idInput.value = '';
    }
  });

  if (modal) modal.classList.remove('hidden');
}

function closeExpenseModal() {
  const modal = document.getElementById('expenseModal');
  if (modal) modal.classList.add('hidden');
}

// Fetch categories from API and populate both the expense form select and filter dropdown
async function loadExpenseCategories(selectedCat = null) {
  try {
    const res = await fetch('/api/expense-categories');
    if (!res.ok) return;
    const categories = await res.json();

    // Populate expense form select
    const categorySelect = document.getElementById('expenseCategorySelect');
    if (categorySelect) {
      const currentVal = selectedCat || categorySelect.value;
      categorySelect.innerHTML = categories.map(cat =>
        `<option value="${cat}"${cat === currentVal ? ' selected' : ''}>${cat}</option>`
      ).join('');
    }

    // Also refresh the filter dropdown in the expenses tab (keep current filter)
    const filterEl = document.getElementById('expenseCategoryFilter');
    if (filterEl) {
      const currentFilter = filterEl.value;
      filterEl.innerHTML = `<option value="الكل">الكل</option>` +
        categories.map(cat =>
          `<option value="${cat}"${cat === currentFilter ? ' selected' : ''}>${cat}</option>`
        ).join('');
    }

    return categories;
  } catch (err) {
    console.error('Error loading expense categories:', err);
    return [];
  }
}

function openAddCategoryModal() {
  const modal = document.getElementById('addCategoryModal');
  const input = document.getElementById('newCategoryNameInput');
  if (input) input.value = '';
  if (modal) {
    modal.classList.remove('hidden');
    renderCategoryList(); // Load existing categories
    setTimeout(() => { if (input) input.focus(); }, 150);
  }
}

function closeAddCategoryModal() {
  const modal = document.getElementById('addCategoryModal');
  if (modal) modal.classList.add('hidden');
}

// Render the list of categories inside the manage-categories modal
async function renderCategoryList() {
  const container = document.getElementById('categoryListContainer');
  if (!container) return;

  container.innerHTML = '<li class="text-xs text-slate-400 text-center py-3">جار التحميل...</li>';

  try {
    const res = await fetch('/api/expense-categories');
    if (!res.ok) throw new Error('fetch failed');
    const categories = await res.json();

    if (!categories.length) {
      container.innerHTML = '<li class="text-xs text-slate-400 text-center py-4 italic">لا توجد فئات بعد</li>';
      return;
    }

    container.innerHTML = categories.map((cat, i) => `
      <li class="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-rose-300 hover:bg-rose-50 transition-all">
        <span class="flex items-center gap-2 min-w-0">
          <span class="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center text-[10px] font-black shrink-0">${i + 1}</span>
          <span class="text-sm font-semibold text-slate-800 truncate">${cat}</span>
        </span>
        <button
          type="button"
          data-cat="${i}"
          title="حذف الفئة"
          class="cat-delete-btn shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-rose-500 border border-rose-200 bg-white hover:bg-rose-500 hover:text-white hover:border-rose-500 transition-all"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
          حذف
        </button>
      </li>
    `).join('');

    // Store categories array on container for event delegation lookup
    container._categories = categories;

    // Single event listener via delegation (avoids all onclick/string issues)
    container.onclick = (e) => {
      const btn = e.target.closest('.cat-delete-btn');
      if (!btn) return;
      const idx = parseInt(btn.getAttribute('data-cat'), 10);
      const catName = container._categories[idx];
      if (catName) deleteCategory(catName);
    };

  } catch (err) {
    container.innerHTML = '<li class="text-xs text-rose-500 text-center py-3">خطأ في تحميل الفئات</li>';
  }
}

// Delete a category by name
async function deleteCategory(name) {
  if (!name) return;
  try {
    const res = await fetch(`/api/expense-categories/${encodeURIComponent(name)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      Toast.show('حدث خطأ أثناء الحذف', 'error');
      return;
    }
    Toast.show(`تم حذف فئة "${name}"`, 'info');
    await renderCategoryList();
    await loadExpenseCategories();
  } catch (err) {
    Toast.show('خطأ في الاتصال بالخادم', 'error');
  }
}


async function handleAddCategorySubmit() {
  const input = document.getElementById('newCategoryNameInput');
  const name = input ? input.value.trim() : '';
  if (!name) {
    Toast.show('يرجى إدخال اسم الفئة', 'error');
    if (input) input.focus();
    return;
  }
  try {
    const res = await fetch('/api/expense-categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    if (!res.ok) {
      Toast.show(data.error || 'حدث خطأ أثناء إضافة الفئة', 'error');
      return;
    }
    // Clear input and refresh the list inside the modal
    if (input) { input.value = ''; input.focus(); }
    await renderCategoryList();        // refresh modal list
    await loadExpenseCategories(name); // refresh selects in expense form
    Toast.show(`تم إضافة فئة "${name}" بنجاح`, 'success');
  } catch (err) {
    console.error('Error adding category:', err);
    Toast.show('حدث خطأ في الاتصال بالخادم', 'error');
  }
}


function openUserModal(userId = null) {
  const modal = document.getElementById('userModal');
  const form = document.getElementById('userForm');
  if (form) form.reset();

  const idInput = document.getElementById('userIdInput');
  const usernameInput = document.getElementById('userNameInput');
  const passwordInput = document.getElementById('userPassInput');
  const nameInput = document.getElementById('userFullNameInput');
  const roleSelect = document.getElementById('userRoleSelect');
  const permissionInputs = document.querySelectorAll('input[name="userPerm"]');

  if (userId && AppState.users) {
    const usr = AppState.users.find(u => u.id === userId);
    if (usr) {
      if (idInput) idInput.value = usr.id;
      if (usernameInput) usernameInput.value = usr.username || '';
      if (passwordInput) passwordInput.value = usr.password || '';
      if (nameInput) nameInput.value = usr.fullName || '';
      if (roleSelect) roleSelect.value = usr.role || 'user';

      const userPermissions = Array.isArray(usr.permissions) ? usr.permissions : [];
      permissionInputs.forEach(input => {
        input.checked = userPermissions.includes(input.value);
      });
    }
  } else if (idInput) {
    idInput.value = '';
  }

  if (modal) modal.classList.remove('hidden');
}

function closeUserModal() {
  const modal = document.getElementById('userModal');
  if (modal) modal.classList.add('hidden');
}

const FACTORY_RESET_PASSWORD = '123';

function openClearDataModal() {
  const modal = document.getElementById('clearDataModal');
  if (!modal) return;

  const passwordInput = document.getElementById('factoryResetPasswordInput');
  const confirmInput = document.getElementById('clearConfirmInput');
  const actionBtn = document.getElementById('executeClearDataBtn');

  if (passwordInput) passwordInput.value = '';
  if (confirmInput) confirmInput.value = '';
  if (actionBtn) {
    actionBtn.disabled = true;
    actionBtn.classList.add('opacity-50', 'cursor-not-allowed');
    actionBtn.classList.remove('hover:bg-rose-700');
  }

  modal.classList.remove('hidden');
}

function closeClearDataModal() {
  const modal = document.getElementById('clearDataModal');
  if (!modal) return;

  const passwordInput = document.getElementById('factoryResetPasswordInput');
  const confirmInput = document.getElementById('clearConfirmInput');
  const actionBtn = document.getElementById('executeClearDataBtn');

  if (passwordInput) passwordInput.value = '';
  if (confirmInput) confirmInput.value = '';
  if (actionBtn) {
    actionBtn.disabled = true;
    actionBtn.classList.add('opacity-50', 'cursor-not-allowed');
    actionBtn.classList.remove('hover:bg-rose-700');
  }

  modal.classList.add('hidden');
}

function validateClearInput(value) {
  const confirmationText = String(value || '').trim();
  const passwordInput = document.getElementById('factoryResetPasswordInput');
  const password = String(passwordInput ? passwordInput.value : '').trim();
  const actionBtn = document.getElementById('executeClearDataBtn');
  const isValidWord = ['تأكيد', 'مسح', 'confirm', 'clear', 'delete'].includes(confirmationText)
    || ['تأكيد', 'مسح', 'confirm', 'clear', 'delete'].includes(confirmationText.toLowerCase())
    || ['تأكيد', 'مسح', 'confirm', 'clear', 'delete'].includes(confirmationText.toLocaleLowerCase());

  const isValidPassword = password === FACTORY_RESET_PASSWORD;

  if (!actionBtn) return;
  actionBtn.disabled = !(isValidWord && isValidPassword);
  actionBtn.classList.toggle('opacity-50', !isValidWord || !isValidPassword);
  actionBtn.classList.toggle('cursor-not-allowed', !isValidWord || !isValidPassword);
}

async function confirmClearData() {
  openClearDataModal();
}

async function executeClearDataSubmit() {
  const selectedMode = document.querySelector('input[name="clearModeSelect"]:checked');
  const mode = selectedMode ? selectedMode.value : 'transactions';
  const confirmInput = document.getElementById('clearConfirmInput');
  const passwordInput = document.getElementById('factoryResetPasswordInput');

  if (!confirmInput || !passwordInput) {
    Toast.show('نموذج المسح غير متوفر', 'error');
    return;
  }

  const confirmValue = confirmInput.value.trim();
  const passwordValue = passwordInput.value.trim();
  const normalizedConfirm = confirmValue.toLowerCase();

  if (!['تأكيد', 'مسح', 'confirm', 'clear', 'delete'].includes(confirmValue) && !['تأكيد', 'مسح', 'confirm', 'clear', 'delete'].includes(normalizedConfirm)) {
    Toast.show('يرجى كتابة كلمة التفعيل: مسح أو تأكيد', 'error');
    return;
  }

  if (passwordValue !== FACTORY_RESET_PASSWORD) {
    Toast.show('كلمة مرور إعادة ضبط المصنع غير صحيحة', 'error');
    return;
  }

  const modeLabel = mode === 'full_reset' ? 'إعادة ضبط المصنع الكامل' : 'مسح بيانات التشغيل الحالي';

  try {
    const res = await fetch('/api/clear-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode })
    });
    const data = await res.json();

    if (res.ok) {
      Toast.show(`${data.message || 'تم المسح بنجاح'} • ${modeLabel}`, 'success');
      closeClearDataModal();
      await refreshAllData();
      if (AppState.currentUser && AppState.currentUser.username === 'admin') {
        sessionStorage.setItem('bldg_user', JSON.stringify(AppState.currentUser));
      }
    } else {
      Toast.show(data.error || 'حدث خطأ أثناء تنفيذ المسح', 'error');
    }
  } catch (err) {
    Toast.show('تعذر الاتصال بالسيرفر لتنفيذ المسح', 'error');
  }
}

// --- FORM SUBMIT HANDLER FUNCTIONS ---

async function handleSignupSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();

  const payload = {
    username: document.getElementById('signupUsername')?.value?.trim(),
    password: document.getElementById('signupPassword')?.value,
    fullName: document.getElementById('signupFullName')?.value?.trim(),
    phone: document.getElementById('signupPhone')?.value?.trim(),
    unitNumber: document.getElementById('signupUnitNumber')?.value?.trim(),
    ownerName: document.getElementById('signupOwnerName')?.value?.trim(),
    tenantName: document.getElementById('signupTenantName')?.value?.trim(),
    tenantPhone: document.getElementById('signupTenantPhone')?.value?.trim(),
    floor: document.getElementById('signupFloor')?.value,
    notes: document.getElementById('signupNotes')?.value?.trim(),
    role: 'resident'
  };

  if (!payload.username || !payload.password || !payload.fullName) {
    Toast.show('يرجى تعبئة اسم المستخدم وكلمة المرور والاسم الكامل', 'error');
    return;
  }

  try {
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'تعذر إرسال طلب التسجيل');
    }

    Toast.show(data.message || 'تم إرسال طلب التسجيل بنجاح', 'success');
    closeSignupModal();
  } catch (err) {
    Toast.show(err.message || 'تعذر الاتصال بالسيرفر', 'error');
  }
}

async function approveUser(id) {
  try {
    const res = await fetch(`/api/users/${id}/approve`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'تعذرت الموافقة على المستخدم');
    }

    Toast.show('تمت الموافقة على حساب المستخدم بنجاح', 'success');
    await refreshAllData();
    renderUsersTable();
  } catch (err) {
    Toast.show(err.message || 'تعذر تنفيذ الموافقة', 'error');
  }
}

async function handleUserSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const id = document.getElementById('userIdInput')?.value;
  const username = document.getElementById('userNameInput')?.value;
  const password = document.getElementById('userPassInput')?.value;
  const fullName = document.getElementById('userFullNameInput')?.value;
  const role = document.getElementById('userRoleSelect')?.value;
  const selectedPermissions = Array.from(document.querySelectorAll('input[name="userPerm"]:checked')).map(input => input.value);

  if (!username) {
    Toast.show('اسم المستخدم مطلوب', 'error');
    return;
  }

  const permissions = role === 'admin' && selectedPermissions.length === 0
    ? ['dashboard', 'collections', 'expenses', 'apartments', 'reports', 'users', 'resident_portal', 'cameras']
    : selectedPermissions;

  const payload = { username, password, fullName, role, permissions };

  try {
    const url = id ? `/api/users/${id}` : '/api/users';
    const method = id ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      Toast.show(id ? 'تم تحديث بيانات المستخدم' : 'تم إضافة المستخدم بنجاح', 'success');
      closeUserModal();
      await refreshAllData();
      renderUsersTable();
    } else {
      const data = await res.json();
      Toast.show(data.error || 'حدث خطأ أثناء حفظ المستخدم', 'error');
    }
  } catch (err) {
    Toast.show('تعذر الاتصال بالسيرفر', 'error');
  }
}

async function handleApartmentSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();

  // Read from the actual IDs present in the HTML modal
  const id = document.getElementById('aptIdInput')?.value?.trim();
  const unitNumber = document.getElementById('aptUnitInput')?.value?.trim();
  const floor = document.getElementById('aptFloorInput')?.value?.trim();
  const ownerName = document.getElementById('aptOwnerInput')?.value?.trim();
  const phone = document.getElementById('aptPhoneInput')?.value?.trim();
  const tenantName = document.getElementById('aptTenantNameInput')?.value?.trim();
  const tenantPhone = document.getElementById('aptTenantPhoneInput')?.value?.trim();
  const monthlyFee = document.getElementById('aptFeeInput')?.value?.trim();
  const notes = document.getElementById('aptNotesInput')?.value?.trim();

  if (!unitNumber || !ownerName) {
    Toast.show('يرجى تزويد رقم الشقة واسم المالك', 'error');
    return;
  }

  const payload = { unitNumber, floor, ownerName, phone, tenantName, tenantPhone, monthlyFee, notes };

  try {
    const url = id ? `/api/apartments/${id}` : '/api/apartments';
    const method = id ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      Toast.show(id ? 'تم تحديث الشقة بنجاح' : 'تم إضافة الشقة بنجاح', 'success');
      closeApartmentModal();
      await refreshAllData();
      renderApartmentsTable();
    } else {
      const data = await res.json();
      Toast.show(data.error || 'حدث خطأ أثناء حفظ الشقة', 'error');
    }
  } catch (err) {
    Toast.show('تعذر الاتصال بالسيرفر', 'error');
  }
}


async function handleExpenseSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const form = document.getElementById('expenseForm');
  if (!form) return;
  const formData = new FormData(form);

  try {
    const id = document.getElementById('expenseIdInput')?.value;
    const url = id ? `/api/expenses/${id}` : '/api/expenses';
    const method = id ? 'PUT' : 'POST';

    const res = await fetch(url, { method, body: formData });
    if (res.ok) {
      const isOwnerObligation = !id && formData.get('collectFromOwners') === 'true';
      Toast.show(id
        ? 'تم تحديث المصروف بنجاح'
        : (isOwnerObligation
          ? 'تم تسجيل التزامات الشقق فقط؛ تُضاف المبالغ إلى الخزنة عند تحصيلها'
          : 'تم تسجيل المصروف بنجاح'), 'success');
      closeExpenseModal();
      await refreshAllData();
      renderExpensesTable();
    } else {
      const data = await res.json();
      Toast.show(data.error || 'حدث خطأ أثناء حفظ المصروف', 'error');
    }
  } catch (err) {
    Toast.show('تعذر الاتصال بالسيرفر', 'error');
  }
}

async function handlePaymentSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const id = document.getElementById('payCollectionId')?.value;
  const amount = document.getElementById('payAmountInput')?.value;
  const paymentMethod = document.getElementById('payMethodSelect')?.value;
  const notes = document.getElementById('payNotesInput')?.value;

  try {
    const res = await fetch('/api/collections/pay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, amount, paymentMethod, notes })
    });
    if (res.ok) {
      Toast.show('تم اعتماد تسديد الاشتراك بنجاح', 'success');
      closePayModal();
      await refreshAllData();
      if (id) openReceiptModal(id);
    } else {
      const data = await res.json();
      Toast.show(data.error || 'فشل التسديد', 'error');
    }
  } catch (err) {
    Toast.show('تعذر الاتصال بالسيرفر', 'error');
  }
}

async function handleBuildingSettingsSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const boardTitle = document.getElementById('settingBoardTitle')?.value?.trim();
  const treasurerName = document.getElementById('settingTreasurerName')?.value?.trim();
  const totalUnitsRaw = document.getElementById('settingTotalUnits')?.value;
  const treasuryRaw = document.getElementById('settingTreasuryInitial')?.value;
  const address = document.getElementById('settingBuildingAddress')?.value?.trim();
  const maintenanceStartMonth = document.getElementById('settingMaintenanceStartMonth')?.value || null;

  // Allow any numeric value (including 0 and negatives); keep existing if blank
  const treasuryInitial = treasuryRaw !== '' && treasuryRaw !== null && !isNaN(Number(treasuryRaw))
    ? Number(treasuryRaw)
    : (AppState.buildingInfo?.treasuryInitial ?? 0);

  const totalUnits = totalUnitsRaw !== '' ? Number(totalUnitsRaw) : (AppState.buildingInfo?.totalUnits ?? 0);

  try {
    const res = await fetch('/api/building-info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        boardTitle, treasurerName, totalUnits,
        treasuryInitial, address, maintenanceStartMonth
      })
    });
    if (res.ok) {
      const data = await res.json();
      AppState.buildingInfo = data.buildingInfo || {};
      updateMaintenanceStartBadge(maintenanceStartMonth);
      // Update the field to show the actual saved value
      const ti = document.getElementById('settingTreasuryInitial');
      if (ti) ti.value = AppState.buildingInfo.treasuryInitial ?? '';
      Toast.show(`✅ تم الحفظ — الرصيد الافتتاحي: ${Number(treasuryInitial).toLocaleString('ar-EG')} ج.م`, 'success');
      await refreshAllData();
    } else {
      const err = await res.json();
      Toast.show(err.error || 'خطأ في حفظ الإعدادات', 'error');
    }
  } catch (err) {
    Toast.show('خطأ في حفظ الإعدادات', 'error');
  }
}

/** Updates the amber badge showing the saved maintenance start month in Arabic */
function updateMaintenanceStartBadge(monthVal) {
  const badge = document.getElementById('maintenanceStartBadge');
  if (!badge) return;
  if (!monthVal) { badge.classList.add('hidden'); badge.innerHTML = ''; return; }
  const [y, m] = monthVal.split('-');
  const arabicMonths = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const monthName = arabicMonths[parseInt(m, 10) - 1] || m;
  badge.classList.remove('hidden');
  badge.innerHTML = `<span class="block text-[10px] text-amber-600 font-bold">بداية الصيانة</span><span class="text-sm">${monthName} ${y}</span>`;
}

async function handleResidentPaymentSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const form = document.getElementById('residentPaymentForm');
  if (!form) return;

  const unitInput = document.getElementById('resUnitNumberInput');
  const monthSelect = document.getElementById('resMonthSelect');
  const currentMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  if (unitInput) {
    const savedUnit = AppState.currentUser ? (AppState.currentUser.unitNumber || '') : '';
    unitInput.value = (unitInput.value || savedUnit).trim();
  }
  if (monthSelect && (!monthSelect.value || monthSelect.value.trim() === '')) {
    monthSelect.value = currentMonth;
  }
  updateResidentPaymentAmount();
  if (!document.getElementById('resCollectionSelect')?.value) {
    const month = monthSelect?.value || '';
    const amount = Number(document.getElementById('resAmountInput')?.value);
    const awaitingReview = new Set((AppState.residentData?.submissions || [])
      .filter(submission => submission.collectionId && !['\u0645\u0642\u0628\u0648\u0644', '\u0645\u0631\u0641\u0648\u0636'].includes(submission.status))
      .map(submission => String(submission.collectionId)));
    const eligible = (AppState.residentData?.collections || []).filter(item => item.monthYear === month
      && item.status !== '\u062a\u0645 \u0627\u0644\u062f\u0641\u0639' && !awaitingReview.has(String(item.id)));
    const sameAmount = eligible.filter(item => Number(item.amount) === amount);
    Toast.show(sameAmount.length > 1
      ? '\u0647\u0646\u0627\u0643 \u0623\u0643\u062b\u0631 \u0645\u0646 \u0627\u0644\u062a\u0632\u0627\u0645 \u0628\u0646\u0641\u0633 \u0627\u0644\u0645\u0628\u0644\u063a \u0641\u064a \u0647\u0630\u0627 \u0627\u0644\u0634\u0647\u0631. \u062a\u0648\u0627\u0635\u0644 \u0645\u0639 \u0627\u0644\u0625\u062f\u0627\u0631\u0629 \u0644\u062a\u062d\u062f\u064a\u062f \u0627\u0644\u0628\u0646\u062f.'
      : '\u0627\u062e\u062a\u0631 \u0634\u0647\u0631\u064b\u0627 \u0645\u0633\u062a\u062d\u0642\u064b\u0627 \u0648\u0627\u0643\u062a\u0628 \u0645\u0628\u0644\u063a \u0623\u062d\u062f \u0627\u0644\u0627\u0644\u062a\u0632\u0627\u0645\u0627\u062a \u0627\u0644\u0643\u0627\u0645\u0644\u0629 \u0644\u0647\u0630\u0627 \u0627\u0644\u0634\u0647\u0631.', 'error');
    return;
  }

  const formData = new FormData(form);
  if (AppState.currentUser && AppState.currentUser.id) {
    formData.set('userId', AppState.currentUser.id);
  }
  if (unitInput && unitInput.value) {
    formData.set('unitNumber', unitInput.value);
  }
  if (monthSelect && monthSelect.value) {
    formData.set('monthYear', monthSelect.value);
  }

  try {
    const res = await fetch('/api/resident/submit-payment', { method: 'POST', body: formData });
    const data = await res.json().catch(() => ({}));

    if (res.ok) {
      Toast.show('تم إرسال إيصال السداد للمراجعة بنجاح', 'success');
      form.reset();
      if (unitInput) unitInput.value = AppState.currentUser ? (AppState.currentUser.unitNumber || '') : '';
      renderResidentPortal();
    } else {
      Toast.show(data.error || 'تعذر الإرسال', 'error');
    }
  } catch (err) {
    Toast.show('تعذر الاتصال بالسيرفر', 'error');
  }
}

async function handleRejectFormSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const submissionId = document.getElementById('rejectSubmissionId')?.value;
  const rejectionReason = document.getElementById('rejectionReasonInput')?.value;

  try {
    const res = await fetch('/api/collector/review-submission', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ submissionId, status: 'مرفوض', rejectionReason })
    });
    if (res.ok) {
      Toast.show('تم رفض الإيصال وإشعار الساكن بنجاح', 'info');
      const rejectModal = document.getElementById('rejectModal');
      if (rejectModal) rejectModal.classList.add('hidden');
      await refreshAllData();
    }
  } catch (err) {
    Toast.show('حدث خطأ في معالجة الرفض', 'error');
  }
}

// --- HIKVISION CAMERA MANAGEMENT FUNCTIONS ---
AppState.jsmpegPlayers = AppState.jsmpegPlayers || {};
let cameraStreamRenderId = 0;
let cameraGridRenderPromise = null;
let cameraGridRenderQueued = false;

function renderCamerasGrid() {
  if (cameraGridRenderPromise) {
    cameraGridRenderQueued = true;
    return cameraGridRenderPromise;
  }

  const renderPromise = renderCamerasGridOnce();
  cameraGridRenderPromise = renderPromise;
  return renderPromise.finally(() => {
    if (cameraGridRenderPromise !== renderPromise) return;
    cameraGridRenderPromise = null;
    if (cameraGridRenderQueued) {
      cameraGridRenderQueued = false;
      void renderCamerasGrid();
    }
  });
}

async function renderCamerasGridOnce() {
  const renderId = ++cameraStreamRenderId;
  const container = document.getElementById('camerasGridContainer');
  if (!container) return;

  // Destroy previous JSMpeg players
  Object.values(AppState.jsmpegPlayers).forEach(player => {
    try { if (player && player.destroy) player.destroy(); } catch (e) { }
  });
  AppState.jsmpegPlayers = {};

  const gridClasses = {
    '1x1': 'grid grid-cols-1 gap-6',
    '2x2': 'grid grid-cols-1 md:grid-cols-2 gap-6',
    '3x3': 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'
  };

  container.className = gridClasses[AppState.cameraGridMode || '2x2'] || gridClasses['2x2'];

  if (!AppState.cameras || AppState.cameras.length === 0) {
    container.innerHTML = `
      <div class="col-span-full text-center py-12 bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
        <i data-lucide="video-off" class="w-12 h-12 text-slate-300 mx-auto mb-3"></i>
        <h3 class="font-bold text-slate-700 text-base">لا توجد كاميرات مراقبة مضافة</h3>
        <p class="text-xs text-slate-400 mt-1 mb-4">اضغط على زر "إضافة كاميرا Hikvision جديدة" لإضافة كاميرا بث حي</p>
        <button onclick="openCameraModal()" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs inline-flex items-center gap-2 shadow-sm">
          <i data-lucide="plus-circle" class="w-4 h-4"></i>
          إضافة كاميرا الآن
        </button>
      </div>
    `;
    if (window.lucide && typeof lucide.createIcons === 'function') {
      lucide.createIcons();
    }
    return;
  }

  container.innerHTML = AppState.cameras.map(cam => {
    const isOnline = cam.enabled !== false;
    const streamUrl = cam.streamUrl || '';
    const isRtsp = streamUrl.toLowerCase().startsWith('rtsp://');

    return `
      <div class="glass-card rounded-2xl overflow-hidden border border-slate-700 shadow-md flex flex-col bg-slate-900 text-white">
        <!-- Feed Header Bar -->
        <div class="p-3 bg-slate-800/90 flex items-center justify-between border-b border-slate-700/80">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}"></span>
            <div>
              <h4 class="font-bold text-xs text-white leading-tight">${Formatter.escapeHtml(cam.title)}</h4>
              <p class="text-[10px] text-slate-400">${Formatter.escapeHtml(cam.location || 'Hikvision NVR')}</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="px-2 py-0.5 rounded text-[10px] font-mono ${isOnline ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/50' : 'bg-rose-950/80 text-rose-400 border border-rose-800/50'} font-bold">
              ${isOnline ? '🔴 LIVE' : 'OFFLINE'}
            </span>
            <button onclick="openCameraModal('${cam.id}')" class="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-700 transition" title="تعديل">
              <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
            </button>
            <button onclick="deleteCamera('${cam.id}')" class="p-1 text-slate-400 hover:text-rose-400 rounded hover:bg-slate-700 transition" title="حذف">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        <!-- Camera Stream Viewport -->
        <div id="cam-viewport-${cam.id}" class="relative bg-black h-56 sm:h-64 flex items-center justify-center overflow-hidden group">
          ${isOnline ? (
        isRtsp ? `
              <div id="overlay-${cam.id}" class="absolute inset-0 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center z-10">
                <div class="w-8 h-8 border-4 border-white/10 border-l-emerald-500 rounded-full animate-spin mb-3"></div>
                <span class="text-xs text-slate-300 font-bold">جاري الاتصال بالكاميرا...</span>
              </div>
              <canvas id="canvas-cam-${cam.id}" class="w-full h-full object-contain"></canvas>
              <div class="absolute bottom-2 left-2 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-lg text-[10px] font-mono text-emerald-400 flex items-center gap-2 border border-white/10">
                <span>RTSP Stream</span>
                <span>•</span>
                <span>WebSocket</span>
              </div>
            ` : `
              <img src="${Formatter.escapeHtml(streamUrl)}" alt="${Formatter.escapeHtml(cam.title)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=800&auto=format&fit=crop';">
              <div class="absolute bottom-2 left-2 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-lg text-[10px] font-mono text-emerald-400 flex items-center gap-2 border border-white/10">
                <span>FPS: ${cam.fps || 30}</span>
                <span>•</span>
                <span>1080P HD</span>
                <span>•</span>
                <span>${Formatter.escapeHtml(cam.type || 'ISAPI')}</span>
              </div>
            `
      ) : `
            <div class="text-center p-4">
              <i data-lucide="video-off" class="w-10 h-10 text-slate-600 mx-auto mb-2"></i>
              <p class="text-xs text-slate-400 font-bold">البث المباشر متوقف حالياً</p>
              <button onclick="toggleCameraEnabled('${cam.id}')" class="mt-3 px-3 py-1 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 transition">تفعيل البث</button>
            </div>
          `}
        </div>

        <!-- Camera Toolbar Footer -->
        <div class="p-3 bg-slate-800/80 flex items-center justify-between text-xs text-slate-300 border-t border-slate-700/80">
          <div class="flex items-center gap-2">
            <button onclick="toggleCameraEnabled('${cam.id}')" class="px-2.5 py-1 rounded-lg ${isOnline ? 'bg-rose-900/40 text-rose-300 border border-rose-700/50 hover:bg-rose-800/50' : 'bg-emerald-900/40 text-emerald-300 border border-emerald-700/50 hover:bg-emerald-800/50'} text-[11px] font-bold transition">
              ${isOnline ? 'إيقاف البث' : 'تشغيل البث'}
            </button>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-[10px] text-slate-400 font-mono">القناة: ${cam.channel || 1}</span>
          </div>
        </div>
      </div>
    `;
  }).join('');

  // rtsp-relay's browser helper requires player creation to be sequential.
  // Reuse Canvas2D to avoid exhausting the browser's limited WebGL contexts.
  for (const cam of AppState.cameras) {
    if (renderId !== cameraStreamRenderId) return;
    if (cam.enabled !== false && cam.streamUrl && cam.streamUrl.toLowerCase().startsWith('rtsp://')) {
      const viewport = document.getElementById(`cam-viewport-${cam.id}`);
      const overlay = document.getElementById(`overlay-${cam.id}`);
      const oldCanvas = document.getElementById(`canvas-cam-${cam.id}`);

      if (!viewport || !oldCanvas) continue;

      // Remove old canvas and create fresh one (avoids stale WebGL context, like reference app)
      oldCanvas.remove();
      const canvas = document.createElement('canvas');
      canvas.id = `canvas-cam-${cam.id}`;
      canvas.className = 'w-full h-full object-contain';
      viewport.appendChild(canvas);

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/api/cameras/live?cameraId=${encodeURIComponent(cam.id)}`;

      if (typeof window.loadPlayer === 'function') {
        // Use loadPlayer from rtsp-relay/browser (same as reference Hikvision app)
        try {
          const player = await window.loadPlayer({
          url: wsUrl,
          canvas: canvas,
          disableGl: true,
          disconnectThreshold: 15000,
          onSourceEstablished: () => {
            if (renderId !== cameraStreamRenderId) return;
            console.log(`Stream established for ${cam.title}`);
            if (overlay) overlay.style.display = 'none';
          },
          onDisconnect: () => {
            if (renderId !== cameraStreamRenderId) return;
            console.warn(`Stream disconnected for ${cam.title}`);
            if (overlay) {
              overlay.style.display = 'flex';
              overlay.innerHTML = `
                <i data-lucide="wifi-off" class="w-8 h-8 text-rose-400 mb-3"></i>
                <span class="text-xs text-rose-300 font-bold">انقطع الاتصال بالكاميرا</span>
                <button onclick="renderCamerasGrid()" class="mt-3 px-3 py-1 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 transition">إعادة الاتصال</button>
              `;
              if (window.lucide) lucide.createIcons();
            }
          }
          });
          if (renderId !== cameraStreamRenderId) {
            player?.destroy?.();
            return;
          }
          AppState.jsmpegPlayers[cam.id] = player;
        } catch (err) {
          console.error('Error starting stream for', cam.title, err);
          if (overlay) {
            overlay.innerHTML = `
              <i data-lucide="alert-triangle" class="w-8 h-8 text-amber-400 mb-3"></i>
              <span class="text-xs text-amber-300 font-bold">فشل الاتصال بالكاميرا</span>
              <p class="text-[10px] text-slate-400 mt-1">تأكد من أن رابط RTSP صحيح والكاميرا متصلة بالشبكة</p>
              <button onclick="renderCamerasGrid()" class="mt-3 px-3 py-1 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 transition">إعادة المحاولة</button>
            `;
            if (window.lucide) lucide.createIcons();
          }
        }
      } else if (typeof JSMpeg !== 'undefined') {
        // Fallback: use JSMpeg directly if loadPlayer is not available
        try {
          AppState.jsmpegPlayers[cam.id] = new JSMpeg.Player(wsUrl, {
            canvas: canvas,
            disableGl: true,
            onSourceEstablished: () => {
              if (overlay) overlay.style.display = 'none';
            }
          });
        } catch (err) {
          console.error('Error starting JSMpeg player for', cam.title, err);
        }
      }
    }
  }

  if (window.lucide && typeof lucide.createIcons === 'function') {
    lucide.createIcons();
  }
}

function setCameraGrid(gridMode) {
  AppState.cameraGridMode = gridMode;
  renderCamerasGrid();
}

function openCameraModal(camId = null) {
  const modal = document.getElementById('cameraModal');
  const form = document.getElementById('cameraForm');
  if (form) form.reset();

  const idInput = document.getElementById('cameraIdInput');
  const titleInput = document.getElementById('cameraTitleInput');
  const locationInput = document.getElementById('cameraLocationInput');
  const typeSelect = document.getElementById('cameraTypeSelect');
  const streamUrlInput = document.getElementById('cameraStreamUrlInput');
  const userInput = document.getElementById('cameraUserInput');
  const passInput = document.getElementById('cameraPassInput');
  const enabledCheck = document.getElementById('cameraEnabledCheck');

  if (camId && AppState.cameras) {
    const cam = AppState.cameras.find(c => c.id === camId);
    if (cam) {
      if (idInput) idInput.value = cam.id;
      if (titleInput) titleInput.value = cam.title || '';
      if (locationInput) locationInput.value = cam.location || '';
      if (typeSelect) typeSelect.value = cam.type || 'hikvision_isapi';
      if (streamUrlInput) streamUrlInput.value = cam.streamUrl || '';
      if (userInput) userInput.value = cam.username || 'admin';
      if (passInput) passInput.value = cam.password || '';
      if (enabledCheck) enabledCheck.checked = cam.enabled !== false;
    }
  } else {
    if (idInput) idInput.value = '';
    if (userInput) userInput.value = '';
    if (enabledCheck) enabledCheck.checked = true;
  }

  if (modal) modal.classList.remove('hidden');
}

function closeCameraModal() {
  const modal = document.getElementById('cameraModal');
  if (modal) modal.classList.add('hidden');
}

async function fetchCameraMutation(url, options) {
  const maxConflictRetries = 2;
  let response;

  for (let attempt = 0; attempt <= maxConflictRetries; attempt++) {
    response = await fetch(url, options);
    if (response.status !== 409) return response;

    const body = await response.clone().json().catch(() => ({}));
    const isStateConflict = /database changed during this request/i.test(body.error || '');
    if (!isStateConflict || attempt === maxConflictRetries) return response;

    await new Promise(resolve => setTimeout(resolve, 150 * (attempt + 1)));
  }

  return response;
}

async function handleCameraSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();

  const id = document.getElementById('cameraIdInput')?.value;
  const title = document.getElementById('cameraTitleInput')?.value;
  const location = document.getElementById('cameraLocationInput')?.value;
  const type = document.getElementById('cameraTypeSelect')?.value;
  const streamUrl = document.getElementById('cameraStreamUrlInput')?.value;
  const username = document.getElementById('cameraUserInput')?.value;
  const password = document.getElementById('cameraPassInput')?.value;
  const enabled = document.getElementById('cameraEnabledCheck')?.checked;

  if (!title || !streamUrl) {
    Toast.show('يرجى ملء اسم الكاميرا ورابط البث', 'error');
    return;
  }

  const payload = { title, location, type, streamUrl, username, enabled };
  if (password) payload.password = password;

  try {
    const url = id ? `/api/cameras/${id}` : '/api/cameras';
    const method = id ? 'PUT' : 'POST';

    const res = await fetchCameraMutation(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      Toast.show(id ? 'تم تحديث بيانات الكاميرا بنجاح' : 'تم إضافة كاميرا Hikvision جديدة بنجاح', 'success');
      closeCameraModal();
      await refreshAllData();
    } else {
      const err = await res.json();
      Toast.show(err.error || 'حدث خطأ أثناء حفظ الكاميرا', 'error');
    }
  } catch (err) {
    Toast.show('تعذر الاتصال بالسيرفر لحفظ الكاميرا', 'error');
  }
}

async function deleteCamera(camId) {
  if (!window.confirm('هل أنت تأكد من حذف هذه الكاميرا من النظام؟')) return;
  try {
    const res = await fetchCameraMutation(`/api/cameras/${camId}`, { method: 'DELETE' });
    if (res.ok) {
      Toast.show('تم حذف الكاميرا بنجاح', 'info');
      await refreshAllData();
    } else {
      const err = await res.json();
      Toast.show(err.error || 'تعذر حذف الكاميرا', 'error');
    }
  } catch (err) {
    Toast.show('حدث خطأ أثناء حذف الكاميرا', 'error');
  }
}

async function toggleCameraEnabled(camId) {
  const cam = (AppState.cameras || []).find(c => c.id === camId);
  if (!cam) return;
  try {
    const res = await fetchCameraMutation(`/api/cameras/${camId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !cam.enabled })
    });
    if (res.ok) {
      Toast.show(cam.enabled ? 'تم إيقاف بث الكاميرا' : 'تم تفعيل بث الكاميرا', 'info');
      await refreshAllData();
    }
  } catch (err) {
    Toast.show('حدث خطأ في تغيير حالة الكاميرا', 'error');
  }
}

// Global Window Exports
window.openApartmentModal = openApartmentModal;
window.closeApartmentModal = closeApartmentModal;
window.openExpenseModal = openExpenseModal;
window.closeExpenseModal = closeExpenseModal;
window.openAddCategoryModal = openAddCategoryModal;
window.closeAddCategoryModal = closeAddCategoryModal;
window.handleAddCategorySubmit = handleAddCategorySubmit;
window.loadExpenseCategories = loadExpenseCategories;
window.renderCategoryList = renderCategoryList;
window.deleteCategory = deleteCategory;
window.openUserModal = openUserModal;
window.closeUserModal = closeUserModal;
window.openClearDataModal = openClearDataModal;
window.closeClearDataModal = closeClearDataModal;
window.validateClearInput = validateClearInput;
window.executeClearDataSubmit = executeClearDataSubmit;
window.confirmClearData = confirmClearData;
window.deleteUser = deleteUser;
window.deleteApartment = deleteApartment;
window.deleteExpense = deleteExpense;
window.deleteCollection = deleteCollection;
window.quickPayCollection = quickPayCollection;
window.markUnpaid = markUnpaid;
window.openReceiptModal = openReceiptModal;
window.closeReceiptModal = closeReceiptModal;
window.printReceipt = printReceipt;

// ── Professional Image Lightbox ──────────────────────────────────────
function openProofImageLightbox(url, title, subtitle) {
  const lb = document.getElementById('proofImageLightbox');
  const img = document.getElementById('lightboxImage');
  const skel = document.getElementById('lightboxSkeleton');
  const dlBtn = document.getElementById('lightboxDownloadBtn');
  const ttl = document.getElementById('lightboxTitle');
  const sub = document.getElementById('lightboxSubtitle');
  if (!lb || !img) return;

  // Reset skeleton
  skel.classList.remove('hidden');
  skel.innerHTML = `
    <div class="flex flex-col items-center gap-3">
      <div class="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
      <span class="text-slate-400 text-xs">جار تحميل الصورة...</span>
    </div>`;

  img.src = url;
  if (dlBtn) { dlBtn.href = url; }
  if (ttl) ttl.textContent = title || 'إيصال التحويل';
  if (sub) sub.textContent = subtitle || 'صورة إثبات السداد';

  lb.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  if (window.lucide) lucide.createIcons();

  // ESC to close
  lb._escHandler = (e) => { if (e.key === 'Escape') closeProofImageLightbox(); };
  document.addEventListener('keydown', lb._escHandler);
}

function closeProofImageLightbox(e) {
  if (e && e.target !== document.getElementById('proofImageLightbox')) return;
  const lb = document.getElementById('proofImageLightbox');
  if (!lb) return;
  lb.classList.add('hidden');
  document.body.style.overflow = '';
  const img = document.getElementById('lightboxImage');
  if (img) img.src = '';
  if (lb._escHandler) document.removeEventListener('keydown', lb._escHandler);
}

window.openProofImageLightbox = openProofImageLightbox;
window.closeProofImageLightbox = closeProofImageLightbox;
window.openPayModal = openPayModal;
window.closePayModal = closePayModal;
window.handlePayAptSearch = handlePayAptSearch;
window.selectPayApt = selectPayApt;
window.handleLevyAptSearch = handleLevyAptSearch;
window.selectLevyApt = selectLevyApt;
window.toggleLevyFields = toggleLevyFields;
window.selectPresetUnits = selectPresetUnits;
window.recalculateLevyBreakdown = recalculateLevyBreakdown;
window.handleAptUnitSearch = handleAptUnitSearch;
window.selectAptUnit = selectAptUnit;
window.exportCollectionsCSV = exportCollectionsCSV;
window.loadBuildingSettings = loadBuildingSettings;
// ── Approve a resident payment submission ──────────────────────────────
async function approveSubmission(submissionId) {
  if (!submissionId) return;
  try {
    const res = await fetch('/api/collector/review-submission', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ submissionId, status: 'مقبول' })
    });
    const data = await res.json();
    if (res.ok) {
      Toast.show('✅ تم قبول واعتماد الإيصال بنجاح', 'success');
      await refreshAllData();
      // Force refresh the pending submissions table regardless of active tab
      if (typeof renderPendingSubmissionsTable === 'function') renderPendingSubmissionsTable();
    } else {
      Toast.show(data.error || 'حدث خطأ أثناء القبول', 'error');
    }
  } catch (err) {
    Toast.show('خطأ في الاتصال بالخادم', 'error');
  }
}

// ── Open reject modal for a submission ────────────────────────────────
function openRejectModal(submissionId) {
  if (!submissionId) return;

  // Remove any existing reject modal
  const existing = document.getElementById('rejectSubmissionModal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'rejectSubmissionModal';
  modal.className = 'fixed inset-0 z-[9998] flex items-center justify-center p-4';
  modal.style.cssText = 'background: rgba(0,0,0,0.6); backdrop-filter: blur(8px);';
  modal.innerHTML = `
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-5" onclick="event.stopPropagation()">
      <div class="flex items-center gap-3 pb-4 border-b border-slate-100">
        <div class="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#e11d48" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
          </svg>
        </div>
        <div>
          <h3 class="font-black text-slate-800 text-base">رفض الإيصال</h3>
          <p class="text-xs text-slate-400 mt-0.5">يرجى كتابة سبب الرفض لإبلاغ الساكن</p>
        </div>
      </div>

      <div class="space-y-2">
        <label class="text-xs font-bold text-slate-700">سبب الرفض <span class="text-rose-500">*</span></label>
        <textarea id="rejectReasonInput" rows="3" placeholder="مثال: الصورة غير واضحة / المبلغ غير مطابق..."
          class="w-full px-4 py-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-rose-400 resize-none bg-slate-50"></textarea>
      </div>

      <div class="flex items-center gap-3 pt-1">
        <button onclick="submitRejection('${submissionId}')"
          class="flex-1 py-3 bg-rose-500 hover:bg-rose-600 text-white font-bold rounded-xl text-sm transition flex items-center justify-center gap-2 shadow-sm">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
          </svg>
          تأكيد الرفض
        </button>
        <button onclick="document.getElementById('rejectSubmissionModal').remove()"
          class="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm transition">
          إلغاء
        </button>
      </div>
    </div>
  `;
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
  document.body.appendChild(modal);

  // Focus textarea
  setTimeout(() => document.getElementById('rejectReasonInput')?.focus(), 100);
}

async function submitRejection(submissionId) {
  const reason = document.getElementById('rejectReasonInput')?.value.trim();
  if (!reason) {
    Toast.show('يرجى كتابة سبب الرفض', 'error');
    return;
  }
  try {
    const res = await fetch('/api/collector/review-submission', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ submissionId, status: 'مرفوض', rejectionReason: reason })
    });
    const data = await res.json();
    if (res.ok) {
      document.getElementById('rejectSubmissionModal')?.remove();
      Toast.show('تم رفض الإيصال وإبلاغ الساكن', 'info');
      await refreshAllData();
      // Force refresh the pending submissions table regardless of active tab
      if (typeof renderPendingSubmissionsTable === 'function') renderPendingSubmissionsTable();
    } else {
      Toast.show(data.error || 'حدث خطأ أثناء الرفض', 'error');
    }
  } catch (err) {
    Toast.show('خطأ في الاتصال بالخادم', 'error');
  }
}

window.approveSubmission = approveSubmission;
window.openRejectModal = openRejectModal;
window.submitRejection = submitRejection;

window.renderCollectorPendingQueue = renderCollectorPendingQueue;
window.renderPendingSubmissionsTable = renderPendingSubmissionsTable;
window.renderUsersTable = renderUsersTable;


window.renderResidentPortal = renderResidentPortal;
window.filterResidentPortal = filterResidentPortal;
window.renderDashboardCharts = renderDashboardCharts;
window.openCameraModal = openCameraModal;
window.closeCameraModal = closeCameraModal;
window.handleCameraSubmit = handleCameraSubmit;
window.handleUserSubmit = handleUserSubmit;
window.handleApartmentSubmit = handleApartmentSubmit;
window.handleExpenseSubmit = handleExpenseSubmit;
window.handlePaymentSubmit = handlePaymentSubmit;
window.handleBuildingSettingsSubmit = handleBuildingSettingsSubmit;
window.handleResidentPaymentSubmit = handleResidentPaymentSubmit;
window.handleRejectFormSubmit = handleRejectFormSubmit;
window.setCameraGrid = setCameraGrid;
window.renderCamerasGrid = renderCamerasGrid;
window.deleteCamera = deleteCamera;
window.toggleCameraEnabled = toggleCameraEnabled;
window.updateMaintenanceStartBadge = updateMaintenanceStartBadge;
