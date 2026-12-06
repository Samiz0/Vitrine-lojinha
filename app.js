(() => {
  'use strict';

  const DB_NAME = 'casa-magica-catalogo';
  const DB_VERSION = 1;
  const ADMIN_PIN = '8552';
  const COPY = {
    loadError: 'Não foi possível carregar os produtos.',
    saveError: 'Não foi possível salvar o produto.',
    restoreError: 'Não foi possível restaurar o backup.',
    backupError: 'Não foi possível fazer o backup.',
    deleted: 'Produto excluído.'
  };

  const $ = (selector, parent = document) => parent.querySelector(selector);
  const grid = $('#catalogGrid');
  const productDialog = $('#productDialog');
  const passwordDialog = $('#passwordDialog');
  const adminDialog = $('#adminDialog');
  const editorDialog = $('#editorDialog');
  const deleteDialog = $('#deleteDialog');
  const productForm = $('#productForm');
  const imageInput = $('#productImages');
  const photoPreview = $('#photoPreview');
  const toast = $('#toast');

  let db;
  let products = [];
  let localProducts = [];
  const folderProducts = Array.isArray(window.CASA_CATALOG)
    ? window.CASA_CATALOG.map(product => ({ ...product, source: 'folder' }))
    : [];
  let settings = { whatsapp: '' };
  let currentProduct = null;
  let currentImageIndex = 0;
  let editingId = null;
  let selectedImages = [];
  let pendingDeleteId = null;
  let toastTimer;

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const nextDb = request.result;
        if (!nextDb.objectStoreNames.contains('products')) nextDb.createObjectStore('products', { keyPath: 'id' });
        if (!nextDb.objectStoreNames.contains('settings')) nextDb.createObjectStore('settings', { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Database open failed'));
    });
  }

  function transaction(storeNames, mode, work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, mode);
      let result;
      try { result = work(tx); } catch (error) { reject(error); return; }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error('Database transaction failed'));
      tx.onabort = () => reject(tx.error || new Error('Database transaction aborted'));
    });
  }

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Database request failed'));
    });
  }

  async function readProducts() {
    const tx = db.transaction('products', 'readonly');
    const values = await requestResult(tx.objectStore('products').getAll());
    return values.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  async function readSettings() {
    const tx = db.transaction('settings', 'readonly');
    const value = await requestResult(tx.objectStore('settings').get('store'));
    return value?.value || { whatsapp: '' };
  }

  function combineCatalogs() {
    const localById = new Map(localProducts.map(product => [product.id, product]));
    const folderIds = new Set(folderProducts.map(product => product.id));
    products = [
      ...folderProducts.map(product => localById.get(product.id) || product),
      ...localProducts.filter(product => !folderIds.has(product.id))
    ].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  function saveProduct(product) {
    return transaction(['products'], 'readwrite', tx => tx.objectStore('products').put(product));
  }

  function deleteProduct(id) {
    return transaction(['products'], 'readwrite', tx => tx.objectStore('products').delete(id));
  }

  function saveSettings(value) {
    return transaction(['settings'], 'readwrite', tx => tx.objectStore('settings').put({ key: 'store', value }));
  }

  async function replaceBackup(data) {
    return transaction(['products', 'settings'], 'readwrite', tx => {
      const productStore = tx.objectStore('products');
      productStore.clear();
      data.products.forEach(product => productStore.put(product));
      tx.objectStore('settings').put({ key: 'store', value: data.settings || { whatsapp: '' } });
    });
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }

  function formatPrice(price) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(price) || 0);
  }

  function announce(message) {
    toast.textContent = message;
    toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('on'), 2400);
  }

  function placeholderSvg() {
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#f7f5f0"/><circle cx="200" cy="180" r="42" fill="none" stroke="#d7ad48" stroke-width="2"/><path d="M200 128v-44m0 44c-42-26-62-8-48 9 10 12 33 4 48-9Zm0 0c38-29 64-13 50 5-11 13-34 7-50-5Z" fill="none" stroke="#d7ad48" stroke-width="2"/><path d="M200 224v70m0-28 32 29m-32-14-31 29" stroke="#d7ad48" stroke-width="2" stroke-linecap="round"/></svg>');
  }

  function renderGrid() {
    $('#productCount').textContent = String(products.length);
    grid.innerHTML = products.map(product => {
      const cover = product.images?.[0] || placeholderSvg();
      return `<button class="product-tile" type="button" data-product="${escapeHtml(product.id)}" aria-label="${escapeHtml(product.name)}">
        <img src="${escapeHtml(cover)}" alt="${escapeHtml(product.name)}" loading="lazy">
        <span class="tile-shade">${escapeHtml(product.name)}</span>
      </button>`;
    }).join('');
  }

  function formatPhone(raw) {
    let digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length <= 11 && !digits.startsWith('55')) digits = `55${digits}`;
    return digits;
  }

  function renderWhatsapp() {
    const link = $('#whatsappLink');
    const phone = formatPhone(settings.whatsapp);
    if (phone) {
      link.href = `https://wa.me/${phone}`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.removeAttribute('aria-disabled');
    } else {
      link.href = '#';
      link.removeAttribute('target');
      link.setAttribute('aria-disabled', 'true');
    }
  }

  function showProduct(product) {
    currentProduct = product;
    currentImageIndex = 0;
    renderProductView();
    productDialog.showModal();
  }

  function renderProductView() {
    if (!currentProduct) return;
    const images = currentProduct.images?.length ? currentProduct.images : [placeholderSvg()];
    const image = images[currentImageIndex] || images[0];
    const description = currentProduct.description?.trim()
      ? `<p class="product-description">${escapeHtml(currentProduct.description)}</p>`
      : '';
    $('#productView').innerHTML = `<div class="gallery-stage">
      <img src="${escapeHtml(image)}" alt="${escapeHtml(currentProduct.name)}">
      ${images.length > 1 ? `<button class="gallery-arrow prev" type="button" data-gallery="-1" aria-label="Anterior">‹</button><button class="gallery-arrow next" type="button" data-gallery="1" aria-label="Próxima">›</button><div class="gallery-dots">${images.map((_, index) => `<span class="${index === currentImageIndex ? 'active' : ''}"></span>`).join('')}</div>` : ''}
    </div><div class="product-info"><div><h2>${escapeHtml(currentProduct.name)}</h2><p class="product-price"><span>Preço</span> · ${formatPrice(currentProduct.price)}</p></div><button class="share-button" id="shareProduct" type="button">Compartilhar</button>${description}</div>`;
    $('#shareProduct').addEventListener('click', () => shareProduct(currentProduct));
    $('#productView').querySelectorAll('[data-gallery]').forEach(button => button.addEventListener('click', () => {
      currentImageIndex = (currentImageIndex + Number(button.dataset.gallery) + images.length) % images.length;
      renderProductView();
    }));
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch (_) {
        // Try the selection-based copy path below.
      }
    }
    const temporary = document.createElement('textarea');
    temporary.value = text;
    temporary.style.position = 'fixed';
    temporary.style.opacity = '0';
    document.body.appendChild(temporary);
    temporary.select();
    const copied = document.execCommand('copy');
    temporary.remove();
    if (!copied) throw new Error('Clipboard unavailable');
  }

  async function shareProduct(product) {
    const nativeShare = typeof navigator.share === 'function'
      ? navigator.share({ text: product.name }).catch(() => undefined)
      : Promise.resolve();
    try {
      await copyText(product.name);
    } catch (_) {
      // Keep the native share path available even if clipboard access is denied.
    }
    await nativeShare;
  }

  function renderAdminList() {
    const list = $('#adminList');
    list.innerHTML = localProducts.map(product => `<article class="admin-row">
      <img src="${escapeHtml(product.images?.[0] || placeholderSvg())}" alt="">
      <div class="admin-row-copy"><strong>${escapeHtml(product.name)}</strong><span>${formatPrice(product.price)}</span></div>
      <div class="row-actions">
        <button type="button" data-edit="${escapeHtml(product.id)}" aria-label="Editar produto">✎</button>
        <button type="button" data-delete="${escapeHtml(product.id)}" aria-label="Excluir produto">×</button>
      </div>
    </article>`).join('');
    list.querySelectorAll('[data-edit]').forEach(button => button.addEventListener('click', () => openEditor(button.dataset.edit)));
    list.querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', () => {
      pendingDeleteId = button.dataset.delete;
      deleteDialog.showModal();
    }));
  }

  function openEditor(id = null) {
    editingId = id;
    selectedImages = [];
    const product = id ? localProducts.find(item => item.id === id) : null;
    $('#editorTitle').textContent = product ? 'Editar produto' : 'Adicionar produto';
    $('#productName').value = product?.name || '';
    $('#productPrice').value = product ? Number(product.price).toFixed(2) : '';
    $('#productDescription').value = product?.description || '';
    imageInput.value = '';
    imageInput.required = !product;
    $('#productError').textContent = '';
    renderPhotoPreview(product?.images || []);
    editorDialog.showModal();
  }

  function renderPhotoPreview(existing = []) {
    const images = selectedImages.length ? selectedImages : existing;
    photoPreview.innerHTML = images.map(image => `<img src="${image}" alt="">`).join('');
  }

  async function compressImage(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    return canvas.toDataURL('image/jpeg', 0.84);
  }

  function newId() {
    return globalThis.crypto?.randomUUID?.() || `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  async function submitProduct(event) {
    event.preventDefault();
    const name = $('#productName').value.trim();
    const price = Number($('#productPrice').value);
    const existing = editingId ? localProducts.find(item => item.id === editingId) : null;
    if (!name || !(price > 0)) return;
    if (!existing && !selectedImages.length) {
      imageInput.focus();
      return;
    }
    const product = {
      id: existing?.id || newId(),
      name,
      price,
      description: $('#productDescription').value.trim(),
      images: selectedImages.length ? selectedImages : (existing?.images || []),
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    try {
      await saveProduct(product);
      localProducts = await readProducts();
      combineCatalogs();
      renderGrid();
      renderAdminList();
      editorDialog.close();
    } catch (_) {
      announce(COPY.saveError);
    }
  }

  async function saveWhatsapp(event) {
    event.preventDefault();
    settings = { ...settings, whatsapp: $('#whatsappNumber').value.trim() };
    try {
      await saveSettings(settings);
      renderWhatsapp();
    } catch (_) {
      announce(COPY.saveError);
    }
  }

  async function removeProduct() {
    if (!pendingDeleteId) return;
    try {
      await deleteProduct(pendingDeleteId);
      pendingDeleteId = null;
      localProducts = await readProducts();
      combineCatalogs();
      renderGrid();
      renderAdminList();
      deleteDialog.close();
      announce(COPY.deleted);
    } catch (_) {
      announce(COPY.saveError);
    }
  }

  function downloadJson(data, filename) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  }

  function blobAsDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('Image read failed'));
      reader.readAsDataURL(blob);
    });
  }

  async function exportBackup() {
    try {
      const savedProducts = await Promise.all(products.map(async product => ({
        ...product,
        images: await Promise.all((product.images || []).map(async image => {
          if (image.startsWith('data:image/')) return image;
          const response = await fetch(new URL(image, document.baseURI));
          if (!response.ok) throw new Error('Image backup failed');
          return blobAsDataUrl(await response.blob());
        }))
      })));
      const data = {
        app: 'casa-magica',
        version: 1,
        exportedAt: new Date().toISOString(),
        settings,
        products: savedProducts
      };
      const date = new Date().toISOString().slice(0, 10);
      downloadJson(data, `casa-magica-backup-${date}.json`);
    } catch (_) {
      announce(COPY.backupError);
    }
  }

  function isValidProduct(product) {
    return product && typeof product.id === 'string' && typeof product.name === 'string' && Number(product.price) > 0 && Array.isArray(product.images) && product.images.every(image => typeof image === 'string' && image.startsWith('data:image/'));
  }

  async function restoreBackup(file) {
    try {
      const data = JSON.parse(await file.text());
      if (data?.app !== 'casa-magica' || data?.version !== 1 || !Array.isArray(data.products) || !data.products.every(isValidProduct)) throw new Error('Invalid backup');
      const restoredSettings = data.settings && typeof data.settings.whatsapp === 'string' ? data.settings : { whatsapp: '' };
      await replaceBackup({ products: data.products, settings: restoredSettings });
      localProducts = await readProducts();
      combineCatalogs();
      settings = await readSettings();
      $('#whatsappNumber').value = settings.whatsapp || '';
      renderGrid();
      renderWhatsapp();
      renderAdminList();
    } catch (_) {
      announce(COPY.restoreError);
    }
  }

  function openAdminGate() {
    $('#adminPin').value = '';
    $('#pinError').textContent = '';
    passwordDialog.showModal();
    setTimeout(() => $('#adminPin').focus(), 50);
  }

  async function unlockAdmin(event) {
    event.preventDefault();
    if ($('#adminPin').value !== ADMIN_PIN) {
      $('#pinError').textContent = 'Senha incorreta.';
      return;
    }
    passwordDialog.close();
    $('#whatsappNumber').value = settings.whatsapp || '';
    renderAdminList();
    adminDialog.showModal();
  }

  $('#openAdmin').addEventListener('click', openAdminGate);
  $('#passwordForm').addEventListener('submit', unlockAdmin);
  productForm.addEventListener('submit', submitProduct);
  $('#settingsForm').addEventListener('submit', saveWhatsapp);
  $('#newProduct').addEventListener('click', () => openEditor());
  $('#confirmDelete').addEventListener('click', removeProduct);
  $('#exportBackup').addEventListener('click', exportBackup);
  $('#importBackup').addEventListener('click', () => $('#backupFile').click());
  $('#backupFile').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (file) await restoreBackup(file);
    event.target.value = '';
  });
  imageInput.addEventListener('change', async () => {
    const files = [...(imageInput.files || [])];
    if (!files.length) return;
    try {
      selectedImages = await Promise.all(files.map(compressImage));
      imageInput.required = false;
      renderPhotoPreview();
      $('#productError').textContent = '';
    } catch (_) {
      $('#productError').textContent = COPY.saveError;
    }
  });
  grid.addEventListener('click', event => {
    const tile = event.target.closest('[data-product]');
    if (tile) {
      const product = products.find(item => item.id === tile.dataset.product);
      if (product) showProduct(product);
    }
  });
  $('#whatsappLink').addEventListener('click', event => {
    if (!formatPhone(settings.whatsapp)) event.preventDefault();
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-close]');
    if (button) $(`#${button.dataset.close}`).close();
  });
  [productDialog, passwordDialog, adminDialog, editorDialog, deleteDialog].forEach(dialog => {
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });
  });

  (async () => {
    products = [...folderProducts];
    renderGrid();
    renderWhatsapp();
    try {
      db = await openDatabase();
      try { await navigator.storage?.persist?.(); } catch (_) { /* Browser-managed storage remains available. */ }
      localProducts = await readProducts();
      combineCatalogs();
      settings = await readSettings();
      renderGrid();
      renderWhatsapp();
    } catch (_) {
      if (!folderProducts.length) announce(COPY.loadError);
    }
  })();
})();
