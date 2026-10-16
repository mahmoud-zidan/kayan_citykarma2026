/**
 * Helper Utilities & Components for Building Management App
 */

const Formatter = {
  // Safe HTML Escaper to prevent XSS in dynamic templates
  escapeHtml: (str) => {
    if (!str && str !== 0) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },

  // Format currency in Egyptian Pounds (ج.م)
  currency: (amount) => {
    const num = Number(amount) || 0;
    return new Intl.NumberFormat('ar-EG', {
      maximumFractionDigits: 0
    }).format(num) + ' ج.م';
  },

  // Format month (e.g., '2026-10' -> 'أكتوبر 2026')
  monthYearArabic: (monthYearStr) => {
    if (!monthYearStr) return '-';
    if (monthYearStr === 'all') return 'جميع الشهور (كل الفترات)';

    const parts = String(monthYearStr).split('-');
    if (parts.length !== 2) return Formatter.escapeHtml(monthYearStr);

    const [year, month] = parts;
    const monthNum = parseInt(month, 10);

    if (isNaN(monthNum) || monthNum < 1 || monthNum > 12) {
      return Formatter.escapeHtml(monthYearStr);
    }

    const months = [
      'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
      'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
    ];

    return `${months[monthNum - 1]} ${year}`;
  },

  // Format full date (YYYY-MM-DD) to Arabic
  dateArabic: (dateStr) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return Formatter.escapeHtml(dateStr);
      return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
    } catch (e) {
      return Formatter.escapeHtml(dateStr);
    }
  },

  // Clickable Phone Call Link Helper
  phoneCallLink: (phone, label = null) => {
    if (!phone) return '<span class="text-slate-400 text-xs font-normal opacity-70">-</span>';
    const cleanPhone = String(phone).replace(/[^\d+]/g, '');
    const displayLabel = Formatter.escapeHtml(label || phone);

    return `
      <a href="tel:${cleanPhone}" onclick="event.stopPropagation()" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300/80 text-xs font-mono font-bold transition shadow-sm hover:scale-105" title="اضغط للاتصال بالهاتف: ${Formatter.escapeHtml(phone)}">
        <i data-lucide="phone-call" class="w-3.5 h-3.5 text-emerald-600"></i>
        <span>${displayLabel}</span>
      </a>
    `;
  }
};

// Toast Notifications Component
const Toast = {
  show: (message, type = 'success') => {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      container.className = 'fixed bottom-5 left-5 z-50 flex flex-col space-y-2 max-w-sm w-full pointer-events-none';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    const bgColor = type === 'success' ? 'bg-emerald-600' : type === 'error' ? 'bg-rose-600' : 'bg-blue-600';
    const icon = type === 'success' ? 'check-circle' : type === 'error' ? 'alert-circle' : 'info';

    toast.className = `${bgColor} text-white px-4 py-3 rounded-xl shadow-lg flex items-center justify-between transform transition-all duration-300 translate-y-4 opacity-0 pointer-events-auto`;
    toast.innerHTML = `
      <div class="flex items-center space-x-3 space-x-reverse">
        <i data-lucide="${icon}" class="w-5 h-5 flex-shrink-0"></i>
        <span class="font-medium text-sm">${Formatter.escapeHtml(message)}</span>
      </div>
      <button class="toast-close-btn text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition">
        <i data-lucide="x" class="w-4 h-4"></i>
      </button>
    `;

    container.appendChild(toast);
    if (window.lucide && typeof lucide.createIcons === 'function') {
      lucide.createIcons();
    }

    const dismiss = () => {
      if (toast.dataset.dismissing) return;
      toast.dataset.dismissing = 'true';
      toast.classList.add('translate-y-4', 'opacity-0');
      setTimeout(() => {
        toast.remove();
        if (container.children.length === 0) container.remove();
      }, 300);
    };

    toast.querySelector('.toast-close-btn').addEventListener('click', dismiss);

    // Trigger Entrance
    requestAnimationFrame(() => {
      toast.classList.remove('translate-y-4', 'opacity-0');
    });

    // Auto dismiss
    setTimeout(dismiss, 4000);
  }
};

// Receipt Modal HTML Builder
const ReceiptBuilder = {
  buildHtml: (data) => {
    const { buildingInfo = {}, receipt = {}, apartment = {} } = data;
    const monthArabic = Formatter.monthYearArabic(receipt.monthYear);
    const dateFormatted = receipt.paymentDate ? Formatter.dateArabic(receipt.paymentDate) : Formatter.dateArabic(new Date());

    return `
      <div id="printableReceiptArea" class="receipt-box text-right text-slate-800 bg-white p-6 border-2 border-emerald-600 rounded-2xl shadow-md max-w-xl mx-auto">
        <!-- Header -->
        <div class="receipt-header flex justify-between items-start pb-4 border-b border-slate-100">
          <div>
            <h2 class="text-xl font-bold text-emerald-700 flex items-center gap-2">
              <i data-lucide="building-2" class="w-6 h-6"></i>
              ${Formatter.escapeHtml(buildingInfo.name || 'إدارة العمارة')}
            </h2>
            <p class="text-xs text-slate-500 mt-1">${Formatter.escapeHtml(buildingInfo.address || 'القاهرة')}</p>
          </div>
          <div class="text-left">
            <span class="text-xs text-slate-400 block">رقم الإيصال</span>
            <span class="font-mono text-sm font-bold text-slate-700">${Formatter.escapeHtml(receipt.receiptNumber || 'REC-001')}</span>
          </div>
        </div>

        <div class="my-4 inline-block bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full text-xs font-bold">
          مُسدد
        </div>

        <!-- Details Grid -->
        <div class="space-y-4 my-4">
          <div class="bg-emerald-50/70 p-4 rounded-xl border border-emerald-100 grid grid-cols-2 gap-4">
            <div>
              <span class="text-xs text-slate-500 block">اسم الساكن / المالك</span>
              <span class="font-bold text-slate-800 text-base">${Formatter.escapeHtml(receipt.ownerName || '-')}</span>
            </div>
            <div>
              <span class="text-xs text-slate-500 block">رقم الشقة والدور</span>
              <span class="font-bold text-emerald-800 text-base">شقة (${Formatter.escapeHtml(receipt.unitNumber || '-')}) - الدور (${Formatter.escapeHtml(apartment.floor || '-')})</span>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-4 text-sm">
            <div class="border-b border-slate-100 pb-2">
              <span class="text-xs text-slate-400 block">عن شهر</span>
              <span class="font-semibold text-slate-700">${monthArabic}</span>
            </div>
            <div class="border-b border-slate-100 pb-2">
              <span class="text-xs text-slate-400 block">تاريخ السداد</span>
              <span class="font-semibold text-slate-700">${dateFormatted}</span>
            </div>
            <div class="border-b border-slate-100 pb-2">
              <span class="text-xs text-slate-400 block">طريقة الدفع</span>
              <span class="font-semibold text-slate-700">${Formatter.escapeHtml(receipt.paymentMethod || 'كاش')}</span>
            </div>
            <div class="border-b border-slate-100 pb-2">
              <span class="text-xs text-slate-400 block">نوع الرسوم</span>
              <span class="font-semibold text-slate-700">صيانة خدمات العمارة الشهرية</span>
            </div>
          </div>

          <!-- Total Amount Box -->
          <div class="bg-slate-900 text-white p-4 rounded-xl flex justify-between items-center mt-4">
            <span class="text-sm text-slate-300">المبلغ الإجمالي المقبوض:</span>
            <span class="text-2xl font-black text-emerald-400">${Formatter.currency(receipt.amount)}</span>
          </div>

          ${receipt.notes ? `
            <div class="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200">
              <span class="font-bold text-slate-600">ملاحظات:</span> ${Formatter.escapeHtml(receipt.notes)}
            </div>
          ` : ''}
        </div>

        <!-- Footer Signatures -->
        <div class="pt-6 border-t border-slate-200 grid grid-cols-2 gap-8 text-center text-xs text-slate-600">
          <div>
            <p class="font-medium text-slate-500 mb-6">توقيع المستلم (أمين الصندوق)</p>
            <p class="border-t border-dashed border-slate-300 pt-1 font-bold">${Formatter.escapeHtml(buildingInfo.treasurerName || 'عقيد محمد توفيق')}</p>
          </div>
          <div>
            <p class="font-medium text-slate-500 mb-6">ختم/اعتماد إدارة العمارة</p>
            <p class="border-t border-dashed border-slate-300 pt-1 font-bold">${Formatter.escapeHtml(buildingInfo.boardTitle || 'اتحاد الملاك')}</p>
          </div>
        </div>

        <div class="mt-6 text-center text-[10px] text-slate-400">
          تم استخراج هذا الإيصال إلكترونياً من نظام إدارة مصاريف وصيانة العمارة - ${Formatter.dateArabic(new Date())}
        </div>
      </div>
    `;
  }
};

// Printable Unit Statement Builder
const UnitStatementBuilder = {
  buildHtml: (data) => {
    const { buildingInfo = {}, apartment = {}, collections = [], summary = {} } = data;

    const rowsHtml = collections.map(c => {
      const isPaid = c.status === 'تم الدفع';
      return `
        <tr class="border-b border-slate-200 text-xs hover:bg-slate-50">
          <td class="px-3 py-2 font-bold text-slate-800">${Formatter.monthYearArabic(c.monthYear)}</td>
          <td class="px-3 py-2 font-extrabold ${isPaid ? 'text-emerald-700' : 'text-amber-700'}">${Formatter.currency(c.amount)}</td>
          <td class="px-3 py-2">
            <span class="px-2 py-0.5 rounded-full font-bold ${isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'} text-[11px]">
              ${Formatter.escapeHtml(c.status)}
            </span>
          </td>
          <td class="px-3 py-2 text-slate-600">${c.paymentDate ? Formatter.dateArabic(c.paymentDate) : '-'}</td>
          <td class="px-3 py-2 text-slate-600">${Formatter.escapeHtml(c.paymentMethod || '-')}</td>
          <td class="px-3 py-2 font-mono text-[11px] text-slate-500">${Formatter.escapeHtml(c.receiptNumber || '-')}</td>
        </tr>
      `;
    }).join('');

    return `
      <div id="printableStatementArea" class="receipt-box text-right text-slate-800 max-w-2xl bg-white p-6 border-2 border-emerald-700 rounded-2xl shadow-lg mx-auto">
        <!-- Header -->
        <div class="receipt-header flex justify-between items-start pb-4 mb-4 border-b-2 border-slate-200">
          <div>
            <h2 class="text-xl font-black text-emerald-800 flex items-center gap-2">
              <i data-lucide="building-2" class="w-6 h-6"></i>
              ${Formatter.escapeHtml(buildingInfo.name || 'عمارة الياسمين (242)')}
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">${Formatter.escapeHtml(buildingInfo.address || 'الكيان سيتي، القاهرة')}</p>
          </div>
          <div class="text-left">
            <span class="inline-block bg-emerald-100 text-emerald-800 px-3 py-1 rounded-lg text-xs font-black">
              كشف حساب شقة مالك
            </span>
            <span class="block text-[11px] text-slate-400 mt-1">تاريخ التقرير: ${Formatter.escapeHtml(summary.generatedAt || Formatter.dateArabic(new Date()))}</span>
          </div>
        </div>

        <!-- Owner & Unit Banner -->
        <div class="bg-slate-900 text-white p-4 rounded-xl mb-5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div>
            <span class="text-[11px] text-slate-400 block">رقم الشقة والدور</span>
            <span class="font-bold text-emerald-400 text-sm">شقة (${Formatter.escapeHtml(apartment.unitNumber || '-')}) - دور (${Formatter.escapeHtml(apartment.floor || '-')})</span>
          </div>
          <div>
            <span class="text-[11px] text-slate-400 block">اسم المالك والشاغل</span>
            <span class="font-bold text-white text-sm">${Formatter.escapeHtml(apartment.ownerName || '-')}${apartment.tenantName ? ` | 👤 ${Formatter.escapeHtml(apartment.tenantName)}` : ''}</span>
          </div>
          <div>
            <span class="text-[11px] text-slate-400 block">إجمالي السداد</span>
            <span class="font-black text-emerald-400 text-sm">${Formatter.currency(summary.totalPaid)}</span>
          </div>
          <div>
            <span class="text-[11px] text-slate-400 block">إجمالي المتأخرات</span>
            <span class="font-black text-rose-400 text-sm">${Formatter.currency(summary.totalArrears)}</span>
          </div>
        </div>

        <!-- Collections Breakdown Table -->
        <div class="mb-6">
          <h4 class="font-bold text-slate-800 text-xs mb-2">تفاصيل مستحقات ومدفوعات الشقة:</h4>
          <div class="overflow-x-auto border border-slate-200 rounded-xl">
            <table class="w-full text-right border-collapse">
              <thead class="bg-slate-100 text-slate-700 text-xs font-bold border-b border-slate-200">
                <tr>
                  <th class="px-3 py-2">الشهر</th>
                  <th class="px-3 py-2">المبلغ</th>
                  <th class="px-3 py-2">الحالة</th>
                  <th class="px-3 py-2">تاريخ الدفع</th>
                  <th class="px-3 py-2">طريقة الدفع</th>
                  <th class="px-3 py-2">رقم الإيصال</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml || '<tr><td colspan="6" class="text-center py-4 text-slate-400 text-xs">لا توجد بيانات متاحة</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Footer Signatures -->
        <div class="pt-4 border-t border-slate-200 grid grid-cols-2 gap-8 text-center text-xs text-slate-600">
          <div>
            <p class="font-medium text-slate-500 mb-6">توقيع المستلم (أمين الصندوق)</p>
            <p class="border-t border-dashed border-slate-300 pt-1 font-bold">${Formatter.escapeHtml(buildingInfo.treasurerName || 'عقيد محمد توفيق')}</p>
          </div>
          <div>
            <p class="font-medium text-slate-500 mb-6">اعتماد إدارة العمارة</p>
            <p class="border-t border-dashed border-slate-300 pt-1 font-bold">${Formatter.escapeHtml(buildingInfo.boardTitle || 'اتحاد الملاك')}</p>
          </div>
        </div>
      </div>
    `;
  },
  render: function (data) {
    return this.buildHtml(data);
  }
};

// Chart Visualizer Manager
const ChartEngine = {
  barChart: null,
  pieChart: null,

  destroy: () => {
    if (ChartEngine.barChart) {
      ChartEngine.barChart.destroy();
      ChartEngine.barChart = null;
    }
    if (ChartEngine.pieChart) {
      ChartEngine.pieChart.destroy();
      ChartEngine.pieChart = null;
    }
  },

  initCharts: (monthlyStats = {}, expenseCategories = {}) => {
    if (typeof Chart === 'undefined') {
      console.warn('Chart.js library is not loaded.');
      return;
    }

    // 1. Monthly Financial Bar Chart
    const ctxBar = document.getElementById('financialBarChart');
    if (ctxBar) {
      if (ChartEngine.barChart) ChartEngine.barChart.destroy();

      ChartEngine.barChart = new Chart(ctxBar, {
        type: 'bar',
        data: {
          labels: ['التحصيلات الشهرية', 'المصروفات المنفذة', 'رصيد الخزينة'],
          datasets: [{
            label: 'المبلغ (ج.م)',
            data: [
              monthlyStats.totalCollectedCurrentMonth || 0,
              monthlyStats.totalExpensesCurrentMonth || 0,
              monthlyStats.treasuryBalance || 0
            ],
            backgroundColor: [
              'rgba(16, 185, 129, 0.85)', // Emerald
              'rgba(244, 63, 94, 0.85)',  // Rose
              'rgba(99, 102, 241, 0.85)'   // Indigo
            ],
            borderColor: [
              '#059669',
              '#e11d48',
              '#4f46e5'
            ],
            borderWidth: 2,
            borderRadius: 8
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (context) => ` ${(context.raw || 0).toLocaleString('en-US')} ج.م`
              }
            }
          },
          scales: {
            y: {
              beginAtZero: true,
              ticks: {
                font: { family: 'Cairo', size: 11 },
                callback: (value) => `${value.toLocaleString('en-US')} ج.م`
              }
            },
            x: {
              ticks: { font: { family: 'Cairo', weight: 'bold' } }
            }
          }
        }
      });
    }

    // 2. Expense Categories Pie Chart
    const ctxPie = document.getElementById('expensePieChart');
    if (ctxPie && expenseCategories && Object.keys(expenseCategories).length > 0) {
      if (ChartEngine.pieChart) ChartEngine.pieChart.destroy();

      const labels = Object.keys(expenseCategories);
      const dataValues = Object.values(expenseCategories);

      ChartEngine.pieChart = new Chart(ctxPie, {
        type: 'doughnut',
        data: {
          labels: labels,
          datasets: [{
            data: dataValues,
            backgroundColor: [
              '#0284c7', // Sky
              '#059669', // Emerald
              '#d97706', // Amber
              '#7c3aed', // Purple
              '#e11d48', // Rose
              '#475569'  // Slate
            ],
            borderWidth: 2,
            borderColor: '#ffffff'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: { font: { family: 'Cairo', size: 12 } }
            },
            tooltip: {
              callbacks: {
                label: (context) => ` ${context.label}: ${(context.raw || 0).toLocaleString('en-US')} ج.م`
              }
            }
          }
        }
      });
    }
  }
};

// Client-side CSV Exporter Helper
const ExportUtils = {
  downloadCSV: (filename, csvData) => {
    // Add UTF-8 BOM byte order mark to force Excel to correctly render Arabic letters
    const blob = new Blob(['\uFEFF' + csvData], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename || 'report.csv');
    link.style.visibility = 'hidden';

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => URL.revokeObjectURL(url), 100);
  }
};