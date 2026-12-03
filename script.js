// ================================
// إدارة التحويلات المخزنية
// ================================

const transferForm = document.getElementById('transferForm');
const transferFrom = document.getElementById('transferFrom');
const transferTo = document.getElementById('transferTo');
const transferProduct = document.getElementById('transferProduct');
const transferQuantity = document.getElementById('transferQuantity');
const transferNotes = document.getElementById('transferNotes');
const transferMessage = document.getElementById('transferMessage');

// تحميل المستودع والفروع
async function loadTransferBranches() {
  const { data, error } = await supabase
    .from('branches')
    .select('id, name, type')
    .eq('active', true)
    .order('id');

  if (error) {
    transferMessage.textContent = 'تعذر تحميل المواقع: ' + error.message;
    transferMessage.style.color = '#c0392b';
    return;
  }

  [transferFrom, transferTo].forEach(function (select) {
    select.innerHTML = '<option value="">اختر الموقع</option>';

    (data || []).forEach(function (branch) {
      const option = document.createElement('option');
      option.value = branch.id;
      option.textContent = branch.name;
      select.appendChild(option);
    });
  });
}

  [transferFrom, transferTo].forEach(function (select) {
    select.innerHTML = '<option value="">اختر الموقع</option>';

    data.forEach(function (branch) {
      const option = document.createElement('option');
      option.value = branch.id;
      option.textContent = branch.name;
      select.appendChild(option);
    });
  });
}

// البحث عن الصنف بالكود أو الباركود
async function findTransferProduct(value) {
  let result = await supabase
    .from('products')
    .select('id, name, code, barcode, base_unit')
    .eq('active', true)
    .eq('code', value)
    .maybeSingle();

  if (result.error) throw result.error;
  if (result.data) return result.data;

  result = await supabase
    .from('products')
    .select('id, name, code, barcode, base_unit')
    .eq('active', true)
    .eq('barcode', value)
    .maybeSingle();

  if (result.error) throw result.error;

  return result.data;
}

// اعتماد التحويل
transferForm.addEventListener('submit', async function (event) {
  event.preventDefault();

  const fromId = Number(transferFrom.value);
  const toId = Number(transferTo.value);
  const productValue = transferProduct.value.trim();
  const quantity = Number(transferQuantity.value);
  const notes = transferNotes.value.trim() || null;

  if (!fromId || !toId) {
    transferMessage.textContent = 'اختر الموقع المرسل والموقع المستلم.';
    transferMessage.style.color = '#c0392b';
    return;
  }

  if (fromId === toId) {
    transferMessage.textContent = 'لا يمكن التحويل من الموقع إلى نفسه.';
    transferMessage.style.color = '#c0392b';
    return;
  }

  if (!productValue) {
    transferMessage.textContent = 'أدخل كود الصنف أو الباركود.';
    transferMessage.style.color = '#c0392b';
    return;
  }

  if (!Number.isFinite(quantity) || quantity <= 0 ||
      Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.000001) {
    transferMessage.textContent = 'أدخل كمية صحيحة حتى 3 أرقام عشرية.';
    transferMessage.style.color = '#c0392b';
    return;
  }

  const submitButton = transferForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;

  transferMessage.textContent = 'جاري تنفيذ التحويل...';
  transferMessage.style.color = '#245b45';

  try {
    const product = await findTransferProduct(productValue);

    if (!product) {
      transferMessage.textContent = 'الصنف غير موجود أو موقوف.';
      transferMessage.style.color = '#c0392b';
      return;
    }

    const { data, error } = await supabase.rpc(
      'create_stock_transfer',
      {
        p_from_branch_id: fromId,
        p_to_branch_id: toId,
        p_product_id: product.id,
        p_quantity: quantity,
        p_notes: notes
      }
    );

    if (error) throw error;

    transferForm.reset();

    transferMessage.textContent =
      'تم التحويل بنجاح. رقم التحويل: ' + data;

    transferMessage.style.color = '#245b45';

  } catch (error) {
    transferMessage.textContent =
      'تعذر تنفيذ التحويل: ' + error.message;

    transferMessage.style.color = '#c0392b';

  } finally {
    submitButton.disabled = false;
  }
});

// تجهيز قائمة المواقع عند فتح صفحة التحويلات
async function initializeTransferPage() {
  await loadTransferBranches();
}

pageLinks.forEach(function (link) {
  if (link.dataset.page === 'movementPage') {
    link.addEventListener('click', initializeTransferPage);
  }
});

quickLinks.forEach(function (button) {
  if (button.dataset.goPage === 'movementPage') {
    button.addEventListener('click', initializeTransferPage);
  }
});
