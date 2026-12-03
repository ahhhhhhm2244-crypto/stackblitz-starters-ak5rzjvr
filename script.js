
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { Html5Qrcode } from 'https://esm.sh/html5-qrcode@2.3.8';

const SUPABASE_URL = 'https://qiedgoxfzwnxqeaawjny.supabase.co';
const SUPABASE_KEY = 'sb_publishable_ga-MJXe-NKojk0OtEK8cnw_-MXnkDCp';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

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

  if (error || !data || data.role !== 'admin') {
    await supabase.auth.signOut();
    showLogin('هذا الحساب لا يمتلك صلاحية المدير.');
    return false;
  }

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

  if (isAdmin) {
    await loadProducts();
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

// التنقل بين أقسام الموقع
const pageLinks = document.querySelectorAll('.sidebar a[data-page]');
const appPages = document.querySelectorAll('.app-page');
const quickLinks = document.querySelectorAll('[data-go-page]');

function showPage(pageId) {
  appPages.forEach((page) => {
    page.hidden = page.id !== pageId;
  });

  pageLinks.forEach((link) => {
    link.classList.toggle('active', link.dataset.page === pageId);
  });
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

if (!isRecovery) {
  const isAdmin = await checkAdmin();

  if (isAdmin) {
    await loadProducts();
  }
}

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

  balanceUnit.value = selectedBalanceProduct
    ? selectedBalanceProduct.base_unit
    : '';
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

  if (!Number.isFinite(quantity) || quantity < 0) {
    balanceMessage.textContent = 'أدخل كمية صحيحة.';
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

  const { error } = await supabase
    .from('opening_balances')
    .upsert(
      {
        branch_id: branchId,
        product_id: product.id,
        quantity: quantity,
        balance_date: date,
        notes: balanceNotes.value.trim() || null
      },
      {
        onConflict: 'branch_id,product_id'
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
