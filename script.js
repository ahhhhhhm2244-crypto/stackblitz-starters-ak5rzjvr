import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { Html5Qrcode } from 'https://esm.sh/html5-qrcode@2.3.8';
import * as XLSX from 'https://esm.sh/xlsx@0.18.5';

const SUPABASE_URL = 'https://qiedgoxfzwnxqeaawjny.supabase.co';
const SUPABASE_KEY = 'sb_publishable_ga-MJXe-NKojk0OtEK8cnw_-MXnkDCp';

import { installOperations } from './operations.js?v=20261230-3';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
let carfoodUnits=[];
async function fetchAll(make,size=500){
 const data=[];for(let from=0;;from+=size){
 const r=await make().range(from,from+size-1);if(r.error)return r;
 data.push(...(r.data||[]));if((r.data||[]).length<size)return {data,error:null};
 }
}
async function refreshCarfoodUnits(){
 const r=await fetchAll(()=>supabase.rpc('get_product_unit_options').order('product_id').order('unit'));
 if(r.error)throw r.error;carfoodUnits=r.data;
}
function unitsFor(product){return product?[{unit:product.base_unit,factor:1,barcode:product.barcode},...carfoodUnits.filter(u=>String(u.product_id)===String(product.id))]:[];}
function baseExcelQuantity(raw,factor){
 const t=String(raw).trim();if(!/^\d+(\.\d{1,3})?$/.test(t))return '';
 const [a,b='']=t.split('.');const m=BigInt(a)*1000n+BigInt(b.padEnd(3,'0'));
 const f=Math.round(Number(factor)*1000000);if(!Number.isSafeInteger(f)||f<=0)return '';
 const n=m*BigInt(f);if(n%1000000n!==0n||n/1000000n>999999999999n)return '';
 const v=n/1000000n;return String(v/1000n)+'.'+String(v%1000n).padStart(3,'0');
}
function chooseUnits(el,product,preferred=''){const opts=unitsFor(product);el.replaceChildren(...opts.map(u=>{const o=new Option(u.unit+(Number(u.factor)===1?'':' (× '+u.factor+')'),u.unit);o.dataset.factor=u.factor;return o;}));if(opts.some(u=>u.unit===preferred))el.value=preferred;}


// عناصر تسجيل الدخول
const loginSection = document.getElementById('loginSection');
const loginForm = document.getElementById('loginForm');
const loginMessage = document.getElementById('loginMessage');
const layout = document.querySelector('.layout');

const resetSection = document.getElementById('resetPasswordSection');
const resetForm = document.getElementById('resetPasswordForm');
const resetMessage = document.getElementById('resetPasswordMessage');

// عناصر الأصناف
const productsContent = document.getElementById('productsContent');
const productSearch = document.getElementById('productSearch');
const addProductButton = document.getElementById('addProductButton');
const productForm = document.getElementById('productForm');
const cancelProductButton = document.getElementById('cancelProductButton');
const productMessage = document.getElementById('productMessage');
// عناصر استيراد الأصناف من Excel
const productsExcelFile = document.getElementById('productsExcelFile');
const previewProductsExcel = document.getElementById('previewProductsExcel');
const productsExcelPreview = document.getElementById('productsExcelPreview');
const importProductsExcel = document.getElementById('importProductsExcel');
const productsExcelMessage = document.getElementById('productsExcelMessage');

let excelProductsData = [];

let allProducts = [];
let showInactiveProducts = false;
let editingProductId = null;

// إظهار شاشة تسجيل الدخول
function showLogin(message = '') {
  loginSection.style.display = 'block';
  layout.style.display = 'none';
  loginMessage.textContent = message;
  loginMessage.style.color = '#c0392b';
}

// التحقق من صلاحية المدير
let currentRole = null;
let currentUserId = null;
async function checkAdmin() {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    showLogin();
    return false;
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', session.user.id)
    .single();

  if (error || !data || !['admin','accountant','warehouse_manager','employee'].includes(data.role)) {
    await supabase.auth.signOut();
    showLogin('هذا الحساب لا يمتلك صلاحية الدخول.');
    return false;
  }

  currentRole = data.role;
  currentUserId = session.user.id;
  applyRole();
  loginSection.style.display = 'none';
  layout.style.display = 'flex';

  return true;
}

// تسجيل الدخول
loginForm.addEventListener('submit', async function (event) {
  event.preventDefault();

  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  loginMessage.textContent = 'جاري تسجيل الدخول...';
  loginMessage.style.color = '#245b45';

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    showLogin('تعذر تسجيل الدخول: ' + error.message);
    return;
  }

  const isAdmin = await checkAdmin();

  if (isAdmin && isFinancialRole()) {
    await Promise.all([
      loadProducts(),
      loadDashboardBranches()
    ]);
    loadExecutiveDashboard();
  }
});

// فحص رابط استعادة كلمة المرور
async function checkRecoveryLink() {
  const hash = window.location.hash;

  if (hash.includes('type=recovery')) {
    loginSection.style.display = 'none';
    layout.style.display = 'none';
    resetSection.style.display = 'block';
    return true;
  }

  return false;
}

// تغيير كلمة المرور
resetForm.addEventListener('submit', async function (event) {
  event.preventDefault();

  const newPassword = document.getElementById('newPassword').value;

  resetMessage.textContent = 'جاري حفظ كلمة المرور...';

  const { error } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (error) {
    resetMessage.textContent = 'حدث خطأ: ' + error.message;
    resetMessage.style.color = '#c0392b';
    return;
  }

  resetMessage.textContent =
    'تم تغيير كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.';
  resetMessage.style.color = '#245b45';

  resetForm.reset();
});

// ================================
// إدارة ومراجعة عمليات الجرد
// ================================

const stocktakesHistory = document.getElementById('stocktakesHistory');
const stocktakesMessage = document.getElementById('stocktakesMessage');
const refreshStocktakes = document.getElementById('refreshStocktakes');

const stocktakeReviewPanel = document.getElementById('stocktakeReviewPanel');
const stocktakeReviewInfo = document.getElementById('stocktakeReviewInfo');
const stocktakeReviewItems = document.getElementById('stocktakeReviewItems');
const stocktakeReviewMessage = document.getElementById('stocktakeReviewMessage');

const approveStocktake = document.getElementById('approveStocktake');
const printStocktakeReport =
  document.getElementById('printStocktakeReport');

let currentReviewItems = [];
const closeStocktakeReview = document.getElementById('closeStocktakeReview');

let currentStocktakes = [];
let currentReviewStocktakeId = null;

// الحصول على سعر البيع للصنف من بيانات الأصناف المحملة
function getStocktakeSellingPrice(item) {
  const product = allProducts.find(product =>
    (item.product_id != null && Number(product.id) === Number(item.product_id)) ||
    (item.product_code && product.code && String(product.code) === String(item.product_code)) ||
    (item.product_name && String(product.name).trim() === String(item.product_name).trim())
  );

  return Number(product?.selling_price || 0);
}

function formatStocktakeMoney(value) {
  return `${Number(value || 0).toLocaleString('ar-SA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })} ر.س`;
}

// إضافة عناوين أعمدة القيم المالية إلى جدول مراجعة الجرد
function ensureStocktakeValueHeaders() {
  const table = stocktakeReviewItems?.closest('table');
  const headerRow = table?.querySelector('thead tr');
  if (!headerRow) return;

  if (headerRow.querySelector('[data-stocktake-value-header="system"]')) return;

  const systemHeader = document.createElement('th');
  systemHeader.textContent = 'قيمة المخزون الفعلي بسعر البيع';
  systemHeader.dataset.stocktakeValueHeader = 'system';

  const countedHeader = document.createElement('th');
  countedHeader.textContent = 'قيمة المخزون المجرود بسعر البيع';
  countedHeader.dataset.stocktakeValueHeader = 'counted';

  headerRow.append(systemHeader, countedHeader);
}

// تحميل سجل عمليات الجرد
async function loadStocktakes() {
  if (!stocktakesHistory || !stocktakesMessage) return;

  stocktakesMessage.textContent = 'جاري تحميل سجل الجرد...';
  stocktakesHistory.innerHTML = `
    <tr>
      <td colspan="6">جاري التحميل...</td>
    </tr>
  `;

  try {
    const { data, error } = await supabase.rpc(
      'admin_get_stocktakes'
    );

    if (error) throw error;

    currentStocktakes = data || [];

    if (currentStocktakes.length === 0) {
      stocktakesHistory.innerHTML = `
        <tr>
          <td colspan="6">لا توجد عمليات جرد مسجلة حتى الآن.</td>
        </tr>
      `;

      stocktakesMessage.textContent = 'لا توجد عمليات جرد.';
      return;
    }

    stocktakesHistory.innerHTML = '';

    currentStocktakes.forEach((stocktake) => {
      const row = document.createElement('tr');

      const statusLabels = {
        draft: 'مسودة',
        submitted: 'بانتظار المراجعة',
        approved: 'معتمد'
      };

      const values = [
        stocktake.stocktake_id,
        stocktake.branch_name,
        stocktake.count_date,
        stocktake.employee_name || '-',
        statusLabels[stocktake.status] || stocktake.status
      ];

      values.forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      });

      const actionCell = document.createElement('td');

      const reviewButton = document.createElement('button');
      reviewButton.type = 'button';
      reviewButton.textContent = 'مراجعة';

      reviewButton.addEventListener('click', () => {
        openStocktakeReview(stocktake.stocktake_id);
      });

      actionCell.appendChild(reviewButton);
      row.appendChild(actionCell);

      stocktakesHistory.appendChild(row);
    });

    stocktakesMessage.textContent =
      `تم تحميل ${currentStocktakes.length} عملية جرد.`;

  } catch (error) {
    console.error('Load stocktakes error:', error);

    stocktakesMessage.textContent =
      error.message || 'حدث خطأ أثناء تحميل سجل الجرد.';

    stocktakesHistory.innerHTML = `
      <tr>
        <td colspan="6">تعذر تحميل سجل الجرد.</td>
      </tr>
    `;
  }
}

// اعتماد عملية الجرد بعد المراجعة
if (approveStocktake) {
  approveStocktake.addEventListener('click', async function () {
    if (!currentReviewStocktakeId) return;

    const confirmed = confirm(
      'هل أنت متأكد من اعتماد عملية الجرد؟ لن يمكن تعديلها بعد الاعتماد.'
    );

    if (!confirmed) return;

    approveStocktake.disabled = true;
    stocktakeReviewMessage.textContent =
      'جاري اعتماد عملية الجرد...';

    try {
      const { data, error } = await supabase.rpc(
        'admin_approve_stocktake',
        {
          p_stocktake_id: currentReviewStocktakeId
        }
      );

      if (error) throw error;

      if (data !== true) {
        throw new Error('لم يتم اعتماد عملية الجرد.');
      }

      stocktakeReviewMessage.textContent =
        'تم اعتماد الجرد بنجاح.';

      const approvedId = currentReviewStocktakeId;
      await loadStocktakes();

      const updatedStocktake = currentStocktakes.find(
        item => Number(item.stocktake_id) === Number(approvedId)
      );

      if (updatedStocktake) {
        await openStocktakeReview(approvedId);
      }

    } catch (error) {
      console.error('Approve stocktake error:', error);

      stocktakeReviewMessage.textContent =
        error.message || 'حدث خطأ أثناء اعتماد الجرد.';

    } finally {
      approveStocktake.disabled = false;
    }
  });
}

// تحديث سجل الجرد يدويًا
if (refreshStocktakes) {
  refreshStocktakes.addEventListener('click', loadStocktakes);
}

// إغلاق نافذة مراجعة الجرد
if (closeStocktakeReview) {
  closeStocktakeReview.addEventListener('click', function () {
    if (stocktakeReviewPanel) stocktakeReviewPanel.hidden = true;
    currentReviewStocktakeId = null;
    currentReviewItems = [];
  });
}

// فتح تفاصيل عملية الجرد للمراجعة
async function openStocktakeReview(stocktakeId) {
  currentReviewStocktakeId = stocktakeId;

  stocktakeReviewPanel.hidden = false;
  stocktakeReviewInfo.textContent = 'جاري تحميل بيانات الجرد...';
  stocktakeReviewMessage.textContent = '';
  stocktakeReviewItems.innerHTML = `
    <tr>
      <td colspan="10">جاري تحميل الأصناف...</td>
    </tr>
  `;

  approveStocktake.hidden = true;

  const stocktake = currentStocktakes.find(
    item => Number(item.stocktake_id) === Number(stocktakeId)
  );

  if (!stocktake) {
    stocktakeReviewInfo.textContent = 'عملية الجرد غير موجودة.';
    return;
  }

  const statusLabels = {
    draft: 'مسودة',
    submitted: 'بانتظار المراجعة',
    approved: 'معتمد'
  };

  stocktakeReviewInfo.textContent =
    `الفرع: ${stocktake.branch_name} | ` +
    `تاريخ الجرد: ${stocktake.count_date} | ` +
    `العامل: ${stocktake.employee_name || '-'} | ` +
    `الجوال: ${stocktake.employee_phone || '-'} | ` +
    `الحالة: ${statusLabels[stocktake.status] || stocktake.status}`;

  try {
    const { data, error } = await supabase.rpc(
      'admin_get_stocktake_items',
      {
        p_stocktake_id: stocktakeId
      }
    );

    if (error) throw error;

    // الفرق للعرض فقط: لا يغيّر أرصدة المخزون.
    currentReviewItems = (data || []).map(item => ({
      ...item,
      difference: item.is_counted
        ? Number(item.counted_quantity || 0) - Number(item.expected_quantity || 0)
        : null
    }));

    // التأكد من توفر أسعار البيع حتى لو لم تكن قائمة الأصناف محملة بعد
    if (!allProducts.length) {
      const { data: productsData, error: productsError } = await supabase
        .from('products')
        .select('id,code,name,selling_price');
      if (productsError) throw productsError;
      allProducts = productsData || [];
    }

    ensureStocktakeValueHeaders();

    if (!currentReviewItems.length) {
      stocktakeReviewItems.innerHTML = `
        <tr>
          <td colspan="10">لا توجد أصناف في عملية الجرد.</td>
        </tr>
      `;
    } else {
      stocktakeReviewItems.innerHTML = '';

      currentReviewItems.forEach(item => {
        const row = document.createElement('tr');

        const values = [
          item.product_code || '-',
          item.product_name || '-',
          item.product_barcode || '-',
          item.product_unit || '-',
          Number(item.expected_quantity).toFixed(3),
          item.is_counted
            ? Number(item.counted_quantity).toFixed(3)
            : 'لم يتم العد',
          item.is_counted
            ? Number(item.difference || 0).toFixed(3)
            : '—',
          item.is_counted ? 'تم العد' : 'لم يتم العد'
        ];

        const sellingPrice = getStocktakeSellingPrice(item);
        const systemValue = Number(item.expected_quantity || 0) * sellingPrice;
        const countedValue = item.is_counted
          ? Number(item.counted_quantity || 0) * sellingPrice
          : null;

        values.push(
          formatStocktakeMoney(systemValue),
          countedValue === null ? '—' : formatStocktakeMoney(countedValue)
        );

        values.forEach(value => {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.appendChild(cell);
        });

        stocktakeReviewItems.appendChild(row);
      });
    }

    if (stocktake.status === 'submitted') {
      approveStocktake.hidden = false;
    }

    stocktakeReviewPanel.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });

  } catch (error) {
    console.error('Stocktake review error:', error);

    stocktakeReviewMessage.textContent =
      error.message || 'تعذر تحميل تفاصيل الجرد.';
  }
}

// طباعة تقرير الجرد المعروض
if (printStocktakeReport) {
  printStocktakeReport.addEventListener('click', function () {
    if (!currentReviewStocktakeId || !currentReviewItems.length) {
      stocktakeReviewMessage.textContent =
        'افتح عملية جرد تحتوي على أصناف قبل الطباعة.';
      return;
    }

    const stocktake = currentStocktakes.find(
      item => Number(item.stocktake_id) === Number(currentReviewStocktakeId)
    );

    if (!stocktake) {
      stocktakeReviewMessage.textContent =
        'تعذر العثور على بيانات عملية الجرد.';
      return;
    }

    const printWindow = window.open('', '_blank');

    if (!printWindow) {
      stocktakeReviewMessage.textContent =
        'اسمح بفتح النوافذ المنبثقة حتى تتمكن من طباعة التقرير.';
      return;
    }

    const escapeHtml = value => String(value ?? '-').replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[char]));

    const countedItems = currentReviewItems.filter(item => item.is_counted);
    const totalDifference = countedItems.reduce(
      (sum, item) => sum + Number(item.difference || 0),
      0
    );
    const totalSystemValue = currentReviewItems.reduce(
      (sum, item) => sum + Number(item.expected_quantity || 0) * getStocktakeSellingPrice(item),
      0
    );
    const totalCountedValue = countedItems.reduce(
      (sum, item) => sum + Number(item.counted_quantity || 0) * getStocktakeSellingPrice(item),
      0
    );

    const rows = currentReviewItems.map(item => {
      const sellingPrice = getStocktakeSellingPrice(item);
      const systemValue = Number(item.expected_quantity || 0) * sellingPrice;
      const countedValue = item.is_counted
        ? Number(item.counted_quantity || 0) * sellingPrice
        : null;
      return `
      <tr>
        <td>${escapeHtml(item.product_code || '-')}</td>
        <td>${escapeHtml(item.product_name || '-')}</td>
        <td>${escapeHtml(item.product_barcode || '-')}</td>
        <td>${escapeHtml(item.product_unit || '-')}</td>
        <td>${Number(item.expected_quantity || 0).toFixed(3)}</td>
        <td>${item.is_counted ? Number(item.counted_quantity || 0).toFixed(3) : 'لم يتم العد'}</td>
        <td>${item.is_counted ? Number(item.difference || 0).toFixed(3) : '—'}</td>
        <td>${item.is_counted ? 'تم العد' : 'لم يتم العد'}</td>
        <td>${formatStocktakeMoney(systemValue)}</td>
        <td>${countedValue === null ? '—' : formatStocktakeMoney(countedValue)}</td>
      </tr>
    `;
    }).join('');

    printWindow.addEventListener('load', function () {
      printWindow.focus();
      printWindow.print();
    }, { once: true });

    printWindow.document.open();
    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <title>تقرير الجرد رقم ${escapeHtml(stocktake.stocktake_id)}</title>
        <style>
          body { font-family: Arial, sans-serif; direction: rtl; padding: 18px; color: #222; }
          h2, .meta { text-align: center; }
          .meta { line-height: 1.9; margin-bottom: 18px; }
          table { width: 100%; border-collapse: collapse; margin-top: 14px; }
          th, td { border: 1px solid #777; padding: 7px; text-align: center; }
          th { background: #eee; }
          .summary { margin-top: 16px; line-height: 1.8; }
          @page { size: A4 landscape; margin: 10mm; }
        </style>
      </head>
      <body>
        <div style="text-align:center;margin-bottom:12px"><img src="data:image/png;base64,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" alt="كارفود للتمور" style="width:100px;height:auto"><div>كارفود للتمور | CarFood Dates</div></div>
        <h2>تقرير مراجعة الجرد</h2>
        <div class="meta">
          رقم الجرد: ${escapeHtml(stocktake.stocktake_id)}<br>
          الفرع: ${escapeHtml(stocktake.branch_name)}<br>
          تاريخ الجرد: ${escapeHtml(stocktake.count_date)}<br>
          العامل: ${escapeHtml(stocktake.employee_name || '-')}<br>
          الحالة: ${escapeHtml(({draft:'مسودة', submitted:'بانتظار المراجعة', approved:'معتمد'})[stocktake.status] || stocktake.status)}
        </div>
        <table>
          <thead>
            <tr>
              <th>الكود</th><th>الصنف</th><th>الباركود</th><th>الوحدة</th>
              <th>رصيد النظام</th><th>الكمية الفعلية</th><th>الفرق</th><th>حالة العد</th>
              <th>قيمة المخزون الفعلي بسعر البيع</th><th>قيمة المخزون المجرود بسعر البيع</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="summary">
          عدد الأصناف: ${currentReviewItems.length}<br>
          الأصناف التي تم عدّها: ${countedItems.length}<br>
          إجمالي الفرق للأصناف التي تم عدّها: ${totalDifference.toFixed(3)}<br>
          إجمالي قيمة المخزون الفعلي بسعر البيع: ${formatStocktakeMoney(totalSystemValue)}<br>
          إجمالي قيمة المخزون المجرود بسعر البيع: ${formatStocktakeMoney(totalCountedValue)}
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
  });
}

// التنقل بين أقسام الموقع
const pageLinks = document.querySelectorAll('.sidebar a[data-page]');
const appPages = document.querySelectorAll('.app-page');
const quickLinks = document.querySelectorAll('[data-go-page]');


function showPage(pageId) {
  if (currentRole && !allowedPage(pageId)) return;
  if (pageId === "usersPage") loadUsers();
  if (pageId === "operationalPage") loadOperational();
  appPages.forEach((page) => {
    page.hidden = page.id !== pageId;
  });

  pageLinks.forEach((link) => {
    link.classList.toggle('active', link.dataset.page === pageId);
  });

  if (pageId === 'homePage' && document.getElementById('dashRefresh')?.dataset.ready) loadExecutiveDashboard();
  if (pageId === 'branchesPage') { loadBranchesSummary(); if(currentRole==='admin') loadBranchArchive(); }
  if (pageId === 'purchasePage') refreshPurchase().catch(purchaseError);
  if (pageId === 'supplierPage') refreshSuppliers().catch(e => P('supplierMessage').textContent = e.message);
  if (pageId === 'lowStockPage') {
    loadLowStock();
  }
}

pageLinks.forEach((link) => {
  link.addEventListener('click', function (event) {
    event.preventDefault();
    showPage(this.dataset.page);
  });
});

quickLinks.forEach((button) => {
  button.addEventListener('click', function () {
    showPage(this.dataset.goPage);
  });
});

showPage('homePage');

// رسم جدول الأصناف

function renderProducts() {
  if (!productsContent) return;

  const searchValue = productSearch.value.trim().toLowerCase();

  const filteredProducts = allProducts.filter(function (product) {
    const isCorrectStatus = showInactiveProducts
      ? product.active === false
      : product.active === true;

    const searchableText = [
      product.code,
      product.barcode,
      product.name,
      product.category,
      product.base_unit
    ].join(' ').toLowerCase();

    return isCorrectStatus && searchableText.includes(searchValue);
  });

  const activeCount = allProducts.filter(p => p.active === true).length;
  const inactiveCount = allProducts.filter(p => p.active === false).length;

  const toggleButton = document.createElement('button');
  toggleButton.type = 'button';
  toggleButton.textContent = showInactiveProducts
    ? `عرض الأصناف النشطة (${activeCount})`
    : `عرض الأصناف الموقوفة (${inactiveCount})`;

  toggleButton.addEventListener('click', function () {
    showInactiveProducts = !showInactiveProducts;
    renderProducts();
  });

  const container = document.createElement('div');
  container.appendChild(toggleButton);

  if (filteredProducts.length === 0) {
    const message = document.createElement('p');
    message.textContent = showInactiveProducts
      ? 'لا توجد أصناف موقوفة.'
      : 'لا توجد أصناف نشطة مطابقة للبحث.';
    container.appendChild(message);
    productsContent.replaceChildren(container);
    return;
  }

  const table = document.createElement('table');
  table.className = 'products-table';

  const headers = [
    'كود الصنف',
    'الباركود',
    'اسم الصنف',
    'التصنيف',
    'الوحدة',
    'التكلفة',
    'سعر البيع',
    'حد إعادة الطلب',
    'الإجراءات'
  ];

  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');

  headers.forEach(function (header) {
    const th = document.createElement('th');
    th.textContent = header;
    headerRow.appendChild(th);
  });

  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');

  filteredProducts.forEach(function (product) {
    const row = document.createElement('tr');

    [
      product.code,
      product.barcode,
      product.name,
      product.category,
      product.base_unit,
      product.cost,
      product.selling_price,
      product.reorder_level
    ].forEach(function (value) {
      const td = document.createElement('td');
      td.textContent = value ?? '-';
      row.appendChild(td);
    });

    const actionsCell = document.createElement('td');

    if (product.active) {
      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.textContent = 'تعديل';
      editButton.addEventListener('click', function () {
        editProduct(product);
      });
      actionsCell.appendChild(editButton);
    }

    const statusButton = document.createElement('button');
    statusButton.type = 'button';
    statusButton.textContent = product.active ? 'إيقاف' : 'إعادة تفعيل';

    statusButton.addEventListener('click', function () {
      changeProductStatus(product);
    });

    actionsCell.appendChild(statusButton);
    row.appendChild(actionsCell);
    tbody.appendChild(row);
  });

  table.appendChild(tbody);
  container.appendChild(table);
  productsContent.replaceChildren(container);
}


// تحميل الأصناف
async function loadProducts() {
  if (!productsContent) return;

  productsContent.textContent = 'جاري تحميل الأصناف...';

  const { data, error } = await supabase
    .from('products')
    .select('*')
    .order('name');

  if (error) {
    productsContent.textContent =
      'حدث خطأ أثناء تحميل الأصناف: ' + error.message;
    return;
  }

  allProducts = data || [];

  updateDashboardProductsCount();

  renderProducts();
}

// البحث الفوري
productSearch.addEventListener('input', function () {
  renderProducts();
});

// فتح نموذج إضافة صنف
addProductButton.addEventListener('click', function () {
  editingProductId = null;
  productForm.reset();
  productForm.hidden = false;

  document.getElementById('productFormTitle').textContent =
    'إضافة صنف جديد';

  productMessage.textContent = '';
});

// تجهيز بيانات التعديل
function editProduct(product) {
  editingProductId = product.id;

  document.getElementById('productCode').value = product.code || '';
  document.getElementById('productBarcode').value = product.barcode || '';
  document.getElementById('productName').value = product.name || '';
  document.getElementById('productCategory').value = product.category || '';
  document.getElementById('productUnit').value = product.base_unit || '';
  document.getElementById('productCost').value = product.cost ?? 0;
  document.getElementById('productPrice').value = product.selling_price ?? 0;
  document.getElementById('productReorder').value = product.reorder_level ?? 0;

  document.getElementById('productFormTitle').textContent =
    'تعديل بيانات الصنف';

  productMessage.textContent = '';
  productForm.hidden = false;
  productForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// إيقاف الصنف أو إعادة تفعيله
async function changeProductStatus(product) {
  const newStatus = !product.active;

  const message = newStatus
    ? `هل تريد إعادة تفعيل الصنف "${product.name}"؟`
    : `هل أنت متأكد من إيقاف الصنف "${product.name}"؟`;

  if (!confirm(message)) return;

  const { error } = await supabase
    .from('products')
    .update({ active: newStatus })
    .eq('id', product.id);

  if (error) {
    alert('تعذر تغيير حالة الصنف: ' + error.message);
    return;
  }

  await loadProducts();
}

// إلغاء النموذج
cancelProductButton.addEventListener('click', function () {
  productForm.reset();
  productForm.hidden = true;
  editingProductId = null;
  productMessage.textContent = '';
});

// حفظ صنف جديد أو تعديل صنف موجود
productForm.addEventListener('submit', async function (event) {
  event.preventDefault();

  const product = {
    code: document.getElementById('productCode').value.trim(),
    barcode:
      document.getElementById('productBarcode').value.trim() || null,
    name: document.getElementById('productName').value.trim(),
    category:
      document.getElementById('productCategory').value.trim() || null,
    base_unit: document.getElementById('productUnit').value.trim(),
    cost: Number(document.getElementById('productCost').value),
    selling_price: Number(document.getElementById('productPrice').value),
    reorder_level: Number(document.getElementById('productReorder').value)
  };

  productMessage.textContent = 'جاري الحفظ...';
  productMessage.style.color = '#245b45';

  let result;

  if (editingProductId !== null) {
    result = await supabase
      .from('products')
      .update(product)
      .eq('id', editingProductId);
  } else {
    product.active = true;

    result = await supabase
      .from('products')
      .insert([product]);
  }

  if (result.error) {
    productMessage.textContent =
      'تعذر حفظ البيانات: ' + result.error.message;
    productMessage.style.color = '#c0392b';
    return;
  }

  const wasEditing = editingProductId !== null;

  productForm.reset();
  productForm.hidden = true;
  editingProductId = null;

  productMessage.textContent = wasEditing
    ? 'تم تعديل الصنف بنجاح.'
    : 'تم حفظ الصنف بنجاح.';

  productMessage.style.color = '#245b45';

  await loadProducts();
});

// تشغيل الموقع
const isRecovery = await checkRecoveryLink();

// قارئ باركود الأصناف
let productBarcodeScanner = null;

const scanProductBarcodeButton =
  document.getElementById('scanProductBarcode');

const stopProductBarcodeScannerButton =
  document.getElementById('stopProductBarcodeScanner');

const productBarcodeScannerBox =
  document.getElementById('productBarcodeScanner');

if (scanProductBarcodeButton) {
  scanProductBarcodeButton.addEventListener('click', async function () {
    productBarcodeScannerBox.hidden = false;

    productBarcodeScanner = new Html5Qrcode('productBarcodeVideo');

    try {
      await productBarcodeScanner.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 250, height: 150 },
        },
        async function (decodedText) {
          document.getElementById('productBarcode').value = decodedText;

          await productBarcodeScanner.stop();
          productBarcodeScanner.clear();

          productBarcodeScanner = null;
          productBarcodeScannerBox.hidden = true;
        }
      );
    } catch (error) {
      alert('تعذر تشغيل الكاميرا. تأكد من السماح باستخدام الكاميرا.');
      productBarcodeScannerBox.hidden = true;
      productBarcodeScanner = null;
    }
  });
}

if (stopProductBarcodeScannerButton) {
  stopProductBarcodeScannerButton.addEventListener('click', async function () {
    if (productBarcodeScanner) {
      await productBarcodeScanner.stop();
      productBarcodeScanner.clear();
      productBarcodeScanner = null;
    }

    productBarcodeScannerBox.hidden = true;
  });
}

// ================================
// إدارة الأرصدة الافتتاحية
// ================================

const openingBalanceForm = document.getElementById('openingBalanceForm');
const balanceBranch = document.getElementById('balanceBranch');
const balanceProduct = document.getElementById('balanceProduct');
const balanceProductsList = document.getElementById('balanceProductsList');
const balanceUnit = document.getElementById('balanceUnit');
const balanceQuantity = document.getElementById('balanceQuantity');
const balanceDate = document.getElementById('balanceDate');
const balanceNotes = document.getElementById('balanceNotes');
const balanceMessage = document.getElementById('balanceMessage');
const balanceFilterBranch = document.getElementById('balanceFilterBranch');
const openingBalancesContent = document.getElementById('openingBalancesContent');

let balanceBranches = [];
let balanceProducts = [];
let selectedBalanceProduct = null;

// تحميل الفروع والمستودع
async function loadBalanceBranches() {
  const { data, error } = await supabase
    .from('branches')
    .select('id, name, type')
    .eq('active', true)
    .order('id');

  if (error) {
    balanceBranch.innerHTML = '<option value="">تعذر تحميل المواقع</option>';
    balanceMessage.textContent = error.message;
    return;
  }

  balanceBranches = data || [];

  balanceBranch.innerHTML = '<option value="">اختر المستودع أو الفرع</option>';
  balanceFilterBranch.innerHTML = '<option value="">كل المواقع</option>';

  balanceBranches.forEach(function (branch) {
    const option = document.createElement('option');
    option.value = branch.id;
    option.textContent = branch.name;
    balanceBranch.appendChild(option);

    const filterOption = document.createElement('option');
    filterOption.value = branch.id;
    filterOption.textContent = branch.name;
    balanceFilterBranch.appendChild(filterOption);
  });
}

// تحميل الأصناف للاختيار
async function loadBalanceProducts() {
  const { data, error } = await supabase
    .from('products')
    .select('id, code, barcode, name, base_unit, active')
    .eq('active', true)
    .order('name');

  if (error) {
    balanceMessage.textContent = 'تعذر تحميل الأصناف: ' + error.message;
    return;
  }

  balanceProducts = data || [];
  balanceProductsList.replaceChildren();

  balanceProducts.forEach(function (product) {
    const option = document.createElement('option');
    option.value = product.name + ' | ' + product.code;
    option.label = product.barcode || '';
    balanceProductsList.appendChild(option);
  });
}

// تحديد الصنف المختار
balanceProduct.addEventListener('input', function () {
  const value = balanceProduct.value.trim();

  selectedBalanceProduct = balanceProducts.find(function (product) {
    return value === product.name + ' | ' + product.code ||
      value === product.name ||
      value === product.code ||
      value === product.barcode;
  }) || null;

  chooseUnits(balanceUnit,selectedBalanceProduct);
});

// حفظ الرصيد الافتتاحي
openingBalanceForm.addEventListener('submit', async function (event) {
  event.preventDefault();

  const branchId = Number(balanceBranch.value);
  const product = selectedBalanceProduct;
  const quantity = Number(balanceQuantity.value);
  const date = balanceDate.value;

  if (!branchId || !product) {
    balanceMessage.textContent = 'اختر الموقع والصنف بشكل صحيح.';
    balanceMessage.style.color = '#c0392b';
    return;
  }

  if (
    !Number.isFinite(quantity) ||
    quantity < 0 ||
    Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.000001
  ) {
    balanceMessage.textContent = 'أدخل كمية صحيحة (حتى 3 منازل عشرية).';
    balanceMessage.style.color = '#c0392b';
    return;
  }

  if (!date) {
    balanceMessage.textContent = 'حدد تاريخ الرصيد.';
    balanceMessage.style.color = '#c0392b';
    return;
  }

  balanceMessage.textContent = 'جاري حفظ الرصيد...';
  balanceMessage.style.color = '#245b45';

  const { data: saved, error } = await supabase.rpc(
    'set_opening_balance_unit',
    {
      p_branch_id: branchId,
      p_product_id: product.id,
      p_unit: balanceUnit.value,
      p_quantity: quantity,
      p_balance_date: date,
      p_notes: balanceNotes.value.trim() || null
    }
  );

  if (error) {
    balanceMessage.textContent = 'تعذر حفظ الرصيد: ' + error.message;
    balanceMessage.style.color = '#c0392b';
    return;
  }

  balanceMessage.textContent = 'تم حفظ الرصيد الافتتاحي بنجاح.';
  balanceMessage.style.color = '#245b45';

  openingBalanceForm.reset();
  balanceUnit.value = '';
  selectedBalanceProduct = null;

  await loadOpeningBalances();
});

// عرض الأرصدة المسجلة
async function loadOpeningBalances() {
  openingBalancesContent.textContent = 'جاري تحميل الأرصدة...';

  let query = supabase
    .from('opening_balances')
    .select(`
      id,
      branch_id,
      product_id,
      quantity,
      balance_date,
      notes,
      branches(name),
      products(name, code, base_unit)
    `)
    .order('balance_date', { ascending: false });

  if (balanceFilterBranch.value) {
    query = query.eq('branch_id', Number(balanceFilterBranch.value));
  }

  const { data, error } = await query;

  if (error) {
    openingBalancesContent.textContent =
      'تعذر تحميل الأرصدة: ' + error.message;
    return;
  }

  if (!data || data.length === 0) {
    openingBalancesContent.textContent = 'لا توجد أرصدة مسجلة حتى الآن.';
    return;
  }

  const table = document.createElement('table');
  table.className = 'products-table';

  const headers = [
    'الموقع',
    'اسم الصنف',
    'كود الصنف',
    'الكمية',
    'الوحدة',
    'التاريخ',
    'ملاحظات'
  ];

  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');

  headers.forEach(function (header) {
    const th = document.createElement('th');
    th.textContent = header;
    headerRow.appendChild(th);
  });

  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');

  data.forEach(function (item) {
    const row = document.createElement('tr');

    [
      item.branches?.name || '-',
      item.products?.name || '-',
      item.products?.code || '-',
      item.quantity,
      item.products?.base_unit || '-',
      item.balance_date,
      item.notes || '-'
    ].forEach(function (value) {
      const td = document.createElement('td');
      td.textContent = value;
      row.appendChild(td);
    });

    tbody.appendChild(row);
  });

  table.appendChild(tbody);
  openingBalancesContent.replaceChildren(table);
}

// تغيير فلتر الموقع
balanceFilterBranch.addEventListener('change', loadOpeningBalances);

// تاريخ اليوم افتراضيًا
balanceDate.value = new Date().toLocaleDateString('en-CA');

// تحميل بيانات الصفحة
async function initializeOpeningBalances() {
  await refreshCarfoodUnits();
  await loadBalanceBranches();
  await loadBalanceProducts();
  await loadOpeningBalances();
}

// تجهيز الصفحة عند فتحها
pageLinks.forEach(function (link) {
  if (link.dataset.page === 'balancesPage') {
    link.addEventListener('click', initializeOpeningBalances);
  }
});

// ================================
// إدارة التحويلات المخزنية - متعدد الأصناف
// ================================

const transferForm = document.getElementById('transferForm');
const transferFrom = document.getElementById('transferFrom');
const transferTo = document.getElementById('transferTo');
const transferProduct = document.getElementById('transferProduct');
const transferQuantity = document.getElementById('transferQuantity');
const transferNotes = document.getElementById('transferNotes');
const transferMessage = document.getElementById('transferMessage');

const transferProductsList =
  document.getElementById('transferProductsList');

const addTransferItemButton =
  document.getElementById('addTransferItem');

const scanTransferBarcodeButton =
  document.getElementById('scanTransferBarcode');

const stopTransferBarcodeButton =
  document.getElementById('stopTransferBarcode');

const transferBarcodeScannerBox =
  document.getElementById('transferBarcodeScanner');

const transferItemsBody =
  document.getElementById('transferItemsBody');

let transferBranches = [];
let transferProducts = [];
let transferItems = [];

let transferBarcodeScanner = null;
let transferScanHandled = false;


// عرض رسالة التحويل
function showTransferMessage(message, success = false) {
  transferMessage.textContent = message;
  transferMessage.style.color = success ? '#245b45' : '#c0392b';
}


// تحميل المواقع
async function loadTransferBranches() {
  const { data, error } = await supabase
    .from('branches')
    .select('id, name, type')
    .eq('active', true)
    .order('id');

  if (error) {
    showTransferMessage('تعذر تحميل المواقع: ' + error.message);
    return;
  }

  transferBranches = data || [];

  [transferFrom, transferTo].forEach(function (select) {
    const previousValue = select.value;

    select.innerHTML = '<option value="">اختر الموقع</option>';

    transferBranches.forEach(function (branch) {
      const option = document.createElement('option');
      option.value = branch.id;
      option.textContent = branch.name;
      select.appendChild(option);
    });

    if (previousValue) {
      select.value = previousValue;
    }
  });
}


// تحميل الأصناف
async function loadTransferProducts() {
  const { data, error } = await supabase
    .from('products')
    .select('id, name, code, barcode, base_unit')
    .eq('active', true)
    .order('name');

  if (error) {
    showTransferMessage('تعذر تحميل الأصناف: ' + error.message);
    return;
  }

  transferProducts = data || [];

  transferProductsList.replaceChildren();

  transferProducts.forEach(function (product) {
    const option = document.createElement('option');

    option.value = product.name + ' | ' + product.code;
    option.label = product.barcode || '';

    transferProductsList.appendChild(option);
  });
}


// البحث عن الصنف بالاسم أو الكود أو الباركود
function findTransferProduct(value) {
  const search = value.trim().toLowerCase();

  if (!search) return null;

  const matchingUnit = carfoodUnits.filter(u=>String(u.barcode||'').toLowerCase()===search && u.barcode);
  if(matchingUnit.length===1){const p=transferProducts.find(x=>String(x.id)===String(matchingUnit[0].product_id));if(p)return p;}
  const matches=transferProducts.filter(function (product) {
    return (
      String(product.name || '').toLowerCase() === search ||
      String(product.code || '').toLowerCase() === search ||
      String(product.barcode || '').toLowerCase() === search ||
      (product.name + ' | ' + product.code).toLowerCase() === search
    );
  });
  return matches.length===1?matches[0]:null;
}

transferProduct.addEventListener('input',()=>{const p=findTransferProduct(transferProduct.value);const u=carfoodUnits.find(x=>String(x.product_id)===String(p?.id)&&x.barcode===transferProduct.value.trim());chooseUnits(document.getElementById('transferUnit'),p,u?.unit);});

// إضافة صنف إلى قائمة التحويل
function addProductToTransfer(product, quantity, unit=product.base_unit) {
  const existingItem = transferItems.find(function (item) {
    return item.id === product.id && item.unit === unit;
  });

  if (existingItem) {
    existingItem.quantity += quantity;
  } else {
    transferItems.push({
      id: product.id,
      name: product.name,
      code: product.code,
      unit: unit,
      quantity: quantity
    });
  }

  renderTransferItems();
}


// عرض الأصناف المضافة
function renderTransferItems() {
  transferItemsBody.replaceChildren();

  if (transferItems.length === 0) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');

    cell.colSpan = 4;
    cell.textContent = 'لم تتم إضافة أصناف بعد';

    row.appendChild(cell);
    transferItemsBody.appendChild(row);
    return;
  }

  transferItems.forEach(function (item, index) {
    const row = document.createElement('tr');

    const nameCell = document.createElement('td');
    nameCell.textContent = item.name + ' (' + (item.unit || '') + ')';

    const codeCell = document.createElement('td');
    codeCell.textContent = item.code || '-';

    const quantityCell = document.createElement('td');
    const quantityInput = document.createElement('input');

    quantityInput.type = 'number';
    quantityInput.min = '0.001';
    quantityInput.step = '0.001';
    quantityInput.value = item.quantity;
    quantityInput.style.width = '100px';

    quantityInput.addEventListener('change', function () {
      const newQuantity = Number(quantityInput.value);

      if (
        !Number.isFinite(newQuantity) ||
        newQuantity <= 0 ||
        Math.abs(newQuantity * 1000 - Math.round(newQuantity * 1000)) > 0.000001
      ) {
        showTransferMessage('أدخل كمية صحيحة حتى 3 أرقام عشرية.');
        renderTransferItems();
        return;
      }

      transferItems[index].quantity = newQuantity;
      showTransferMessage('تم تحديث الكمية.', true);
    });

    quantityCell.appendChild(quantityInput);

    const deleteCell = document.createElement('td');
    const deleteButton = document.createElement('button');

    deleteButton.type = 'button';
    deleteButton.textContent = 'حذف';

    deleteButton.addEventListener('click', function () {
      transferItems.splice(index, 1);
      renderTransferItems();
      showTransferMessage('تم حذف الصنف من التحويل.', true);
    });

    deleteCell.appendChild(deleteButton);

    row.appendChild(nameCell);
    row.appendChild(codeCell);
    row.appendChild(quantityCell);
    row.appendChild(deleteCell);

    transferItemsBody.appendChild(row);
  });
}


// إضافة صنف يدويًا
addTransferItemButton.addEventListener('click', function () {
  const productValue = transferProduct.value.trim();
  const quantity = Number(transferQuantity.value);

  if (!productValue) {
    showTransferMessage('ابحث عن الصنف بالاسم أو الكود أو الباركود.');
    return;
  }

  if (
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.000001
  ) {
    showTransferMessage('أدخل كمية صحيحة حتى 3 أرقام عشرية.');
    return;
  }

  const product = findTransferProduct(productValue);

  if (!product) {
    showTransferMessage('الصنف غير موجود أو موقوف.');
    return;
  }

  addProductToTransfer(product, quantity, document.getElementById('transferUnit').value || product.base_unit);

  transferProduct.value = '';
  transferQuantity.value = '';

  showTransferMessage('تمت إضافة الصنف للتحويل.', true);
});


// إيقاف كاميرا التحويل
async function stopTransferScanner() {
  if (transferBarcodeScanner) {
    const scanner = transferBarcodeScanner;
    transferBarcodeScanner = null;

    try {
      await scanner.stop();
    } catch (error) {
      // قد تكون الكاميرا توقفت بالفعل
    }

    try {
      scanner.clear();
    } catch (error) {
      // تجاهل خطأ تنظيف القارئ
    }
  }

  transferBarcodeScannerBox.hidden = true;
}


// تشغيل كاميرا التحويل
scanTransferBarcodeButton.addEventListener('click', async function () {
  if (transferBarcodeScanner) return;

  transferBarcodeScannerBox.hidden = false;
  transferScanHandled = false;

  transferBarcodeScanner =
    new Html5Qrcode('transferBarcodeReader');

  try {
    await transferBarcodeScanner.start(
      { facingMode: 'environment' },
      {
        fps: 10,
        qrbox: { width: 250, height: 150 }
      },
      async function (decodedText) {
        if (transferScanHandled) return;

        transferScanHandled = true;

        const barcode = decodedText.trim();

        await stopTransferScanner();

        const product = findTransferProduct(barcode);

        if (!product) {
          showTransferMessage(
            'الباركود غير موجود أو الصنف موقوف: ' + barcode
          );
          return;
        }

        // كل مسحة تضيف وحدة واحدة
        const alternate=carfoodUnits.find(u=>String(u.product_id)===String(product.id)&&u.barcode===barcode);
        addProductToTransfer(product, 1, alternate?.unit||product.base_unit);

        showTransferMessage(
          'تمت إضافة وحدة من: ' + product.name,
          true
        );
      }
    );
  } catch (error) {
    await stopTransferScanner();

    showTransferMessage(
      'تعذر تشغيل الكاميرا. تأكد من السماح باستخدام الكاميرا.'
    );
  }
});


// زر إيقاف الكاميرا
stopTransferBarcodeButton.addEventListener('click', async function () {
  await stopTransferScanner();
});


// اعتماد التحويل متعدد الأصناف
transferForm.addEventListener('submit', async function (event) {
  event.preventDefault();

  const fromId = Number(transferFrom.value);
  const toId = Number(transferTo.value);
  const notes = transferNotes.value.trim() || null;

  if (!fromId || !toId) {
    showTransferMessage('اختر الموقع المرسل والموقع المستلم.');
    return;
  }

  if (fromId === toId) {
    showTransferMessage('لا يمكن التحويل من الموقع إلى نفسه.');
    return;
  }

  if (transferItems.length === 0) {
    showTransferMessage('أضف صنفًا واحدًا على الأقل للتحويل.');
    return;
  }

  const invalidItem = transferItems.some(function (item) {
    return (
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0 ||
      Math.abs(item.quantity * 1000 - Math.round(item.quantity * 1000)) > 0.000001
    );
  });

  if (invalidItem) {
    showTransferMessage('تأكد من صحة كميات جميع الأصناف.');
    return;
  }

  const submitButton =
    transferForm.querySelector('button[type="submit"]');

  if(submitButton.disabled)return;
  if(!confirm('تأكيد اعتماد التحويل بالكميات المحددة؟'))return;
  submitButton.disabled = true;

  showTransferMessage('جاري تنفيذ التحويل بالكامل...', true);

  try {
    await stopTransferScanner();

    const { data, error } = await supabase.rpc(
      'create_stock_transfer_multi',
      {
        p_from_branch_id: fromId,
        p_to_branch_id: toId,
        p_items: transferItems.map(function (item) {
          return {
            product_id: item.id,
            unit: item.unit,
            quantity: item.quantity
          };
        }),
        p_notes: notes
      }
    );

    if (error) throw error;

    transferItems = [];
    renderTransferItems();

    transferProduct.value = '';
    transferQuantity.value = '';
    transferNotes.value = '';

    showTransferMessage(data, true);

  } catch (error) {
    showTransferMessage(
      'تعذر تنفيذ التحويل: ' + error.message
    );

  } finally {
    submitButton.disabled = false;
  }
});


// تجهيز صفحة التحويلات
async function initializeTransferPage() {
  await refreshCarfoodUnits();
  await Promise.all([
    loadTransferBranches(),
    loadTransferProducts()
  ]);
}


// عند فتح صفحة التحويلات
pageLinks.forEach(function (link) {
  if (link.dataset.page === 'movementPage') {
    link.addEventListener('click', initializeTransferPage);
  }
});
// عند فتح صفحة الفروع
pageLinks.forEach(function (link) {
  if (link.dataset.page === 'branchesPage') {
    link.addEventListener('click', loadBranchesSummary);
  }
});

// عند فتح التحويلات من رابط سريع
quickLinks.forEach(function (button) {
  if (button.dataset.goPage === 'movementPage') {
    button.addEventListener('click', initializeTransferPage);
  }
});


// تجهيز الجدول أول مرة
renderTransferItems();
// ================================
// ملخص أرصدة الفروع
// ================================

const branchesContent = document.getElementById('branchesContent');


async function loadBranchesSummary() {
  if (!branchesContent) return;

  branchesContent.textContent = 'جاري تحميل أرصدة الفروع...';

  const results = await Promise.all([
    supabase.from('branches').select('id,name,type').eq('active',true).order('id'),
    supabase.from('products').select('id,name,selling_price,base_unit')
  ]);
  const [branchesResult, productsResult] = results;

const error = results.find(result => result.error)?.error;

if (error) {
  branchesContent.textContent =
    'تعذر تحميل أرصدة الفروع: ' + error.message;
  return;
}

const branches = branchesResult.data || [];

// تعبئة قائمة الفروع في لوحة إدارة روابط الجرد
const stocktakeLinkBranch =
  document.getElementById('stocktakeLinkBranch');

if (stocktakeLinkBranch) {
  const selectedValue = stocktakeLinkBranch.value;

  stocktakeLinkBranch.replaceChildren();

  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = 'اختر الفرع أو المستودع';
  stocktakeLinkBranch.appendChild(defaultOption);

  branches.forEach(branch => {
    const option = document.createElement('option');
    option.value = String(branch.id);
    option.textContent = branch.name;
    stocktakeLinkBranch.appendChild(option);
  });

  // الاحتفاظ بالفرع المختار إن كان ما زال موجودًا
  if (
    selectedValue &&
    branches.some(branch => String(branch.id) === selectedValue)
  ) {
    stocktakeLinkBranch.value = selectedValue;
  }
}

const stock = new Map();
const transfersMap = new Map();
const productsMap = new Map();
const totals = new Map();

branches.forEach(branch => {
  totals.set(branch.id, {
    name: branch.name,
    value: 0,
    items: []
  });
});


  // بيانات الأصناف
  (productsResult.data || []).forEach(product => {
    productsMap.set(product.id, {
      name: product.name,
      price: Number(product.selling_price || 0),
      unit: product.base_unit || '-'
    });
  });

  try { await replaceStockBalances(stock); } catch(e) { branchesContent.textContent = e.message; return; }
  // تجميع الأصناف داخل كل فرع
  stock.forEach((quantity, key) => {
    const [branchId, productId] = key.split(':').map(Number);

    const branch = totals.get(branchId);
    const product = productsMap.get(productId);

    if (!branch || !product || quantity === 0) return;

    const itemValue = quantity * product.price;

    branch.value += itemValue;

    branch.items.push({
      name: product.name,
      quantity,
      unit: product.unit,
      price: product.price,
      value: itemValue
    });
  });

  const formatter = new Intl.NumberFormat('ar-SA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const formatSAR = value => formatter.format(value) + ' ر.س';

  // إنشاء عرض الفروع
  const container = document.createElement('div');

  totals.forEach(branch => {
    const details = document.createElement('details');
    details.className = 'branch-stock-details';

    const summary = document.createElement('summary');

    const branchName = document.createElement('strong');
    branchName.textContent = branch.name;

    const branchValue = document.createElement('span');
    branchValue.textContent =
      'إجمالي المخزون: ' + formatSAR(branch.value);

    summary.append(branchName, branchValue);
    details.appendChild(summary);

    if (branch.items.length === 0) {
      const emptyMessage = document.createElement('p');
      emptyMessage.textContent = 'لا توجد أصناف مسجلة في هذا الفرع.';
      details.appendChild(emptyMessage);
    } else {
      const table = document.createElement('table');

      const thead = document.createElement('thead');
      const headerRow = document.createElement('tr');

      [
        'اسم الصنف',
        'الكمية',
        'الوحدة',
        'سعر الوحدة',
        'إجمالي القيمة'
      ].forEach(title => {
        const th = document.createElement('th');
        th.textContent = title;
        headerRow.appendChild(th);
      });

      thead.appendChild(headerRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');

      branch.items.forEach(item => {
        const row = document.createElement('tr');

        [
          item.name,
          formatter.format(item.quantity),
          item.unit,
          formatSAR(item.price),
          formatSAR(item.value)
        ].forEach(value => {
          const td = document.createElement('td');
          td.textContent = value;
          row.appendChild(td);
        });

        tbody.appendChild(row);
      });

      table.appendChild(tbody);
      details.appendChild(table);
    }

    container.appendChild(details);
  });

  branchesContent.replaceChildren(container);
}



// ================================
// تقرير الأصناف المنخفضة
// ================================

async function loadLowStock() {
  const message = document.getElementById('lowStockMessage');
  const resultsContainer = document.getElementById('lowStockResults');

  if (!message || !resultsContainer) return;

  message.textContent = 'جاري حساب أرصدة الأصناف ومقارنتها بحد إعادة الطلب...';
  resultsContainer.replaceChildren();

  try {
    const [
      branchesResult,
      openingResult,
      transfersResult,
      transferItemsResult,
      productsResult,
      salesImportsResult,
      salesItemsResult
    ] = await Promise.all([
      supabase.from('branches')
        .select('id,name,type')
        .eq('active', true)
        .order('id'),
      supabase.from('opening_balances')
        .select('branch_id,product_id,quantity'),
      supabase.from('transfers')
        .select('id,from_branch_id,to_branch_id'),
      supabase.from('transfer_items')
        .select('transfer_id,product_id,quantity'),
      supabase.from('products')
        .select('id,name,base_unit,reorder_level,active')
        .eq('active', true),
      supabase.from('sales_imports')
        .select('id,branch_id'),
      supabase.from('sales_import_items')
        .select('import_id,product_id,quantity,movement_type')
    ]);

    const queryResults = [
      branchesResult,
      openingResult,
      transfersResult,
      transferItemsResult,
      productsResult,
      salesImportsResult,
      salesItemsResult
    ];
    const queryError = queryResults.find(result => result.error)?.error;
    if (queryError) throw queryError;

    const branches = branchesResult.data || [];
    const products = productsResult.data || [];
    const stock = new Map();
    const transferMap = new Map(
      (transfersResult.data || []).map(transfer => [transfer.id, transfer])
    );
    const salesImportBranchMap = new Map(
      (salesImportsResult.data || []).map(report => [report.id, report.branch_id])
    );

    // تهيئة رصيد صفر لكل صنف نشط في كل موقع حتى تظهر الأصناف التي لم يسبق لها حركة.
    branches.forEach(branch => {
      products.forEach(product => {
        stock.set(`${branch.id}:${product.id}`, 0);
      });
    });

    // الأرصدة الافتتاحية.
    (openingResult.data || []).forEach(item => {
      const key = `${item.branch_id}:${item.product_id}`;
      stock.set(key, (stock.get(key) || 0) + Number(item.quantity || 0));
    });

    // المبيعات والمرتجعات.
    (salesItemsResult.data || []).forEach(item => {
      const branchId = salesImportBranchMap.get(item.import_id);
      if (branchId == null) return;

      const key = `${branchId}:${item.product_id}`;
      const quantity = Number(item.quantity || 0);
      if (item.movement_type === 'sale') {
        stock.set(key, (stock.get(key) || 0) - quantity);
      } else if (item.movement_type === 'return') {
        stock.set(key, (stock.get(key) || 0) + quantity);
      }
    });

    // التحويلات: خصم من الموقع المرسل وإضافة للموقع المستلم.
    (transferItemsResult.data || []).forEach(item => {
      const transfer = transferMap.get(item.transfer_id);
      if (!transfer) return;

      const quantity = Number(item.quantity || 0);
      const fromKey = `${transfer.from_branch_id}:${item.product_id}`;
      const toKey = `${transfer.to_branch_id}:${item.product_id}`;
      stock.set(fromKey, (stock.get(fromKey) || 0) - quantity);
      stock.set(toKey, (stock.get(toKey) || 0) + quantity);
    });

    await replaceStockBalances(stock);
    // تحديد المستودع الرئيسي بالاسم، دون افتراض قيمة غير مؤكدة لحقل type.
    const warehouse = branches.find(branch =>
      String(branch.name || '').trim().includes('مستودع')
    );
    const branchLocations = branches.filter(branch => !warehouse || branch.id !== warehouse.id);
    const productMap = new Map(products.map(product => [product.id, product]));
    const shortagesByProduct = new Map();

    // إجمالي الكمية المطلوبة لتغطية النقص في جميع الفروع لكل صنف.
    branchLocations.forEach(branch => {
      products.forEach(product => {
        const key = `${branch.id}:${product.id}`;
        const quantity = Number(stock.get(key) || 0);
        const reorderLevel = Number(product.reorder_level || 0);
        if (quantity > reorderLevel) return;

        const shortage = Math.max(0, reorderLevel - quantity);
        shortagesByProduct.set(
          product.id,
          (shortagesByProduct.get(product.id) || 0) + shortage
        );
      });
    });

    const formatter = new Intl.NumberFormat('ar-SA', {
      maximumFractionDigits: 3
    });
    const tableWrap = document.createElement('div');
    tableWrap.className = 'low-stock-table-wrap';
    const table = document.createElement('table');
    table.className = 'low-stock-table';
    const headers = [
      'الفرع',
      'الصنف',
      'الرصيد الحالي',
      'حد إعادة الطلب',
      'الكمية المطلوبة',
      'رصيد المستودع',
      'كفاية المستودع لتغطية فروع الصنف',
      'حالة المخزون'
    ];
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    headers.forEach(label => {
      const th = document.createElement('th');
      th.textContent = label;
      headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    let lowStockCount = 0;

    branchLocations.forEach(branch => {
      products.forEach(product => {
        const currentQuantity = Number(stock.get(`${branch.id}:${product.id}`) || 0);
        const reorderLevel = Number(product.reorder_level || 0);
        const isLow = currentQuantity < reorderLevel;
        const isAtReorderLevel = currentQuantity === reorderLevel;

        if (isLow || isAtReorderLevel) lowStockCount += 1;

        const requiredQuantity = Math.max(0, reorderLevel - currentQuantity);
        const warehouseQuantity = warehouse
          ? Number(stock.get(`${warehouse.id}:${product.id}`) || 0)
          : null;
        const totalRequired = shortagesByProduct.get(product.id) || 0;
        const warehouseSufficient = warehouseQuantity !== null &&
          warehouseQuantity >= totalRequired;

        const row = document.createElement('tr');
        const values = [
          branch.name,
          `${product.name} (${product.base_unit || '-'})`,
          formatter.format(currentQuantity),
          formatter.format(reorderLevel),
          formatter.format(requiredQuantity),
          warehouseQuantity === null ? 'لم يتم تحديد المستودع' : formatter.format(warehouseQuantity),
          warehouseQuantity === null
            ? 'غير متاح التحقق'
            : `${warehouseSufficient ? 'كافٍ' : 'غير كافٍ'} — إجمالي احتياج الفروع: ${formatter.format(totalRequired)}`,
          isLow ? 'منخفض' : isAtReorderLevel ? 'عند حد الطلب' : 'آمن'
        ];

        row.className = isLow
          ? 'low-stock-row-red'
          : isAtReorderLevel
            ? 'low-stock-row-yellow'
            : 'low-stock-row-green';

        values.forEach((value, index) => {
          const td = document.createElement('td');
          td.textContent = value;
          if (index === 6) {
            td.className = warehouseQuantity === null
              ? ''
              : warehouseSufficient
                ? 'low-stock-status-ok'
                : 'low-stock-status-no';
          }
          if (index === 7) td.className = 'low-stock-status-label';
          row.appendChild(td);
        });
        tbody.appendChild(row);
      });
    });

    const legend = document.createElement('div');
    legend.className = 'low-stock-legend';
    legend.innerHTML = `
      <span class="low-stock-legend-item low-stock-legend-red">أحمر: أقل من حد إعادة الطلب</span>
      <span class="low-stock-legend-item low-stock-legend-yellow">أصفر: يساوي حد إعادة الطلب</span>
      <span class="low-stock-legend-item low-stock-legend-green">أخضر: أعلى من حد إعادة الطلب</span>
    `;
    resultsContainer.appendChild(legend);

    if (lowStockCount === 0) {
      const empty = document.createElement('p');
      empty.className = 'low-stock-empty';
      empty.textContent = 'ممتاز! لا توجد أصناف أقل من حد إعادة الطلب أو مساوية له.';
      resultsContainer.appendChild(empty);
    }

    table.appendChild(tbody);
    tableWrap.appendChild(table);
    resultsContainer.appendChild(tableWrap);

    if (!warehouse) {
      message.textContent = `تم فحص ${branchLocations.length} فرعًا و${products.length} صنفًا. ظهرت ${lowStockCount} حالة منخفضة. لم يتم العثور على موقع اسمه يحتوي على كلمة «مستودع»، لذلك لم يمكن التحقق من كفاية رصيده.`;
    } else {
      message.textContent = `تم فحص ${branchLocations.length} فرعًا و${products.length} صنفًا. عدد حالات انخفاض المخزون: ${lowStockCount}. المستودع المحدد: ${warehouse.name}.`;
    }
  } catch (error) {
    console.error('Load low stock error:', error);
    message.textContent = 'تعذر تحميل تقرير الأصناف المنخفضة: ' + (error.message || error);
  }
}

// ================================
// نظام التقارير والطباعة
// ================================

const reportType = document.getElementById('reportType');
const reportBranch = document.getElementById('reportBranch');
const reportSearch = document.getElementById('reportSearch');
const reportDateFrom = document.getElementById('reportDateFrom');
const reportDateTo = document.getElementById('reportDateTo');
const generateReportButton = document.getElementById('generateReportButton');
const printReportButton = document.getElementById('printReportButton');
const exportReportButton = document.getElementById('exportReportButton');
const reportMessage = document.getElementById('reportMessage');
const reportResult = document.getElementById('reportResult');

let reportBranches = [];

const reportMoney = new Intl.NumberFormat('ar-SA', {
  style: 'currency',
  currency: 'SAR',
  minimumFractionDigits: 2
});

async function initializeReports() {
  reportMessage.textContent = 'جاري تحميل الفروع...';

  const { data, error } = await supabase
    .from('branches')
    .select('id, name')
    .eq('active', true)
    .order('id');

  if (error) {
    reportMessage.textContent = 'تعذر تحميل الفروع: ' + error.message;
    return;
  }

  reportBranches = data || [];
  reportBranch.replaceChildren();

  const allOption = document.createElement('option');
  allOption.value = '';
  allOption.textContent = 'كل المواقع';
  reportBranch.appendChild(allOption);

  reportBranches.forEach(branch => {
    const option = document.createElement('option');
    option.value = branch.id;
    option.textContent = branch.name;
    reportBranch.appendChild(option);
  });

  reportMessage.textContent = '';
}

function addReportCell(row, value, tag = 'td') {
  const cell = document.createElement(tag);
  cell.textContent = value ?? '-';
  row.appendChild(cell);
  return cell;
}

function createReportTable(headers, rows) {
  const table = document.createElement('table');
  table.className = 'products-table';

  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');

  headers.forEach(header => addReportCell(headerRow, header, 'th'));

  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');

  rows.forEach(values => {
    const row = document.createElement('tr');
    values.forEach(value => addReportCell(row, value));
    tbody.appendChild(row);
  });

  table.appendChild(tbody);
  return table;
}


async function generateReport() {
  reportMessage.textContent = 'جاري إعداد التقرير...';
  reportResult.replaceChildren();

  try {
    const type = reportType.value;
    const selectedBranch = reportBranch.value;
    const search = reportSearch.value.trim().toLowerCase();

    const [
      branchesResult,
      openingResult,
      transfersResult,
      itemsResult,
      productsResult,
      salesImportsResult,
      salesItemsResult
    ] = await Promise.all([
      supabase.from('branches').select('id,name').eq('active', true).order('id'),
      supabase.from('opening_balances').select('branch_id,product_id,quantity'),
      supabase.from('transfers').select('id,reference,from_branch_id,to_branch_id,transfer_date,notes').order('transfer_date', { ascending: false }),
      supabase.from('transfer_items').select('transfer_id,product_id,quantity'),
      supabase.from('products').select('id,code,name,base_unit,selling_price'),
      supabase.from('sales_imports').select('id,branch_id'),
      supabase.from('sales_import_items').select('import_id,product_id,quantity,movement_type')
    ]);

    const results = [
      branchesResult,
      openingResult,
      transfersResult,
      itemsResult,
      productsResult,
      salesImportsResult,
      salesItemsResult
    ];

    const error = results.find(result => result.error)?.error;
    if (error) throw error;

    const branches = branchesResult.data || [];
    const openings = openingResult.data || [];
    const transfers = transfersResult.data || [];
    const items = itemsResult.data || [];
    const products = productsResult.data || [];
    const salesImports = salesImportsResult.data || [];
    const salesItems = salesItemsResult.data || [];

    const branchMap = new Map(branches.map(branch => [branch.id, branch.name]));
    const productMap = new Map(products.map(product => [product.id, product]));
    const transferMap = new Map(transfers.map(transfer => [transfer.id, transfer]));

    const title = document.createElement('h2');

    title.textContent =
      type === 'stock' ? 'تقرير أرصدة الأصناف' :
      type === 'transfers' ? 'تقرير التحويلات المخزنية' :
      'تقرير إجمالي قيمة مخزون الفروع';

    reportResult.appendChild(title);

    // ================================
    // تقرير التحويلات
    // ================================

    if (type === 'transfers') {
      const fromDate = reportDateFrom.value;
      const toDate = reportDateTo.value;

      const filteredTransfers = transfers.filter(transfer => {
        const date = transfer.transfer_date
          ? transfer.transfer_date.slice(0, 10)
          : '';

        if (selectedBranch &&
          Number(selectedBranch) !== transfer.from_branch_id &&
          Number(selectedBranch) !== transfer.to_branch_id) return false;

        if (fromDate && date < fromDate) return false;
        if (toDate && date > toDate) return false;

        if (search) {
          const text = [
            transfer.reference,
            transfer.notes,
            branchMap.get(transfer.from_branch_id),
            branchMap.get(transfer.to_branch_id)
          ].join(' ').toLowerCase();

          const itemMatch = items.some(item => {
            if (item.transfer_id !== transfer.id) return false;

            const product = productMap.get(item.product_id);

            return product && [
              product.name,
              product.code
            ].join(' ').toLowerCase().includes(search);
          });

          if (!text.includes(search) && !itemMatch) return false;
        }

        return true;
      });

      if (filteredTransfers.length === 0) {
        reportResult.appendChild(document.createTextNode('لا توجد تحويلات مطابقة.'));
      }

      filteredTransfers.forEach(transfer => {
        const section = document.createElement('section');
        section.className = 'panel';

        const heading = document.createElement('h3');
        heading.textContent = 'رقم التحويل: ' + transfer.reference;
        section.appendChild(heading);

        const details = document.createElement('p');

        
const transferDate = transfer.transfer_date
? new Date(transfer.transfer_date).toLocaleString('ar-SA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Riyadh'
  })
: '-';

details.textContent =
'التاريخ: ' + (transfer.transfer_date || '-') +
' | من: ' + (branchMap.get(transfer.from_branch_id) || '-') +
' | إلى: ' + (branchMap.get(transfer.to_branch_id) || '-');

section.appendChild(details);


        if (transfer.notes) {
          const notes = document.createElement('p');
          notes.textContent = 'ملاحظات: ' + transfer.notes;
          section.appendChild(notes);
        }

        const transferItems = items.filter(item =>
          item.transfer_id === transfer.id
        );

        let transferTotal = 0;

        const rows = transferItems.map(item => {
          const product = productMap.get(item.product_id);
          const quantity = Number(item.quantity || 0);
          const price = Number(product?.selling_price || 0);
          const total = quantity * price;

          transferTotal += total;

          return [
            product?.name || '-',
            product?.code || '-',
            product?.base_unit || '-',
            quantity,
            reportMoney.format(price),
            reportMoney.format(total)
          ];
        });

        section.appendChild(createReportTable(
          ['الصنف', 'الكود', 'الوحدة', 'الكمية', 'سعر الوحدة', 'الإجمالي'],
          rows
        ));

        const totalText = document.createElement('h3');

        totalText.textContent =
          'إجمالي قيمة التحويل بسعر البيع: ' +
          reportMoney.format(transferTotal);

        section.appendChild(totalText);

        const signatures = document.createElement('p');

        signatures.textContent =
          'توقيع المسلم: ____________________   توقيع المستلم: ____________________';

        section.appendChild(signatures);
        reportResult.appendChild(section);
      });
    }

    // ================================
    // حساب أرصدة الأصناف الحالية
    // مع احتساب المبيعات والمرتجعات
    // ================================

    if (type === 'stock' || type === 'summary') {
      const stock = new Map();

      // الأرصدة الافتتاحية
      openings.forEach(item => {
        const key = `${item.branch_id}:${item.product_id}`;
stock.set(key, (stock.get(key) || 0) + Number(item.quantity || 0));
      });

      // التحويلات المخزنية
      items.forEach(item => {
        const transfer = transferMap.get(item.transfer_id);
        if (!transfer) return;

        const quantity = Number(item.quantity || 0);
const fromKey = `${transfer.from_branch_id}:${item.product_id}`;
        const toKey = `${transfer.to_branch_id}:${item.product_id}`;

        stock.set(fromKey, (stock.get(fromKey) || 0) - quantity);
        stock.set(toKey, (stock.get(toKey) || 0) + quantity);
      });

      // ربط تقارير المبيعات بالفروع
      const salesImportMap = new Map();

      salesImports.forEach(importItem => {
        salesImportMap.set(
          importItem.id,
          importItem.branch_id
        );
      });

      // احتساب المبيعات والمرتجعات
      salesItems.forEach(item => {
        const branchId = salesImportMap.get(item.import_id);

        if (branchId == null) return;

        const key = `${branchId}:${item.product_id}`;
        const quantity = Number(item.quantity || 0);
        const currentQuantity = stock.get(key) || 0;

        if (item.movement_type === 'sale') {
          // المبيعات تخصم من المخزون
          stock.set(key, currentQuantity - quantity);

        } else if (item.movement_type === 'return') {
          // المرتجعات تضاف إلى المخزون
          stock.set(key, currentQuantity + quantity);
        }
      });

      await replaceStockBalances(stock);
      // إجمالي قيمة المخزون لكل فرع
      const branchTotals = new Map(
        branches.map(branch => [branch.id, 0])
      );

      const stockRows = [];

      stock.forEach((quantity, key) => {
        const [branchId, productId] = key.split(':').map(Number);

        const product = productMap.get(productId);

        if (!product) return;
if (selectedBranch && branchId !== Number(selectedBranch)) return;
        if (search && ![
            product.name,
            product.code
          ].join(' ').toLowerCase().includes(search)) return;

        const price = Number(product.selling_price || 0);
        const value = quantity * price;

        branchTotals.set(
          branchId,
          (branchTotals.get(branchId) || 0) + value
        );

        if (type === 'stock') {
          stockRows.push([
            branchMap.get(branchId) || '-',
            product.name,
            product.code || '-',
            product.base_unit || '-',
            quantity,
            reportMoney.format(price),
            reportMoney.format(value)
          ]);
        }
      });

      // ================================
      // تقرير أرصدة الأصناف
      // ================================

      if (type === 'stock') {
        reportResult.appendChild(createReportTable(
          ['الموقع', 'اسم الصنف', 'الكود', 'الوحدة', 'الكمية', 'سعر البيع', 'إجمالي القيمة'],
          stockRows
        ));

        const total = stockRows.reduce((sum, row) => {
          const value = Number(
            String(row[6]).replace(/[^\d.-]/g, '')
          );
          return sum + (Number.isFinite(value) ? value : 0);
        }, 0);

        const note = document.createElement('p');
note.textContent = 'عدد السجلات: ' + stockRows.length;
        reportResult.appendChild(note);
      } else {
        const rows = branches
          .filter(branch => !selectedBranch || branch.id === Number(selectedBranch))
          .map(branch => [
          branch.name,
          reportMoney.format(branchTotals.get(branch.id) || 0)
        ]);

        reportResult.appendChild(createReportTable(
          ['الفرع أو المستودع', 'إجمالي قيمة المخزون بسعر البيع'],
          rows
        ));

        const grandTotal = rows.reduce((sum, row, index) => {
          const branch = branches.filter(b =>
            !selectedBranch || b.id === Number(selectedBranch)
          )[index];

          return sum + (branchTotals.get(branch.id) || 0);
        }, 0);

        const total = document.createElement('h3');
total.textContent = 'إجمالي قيمة المخزون: ' + reportMoney.format(grandTotal);
        reportResult.appendChild(total);
      }
    }

    reportMessage.textContent = 'تم إعداد التقرير.';

  } catch (error) {
    reportMessage.textContent = 'تعذر إعداد التقرير: ' + error.message;
  }
}


generateReportButton.addEventListener('click', generateReport);

printReportButton.addEventListener('click', function () {
  if (!reportResult || reportResult.children.length <= 1) {
    reportMessage.textContent = 'اعرض التقرير أولاً قبل الطباعة.';
    return;
  }

  const printWindow = window.open('', '_blank');

  if (!printWindow) {
    reportMessage.textContent = 'اسمح بفتح النوافذ المنبثقة للطباعة.';
    return;
  }

  printWindow.addEventListener('load', function () {
    printWindow.focus();
    printWindow.print();
  }, { once: true });

  printWindow.document.open();
  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
      <meta charset="UTF-8">
      <title>تقرير المخزون والتحويلات</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          direction: rtl;
          padding: 20px;
          color: #222;
        }
        h2, h3 { text-align: center; }
        table {
          width: 100%;
          border-collapse: collapse;
          margin: 15px 0;
        }
        th, td {
          border: 1px solid #777;
          padding: 8px;
          text-align: center;
        }
        th { background: #eee; }
        .panel {
          border: 1px solid #aaa;
          padding: 12px;
          margin-bottom: 20px;
          page-break-inside: avoid;
        }
        @page { size: A4; margin: 12mm; }
      </style>
    </head>
    <body>
      <div style="text-align:center;margin-bottom:12px"><img src="data:image/png;base64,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" alt="كارفود للتمور" style="width:100px;height:auto"><div>كارفود للتمور | CarFood Dates</div></div>
      ${reportResult.innerHTML}
    </body>
    </html>
  `);

  printWindow.document.close();
printWindow.focus();

  printWindow.onload = function () {
    printWindow.print();
  };
});

// تجهيز صفحة التقارير عند فتحها
pageLinks.forEach(function (link) {
  if (link.dataset.page === 'advancedReportsPage') {
    link.addEventListener('click', initializeReports);
  }
});

quickLinks.forEach(function (button) {
  if (button.dataset.goPage === 'advancedReportsPage') {
    button.addEventListener('click', initializeReports);
  }
});
// ================================
// تصدير التقارير إلى Excel
// ================================

if (exportReportButton) {
  exportReportButton.addEventListener('click', function () {
    const tables = Array.from(reportResult.querySelectorAll('table'));

    if (tables.length === 0) {
      reportMessage.textContent = 'لا توجد بيانات للتصدير. اعرض التقرير أولاً.';
      return;
    }

    try {
      const workbook = XLSX.utils.book_new();

      tables.forEach((table, index) => {
        const rows = Array.from(table.querySelectorAll('tr')).map(row =>
          Array.from(row.querySelectorAll('th, td')).map(cell =>
            cell.textContent.trim()
          )
        );

        const sheet = XLSX.utils.aoa_to_sheet(rows);

        let sheetName = 'التقرير';
        if (reportType.value === 'transfers') {
          sheetName = `تحويل ${index + 1}`;
        } else if (reportType.value === 'stock') {
          sheetName = 'أرصدة الأصناف';
        } else {
          sheetName = 'إجمالي الفروع';
        }

        XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
      });

      const fileName =
        reportType.value === 'stock' ? 'تقرير_أرصدة_الأصناف.xlsx' :
        reportType.value === 'transfers' ? 'تقرير_التحويلات.xlsx' :
        'تقرير_إجمالي_الفروع.xlsx';

      XLSX.writeFile(workbook, fileName);

      reportMessage.textContent = 'تم تصدير التقرير إلى Excel.';
    } catch (error) {
      reportMessage.textContent = 'حدث خطأ أثناء التصدير: ' + error.message;
      console.error(error);
    }
  });
}
// ================================
// مراجعة الأصناف من ملف Excel
// ================================

if (previewProductsExcel) {
  previewProductsExcel.addEventListener('click', async function () {
    const file = productsExcelFile.files[0];

    productsExcelMessage.textContent = '';
    productsExcelPreview.innerHTML = '';
    importProductsExcel.hidden = true;
    excelProductsData = [];

    if (!file) {
      productsExcelMessage.textContent = 'من فضلك اختر ملف Excel أولاً.';
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];

      const rows = XLSX.utils.sheet_to_json(sheet, {
        header: [
          'كود الصنف',
          'الباركود',
          'اسم الصنف',
          'التصنيف',
          'الوحدة الأساسية',
          'تكلفة الوحدة',
          'سعر البيع',
          'حد إعادة الطلب'
        ],
        range: 0,
        defval: '',
        raw: false
      });

      if (rows.length === 0) {
        productsExcelMessage.textContent = 'الملف لا يحتوي على أصناف.';
        return;
      }

      const existingCodes = new Set(
        allProducts.map(p => String(p.code).trim())
      );

      const existingBarcodes = new Set(
        allProducts
          .map(p => String(p.barcode || '').trim())
          .filter(Boolean)
      );

      const newCodes = new Set();
      const newBarcodes = new Set();
      const errors = [];

      rows.forEach((row, index) => {
        const product = {
          code: String(row['كود الصنف'] || '').trim(),
          barcode: String(row['الباركود'] || '').trim() || null,
          name: String(row['اسم الصنف'] || '').trim(),
          category: String(row['التصنيف'] || '').trim() || null,
          base_unit: String(row['الوحدة الأساسية'] || '').trim(),
          cost: Number(row['تكلفة الوحدة']),
          selling_price: Number(row['سعر البيع']),
          reorder_level: Number(row['حد إعادة الطلب']),
          active: true
        };

        const rowErrors = [];

        if (!product.code) rowErrors.push('كود الصنف مطلوب');
        if (!product.name) rowErrors.push('اسم الصنف مطلوب');
        if (!product.base_unit) rowErrors.push('الوحدة الأساسية مطلوبة');

        if (
          row['تكلفة الوحدة'] === '' ||
          !Number.isFinite(product.cost) ||
          product.cost < 0
        ) {
          rowErrors.push('التكلفة غير صحيحة');
        }

        if (
          row['سعر البيع'] === '' ||
          !Number.isFinite(product.selling_price) ||
          product.selling_price < 0
        ) {
          rowErrors.push('سعر البيع غير صحيح');
        }

        if (
          row['حد إعادة الطلب'] !== '' &&
          (!Number.isFinite(product.reorder_level) ||
            product.reorder_level < 0)
        ) {
          rowErrors.push('حد إعادة الطلب غير صحيح');
        }

        if (existingCodes.has(product.code) || newCodes.has(product.code)) {
          rowErrors.push('كود الصنف مكرر');
        }

        if (
          product.barcode &&
          (existingBarcodes.has(product.barcode) ||
            newBarcodes.has(product.barcode))
        ) {
          rowErrors.push('الباركود مكرر');
        }

        if (rowErrors.length > 0) {
          errors.push({
            row: index + 2,
            name: product.name || 'بدون اسم',
            errors: rowErrors.join(' - ')
          });
          return;
        }

        newCodes.add(product.code);

        if (product.barcode) {
          newBarcodes.add(product.barcode);
        }

        excelProductsData.push(product);
      });

      const summary = document.createElement('p');
      summary.textContent =
        `عدد الأصناف السليمة: ${excelProductsData.length} — عدد الصفوف التي بها أخطاء: ${errors.length}`;
      productsExcelPreview.appendChild(summary);

      if (errors.length > 0) {
        const table = document.createElement('table');
        const header = table.insertRow();

        ['رقم الصف في Excel', 'اسم الصنف', 'سبب الخطأ'].forEach(text => {
          const cell = document.createElement('th');
          cell.textContent = text;
          header.appendChild(cell);
        });

        errors.forEach(error => {
          const row = table.insertRow();

          [error.row, error.name, error.errors].forEach(value => {
            const cell = row.insertCell();
            cell.textContent = value;
          });
        });

        productsExcelPreview.appendChild(table);
      }

      if (excelProductsData.length > 0) {
        importProductsExcel.hidden = false;
      } else {
        productsExcelMessage.textContent =
          'لا توجد أصناف سليمة جاهزة للاستيراد.';
      }

    } catch (error) {
      console.error(error);
      productsExcelMessage.textContent =
        'حدث خطأ أثناء قراءة الملف: ' + error.message;
    }
  });
}
// ================================
// استيراد الأصناف إلى قاعدة البيانات
// ================================

if (importProductsExcel) {
  importProductsExcel.addEventListener('click', async function () {
    if (excelProductsData.length === 0) {
      productsExcelMessage.textContent = 'لا توجد أصناف جاهزة للاستيراد.';
      return;
    }

    importProductsExcel.disabled = true;
    importProductsExcel.textContent = 'جاري استيراد الأصناف...';
    productsExcelMessage.textContent = '';

    try {
      const { data, error } = await supabase
        .from('products')
        .insert(excelProductsData)
        .select();

      if (error) throw error;

      productsExcelMessage.textContent =
        `تم استيراد ${data.length} صنف بنجاح.`;

      excelProductsData = [];
      productsExcelFile.value = '';
      productsExcelPreview.innerHTML = '';
      importProductsExcel.hidden = true;

      await loadProducts();

    } catch (error) {
      console.error(error);
      productsExcelMessage.textContent =
        'فشل الاستيراد: ' + error.message;
    } finally {
      importProductsExcel.disabled = false;
      importProductsExcel.textContent = '📥 استيراد الأصناف إلى النظام';
    }
  });
}

 // تحديث عداد الأصناف النشطة في لوحة التحكم
 function updateDashboardProductsCount() {
  const counter = document.getElementById('dashboardProductsCount');
  if (!counter) return;

  const activeCount = allProducts.filter(
    product => product.active === true
  ).length;

  counter.textContent = activeCount;
}

// تحميل الفروع النشطة وتحديث لوحة التحكم
async function loadDashboardBranches() {
  const counter = document.getElementById('dashboardBranchesCount');
  const branchesList = document.getElementById('dashboardBranchesList');

  if (!counter && !branchesList) return;

  if (counter) counter.textContent = '...';
  if (branchesList) branchesList.textContent = 'جاري تحميل الفروع...';

  const { data, error } = await supabase
    .from('branches')
    .select('id, name')
    .eq('active', true)
    .order('id');

  if (error) {
    console.error('تعذر تحميل فروع لوحة التحكم:', error.message);
    if (counter) counter.textContent = '—';
    if (branchesList) branchesList.textContent = 'تعذر تحميل الفروع.';
    return;
  }

  const branches = data || [];

  if (counter) counter.textContent = branches.length;
  
  if (branchesList) {
    branchesList.replaceChildren();

  if (branches.length === 0) {
    branchesList.textContent = 'لا توجد فروع نشطة.';
    return;
  }

  branches.forEach(branch => {
      const item = document.createElement('div');
      item.textContent = branch.name;
      branchesList.appendChild(item);
    });
  }
}

// ================================
// تجهيز صفحة المبيعات
// ================================

const salesBranchSelect = document.getElementById('salesBranch');
const salesExcelMessage = document.getElementById('salesExcelMessage');

// تحميل الفروع في صفحة المبيعات
async function loadSalesBranches() {
  if (!salesBranchSelect) return;

  salesExcelMessage.textContent = 'جاري تحميل الفروع...';

  const { data, error } = await supabase
    .from('branches')
    .select('id, name')
    .eq('active', true)
    .order('id');

  if (error) {
    salesExcelMessage.textContent =
      'تعذر تحميل الفروع: ' + error.message;
    return;
  }

  const previousValue = salesBranchSelect.value;

  salesBranchSelect.innerHTML =
    '<option value="">اختر فرع المبيعات</option>';

  (data || []).forEach(function (branch) {
    const option = document.createElement('option');
    option.value = branch.id;
    option.textContent = branch.name;
    salesBranchSelect.appendChild(option);
  });

  if (previousValue) {
    salesBranchSelect.value = previousValue;
  }

  salesExcelMessage.textContent = '';
}

// تحميل الفروع عند فتح صفحة المبيعات
pageLinks.forEach(function (link) {
  if (link.dataset.page === 'salesPage') {
    link.addEventListener('click', loadSalesBranches);
  }
});

 // ================================
 // سجل استيراد المبيعات
 // ================================

 const salesHistory = document.getElementById('salesHistory');

 async function loadSalesHistory() {
   if (!salesHistory) return;
 
   salesHistory.textContent = 'جاري تحميل سجل المبيعات...';
 
   const { data, error } = await supabase
     .from('sales_imports')
     .select(`
       id,
       date_from,
       date_to,
       file_name,
       total_items,
       total_quantity,
       total_amount,
       created_at,
       branches(name)
     `)
     .order('created_at', { ascending: false })
     .limit(100);
 
   if (error) {
     salesHistory.textContent =
       'تعذر تحميل سجل المبيعات: ' + error.message;
     return;
   }
 
   if (!data || data.length === 0) {
     salesHistory.textContent = 'لا توجد تقارير مبيعات مستوردة حتى الآن.';
     return;
   }
 
   const table = document.createElement('table');
   table.className = 'products-table';
 
   const headers = [
     'الفرع',
     'من تاريخ',
     'إلى تاريخ',
     'اسم الملف',
     'عدد الأصناف',
     'صافي الكمية',
     'صافي القيمة',
     'تاريخ الاستيراد'
   ];
 
   const thead = document.createElement('thead');
   const headerRow = document.createElement('tr');
 
   headers.forEach(title => {
     const th = document.createElement('th');
     th.textContent = title;
     headerRow.appendChild(th);
   });
 
   thead.appendChild(headerRow);
   table.appendChild(thead);
 
   const tbody = document.createElement('tbody');
 
   const numberFormat = new Intl.NumberFormat('ar-SA', {
     minimumFractionDigits: 2,
     maximumFractionDigits: 3
   });
 
   data.forEach(item => {
     const row = document.createElement('tr');
 
     const importedDate = item.created_at
       ? new Date(item.created_at).toLocaleString('ar-SA')
       : '-';
 
     const values = [
       item.branches?.name || '-',
       item.date_from,
       item.date_to,
       item.file_name,
       item.total_items,
       numberFormat.format(Number(item.total_quantity || 0)),
       numberFormat.format(Number(item.total_amount || 0)) + ' ر.س',
       importedDate
     ];
 
     values.forEach(value => {
       const td = document.createElement('td');
       td.textContent = value ?? '-';
       row.appendChild(td);
     });
 
     tbody.appendChild(row);
   });
 
   table.appendChild(tbody);
   salesHistory.replaceChildren(table);
 }
 
 // تحميل السجل عند فتح صفحة المبيعات
 pageLinks.forEach(function (link) {
   if (link.dataset.page === 'salesPage') {
     link.addEventListener('click', loadSalesHistory);
   }
 });
 
 // تحميل السجل عند فتح صفحة المبيعات من رابط سريع
 quickLinks.forEach(function (button) {
   if (button.dataset.goPage === 'salesPage') {
     button.addEventListener('click', loadSalesHistory);
   }
 });
 
// ================================
// معاينة تقرير مبيعات الكاشير Excel
// ================================

let salesReviewRows = [];

const salesReviewButton = document.getElementById('previewSalesExcel');
const salesReviewFile = document.getElementById('salesExcelFile');
const salesReviewPreview = document.getElementById('salesExcelPreview');
const salesReviewImportButton = document.getElementById('importSalesExcel');

function normalizeSalesText(value) {
  return String(value || '')
    .trim()
    .replace(/ـ/g, '')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[أإآ]/g, 'ا');
}

if (salesReviewButton) {
  salesReviewButton.addEventListener('click', async function () {
    salesExcelMessage.textContent = '';
    salesReviewPreview.replaceChildren();
    salesReviewImportButton.hidden = true;
    salesReviewImportButton.disabled = true;
    salesReviewRows = [];

    const file = salesReviewFile.files[0];
    const branchId = salesBranchSelect.value;
    const dateFrom = document.getElementById('salesDateFrom').value;
    const dateTo = document.getElementById('salesDateTo').value;

    if (!branchId || !dateFrom || !dateTo || !file) {
      salesExcelMessage.textContent =
        'اختر الفرع والتاريخين وملف Excel أولاً.';
      return;
    }

    if (dateFrom > dateTo) {
      salesExcelMessage.textContent =
        'تاريخ البداية يجب أن يكون قبل تاريخ النهاية.';
      return;
    }

    try {
      salesExcelMessage.textContent = 'جاري قراءة التقرير والأصناف...';

      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];

      const rows = XLSX.utils.sheet_to_json(sheet, {
        range: 1,
        defval: '',
        raw: true
      });

      if (!rows.length) {
        throw new Error('لم يتم العثور على بيانات في التقرير.');
      }

      const { data: products, error } = await supabase
        .from('products')
        .select('id, name, base_unit')
        .eq('active', true);

      if (error) throw error;

      await refreshCarfoodUnits();
      const productMap = new Map();
      (products || []).forEach(product => {
        for(const u of unitsFor(product)){
          const key=normalizeSalesText(product.name)+'|'+normalizeSalesText(u.unit);
          if(!productMap.has(key))productMap.set(key,[]);
          productMap.get(key).push({...product,matchedUnit:u.unit,factor:Number(u.factor)});
        }
      });

      salesReviewRows = rows
        .filter(row => String(row['اسم المادة'] || '').trim())
        .map(row => {
          const name = String(row['اسم المادة']).trim();
          const unit = String(row['الوحدة'] || '').trim();

          const rawQuantity =
            row['الكمية'] === '' ? 0 : Number(row['الكمية']);

          const quantity = Math.abs(rawQuantity);

          const price = Number(row['آخر سعر مبيع للمادة']) || 0;
          const total = Math.abs(Number(row['القيمة']) || 0);

          const key =
            normalizeSalesText(name) + '|' +
            normalizeSalesText(unit);

          const matches = productMap.get(key) || [];

          let status = 'غير مطابق';
          let productId = null;

          if (!Number.isFinite(rawQuantity)) {
            status = 'كمية غير صحيحة';
          } else if (quantity > 0 && (!Number.isFinite(price) || price < 0 || !Number.isFinite(total))) {
            status = 'بيانات السعر غير صحيحة';
          } else if (matches.length === 1) {
            const base=quantity*matches[0].factor;
            status = Math.abs(base*1000-Math.round(base*1000))>0.00001?'التحويل يتجاوز 3 منازل عشرية':'مطابق';
            productId = matches[0].id;
          } else if (matches.length > 1) {
            status = 'مطابقة متعددة';
          }

          return {
            name,
            unit:matches.length===1?matches[0].matchedUnit:unit,
            baseQuantity:matches.length===1?Math.round(quantity*matches[0].factor*1000)/1000:null,
            baseUnit:matches.length===1?matches[0].base_unit:'',
            quantity,
            price,
            total,
            rawQuantity,
            movementType: rawQuantity < 0 ? 'sale' : 'return',
            movementName: rawQuantity < 0 ? 'مبيعات' : 'مرتجع',
            productId,
            status
          };
        })
        .filter(row => row.quantity > 0 || !Number.isFinite(row.rawQuantity));

      if (!salesReviewRows.length) {
        throw new Error('لم يتم العثور على كميات مبيعات أو مرتجعات في التقرير.');
      }

      const table = document.createElement('table');
      table.className = 'data-table';

      const headers = [
        'اسم المادة',
        'الوحدة',
        'نوع الحركة',
        'الكمية',
        'الكمية الأساسية',
        'سعر البيع',
        'القيمة',
        'حالة المطابقة'
      ];

      const thead = document.createElement('thead');
      const headerRow = document.createElement('tr');

      headers.forEach(title => {
        const th = document.createElement('th');
        th.textContent = title;
        headerRow.appendChild(th);
      });

      thead.appendChild(headerRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');

      salesReviewRows.forEach(row => {
        const tr = document.createElement('tr');

        [
          row.name,
          row.unit,
          row.movementName,
          row.quantity,
          row.baseQuantity==null?'—':row.baseQuantity+' '+row.baseUnit,
          Number.isFinite(row.price) ? row.price.toFixed(2) : 'غير صحيح',
          Number.isFinite(row.total) ? row.total.toFixed(2) : 'غير صحيح',
          row.status
        ].forEach(value => {
          const td = document.createElement('td');
          td.textContent = value;
          tr.appendChild(td);
        });

        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      salesReviewPreview.appendChild(table);

      const matched = salesReviewRows.filter(
        row => row.status === 'مطابق'
      ).length;

      const unmatched = salesReviewRows.length - matched;

      const salesCount = salesReviewRows.filter(
        row => row.movementType === 'sale'
      ).length;

      const returnsCount = salesReviewRows.filter(
        row => row.movementType === 'return'
      ).length;

      const summary = document.createElement('p');
      summary.textContent =
        `عدد الأصناف: ${salesReviewRows.length} | ` +
        `المبيعات: ${salesCount} | ` +
        `المرتجعات: ${returnsCount} | ` +
        `المطابق: ${matched} | ` +
        `يحتاج مراجعة: ${unmatched}`;

      salesReviewPreview.prepend(summary);

      salesReviewImportButton.hidden = false;
      salesReviewImportButton.disabled = unmatched > 0;

      salesReviewImportButton.textContent =
        unmatched > 0
          ? 'لا يمكن الاعتماد - راجع الأصناف'
          : 'اعتماد واستيراد التقرير';

      salesExcelMessage.textContent =
        unmatched > 0
          ? 'تمت المعاينة، لكن يوجد أصناف تحتاج مراجعة. لن يتم استيراد التقرير.'
          : 'تمت المعاينة بنجاح. راجع البيانات قبل اعتماد التقرير. لم يتم خصم أي مخزون بعد.';

    } catch (error) {
      salesExcelMessage.textContent =
        'حدث خطأ أثناء قراءة التقرير: ' + error.message;

      salesReviewRows = [];
      salesReviewImportButton.hidden = true;
      salesReviewImportButton.disabled = true;
    }
  });
}

// ================================
// اعتماد واستيراد تقرير مبيعات الكاشير
// ================================

if (salesReviewImportButton) {
  salesReviewImportButton.addEventListener('click', async function () {
    const file = salesReviewFile.files[0];
    const branchId = Number(salesBranchSelect.value);
    const dateFrom = document.getElementById('salesDateFrom').value;
    const dateTo = document.getElementById('salesDateTo').value;

    const validRows = salesReviewRows.filter(
      row => row.status === 'مطابق' && row.productId && row.quantity > 0
    );

    if (!file || !branchId || !dateFrom || !dateTo || !validRows.length) {
      salesExcelMessage.textContent = 'تأكد من بيانات التقرير قبل الاعتماد.';
      return;
    }

    if (salesReviewRows.some(row => row.status !== 'مطابق')) {
      salesExcelMessage.textContent = 'لا يمكن الاعتماد لوجود أصناف تحتاج مراجعة.';
      return;
    }

    const confirmed = confirm(
      'هل تريد اعتماد واستيراد تقرير المبيعات؟\n' +
      'إذا كان التقرير لنفس الفرع والفترة، سيتم استبدال التقرير السابق.'
    );

    if (!confirmed) return;

    try {
      salesReviewImportButton.disabled = true;
      salesReviewImportButton.textContent = 'جاري الاستيراد...';
      salesExcelMessage.textContent = 'جاري حفظ التقرير وتحديث حركات المخزون...';

      const { data, error } = await supabase.rpc('import_sales_report', {
        p_branch_id: branchId,
        p_date_from: dateFrom,
        p_date_to: dateTo,
        p_file_name: file.name,
        p_items: validRows.map(row => ({
          product_id: row.productId,
          product_name: row.name,
          unit: row.unit,
          quantity: row.quantity,
          movement_type: row.movementType,
          selling_price: row.price,
          total_amount: row.total
        }))
      });

      if (error) throw error;

      salesExcelMessage.textContent =
        data || 'تم استيراد تقرير المبيعات بنجاح.';
      
      // تحديث سجل استيراد المبيعات
      await loadSalesHistory();
      
      salesReviewImportButton.textContent = 'تم الاستيراد بنجاح';
      
      salesReviewImportButton.disabled = true;

    } catch (error) {
      console.error('Sales import error:', error);

      salesExcelMessage.textContent =
        'فشل استيراد التقرير: ' + error.message;

      salesReviewImportButton.disabled = false;
      salesReviewImportButton.textContent = 'إعادة محاولة الاستيراد';
    }
  });
}

// =====================================
// إنشاء روابط الجرد الثابتة للفروع
// =====================================

const createStocktakeLink =
  document.getElementById('createStocktakeLink');

const stocktakeLinkBranch =
  document.getElementById('stocktakeLinkBranch');

const stocktakeLinkMessage =
  document.getElementById('stocktakeLinkMessage');

const stocktakeLinkResult =
  document.getElementById('stocktakeLinkResult');

const stocktakeLinkUrl =
  document.getElementById('stocktakeLinkUrl');

const copyStocktakeLink =
  document.getElementById('copyStocktakeLink');

// إنشاء رابط جديد
if (createStocktakeLink) {
  createStocktakeLink.addEventListener('click', async () => {
    const branchId = stocktakeLinkBranch.value;

    if (!branchId) {
      stocktakeLinkMessage.textContent =
        'اختر الفرع أولاً.';
      return;
    }

    if (!window.crypto?.subtle) {
      stocktakeLinkMessage.textContent =
        'المتصفح لا يدعم إنشاء الرمز الآمن.';
      return;
    }

    createStocktakeLink.disabled = true;
    stocktakeLinkResult.hidden = true;

    stocktakeLinkMessage.textContent =
      'جاري إنشاء رابط الجرد...';

    try {
      // توليد رمز عشوائي آمن بطول 256 بت
      const randomBytes = new Uint8Array(32);
      crypto.getRandomValues(randomBytes);

      const token = Array.from(randomBytes)
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');

      // حساب بصمة SHA-256
      const encodedToken = new TextEncoder().encode(token);
      const hashBuffer = await crypto.subtle.digest(
        'SHA-256',
        encodedToken
      );

      const tokenHash = Array.from(new Uint8Array(hashBuffer))
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');

      // تسجيل بصمة الرمز في Supabase
      const { data, error } = await supabase.rpc(
        'register_stocktake_branch_link',
        {
          p_branch_id: Number(branchId),
          p_token_hash: tokenHash
        }
      );

      if (error || data !== true) {
        throw error || new Error('تعذر تسجيل الرابط.');
      }

      // تجهيز الرابط باستخدام عنوان الموقع الحالي
      const link = new URL('./count.html', window.location.href);

      link.hash = new URLSearchParams({
        branch: branchId,
        token: token
      }).toString();

      stocktakeLinkUrl.value = link.href;
      stocktakeLinkResult.hidden = false;

      stocktakeLinkMessage.textContent =
        'تم إنشاء رابط الجرد بنجاح. احتفظ به في مكان آمن.';

    } catch (error) {
      console.error('Stocktake link error:', error);

      stocktakeLinkMessage.textContent =
        error.message || 'حدث خطأ أثناء إنشاء الرابط.';
    } finally {
      createStocktakeLink.disabled = false;
    }
  });
}

// نسخ الرابط
if (copyStocktakeLink) {
  copyStocktakeLink.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(
        stocktakeLinkUrl.value
      );

      stocktakeLinkMessage.textContent =
        'تم نسخ الرابط بنجاح.';
    } catch (error) {
      stocktakeLinkMessage.textContent =
        'تعذر النسخ التلقائي. انسخ الرابط يدويًا.';
    }
  });
}

// إخفاء الرابط السابق عند تغيير الفرع
if (stocktakeLinkBranch) {
  stocktakeLinkBranch.addEventListener('change', () => {
    if (stocktakeLinkResult) {
      stocktakeLinkResult.hidden = true;
    }

    if (stocktakeLinkMessage) {
      stocktakeLinkMessage.textContent = '';
    }
  });
}


// المشتريات والموردون
const P = id => document.getElementById(id);
let purProducts = [], purEditing = null, purBusy = false;
const purMoney = n => Number(n || 0).toLocaleString('ar-SA', {maximumFractionDigits: 3});
async function purRpc(name,args={}) { const {data,error}=await supabase.rpc(name,args); if(error) throw error; return data; }
async function replaceStockBalances(stock) {
  const result=await fetchAll(()=>supabase.rpc('get_stock_balances').order('branch_id').order('product_id'));if(result.error)throw result.error;const rows=result.data;
  const next=new Map();
  for(const r of rows || []) { const q=r.quantity ?? r.balance ?? r.current_balance ?? r.stock_balance ?? r.current_quantity ?? r.available_quantity; if(q==null || r.branch_id==null || r.product_id==null || !Number.isFinite(Number(q))) throw new Error('تعذر مطابقة أعمدة دالة أرصدة المخزون'); next.set(`${r.branch_id}:${r.product_id}`,Number(q)); }
  stock.clear(); for(const [k,v] of next) stock.set(k,v);
}
function purchaseError(e){ P('purMessage').textContent=e.message || String(e); }
function purOption(value,label){const o=document.createElement('option');o.value=value;o.textContent=label;return o;}
function purButton(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=async()=>{if(purBusy)return;try{await fn();}catch(e){purchaseError(e);}};return b;}
function purTable(target,headers,rows){const table=document.createElement('table');const head=table.createTHead().insertRow();for(const h of headers){const th=document.createElement('th');th.textContent=h;head.append(th);}const body=table.createTBody();for(const row of rows){const tr=body.insertRow();for(const value of row){const td=tr.insertCell();if(value instanceof Node)td.append(value);else td.textContent=value??'—';}}target.replaceChildren(table);}
function purStatus(s){return ({draft:'مسودة',posted:'معتمدة',cancelled:'ملغاة'})[s]||s;}
function purTotals(){let cost=0,sale=0;for(const r of P('purItems').children){const q=Number(r.querySelector('.pq').value)*Number(r.querySelector('.punit').selectedOptions[0]?.dataset.factor||1);cost+=q*Number(r.querySelector('.pc').value);sale+=q*Number(r.querySelector('.ps').value);}P('purTotal').textContent=`التكلفة: ${purMoney(cost)} ريال | قيمة البيع المتوقعة: ${purMoney(sale)} ريال`;}
function purAddRow(item={}){
 const row=document.createElement('div');row.className='purchase-item';row.innerHTML='<div class="form-group"><label>الصنف</label><select class="pp" required></select></div><div class="form-group"><label>وحدة الإدخال</label><select class="punit" required></select></div><div class="form-group"><label>الكمية</label><input class="pq" type="number" min="0.001" step="0.001" required></div><div class="form-group"><label>تكلفة الوحدة الأساسية</label><input class="pc" type="number" min="0" step="0.01" required></div><div class="form-group"><label>سعر بيع الوحدة الأساسية</label><input class="ps" type="number" min="0" step="0.01" required></div><label class="purchase-check"><input class="pu" type="checkbox"> تحديث سعر البيع الافتراضي</label><span class="pur-last"></span>';
 const sel=row.querySelector('.pp');sel.append(purOption('','اختر الصنف'));for(const p of purProducts)sel.append(purOption(p.id,`${p.name} (${p.base_unit}) | ${p.code||''}`));if(item.product_id && !purProducts.some(p=>String(p.id)===String(item.product_id)))sel.append(purOption(item.product_id,item.product_name||item.product_id));sel.value=item.product_id||'';chooseUnits(row.querySelector('.punit'),purProducts.find(p=>String(p.id)===String(item.product_id)),item.entered_unit||item.base_unit);row.querySelector('.pq').value=item.entered_quantity??item.quantity??'';row.querySelector('.pc').value=item.unit_cost??'';row.querySelector('.ps').value=item.selling_price_at_purchase??'';row.querySelector('.pu').checked=!!item.update_default_selling_price;
 sel.onchange=async()=>{const id=sel.value;const supplierBefore=P('purSupplier').value;const product=purProducts.find(p=>String(p.id)===id);chooseUnits(row.querySelector('.punit'),product);if(!product)return;row.querySelector('.pc').value='';row.querySelector('.ps').value=product.selling_price??'';row.querySelector('.pur-last').textContent='';try{const last=(await purRpc('get_last_product_supplier',{p_product_id:Number(id)}))?.[0];if(sel.value!==id||!row.isConnected)return;if(last){row.querySelector('.pur-last').textContent=`آخر مورد: ${last.supplier_name} | آخر تكلفة: ${last.unit_cost}`;if(!supplierBefore && !P('purSupplier').value)P('purSupplier').value=last.supplier_name;if(!row.querySelector('.pc').value)row.querySelector('.pc').value=last.unit_cost;}}catch(e){purchaseError(e);}purTotals();};
 row.append(purButton('حذف الصنف',()=>{row.remove();purTotals();}));row.addEventListener('input',purTotals);P('purItems').append(row);purTotals();
}
function purReset(){purEditing=null;P('purchaseForm').reset();P('purDate').value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());P('purchaseTitle').textContent='فاتورة جديدة';P('purItems').replaceChildren();purAddRow();}
async function refreshPurchase(){await refreshCarfoodUnits();const [b,p,s]=await Promise.all([supabase.from('branches').select('id,name').eq('active',true),fetchAll(()=>supabase.from('products').select('id,code,name,base_unit,selling_price').eq('active',true).order('name').order('id')),purRpc('get_suppliers')]);if(b.error||p.error)throw b.error||p.error;purProducts=p.data||[];const old=P('purBranch').value;P('purBranch').replaceChildren(purOption('','اختر الموقع'),...b.data.map(x=>purOption(x.id,x.name)));P('purBranch').value=old;P('purSupplierList').replaceChildren(...s.filter(x=>x.active).map(x=>purOption(x.name,x.name)));if(!P('purItems').children.length)purReset();await purHistory();}
async function purHistory(){const rows=await purRpc('get_purchase_receipts');purTable(P('purHistory'),['المرجع','التاريخ','المورد','الموقع','الحالة','التكلفة','الإجراءات'],rows.map(r=>{const a=document.createElement('div');a.className='purchase-actions';a.append(purButton('التفاصيل',()=>purDetail(r.id)));if(r.status==='draft'){a.append(purButton('تعديل',()=>purEdit(r.id)),purButton('اعتماد',()=>purChange(r.id,'post')));}if(r.status!=='cancelled')a.append(purButton('إلغاء',()=>purChange(r.id,'cancel')));return [r.reference,r.purchase_date,r.supplier_name,r.branch_name,purStatus(r.status),purMoney(r.total_cost),a];}));}
async function purDetail(id){const d=await purRpc('get_purchase_receipt_details',{p_receipt_id:id});purTable(P('purDetails'),['الصنف','وحدة الإدخال','الكمية المدخلة','الكمية الأساسية','تكلفة أساسية','بيع أساسي','الإجمالي'],d.items.map(x=>[x.product_name,x.entered_unit||x.base_unit,x.entered_quantity??x.quantity,x.quantity+' '+x.base_unit,x.unit_cost,x.selling_price_at_purchase,purMoney(x.total_cost)]));}
async function purEdit(id){const d=await purRpc('get_purchase_receipt_details',{p_receipt_id:id});if(d.receipt.status!=='draft')throw Error('يمكن تعديل المسودة فقط');purEditing=id;const r=d.receipt;P('purchaseTitle').textContent='تعديل '+r.reference;P('purBranch').value=r.branch_id;P('purSupplier').value=d.supplier_name;P('purDate').value=r.purchase_date;P('purInvoice').value=r.supplier_invoice_number||'';P('purBuyer').value=r.purchased_by||'';P('purReceiver').value=r.received_by||'';P('purNotes').value=r.notes||'';P('purItems').replaceChildren();d.items.forEach(purAddRow);P('purchaseForm').scrollIntoView({behavior:'smooth'});}
async function purChange(id,action){if(purBusy)return;if(!confirm(action==='post'?'اعتماد الفاتورة وزيادة المخزون؟':'إلغاء الفاتورة؟'))return;purBusy=true;try{await purRpc(action==='post'?'post_purchase_receipt':'cancel_purchase_receipt',{p_receipt_id:id});P('purMessage').textContent='تمت العملية بنجاح';if(purEditing===id)purReset();await purHistory();await loadProducts();}finally{purBusy=false;}}
async function purSave(post){if(purBusy||!P('purchaseForm').reportValidity())return;if(post&&!confirm('حفظ واعتماد الفاتورة؟'))return;purBusy=true;try{const items=[...P('purItems').children].map(r=>({product_id:Number(r.querySelector('.pp').value),quantity:Number(r.querySelector('.pq').value),unit:r.querySelector('.punit').value,unit_cost:Number(r.querySelector('.pc').value),selling_price:Number(r.querySelector('.ps').value),update_default_selling_price:r.querySelector('.pu').checked}));if(!items.length||new Set(items.map(x=>x.product_id)).size!==items.length)throw Error('أضف أصنافًا دون تكرار');const args={p_supplier_name:P('purSupplier').value.trim(),p_branch_id:Number(P('purBranch').value),p_purchase_date:P('purDate').value,p_purchased_by:P('purBuyer').value,p_received_by:P('purReceiver').value,p_supplier_invoice_number:P('purInvoice').value,p_notes:P('purNotes').value,p_items:items};if(purEditing)await purRpc('update_purchase_receipt',{p_receipt_id:purEditing,...args});else purEditing=await purRpc('create_purchase_receipt',args);if(post)await purRpc('post_purchase_receipt',{p_receipt_id:purEditing});purReset();P('purMessage').textContent=post?'تم اعتماد الفاتورة':'تم حفظ المسودة';await refreshPurchase();await loadProducts();}catch(e){purchaseError(e);if(purEditing)P('purchaseTitle').textContent='مسودة محفوظة — يمكنك إعادة المحاولة';}finally{purBusy=false;}}
async function refreshSuppliers(){const [s,r]=await Promise.all([purRpc('get_suppliers'),purRpc('get_purchase_receipts')]);purTable(P('supplierHistory'),['المورد','الحالة','عدد الفواتير المعتمدة','إجمالي المشتريات','الفواتير'],s.map(x=>{const a=r.filter(y=>y.supplier_name===x.name&&y.status==='posted');return [x.name,x.active?'نشط':'غير نشط',a.length,purMoney(a.reduce((t,y)=>t+Number(y.total_cost),0)),purButton('عرض',()=>{showPage('purchasePage');P('purMessage').textContent='فواتير المورد: '+x.name;purTable(P('purDetails'),['المرجع','التاريخ','التكلفة'],a.map(y=>[y.reference,y.purchase_date,purMoney(y.total_cost)]));})];}));}
P('purchaseForm').onsubmit=e=>{e.preventDefault();purSave(false);};P('purPost').onclick=()=>purSave(true);P('purAdd').onclick=()=>{if(!purBusy)purAddRow();};P('purReset').onclick=()=>{if(!purBusy)purReset();};P('purRefresh').onclick=()=>refreshPurchase().catch(purchaseError);P('supplierForm').onsubmit=async e=>{e.preventDefault();try{await purRpc('save_supplier',{p_name:P('supplierName').value});P('supplierName').value='';P('supplierMessage').textContent='تم حفظ المورد';await refreshSuppliers();}catch(e){P('supplierMessage').textContent=e.message;}};

// Advanced reports: read-only RPCs, independent of existing reports.
const adv = id => document.getElementById(id);
let advRows = [], advHeaders = [], advOffset = 0, advVersion = 0;
const advNames = {movement:'كارت حركة الصنف',valuation:'تقييم المخزون',sales:'المبيعات',performance:'أداء الفروع',audit:'سجل النشاط'};
const advNum = x => x == null ? null : Number(x);
const advFmt = x => x == null ? 'غير متوفر' : Number(x).toLocaleString('ar-SA',{maximumFractionDigits:3});
function advClear(){advVersion++;advRows=[];advHeaders=[];adv('advTable').replaceChildren();adv('advTitle').textContent='';adv('advContext').textContent='';adv('advSummary').textContent='';adv('advMessage').textContent='';adv('advExport').disabled=true;adv('advPrint').disabled=true;adv('advPrev').hidden=true;adv('advNext').hidden=true;}
function advFields(){const t=adv('advType').value;adv('advBranchGroup').hidden=['performance','audit'].includes(t);adv('advProductGroup').hidden=t!=='movement';adv('advModuleGroup').hidden=t!=='audit';document.querySelectorAll('.adv-date').forEach(e=>e.hidden=t==='valuation');adv('advBranch').required=t==='movement';adv('advProduct').required=t==='movement';advOffset=0;advClear();}
async function advInit(){advFields();try{const [b,p]=await Promise.all([supabase.from('branches').select('id,name').order('name'),supabase.from('products').select('id,name,code,base_unit').order('name')]);if(b.error)throw b.error;if(p.error)throw p.error;adv('advBranch').replaceChildren(new Option('كل المواقع',''),...b.data.map(x=>new Option(x.name,x.id)));adv('advProduct').replaceChildren(new Option('اختر الصنف',''),...p.data.map(x=>new Option(`${x.name} (${x.base_unit}) — ${x.code}`,x.id)));}catch(e){adv('advMessage').textContent=e.message;}}
async function advRun(){advClear();const version=advVersion;const t=adv('advType').value,b=adv('advBranch').value||null,p=adv('advProduct').value||null,f=adv('advFrom').value||null,d=adv('advTo').value||null;const dates={p_date_from:f,p_date_to:d};adv('advRun').disabled=true;adv('advMessage').textContent='جاري التحميل...';try{if(t!=='valuation'&&f&&d&&f>d)throw Error('الفترة غير صحيحة');if(t==='movement'&&(!b||!p))throw Error('اختر الموقع والصنف');const calls={movement:['get_product_movements',{p_branch_id:b,p_product_id:p,p_date_from:null,p_date_to:d}],valuation:['get_inventory_valuation',{p_branch_id:b}],sales:['get_sales_report',{p_branch_id:b,...dates}],performance:['get_branch_performance',dates],audit:['get_activity_log',{p_module:adv('advModule').value||null,...dates,p_limit:100,p_offset:advOffset}]};let data=await purRpc(...calls[t]);if(version!==advVersion)return;data=data||[];let summary='';const sum=k=>data.reduce((a,x)=>a+Number(x[k]||0),0);let h,r;
if(t==='movement'){const opening=data.filter(x=>f&&(!x.movement_date||x.movement_date<f));const start=opening.length?Number(opening.at(-1).running_balance):0;data=data.filter(x=>!f||(x.movement_date&&x.movement_date>=f));h=['التاريخ','الحركة','المرجع','الطرف','الوارد','الصادر','الرصيد','ملاحظات'];r=data.map(x=>[x.movement_date,x.movement_type,x.reference,x.related_party,advNum(x.quantity_in),advNum(x.quantity_out),advNum(x.running_balance),x.notes]);summary=`رصيد بداية الفترة: ${advFmt(start)} | الوارد: ${advFmt(sum('quantity_in'))} | الصادر: ${advFmt(sum('quantity_out'))} | رصيد النهاية: ${advFmt(data.length?data.at(-1).running_balance:start)}. المبيعات محسوبة بتاريخ نهاية التقرير المستورد؛ الترتيب داخل اليوم تقديري.`;}
if(t==='valuation'){h=['الموقع','الكود','الصنف','الوحدة','الكمية','تكلفة الوحدة','سعر البيع','قيمة التكلفة','قيمة البيع','الفرق المتوقع'];r=data.map(x=>[x.branch_name,x.product_code,x.product_name,x.base_unit,...['quantity','unit_cost','selling_price','total_cost','total_selling_value','expected_profit'].map(k=>advNum(x[k]))]);summary='تقييم تقديري بالأسعار الحالية، وليس متوسط تكلفة أو FIFO. '+['total_cost','total_selling_value','expected_profit'].map((k,i)=>['التكلفة','قيمة البيع','الفرق المتوقع'][i]+': '+(data.some(x=>x[k]==null)?'غير مكتمل':advFmt(sum(k)))+' ر.س').join(' | ');}
if(t==='sales'){h=['الموقع','الكود','الصنف','الوحدة','المباع','المرتجع','صافي الكمية','المبيعات','قيمة المرتجعات','الصافي'];r=data.map(x=>[x.branch_name,x.product_code,x.product_name,x.base_unit,...['sold_quantity','returned_quantity','net_quantity','gross_sales','returns_amount','net_sales'].map(k=>advNum(x[k]))]);summary=`المبيعات: ${advFmt(sum('gross_sales'))} | المرتجعات: ${advFmt(sum('returns_amount'))} | الصافي: ${advFmt(sum('net_sales'))} ر.س`;}
if(t==='performance'){h=['الترتيب','الفرع','عدد الأصناف','المبيعات','المرتجعات','الصافي','النسبة %'];r=data.map(x=>[advNum(x.branch_rank),x.branch_name,...['products_count','gross_sales','returns_amount','net_sales','sales_percentage'].map(k=>advNum(x[k]))]);summary=`صافي مبيعات الفروع النشطة: ${advFmt(sum('net_sales'))} ر.س (بدون المستودع).`;}
if(t==='audit'){h=['التاريخ والوقت','القسم','العملية','المرجع','المستخدم','قبل','بعد'];r=data.map(x=>[new Date(x.created_at).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh',calendar:'gregory'}),x.module,x.action,x.reference,x.username,x.before_data==null?'':JSON.stringify(x.before_data),x.after_data==null?'':JSON.stringify(x.after_data)]);summary=`السجلات ${data.length?advOffset+1:0}–${advOffset+data.length}؛ التصدير للصفحة الحالية فقط.`;adv('advPrev').hidden=advOffset===0;adv('advNext').hidden=data.length<100;}
advHeaders=h;advRows=r;adv('advTitle').textContent=advNames[t];adv('advContext').textContent=([ 'movement','valuation','sales'].includes(t)?'الموقع: '+adv('advBranch').selectedOptions[0].text+' | ':'')+(t==='movement'?'الصنف: '+adv('advProduct').selectedOptions[0].text+' | ':'')+(t==='valuation'?'الأرصدة الحالية':`${f||'البداية'} إلى ${d||'الآن'}`);adv('advSummary').textContent=summary;purTable(adv('advTable'),h,r.map(row=>row.map(v=>typeof v==='number'?advFmt(v):v)));adv('advMessage').textContent=r.length?'تم عرض التقرير':'لا توجد حركات في الفترة المحددة';adv('advExport').disabled=false;adv('advPrint').disabled=false;
}catch(e){if(version===advVersion)adv('advMessage').textContent=e.message||String(e);}finally{adv('advRun').disabled=false;}}
adv('advForm').addEventListener('submit',e=>{e.preventDefault();advOffset=0;advRun();});adv('advType').addEventListener('change',advFields);for(const id of ['advBranch','advProduct','advModule','advFrom','advTo'])adv(id).addEventListener('change',()=>{advOffset=0;advClear();});adv('advPrev').onclick=()=>{advOffset=Math.max(0,advOffset-100);advRun();};adv('advNext').onclick=()=>{advOffset+=100;advRun();};
adv('advExport').onclick=()=>{try{const wb=XLSX.utils.book_new();const ws=XLSX.utils.aoa_to_sheet([[adv('advTitle').textContent],[adv('advContext').textContent],[adv('advSummary').textContent],[],advHeaders,...advRows]);ws['!cols']=advHeaders.map(()=>({wch:22}));XLSX.utils.book_append_sheet(wb,ws,'التقرير');XLSX.writeFile(wb,adv('advTitle').textContent+'.xlsx');}catch(e){adv('advMessage').textContent=e.message;}};
adv('advPrint').onclick=()=>{const w=window.open('','_blank');if(!w){adv('advMessage').textContent='اسمح بالنوافذ المنبثقة للطباعة';return;}w.document.documentElement.dir='rtl';w.document.documentElement.lang='ar';const style=w.document.createElement('style');style.textContent='body{font-family:Arial;padding:16px}table{border-collapse:collapse;width:100%;font-size:11px}td,th{border:1px solid #aaa;padding:5px;overflow-wrap:anywhere}th{background:#eee}@page{size:A4 landscape;margin:10mm}';w.document.head.append(style);w.document.body.insertAdjacentHTML('beforeend','<div style="text-align:center;margin-bottom:12px"><img src="data:image/png;base64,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" alt="كارفود للتمور" style="width:100px;height:auto"><div>كارفود للتمور | CarFood Dates</div></div>');w.document.body.append(w.document.importNode(adv('advOutput'),true));w.focus();w.print();};
document.querySelector('[data-page="advancedReportsPage"]').addEventListener('click',advInit);

quickLinks.forEach(button => { if (button.dataset.goPage === "advancedReportsPage") button.addEventListener("click", advInit); });

// Executive dashboard: read-only, independent panels.
async function loadExecutiveDashboard(){
 const el=id=>document.getElementById(id), status=el('dashStatus'); if(!status)return;
 const token=String(Number(status.dataset.seq||0)+1);status.dataset.seq=token;
 const current=()=>status.dataset.seq===token;
 const f=el('dashFrom').value||null,d=el('dashTo').value||null;
 const ids=['dashCost','dashValue','dashSales','dashPurchases','dashDraft','dashCount','dashLow'];
 ids.forEach(id=>el(id).textContent='…');el('dashPerformance').textContent='جاري التحميل';el('dashActivity').textContent='جاري التحميل';
 if(f&&d&&f>d){status.textContent='الفترة غير صحيحة';ids.forEach(id=>el(id).textContent='—');el('dashPerformance').textContent=el('dashActivity').textContent='—';return;}
 status.textContent='جاري تحميل المؤشرات';const errors=[];
 const rpc=async(n,a={})=>{const r=await supabase.rpc(n,a);if(r.error)throw r.error;return r.data||[];};
 const money=n=>Number(n).toLocaleString('ar-SA',{maximumFractionDigits:2})+' ر.س';
 const sum=(rows,k)=>rows.some(r=>r[k]==null||!Number.isFinite(Number(r[k])))?null:rows.reduce((a,r)=>a+Number(r[k]),0);
 const set=(id,v)=>{if(current())el(id).textContent=v;};
 const amount=(id,rows,k)=>{const n=sum(rows,k);set(id,n===null?'تكلفة أو سعر غير مكتمل':money(n));};
 const job=async(label,fields,fn)=>{try{await fn();}catch(e){if(current()){errors.push(label+': '+(e.message||String(e)));fields.forEach(id=>set(id,'غير متاح'));}}};
 const dates={p_date_from:f,p_date_to:d};
 await Promise.all([
 job('التقييم',['dashCost','dashValue'],async()=>{const r=await rpc('get_inventory_valuation',{p_branch_id:null});amount('dashCost',r,'total_cost');amount('dashValue',r,'total_selling_value');}),
 job('المبيعات',['dashSales'],async()=>{amount('dashSales',await rpc('get_sales_report',{p_branch_id:null,...dates}),'net_sales');}),
 job('المشتريات',['dashPurchases','dashDraft'],async()=>{const r=await rpc('get_purchase_receipts');set('dashDraft',r.filter(x=>x.status==='draft').length);amount('dashPurchases',r.filter(x=>x.status==='posted'&&(!f||x.purchase_date>=f)&&(!d||x.purchase_date<=d)),'total_cost');}),
 job('الجرد',['dashCount'],async()=>{const r=await supabase.from('stocktakes').select('id',{count:'exact',head:true}).eq('status','submitted');if(r.error)throw r.error;set('dashCount',r.count??'—');}),
 job('النواقص',['dashLow'],async()=>{const [b,p]=await Promise.all([supabase.from('branches').select('id,type').eq('active',true),supabase.from('products').select('id,reorder_level').eq('active',true)]);if(b.error||p.error)throw b.error||p.error;const stock=new Map();await replaceStockBalances(stock);let n=0;for(const x of b.data.filter(x=>x.type==='branch'))for(const y of p.data)if((stock.get(`${x.id}:${y.id}`)??0)<=Number(y.reorder_level||0))n++;set('dashLow',n);}),
 job('أداء الفروع',['dashPerformance'],async()=>{const r=await rpc('get_branch_performance',dates);if(!current())return;const target=el('dashPerformance');target.replaceChildren();const max=Math.max(1,...r.map(x=>Math.abs(Number(x.net_sales))));for(const x of r){const row=document.createElement('div');row.className='dash-bar-row';const label=document.createElement('span');label.textContent=x.branch_name+' — '+money(x.net_sales);const track=document.createElement('div');track.className='dash-track';const bar=document.createElement('div');bar.className='dash-bar'+(Number(x.net_sales)<0?' negative':'');bar.style.width=Math.abs(Number(x.net_sales))/max*100+'%';track.append(bar);row.append(label,track);target.append(row);}if(!r.length)target.textContent='لا توجد بيانات';}),
 job('النشاط',['dashActivity'],async()=>{const r=await rpc('get_activity_log',{p_limit:10,p_offset:0});if(!current())return;purTable(el('dashActivity'),['القسم','العملية','المستخدم','المرجع','التوقيت'],r.map(x=>[({purchases:'المشتريات',sales:'المبيعات',transfers:'التحويلات',stocktakes:'الجرد',products:'الأصناف',branches:'الفروع',suppliers:'الموردون',opening_balances:'الأرصدة'})[x.module]||x.module,({created:'إضافة',updated:'تعديل',deleted:'حذف',posted:'اعتماد',approved:'اعتماد',edited:'تعديل',cancelled:'إلغاء',submitted:'إرسال'})[x.action]||x.action,x.username,x.reference,new Date(x.created_at).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh'})]));})
 ]);if(current())status.textContent=errors.length?errors.join(' | '):'تم تحديث المؤشرات';
}
document.getElementById('dashRefresh').dataset.ready='1';document.getElementById('dashRefresh').addEventListener('click',loadExecutiveDashboard);

if (!isRecovery && layout.style.display === "flex" && isFinancialRole()) loadExecutiveDashboard();

// Management tools: authenticated read-only search and dashboard-derived alerts.
(()=>{
 const by=id=>document.getElementById(id), result=by('globalSearchResults');
 let seq=0;
 const normalize=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[\u064b-\u065f\u0640]/g,'').replace(/[أإآ]/g,'ا');
 const sources=[
 ['الأصناف','productsPage','products','id,name,code,barcode,base_unit',r=>[r.name,r.code,r.barcode,r.base_unit]],
 ['الفروع','branchesPage','branches','id,name,type',r=>[r.name,r.type]],
 ['التحويلات','movementPage','transfers','id,reference,notes',r=>[r.reference,r.notes]],
 ['المبيعات','salesPage','sales_imports','id,file_name,date_from,date_to',r=>[r.file_name,r.date_from,r.date_to]],
 ['الموردون','supplierPage',null,null,r=>[r.name]],
 ['المشتريات','purchasePage',null,null,r=>[r.reference,r.supplier_name,r.branch_name,r.purchase_date]]
 ];
 async function readSource(s){if(!s[2])return await purRpc(s[1]==='supplierPage'?'get_suppliers':'get_purchase_receipts');const rows=[];for(let offset=0;;offset+=500){const {data,error}=await supabase.from(s[2]).select(s[3]).order('id').range(offset,offset+499);if(error)throw error;rows.push(...data);if(data.length<500)break;}return rows;}
 by('globalSearchClose').onclick=()=>{seq++;by('globalSearch').value='';result.hidden=true;result.replaceChildren();};
 by('globalSearchForm').onsubmit=async e=>{e.preventDefault();const q=normalize(by('globalSearch').value.trim());if(q.length<2)return;const token=++seq;result.hidden=false;result.textContent='جاري البحث…';const settled=await Promise.allSettled(sources.map(readSource));if(token!==seq)return;result.replaceChildren();let count=0;settled.forEach((entry,i)=>{const s=sources[i];if(entry.status==='rejected'){const p=document.createElement('p');p.textContent=`تعذر البحث في ${s[0]}`;result.append(p);return;}const matches=(entry.value||[]).filter(r=>normalize(s[4](r).join(' ')).includes(q));count+=matches.length;if(!matches.length)return;const h=document.createElement('h4');h.textContent=`${s[0]} (${matches.length})`;result.append(h);for(const r of matches.slice(0,30)){const b=document.createElement('button');b.type='button';b.textContent=s[4](r).filter(x=>x!=null&&x!=='').join(' — ');b.onclick=()=>{showPage(s[1]);result.hidden=true;};result.append(b);}if(matches.length>30){const p=document.createElement('p');p.textContent='أول 30 نتيجة فقط؛ ضيق البحث لعرض المزيد.';result.append(p);}});if(!count){const p=document.createElement('p');p.textContent='لا توجد نتائج في الأقسام التي تم تحميلها.';result.append(p);}};
 const alerts=[['dashLow','حالات انخفاض المخزون','lowStockPage'],['dashDraft','مسودات المشتريات','purchasePage'],['dashCount','جرد ينتظر الاعتماد','countPage']];
 function renderAlerts(){let total=0,unknown=false;const target=by('managementAlertList');target.replaceChildren();for(const [id,label,page] of alerts){const raw=by(id).textContent.trim(),n=Number(raw);const valid=raw!==''&&Number.isFinite(n);if(valid)total+=n;else unknown=true;const b=document.createElement('button');b.type='button';b.textContent=label+': '+(valid?raw:'غير متاح / جاري التحميل');b.dataset.level=valid&&n>0?'attention':'normal';b.onclick=()=>showPage(page);target.append(b);}by('managementAlertCount').textContent=unknown?'('+total+' + غير مكتمل)':'('+total+')';}
 const observer=new MutationObserver(renderAlerts);for(const [id] of alerts)observer.observe(by(id),{childList:true,characterData:true,subtree:true});by('managementAlertRefresh').onclick=loadExecutiveDashboard;renderAlerts();
})();

// Additional read-only reports; no new database writes.
(()=>{
const e=id=>document.getElementById(id);let rows=[],headers=[],title='',context='';let busy=false;
const norm=x=>String(x??'').trim().toLowerCase();const num=x=>x==null?null:Number(x);const date=x=>x?new Date(x).toLocaleDateString('en-CA',{timeZone:'Asia/Riyadh'}):'';
async function read(table,cols='*',filter=q=>q){let out=[];for(let i=0;;i+=500){const {data,error}=await filter(supabase.from(table).select(cols)).order('id').range(i,i+499);if(error)throw error;out.push(...data);if(data.length<500)return out;}}
const inRange=(x,f,t)=>!!x&&(!f||x>=f)&&(!t||x<=t);
try{e('extraCompany').value=localStorage.getItem('carfoodPrintName')||'كارفود للتمور';}catch{}
e('extraSettings').onclick=()=>{try{localStorage.setItem('carfoodPrintName',e('extraCompany').value.trim()||'كارفود للتمور');e('extraStatus').textContent='تم حفظ عنوان الطباعة محليًا';}catch(err){e('extraStatus').textContent=err.message;}};
const clear=()=>{rows=[];headers=[];e('extraOutput').replaceChildren();e('extraExcel').disabled=e('extraPrint').disabled=true;};
e('extraForm').onsubmit=async ev=>{ev.preventDefault();if(busy)return;busy=true;clear();e('extraStatus').textContent='جاري التحميل';try{
const k=e('extraType').value,f=e('extraFrom').value||null,t=e('extraTo').value||null,q=norm(e('extraQuery').value);if(f&&t&&f>t)throw Error('الفترة غير صحيحة');title=e('extraType').selectedOptions[0].text;context=`${f||'البداية'} — ${t||'الآن'} | ${q||'الكل'}`;
if(k==='ranking'){const data=await purRpc('get_sales_report',{p_branch_id:null,p_date_from:f,p_date_to:t});const m=new Map();for(const x of data){const a=m.get(x.product_id)||[x.product_code,x.product_name,x.base_unit,0,0];a[3]+=Number(x.net_quantity);a[4]+=Number(x.net_sales);m.set(x.product_id,a);}headers=['الكود','الصنف','الوحدة','صافي الكمية','صافي المبيعات ر.س'];rows=[...m.values()].sort((a,b)=>b[4]-a[4]);}
if(k==='prices'){let offset=0;headers=['التوقيت','الصنف','الكود','التكلفة السابقة','التكلفة الجديدة','البيع السابق','البيع الجديد'];for(;;){const a=await purRpc('get_activity_log',{p_module:'products',p_date_from:f,p_date_to:t,p_limit:500,p_offset:offset});for(const x of a){const b=x.before_data?.data,c=x.after_data?.data;if(b&&c&&(b.cost!==c.cost||b.selling_price!==c.selling_price))rows.push([x.created_at,c.name,c.code,num(b.cost),num(c.cost),num(b.selling_price),num(c.selling_price)]);}if(a.length<500)break;offset+=500;}}
if(k==='supplier'){headers=['المرجع','المورد','الموقع','التاريخ','الحالة','التكلفة ر.س'];rows=(await purRpc('get_purchase_receipts')).filter(x=>inRange(x.purchase_date,f,t)).map(x=>[x.reference,x.supplier_name,x.branch_name,x.purchase_date,purStatus(x.status),num(x.total_cost)]);}
if(k==='variance'||k==='count'){const [a,b,p]=await Promise.all([read('stocktakes','id,branch_id,count_date,status',z=>k==='variance'?z.eq('status','approved'):z),read('branches','id,name'),read('products','id,name,base_unit,code')]);const bm=new Map(b.map(x=>[x.id,x.name])),pm=new Map(p.map(x=>[x.id,x]));headers=['رقم الجرد','الفرع','التاريخ','الحالة','الصنف','الكود','الوحدة','المتوقع','المعدود','الفرق'];for(const x of a.filter(x=>inRange(x.count_date,f,t)&&(!q||norm([x.id,bm.get(x.branch_id)].join(' ')).includes(q)||k==='variance'))){const items=await read('stocktake_items','id,product_id,expected_quantity,counted_quantity,difference,is_counted',z=>z.eq('stocktake_id',x.id));for(const y of items.filter(y=>y.is_counted)){const p=pm.get(y.product_id)||{};rows.push([String(x.id),bm.get(x.branch_id),x.count_date,x.status,p.name,p.code,p.base_unit,num(y.expected_quantity),num(y.counted_quantity),num(y.difference)]);}}}
if(k==='transfer'){if(!q)throw Error('اكتب رقم التحويل أو المرجع');const [a,b,p]=await Promise.all([read('transfers','id,reference,from_branch_id,to_branch_id,transfer_date,created_at'),read('branches','id,name'),read('products','id,name,base_unit,code')]);const bm=new Map(b.map(x=>[x.id,x.name])),pm=new Map(p.map(x=>[x.id,x]));headers=['المرجع','من','إلى','التاريخ','الصنف','الكود','الوحدة','الكمية'];for(const x of a.filter(x=>norm(x.reference)===q||String(x.id)===q)){const d=(x.transfer_date||x.created_at||'').slice(0,10);if(!inRange(d,f,t))continue;for(const y of await read('transfer_items','id,product_id,quantity',z=>z.eq('transfer_id',x.id))){const p=pm.get(y.product_id)||{};rows.push([x.reference,bm.get(x.from_branch_id),bm.get(x.to_branch_id),d,p.name,p.code,p.base_unit,num(y.quantity)]);}}}
if(k==='purchase'){if(!q)throw Error('اكتب رقم الفاتورة أو المرجع');headers=['المرجع','المورد','الموقع','التاريخ','الحالة','الصنف','الوحدة','الكمية','تكلفة الوحدة','الإجمالي'];for(const x of (await purRpc('get_purchase_receipts')).filter(x=>(norm(x.reference)===q||String(x.id)===q)&&inRange(x.purchase_date,f,t))){const d=await purRpc('get_purchase_receipt_details',{p_receipt_id:x.id});for(const y of d.items)rows.push([x.reference,x.supplier_name,x.branch_name,x.purchase_date,purStatus(x.status),y.product_name,y.base_unit,num(y.quantity),num(y.unit_cost),Number(y.quantity)*Number(y.unit_cost)]);}}
if(q&&!['purchase','transfer','count'].includes(k))rows=rows.filter(r=>norm(r.join(' ')).includes(q));purTable(e('extraOutput'),headers,rows);e('extraStatus').textContent=`${rows.length} سجل`+(k==='prices'?' — منذ تفعيل سجل النشاط فقط':'')+(k==='ranking'?' — الترتيب حسب صافي قيمة المبيعات؛ لا يشمل أصنافًا بلا حركة':'');e('extraExcel').disabled=e('extraPrint').disabled=false;
}catch(err){clear();e('extraStatus').textContent=err.message||String(err);}finally{busy=false;}};
e('extraExcel').onclick=()=>{try{const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet([[e('extraCompany').value],[title],[context],[],headers,...rows]);ws['!cols']=headers.map((h,i)=>({wch:Math.min(45,Math.max(14,h.length+4,...rows.slice(0,100).map(r=>String(r[i]??'').length)))}));wb.Workbook={Views:[{RTL:true}]};XLSX.utils.book_append_sheet(wb,ws,'التقرير');XLSX.writeFile(wb,title+'.xlsx');}catch(err){e('extraStatus').textContent=err.message;}};
e('extraPrint').onclick=()=>{const w=window.open('','_blank');if(!w){e('extraStatus').textContent='اسمح بالنوافذ المنبثقة';return;}w.document.documentElement.dir='rtl';const st=w.document.createElement('style');st.textContent='body{font-family:Arial;padding:15px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aaa;padding:6px}th{background:#eee}@page{size:A4 landscape}';w.document.head.append(st);const logo=w.document.createElement('img');logo.src=document.querySelector('.brand-logo').src;logo.width=100;w.document.body.append(logo);for(const v of [e('extraCompany').value,title,context]){const p=w.document.createElement('p');p.textContent=v;w.document.body.append(p);}w.document.body.append(w.document.importNode(e('extraOutput'),true));w.focus();w.print();};
})();

// Archive locations without deleting historical records.
let branchArchiveBusy=false;
async function loadBranchArchive(){
 const out=document.getElementById('branchArchiveList'); if(!out)return;
 out.textContent='جاري التحميل';
 try{const {data,error}=await supabase.from('branches').select('id,name,type,active').order('name');if(error)throw error;
 out.replaceChildren();for(const r of data){const row=document.createElement('div');row.className='archive-row';const label=document.createElement('span');label.textContent=r.name+' — '+(r.active?'نشط':'مؤرشف');row.append(label);
 const b=document.createElement('button');b.type='button';b.textContent=r.active?'أرشفة':'إعادة تفعيل';b.onclick=async()=>{if(branchArchiveBusy||!confirm(b.textContent+' '+r.name+'؟'))return;branchArchiveBusy=true;b.disabled=true;try{await purRpc('set_branch_archive_status',{p_branch_id:r.id,p_active:!r.active});await loadBranchArchive();await loadBranchesSummary();}catch(e){alert(e.message||String(e));}finally{branchArchiveBusy=false;b.disabled=false;}};row.append(b);out.append(row);}
 }catch(e){out.textContent=e.message||String(e);}
}

function isFinancialRole(){return ['admin','accountant'].includes(currentRole);}
function allowedPage(id){if(currentRole==='admin')return id!=='operationalPage';if(currentRole==='accountant')return ['homePage','productsPage','branchesPage','movementPage','purchasePage','supplierPage','salesPage','countPage','advancedReportsPage','lowStockPage','unitsPage','manufacturingPage'].includes(id);return id==='operationalPage';}
function applyRole(){document.body.dataset.role=currentRole;for(const a of pageLinks)a.hidden=!allowedPage(a.dataset.page);document.querySelector('.management-tools').hidden=!isFinancialRole();for(const a of document.querySelectorAll('.sidebar a:not([data-page])'))a.hidden=currentRole!=='admin';showPage(isFinancialRole()?'homePage':'operationalPage');}
const roleNames={admin:'مدير',accountant:'محاسب',warehouse_manager:'أمين المستودع',employee:'موظف'};
function roleOptions(select,value){select.replaceChildren(...Object.entries(roleNames).map(([k,v])=>new Option(v,k)));select.value=value;}
function branchChecks(el,branches,selected=[]){el.replaceChildren();for(const b of branches){const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.value=b.branch_id;c.checked=selected.includes(b.branch_id);l.append(c,document.createTextNode(b.branch_name));el.append(l,document.createElement('br'));}}
function chosen(el,role){return ['employee','warehouse_manager'].includes(role)?[...el.querySelectorAll('input:checked')].map(c=>Number(c.value)):[];}
async function loadUsers(){if(currentRole!=='admin')return;const msg=P('userStatus');try{const [users,branches]=await Promise.all([purRpc('admin_get_users'),purRpc('get_accessible_branches')]);roleOptions(P('userRole'),'employee');branchChecks(P('userBranches'),branches);const out=P('userList');out.replaceChildren();for(const u of users){const row=document.createElement('div');row.className='panel';const name=document.createElement('strong');name.textContent=u.username||u.user_id;row.append(name);const sel=document.createElement('select'),box=document.createElement('div'),btn=document.createElement('button');roleOptions(sel,u.role);branchChecks(box,branches,u.branch_ids);btn.textContent='حفظ الصلاحيات';btn.disabled=u.user_id===currentUserId;btn.onclick=async()=>{if(!confirm('تعديل صلاحيات المستخدم؟'))return;btn.disabled=true;try{await purRpc('set_user_access',{p_user_id:u.user_id,p_role:sel.value,p_branch_ids:chosen(box,sel.value)});msg.textContent='تم الحفظ';await loadUsers();}catch(e){msg.textContent=e.message;}finally{btn.disabled=false;}};row.append(sel,box,btn);if(u.user_id!==currentUserId&&u.role!=='admin'){for(const [action,label] of [['disable','تعطيل الدخول'],['enable','إعادة تفعيل الدخول'],['reset_password','تغيير كلمة المرور']]){const control=document.createElement('button');control.type='button';control.textContent=label;control.onclick=async()=>{if(!confirm(label+' — '+(u.username||u.user_id)+'؟'))return;let password;if(action==='reset_password'){password=await requestNewPassword();if(password===null)return;if(password.length<12||password.length>128){msg.textContent='كلمة المرور من 12 إلى 128 حرفًا';return;}}control.disabled=true;try{const {data,error}=await supabase.functions.invoke('manage-users',{body:{action,user_id:u.user_id,...(password?{password}:{})}});if(error||data?.error)throw Error(data?.error||error.message);msg.textContent='تم تنفيذ العملية';}catch(e){msg.textContent=e.message;}finally{password=undefined;control.disabled=false;}};row.append(control);}}out.append(row);}}catch(e){msg.textContent=e.message;}}
async function loadOperational(){const out=P('opOutput');try{const branches=await purRpc('get_accessible_branches');const sel=P('opBranch'),old=sel.value;sel.replaceChildren(...branches.map(b=>new Option(b.branch_name,b.branch_id)));if(branches.some(b=>String(b.branch_id)===old))sel.value=old;P('opTransfer').hidden=currentRole!=='warehouse_manager';if(!sel.value){out.textContent='لا توجد فروع مخصصة';return;}await refreshCarfoodUnits();const rows=await purRpc('get_operational_stock',{p_branch_id:Number(sel.value)});purTable(out,['الكود','الصنف','الوحدة','الرصيد'],rows.map(r=>[r.product_code,r.product_name,r.base_unit,r.quantity]));P('opTo').replaceChildren(...branches.filter(b=>String(b.branch_id)!==sel.value).map(b=>new Option(b.branch_name,b.branch_id)));P('opProduct').replaceChildren(...rows.filter(r=>Number(r.quantity)>0).map(r=>new Option(r.product_name+' — '+r.base_unit,r.product_id)));const choose=()=>{const r=rows.find(r=>String(r.product_id)===P('opProduct').value);chooseUnits(P('opUnit'),r?{id:r.product_id,base_unit:r.base_unit,barcode:r.barcode}:null);};P('opProduct').onchange=choose;choose();}catch(e){out.textContent=e.message;}}
P('opBranch').onchange=loadOperational;P('opRefresh').onclick=loadOperational;
P('opTransfer').onsubmit=async e=>{e.preventDefault();if(currentRole!=='warehouse_manager'||!confirm('تأكيد التحويل؟'))return;const b=e.submitter;b.disabled=true;try{await purRpc('create_stock_transfer_multi',{p_from_branch_id:Number(P('opBranch').value),p_to_branch_id:Number(P('opTo').value),p_items:[{product_id:Number(P('opProduct').value),unit:P('opUnit').value,quantity:Number(P('opQty').value)}],p_notes:null});await loadOperational();}catch(err){alert(err.message);}finally{b.disabled=false;}};
P('userCreate').onsubmit=async e=>{e.preventDefault();if(currentRole!=='admin')return;const b=e.submitter;b.disabled=true;try{const role=P('userRole').value;const {data,error}=await supabase.functions.invoke('manage-users',{body:{action:'create',username:P('userName').value,email:P('userEmail').value,password:P('userPassword').value,role,branch_ids:chosen(P('userBranches'),role)}});if(error||data?.error)throw Error(data?.error||error.message);P('userStatus').textContent='تم إنشاء الحساب';e.target.reset();await loadUsers();}catch(err){P('userStatus').textContent=err.message;}finally{P('userPassword').value='';b.disabled=false;}};
P('roleLogout').onclick=async()=>{await supabase.auth.signOut();location.reload();};

if (!isRecovery) {
  const isAdmin = await checkAdmin();

  if (isAdmin && isFinancialRole()) {
    await Promise.all([
      loadProducts(),
      loadDashboardBranches()
    ]);
  }
}


function requestNewPassword(){return new Promise(resolve=>{const d=document.createElement('dialog'),f=document.createElement('form'),l=document.createElement('label'),i=document.createElement('input'),ok=document.createElement('button'),cancel=document.createElement('button');l.textContent='كلمة المرور الجديدة';i.type='password';i.autocomplete='new-password';i.required=true;i.minLength=12;i.maxLength=128;l.append(i);ok.textContent='حفظ';cancel.textContent='إلغاء';cancel.type='button';f.append(l,ok,cancel);d.append(f);document.body.append(d);let done=false;const finish=v=>{if(done)return;done=true;i.value='';d.close();d.remove();resolve(v);};f.onsubmit=e=>{e.preventDefault();finish(i.value);};cancel.onclick=()=>finish(null);d.oncancel=e=>{e.preventDefault();finish(null);};d.showModal();i.focus();});}

// Bulk opening balances: preview and transactional import.
{
 const $=id=>document.getElementById(id), norm=v=>String(v??'').trim().normalize('NFC'), num=v=>Number(v), fmt=v=>Number(v).toFixed(3), valid=v=>/^\d+(\.\d{1,3})?$/.test(String(v).trim())&&Number(v)<=999999999.999;
 let rows=[],branch='',date='',request='',busy=false;
 const msg=t=>$('oiStatus').textContent=t;
 function reset(){rows=[];branch='';$('oiRows').replaceChildren();$('oiSave').disabled=true;}
 function render(){
  const counts=new Map();for(const r of rows)if(r.p)counts.set(r.p.id,(counts.get(r.p.id)||0)+1);
  const table=document.createElement('table');table.className='products-table';const h=table.createTHead().insertRow();for(const x of ['اختيار','صف Excel','الصنف / الوحدة','الحالي','أول المدة','الكمية الأساسية','الطريقة','الرصيد المتوقع','الحالة']){const th=document.createElement('th');th.textContent=x;h.append(th);}
  const body=table.createTBody();let n=0;
  for(const r of rows){const tr=body.insertRow(),p=r.p,dup=p&&counts.get(p.id)>1,ok=!!p&&!dup&&valid(r.qty),mode=p?.exists?r.mode:'replace',next=p?num(p.current)-num(p.opening)+(mode==='add'?num(p.opening)+num(r.qty):mode==='skip'?num(p.opening):num(r.qty)):0;const eligible=ok&&mode!=='skip'&&next>=0;if(!eligible)r.checked=false;if(r.checked)n++;
   const cb=document.createElement('input');cb.type='checkbox';cb.checked=r.checked;cb.disabled=!eligible||busy;cb.onchange=()=>{r.checked=cb.checked;render();};
   const q=document.createElement('input');q.type='text';q.inputMode='decimal';q.value=r.qty;q.disabled=busy;q.style.width='100px';q.onchange=()=>{r.qty=q.value;render();};
   const sel=document.createElement('select');for(const [v,l] of [['skip','تجاهل'],['replace','استبدال'],['add','إضافة']])sel.add(new Option(l,v));sel.value=mode;sel.disabled=!p?.exists||busy;sel.onchange=()=>{r.mode=sel.value;r.checked=sel.value!=='skip';render();};
   for(const v of [cb,r.line,p?`${p.name} / ${p.unit} (${p.code}) — ${r.entered||''}`:r.label,p?fmt(p.current):'—',p?fmt(p.opening):'—',q,sel,p&&ok?fmt(next):'—',dup?'مكرر في الملف':!p?r.error:!ok?'كمية غير صحيحة':next<0?'رصيد سالب':mode==='skip'?'متجاهل':'مطابق']){const td=tr.insertCell();if(v instanceof Node)td.append(v);else td.textContent=v;}
  }
  $('oiRows').replaceChildren(table);$('oiSave').disabled=busy||!n;msg(`الصفوف: ${rows.length} | المحددة للحفظ: ${n}`);
 }
 $('oiTemplate').onclick=()=>{const wb=XLSX.utils.book_new();const ws=XLSX.utils.aoa_to_sheet([['الباركود','اسم الصنف','الوحدة','الكمية']]);ws['!cols']=[{wch:24},{wch:35},{wch:15},{wch:15}];XLSX.utils.book_append_sheet(wb,ws,'الأرصدة');XLSX.writeFile(wb,'نموذج_أرصدة_أول_المدة.xlsx');};
 for(const id of ['balanceBranch','balanceDate','oiFile'])$(id).addEventListener('change',()=>{if(!busy){reset();msg('أعد المعاينة بعد تغيير البيانات');}});
 $('oiPreview').onclick=async()=>{if(busy||currentRole!=='admin')return;reset();busy=true;$('oiPreview').disabled=true;try{
  branch=$('balanceBranch').value;date=$('balanceDate').value;const file=$('oiFile').files[0];if(!branch||!date||!file)throw Error('حدد الفرع والتاريخ والملف');if(file.size>10*1024*1024)throw Error('الملف أكبر من 10 ميجابايت');
  const wb=XLSX.read(await file.arrayBuffer(),{type:'array'}),sheet=wb.Sheets[wb.SheetNames[0]],data=XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,defval:''});if(data.length>5001)throw Error('الحد 5000 صف');const headers=(data.shift()||[]).map(norm);const col=(...names)=>headers.findIndex(h=>names.includes(h.toLowerCase()));const b=col('الباركود','barcode'),a=col('اسم الصنف','الصنف','name'),u=col('الوحدة','unit'),q=col('الكمية','الرصيد','quantity');if(q<0||(a<0&&b<0))throw Error('استخدم عناوين النموذج');
  await refreshCarfoodUnits();const products=await purRpc('preview_opening_import',{p_branch_id:Number(branch)});if(branch!==$('balanceBranch').value||date!==$('balanceDate').value||file!==$('oiFile').files[0])throw Error('تغيرت المدخلات؛ أعد المعاينة');
  rows=data.map((x,i)=>{const bar=norm(x[b]),name=norm(x[a]),unit=norm(x[u]),qty=norm(x[q]);if(!bar&&!name&&!qty)return null;let matches=products.flatMap(p=>unitsFor({...p,base_unit:p.unit}).filter(u=>(bar?norm(u.barcode)===bar:!!name&&norm(p.name)===name)&&(!name||norm(p.name)===name)&&(!unit||norm(u.unit)===unit)&&(bar||unit||u.unit===p.unit)).map(u=>({p,u})));const match=matches.length===1?matches[0]:null,p=match?.p||null;return {line:i+2,p,label:[bar||name,unit,qty].join(' / '),entered:match?qty+' '+match.u.unit:'',qty:match?baseExcelQuantity(qty,match.u.factor):qty,mode:$('oiMode').value,checked:!!p&&(!p.exists||$('oiMode').value!=='skip'),error:matches.length>1?'أكثر من تطابق':'غير مطابق'};}).filter(Boolean);request=crypto.randomUUID();if(!rows.length)throw Error('الملف فارغ');
 }catch(e){reset();msg(e.message);}finally{busy=false;$('oiPreview').disabled=false;if(rows.length)render();}};
 $('oiMode').onchange=()=>{if(busy)return;for(const r of rows){r.mode=$('oiMode').value;r.checked=!!r.p&&(!r.p.exists||r.mode!=='skip');}render();};
 $('oiAll').onclick=()=>{if(!busy){for(const r of rows)r.checked=true;render();}};$('oiNone').onclick=()=>{if(!busy){for(const r of rows)r.checked=false;render();}};
 $('oiSave').onclick=async()=>{if(busy||currentRole!=='admin'||!rows.length)return;if(branch!==$('balanceBranch').value||date!==$('balanceDate').value){reset();msg('أعد المعاينة');return;}const items=rows.filter(r=>r.checked).map(r=>({product_id:r.p.id,quantity:num(r.qty),mode:r.p.exists?r.mode:'replace',expected_opening:num(r.p.opening),expected_current:num(r.p.current),expected_exists:r.p.exists}));if(!items.length||!confirm(`اعتماد ${items.length} صنف في ${$('balanceBranch').selectedOptions[0].textContent}؟`))return;busy=true;$('oiPreview').disabled=true;render();try{const result=await purRpc('import_opening_balances',{p_branch_id:Number(branch),p_date:date,p_items:items,p_request_id:request});reset();msg(`تم حفظ ${result.count} صنف بنجاح`);await loadOpeningBalances();}catch(e){reset();msg('تعذر تأكيد الحفظ: '+e.message+' — أعد المعاينة قبل المحاولة');}finally{busy=false;$('oiPreview').disabled=false;}};
}

// Excel stock transfers: independent from the manual transfer form.
{
 const el=id=>document.getElementById(id), norm=v=>String(v??'').trim(), headers=['الفرع المصدر','الفرع المستلم','الباركود','اسم الصنف','الوحدة','الكمية'];
 let rows=[], branches=[], products=[], stock=new Map(), busy=false, request=null, pending=null;
 const status=s=>el('tiStatus').textContent=s, allowed=()=>['admin','accountant'].includes(currentRole);
 const valid=q=>/^\d+(\.\d{1,3})?$/.test(q)&&Number(q)>0&&Number(q)<=999999999.999;
 const key=(b,p)=>`${b}:${p}`, qty=(b,p)=>stock.get(key(b,p))??0;const base=r=>{const match=r.matches.filter(p=>String(p.id)===String(r.product));return match.length===1?baseExcelQuantity(r.q,match[0].factor):'';};
 function options(list,value,label){const s=document.createElement('select');s.add(new Option('اختر', ''));for(const x of list)s.add(new Option(label(x),x.id));s.value=value||'';return s;}
 function reset(){rows=[];request=null;el('tiRows').replaceChildren();el('tiSave').disabled=true;}
 function lock(v){busy=v;for(const id of ['tiFrom','tiTo','tiFile','tiPreview'])el(id).disabled=v||!!pending;}
 async function catalog(){const [b,p]=await Promise.all([supabase.from('branches').select('id,name,type').eq('active',true).order('id'),supabase.from('products').select('id,name,barcode,code,base_unit').eq('active',true).order('id').limit(10000)]);if(b.error||p.error)throw b.error||p.error;branches=b.data;products=p.data; if(products.length>=1000){products=[];for(let start=0;;start+=500){const page=await supabase.from('products').select('id,name,barcode,code,base_unit').eq('active',true).order('id').range(start,start+499);if(page.error)throw page.error;products.push(...page.data);if(page.data.length<500)break;}}}
 async function defaults(){if(busy||pending||!allowed())return;try{await catalog();for(const id of ['tiFrom','tiTo']){const s=el(id),old=s.value;s.replaceChildren(new Option('اختر الفرع',''),...branches.map(b=>new Option(b.name,b.id)));s.value=old||(id==='tiFrom'?String(branches.find(b=>b.name==='المستودع')?.id??''):'');}}catch(e){status(e.message);}}
 for(const a of pageLinks)if(a.dataset.page==='movementPage')a.addEventListener('click',defaults);
 function render(){const out=new Map();for(const r of rows)if(r.from&&r.product&&valid(base(r)))out.set(key(r.from,r.product),(out.get(key(r.from,r.product))||0)+Math.round(Number(base(r))*1000));let errors=0;
 const data=rows.map(r=>{const f=options(branches,r.from,b=>b.name),t=options(branches,r.to,b=>b.name),p=options(r.matches,r.product,x=> `${x.name} / ${x.enteredUnit||x.base_unit} (${x.code})`),q=document.createElement('input');q.value=r.q;q.inputMode='decimal';q.style.width='100px';for(const [c,k] of [[f,'from'],[t,'to'],[p,'product'],[q,'q']]){c.disabled=busy||!!pending;c.onchange=()=>{r[k]=c.value;render();};}const available=qty(r.from,r.product),remaining=(Math.round(available*1000)-(out.get(key(r.from,r.product))||0))/1000;const err=!r.from||!r.to?'حدد الفرعين':r.from===r.to?'نفس الفرع':!r.product?'حدد الصنف المطابق':!valid(base(r))?'كمية أو وحدة غير صالحة':remaining<0?'الرصيد غير كافٍ':'جاهز';if(err!=='جاهز')errors++;return [r.line,r.label,f,t,p,q,base(r)||'—',r.product&&r.from?available:'—',r.product&&r.from?remaining:'—',err];});purTable(el('tiRows'),['الصف','بيانات الملف','المصدر','المستلم','الصنف','الكمية المدخلة','الكمية الأساسية','رصيد المصدر','بعد إجمالي الصادر','الحالة'],data);el('tiSave').disabled=busy||(!pending&&(!rows.length||errors>0));if(!pending)status(`عدد الصفوف: ${rows.length} | أخطاء: ${errors}`);}
 el('tiTemplate').onclick=()=>{const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet([headers]);ws['!cols']=headers.map(()=>({wch:25}));XLSX.utils.book_append_sheet(wb,ws,'التحويلات');XLSX.writeFile(wb,'نموذج_التحويلات.xlsx');};
 for(const id of ['tiFrom','tiTo','tiFile'])el(id).onchange=()=>{if(!busy&&!pending){reset();status('أعد المعاينة');}};
 el('tiPreview').onclick=async()=>{if(busy||pending||!allowed())return;reset();lock(true);try{const file=el('tiFile').files[0];if(!file||file.size>10*1024*1024)throw Error('اختر ملفًا لا يتجاوز 10 ميجابايت');await catalog();await refreshCarfoodUnits();await replaceStockBalances(stock);const wb=XLSX.read(await file.arrayBuffer(),{type:'array'}),a=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:''});if(a.length>5001)throw Error('الحد 5000 صف');const h=(a.shift()||[]).map(norm);if(headers.some(x=>!h.includes(x)))throw Error('استخدم عناوين النموذج الستة');const ix=headers.map(x=>h.indexOf(x));const branch=(v,def)=>v?String(branches.find(b=>norm(b.name)===v)?.id??''):def;rows=a.map((r,i)=>{const [f,t,b,n,u,q]=ix.map(j=>norm(r[j]));if(![f,t,b,n,u,q].some(Boolean))return null;const matches=products.flatMap(p=>unitsFor(p).filter(x=>(b?norm(x.barcode)===b:!!n&&norm(p.name)===n)&&(!n||norm(p.name)===n)&&(!u||norm(x.unit)===u)&&(b||u||x.unit===p.base_unit)).map(x=>({...p,enteredUnit:x.unit,factor:x.factor})));return {line:i+2,label:[b,n,u].filter(Boolean).join(' / '),from:branch(f,el('tiFrom').value),to:branch(t,el('tiTo').value),matches,product:matches.length===1?String(matches[0].id):'',q};}).filter(Boolean);if(!rows.length)throw Error('الملف فارغ');request=crypto.randomUUID();}catch(e){reset();status(e.message);}finally{lock(false);if(rows.length)render();}};
 el('tiSave').onclick=async()=>{if(busy||!allowed()||el('tiSave').disabled)return;if(!pending){if(!confirm('اعتماد كل التحويلات؟'))return;pending={p_items:rows.map(r=>({from_id:Number(r.from),to_id:Number(r.to),product_id:Number(r.product),quantity:Number(base(r))})),p_request_id:request};}lock(true);render();try{const result=await purRpc('import_stock_transfers',pending);pending=null;reset();el('tiFile').value='';status('تم الاعتماد: '+result.references.join(' | '));}catch(e){status('لم يتأكد الاعتماد: '+e.message+' — أعد المحاولة بنفس الطلب للتحقق، ولا ترفع الملف مجددًا قبل مراجعة الحركة.');}finally{lock(false);if(pending){render();el('tiSave').disabled=false;}}};
}

installOperations(supabase,fetchAll,async()=>{await refreshCarfoodUnits();await loadProducts();});
