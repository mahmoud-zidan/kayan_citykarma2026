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
  users: [],
  cameras: [],
  cameraGridMode: '2x2',
  stats: {},
  filterStatus: 'الكل',
  searchQuery: '',
  expenseCategoryFilter: 'الكل',
  expenseStatusFilter: 'الكل'
};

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
  if (mapping.monthlyFee) mapping.monthlyFee.value = apt.monthlyFee || 500;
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
  const unitInput   = document.getElementById('aptUnitInput');
  const floorInput  = document.getElementById('aptFloorInput');
  const ownerInput  = document.getElementById('aptOwnerInput');
  const phoneInput  = document.getElementById('aptPhoneInput');
  const tenantName  = document.getElementById('aptTenantNameInput');
  const tenantPhone = document.getElementById('aptTenantPhoneInput');
  const feeInput    = document.getElementById('aptFeeInput');
  const notesInput  = document.getElementById('aptNotesInput');

  if (unitInput)   unitInput.value   = apt.unitNumber || '';
  if (floorInput)  floorInput.value  = apt.floor || 1;
  if (ownerInput)  ownerInput.value  = apt.ownerName || '';
  if (phoneInput)  phoneInput.value  = apt.phone || '';
  if (tenantName)  tenantName.value  = apt.tenantName || '';
  if (tenantPhone) tenantPhone.value = apt.tenantPhone || '';
  if (feeInput)    feeInput.value    = apt.monthlyFee || 500;
  if (notesInput)  notesInput.value  = apt.notes || '';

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

function checkSession() {
  const savedUser = sessionStorage.getItem('bldg_user');
  if (savedUser) {
    try {
      AppState.currentUser = JSON.parse(savedUser);
      applyUserPermissions();
      if (elements.loginModal) elements.loginModal.classList.add('hidden');
      refreshAllData();
      return;
    } catch (e) {
      sessionStorage.removeItem('bldg_user');
    }
  }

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

function logout() {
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
  const sampleRow = ['101', '1', 'اسم المالك', '0500000000', 'اسم المستأجر', '0500000001', '500', 'ملاحظات'];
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

  const monthlyFeeValue = Number(String(item.monthlyFee || 500).replace(/[^\d.]/g, '')) || 500;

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
        monthlyFee: Number(String(row.monthlyFee || 500).replace(/[^\d.]/g, '')) || 500,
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

    const colRes = await fetch(`/api/collections?month=${AppState.selectedMonth}`);
    const colData = await colRes.json();
    AppState.collections = colData.collections || [];

    const expRes = await fetch(`/api/expenses`);
    AppState.expenses = await expRes.json();

    const aptRes = await fetch(`/api/apartments`);
    AppState.apartments = await aptRes.json();

    try {
      const camRes = await fetch(`/api/cameras`);
      if (camRes.ok) {
        AppState.cameras = await camRes.json();
      }
    } catch (camErr) {
      console.error('Error fetching cameras:', camErr);
    }

    if (AppState.currentUser && (AppState.currentUser.role === 'admin' || (AppState.currentUser.permissions || []).includes('users'))) {
      const usrRes = await fetch('/api/users');
      AppState.users = await usrRes.json();
    }

    updateKpiCards();
    renderCollectionsTable();
    renderCollectorPendingQueue();
    renderExpensesTable();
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
      <td class="px-4 py-3 font-semibold text-slate-700">${Formatter.currency(item.amount)}</td>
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
  const currentMonthExpenses = AppState.expenses.filter(e => e.date && e.date.startsWith(AppState.selectedMonth));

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
              <span class="font-bold text-slate-800">${currentMonthCollections.length} شقق</span>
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
      if (document.getElementById('settingTreasuryInitial')) document.getElementById('settingTreasuryInitial').value = info.treasuryInitial || 10000;
      if (document.getElementById('settingBuildingAddress')) document.getElementById('settingBuildingAddress').value = info.address || 'الكيان سيتي، القاهرة';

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
  if (!container) return;

  try {
    const res = await fetch('/api/collector/pending-submissions');
    if (!res.ok) return;
    const submissions = await res.json();

    if (submissions.length === 0) {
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
          إشعارات السداد السكنية قيد التدقيق والاعتماد (${submissions.length})
        </h3>
        <p class="text-xs text-slate-500 mb-6">قم بمراجعة التحويلات المرفوعة من السكان ثم اضغط قبول لإصدار الإيصال وتحديث المالية تلقائياً</p>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          ${submissions.map(sub => `
            <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div class="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h4 class="text-sm font-extrabold text-slate-800">شقة ${sub.unitNumber} - ${sub.ownerName}</h4>
                  <p class="text-xs text-slate-400 mt-0.5">تاريخ الإرسال: ${sub.submittedAt || 'اليوم'}</p>
                </div>
                <span class="px-3 py-1 rounded-full text-xs font-extrabold bg-amber-50 text-amber-600 border border-amber-200">
                  ${sub.isSpecialLevy ? (sub.levyTitle || 'التزام خاص') : `شهر ${Formatter.monthYearArabic(sub.monthYear)}`}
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
                <button onclick="approveSubmission('${sub.id}')" class="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 shadow-sm">
                  <i data-lucide="check-circle" class="w-4 h-4"></i> قبول واعتماد الإيصال
                </button>
                <button onclick="openRejectModal('${sub.id}')" class="px-3 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-xs rounded-xl transition flex items-center gap-1">
                  <i data-lucide="x-circle" class="w-4 h-4"></i> رفض
                </button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    if (window.lucide) lucide.createIcons();
  } catch (err) {
    console.error('Error rendering collector pending queue:', err);
  }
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
  const unitNum = AppState.currentUser ? (AppState.currentUser.unitNumber || '101') : '101';

  if (residentMonthSelect) {
    if (residentMonthSelect.options.length === 0) {
      residentMonthSelect.innerHTML = '';
      buildMonthOptions(currentMonth, false).forEach(el => residentMonthSelect.appendChild(el));
    }
    if (!residentMonthSelect.value) residentMonthSelect.value = currentMonth;
  }

  if (unitInput) {
    unitInput.value = unitNum;
  }

  const container = document.getElementById('residentPortalTab');
  if (!container) return;

  try {
    const res = await fetch(`/api/resident/dashboard?unitNumber=${unitNum}`);
    if (res.ok) {
      const data = await res.json();
      AppState.residentData = data;
    }
  } catch (err) {
    console.error('Error rendering resident portal:', err);
  }
}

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
  if (!window.confirm('هل أنت تأكد من إلغاء سداد هذا الاشتراك وإعادته كمعلق؟')) return;
  try {
    const res = await fetch('/api/collections/unpay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    });
    if (res.ok) {
      Toast.show('تمت إعادة الاشتراك إلى حالة معلق', 'info');
      await refreshAllData();
    }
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
    if (payAmount) payAmount.value = item.amount || 500;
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

  const idInput       = document.getElementById('aptIdInput') || document.getElementById('apartmentIdInput');
  const unitInput     = document.getElementById('aptUnitInput') || document.getElementById('aptUnitNumberInput') || document.getElementById('apartmentUnitInput');
  const floorInput    = document.getElementById('aptFloorInput') || document.getElementById('apartmentFloorInput');
  const ownerInput    = document.getElementById('aptOwnerInput') || document.getElementById('aptOwnerNameInput') || document.getElementById('apartmentOwnerInput');
  const phoneInput    = document.getElementById('aptPhoneInput') || document.getElementById('apartmentPhoneInput');
  const tenantNameInput  = document.getElementById('aptTenantNameInput');
  const tenantPhoneInput = document.getElementById('aptTenantPhoneInput');
  const feeInput      = document.getElementById('aptFeeInput') || document.getElementById('aptMonthlyFeeInput') || document.getElementById('apartmentFeeInput');
  const notesInput    = document.getElementById('aptNotesInput');

  if (aptId && AppState.apartments) {
    const apt = AppState.apartments.find(a => a.id === aptId || String(a.unitNumber) === String(aptId));
    if (apt) {
      if (idInput)          idInput.value          = apt.id;
      if (unitInput)        unitInput.value        = apt.unitNumber;
      if (floorInput)       floorInput.value       = apt.floor || 1;
      if (ownerInput)       ownerInput.value       = apt.ownerName || '';
      if (phoneInput)       phoneInput.value       = apt.phone || '';
      if (tenantNameInput)  tenantNameInput.value  = apt.tenantName || '';
      if (tenantPhoneInput) tenantPhoneInput.value = apt.tenantPhone || '';
      if (feeInput)         feeInput.value         = apt.monthlyFee || 500;
      if (notesInput)       notesInput.value       = apt.notes || '';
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
    const categories = await res.json();

    if (!categories.length) {
      container.innerHTML = '<li class="text-xs text-slate-400 text-center py-4">لا توجد فئات بعد</li>';
      return;
    }

    container.innerHTML = categories.map(cat => `
      <li class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 group hover:border-rose-200 hover:bg-rose-50 transition">
        <span class="flex items-center gap-2">
          <i data-lucide="tag" class="w-3.5 h-3.5 text-emerald-500 shrink-0"></i>
          <span class="text-sm font-semibold text-slate-800">${cat}</span>
        </span>
        <button
          type="button"
          title="حذف الفئة"
          onclick="deleteCategory('${cat.replace(/'/g, "&apos;")}')"
          class="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-rose-500 transition opacity-0 group-hover:opacity-100"
        >
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      </li>
    `).join('');

    // Re-init lucide icons for newly rendered elements
    if (window.lucide) lucide.createIcons();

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
    // Refresh modal list + selects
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
    // Reload categories and auto-select the new one
    await loadExpenseCategories(name);
    Toast.show(`تم إضافة فئة "${name}" بنجاح`, 'success');
    closeAddCategoryModal();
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
  const id = document.getElementById('apartmentIdInput')?.value || document.getElementById('aptIdInput')?.value;
  const unitNumber = document.getElementById('aptUnitNumberInput')?.value || document.getElementById('apartmentUnitInput')?.value;
  const floor = document.getElementById('aptFloorInput')?.value || document.getElementById('apartmentFloorInput')?.value;
  const ownerName = document.getElementById('aptOwnerNameInput')?.value || document.getElementById('apartmentOwnerInput')?.value;
  const phone = document.getElementById('aptPhoneInput')?.value || document.getElementById('apartmentPhoneInput')?.value;
  const monthlyFee = document.getElementById('aptMonthlyFeeInput')?.value || document.getElementById('apartmentFeeInput')?.value;

  if (!unitNumber || !ownerName) {
    Toast.show('يرجى تزويد رقم الشقة واسم المالك', 'error');
    return;
  }

  const payload = { unitNumber, floor, ownerName, phone, monthlyFee };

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
      Toast.show(id ? 'تم تحديث المصروف بنجاح' : 'تم تسجيل المصروف بنجاح', 'success');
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
  const boardTitle = document.getElementById('settingBoardTitle')?.value;
  const treasurerName = document.getElementById('settingTreasurerName')?.value;
  const totalUnits = document.getElementById('settingTotalUnits')?.value;
  const treasuryInitial = document.getElementById('settingTreasuryInitial')?.value;
  const address = document.getElementById('settingBuildingAddress')?.value;

  try {
    const res = await fetch('/api/building-info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ boardTitle, treasurerName, totalUnits: Number(totalUnits), treasuryInitial: Number(treasuryInitial), address })
    });
    if (res.ok) {
      Toast.show('تم حفظ إعدادات اتحاد الملاك بنجاح', 'success');
      await refreshAllData();
    }
  } catch (err) {
    Toast.show('خطأ في حفظ الإعدادات', 'error');
  }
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

function renderCamerasGrid() {
  const container = document.getElementById('camerasGridContainer');
  if (!container) return;

  // Destroy previous JSMpeg players
  Object.values(AppState.jsmpegPlayers).forEach(player => {
    try { if (player && player.destroy) player.destroy(); } catch (e) {}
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

  // Initialize streams using loadPlayer from rtsp-relay/browser (matching reference app)
  AppState.cameras.forEach(cam => {
    if (cam.enabled !== false && cam.streamUrl && cam.streamUrl.toLowerCase().startsWith('rtsp://')) {
      const viewport = document.getElementById(`cam-viewport-${cam.id}`);
      const overlay = document.getElementById(`overlay-${cam.id}`);
      const oldCanvas = document.getElementById(`canvas-cam-${cam.id}`);

      if (!viewport || !oldCanvas) return;

      // Remove old canvas and create fresh one (avoids stale WebGL context, like reference app)
      oldCanvas.remove();
      const canvas = document.createElement('canvas');
      canvas.id = `canvas-cam-${cam.id}`;
      canvas.className = 'w-full h-full object-contain';
      viewport.appendChild(canvas);

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/api/cameras/live?url=${encodeURIComponent(cam.streamUrl)}`;

      if (typeof window.loadPlayer === 'function') {
        // Use loadPlayer from rtsp-relay/browser (same as reference Hikvision app)
        window.loadPlayer({
          url: wsUrl,
          canvas: canvas,
          disconnectThreshold: 15000,
          onSourceEstablished: () => {
            console.log(`Stream established for ${cam.title}`);
            if (overlay) overlay.style.display = 'none';
          },
          onDisconnect: (player) => {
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
        }).then(player => {
          AppState.jsmpegPlayers[cam.id] = player;
        }).catch(err => {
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
        });
      } else if (typeof JSMpeg !== 'undefined') {
        // Fallback: use JSMpeg directly if loadPlayer is not available
        try {
          AppState.jsmpegPlayers[cam.id] = new JSMpeg.Player(wsUrl, {
            canvas: canvas,
            onSourceEstablished: () => {
              if (overlay) overlay.style.display = 'none';
            }
          });
        } catch (err) {
          console.error('Error starting JSMpeg player for', cam.title, err);
        }
      }
    }
  });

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
    if (userInput) userInput.value = 'admin';
    if (enabledCheck) enabledCheck.checked = true;
  }

  if (modal) modal.classList.remove('hidden');
}

function closeCameraModal() {
  const modal = document.getElementById('cameraModal');
  if (modal) modal.classList.add('hidden');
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

  const payload = { title, location, type, streamUrl, username, password, enabled };

  try {
    const url = id ? `/api/cameras/${id}` : '/api/cameras';
    const method = id ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      Toast.show(id ? 'تم تحديث بيانات الكاميرا بنجاح' : 'تم إضافة كاميرا Hikvision جديدة بنجاح', 'success');
      closeCameraModal();
      await refreshAllData();
      renderCamerasGrid();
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
    const res = await fetch(`/api/cameras/${camId}`, { method: 'DELETE' });
    if (res.ok) {
      Toast.show('تم حذف الكاميرا بنجاح', 'info');
      await refreshAllData();
      renderCamerasGrid();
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
    const res = await fetch(`/api/cameras/${camId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !cam.enabled })
    });
    if (res.ok) {
      Toast.show(cam.enabled ? 'تم إيقاف بث الكاميرا' : 'تم تفعيل بث الكاميرا', 'info');
      await refreshAllData();
      renderCamerasGrid();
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
window.openPayModal = openPayModal;
window.closePayModal = closePayModal;
window.handlePayAptSearch = handlePayAptSearch;
window.selectPayApt = selectPayApt;
window.handleLevyAptSearch = handleLevyAptSearch;
window.selectLevyApt = selectLevyApt;
window.handleAptUnitSearch = handleAptUnitSearch;
window.selectAptUnit = selectAptUnit;
window.exportCollectionsCSV = exportCollectionsCSV;
window.loadBuildingSettings = loadBuildingSettings;
window.renderCollectorPendingQueue = renderCollectorPendingQueue;
window.renderUsersTable = renderUsersTable;
window.renderResidentPortal = renderResidentPortal;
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