(() => {
  'use strict';

  const catalog = Array.isArray(window.CASA_CATALOG) ? window.CASA_CATALOG : [];
  const store = window.CASA_STORE || { whatsapp: '' };
  const grid = document.querySelector('#catalogGrid');
  const dialog = document.querySelector('#productDialog');
  const productView = document.querySelector('#productView');
  let activeProduct = null;
  let activeImage = 0;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }

  function formatPrice(value) {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency', currency: 'BRL', minimumFractionDigits: 0, maximumFractionDigits: 2
    }).format(Number(value) || 0);
  }

  function renderCatalog() {
    document.querySelector('#productCount').textContent = String(catalog.length);
    grid.innerHTML = catalog.map(product => {
      const cover = product.cover || product.images?.[0] || '';
      const cropX = Math.min(100, Math.max(0, Number(product.cropX) || 50));
      const cropY = Math.min(100, Math.max(0, Number(product.cropY) || 50));
      const coverZoom = Math.min(300, Math.max(100, Number(product.coverZoom) || 100)) / 100;
      return `<button class="product-tile" type="button" data-product="${escapeHtml(product.id)}">
        <img src="${escapeHtml(cover)}" alt="${escapeHtml(product.name)}" style="object-position:${cropX}% ${cropY}%;--cover-zoom:${coverZoom}" loading="lazy">
        <span class="tile-price">${formatPrice(product.price)}</span>
        <span class="tile-shade">${escapeHtml(product.name)}</span>
      </button>`;
    }).join('');
  }

  function renderProduct() {
    if (!activeProduct) return;
    const images = activeProduct.images?.length ? activeProduct.images : [activeProduct.cover];
    const current = images[activeImage] || images[0];
    const description = activeProduct.description?.trim()
      ? `<p class="product-description">${escapeHtml(activeProduct.description)}</p>`
      : '';
    productView.innerHTML = `<div class="gallery-stage">
      <img src="${escapeHtml(current)}" alt="${escapeHtml(activeProduct.name)}">
      ${images.length > 1 ? `<button class="gallery-arrow prev" type="button" data-step="-1" aria-label="Anterior">‹</button><button class="gallery-arrow next" type="button" data-step="1" aria-label="Próxima">›</button><div class="gallery-dots">${images.map((_, index) => `<span class="${index === activeImage ? 'active' : ''}"></span>`).join('')}</div>` : ''}
    </div><div class="product-info"><div><h2>${escapeHtml(activeProduct.name)}</h2><p class="product-price">${formatPrice(activeProduct.price)}</p></div><button class="share-button" id="shareProduct" type="button">Compartilhar</button>${description}</div>`;
    document.querySelector('#shareProduct').addEventListener('click', () => shareProduct(activeProduct));
    productView.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => {
      activeImage = (activeImage + Number(button.dataset.step) + images.length) % images.length;
      renderProduct();
    }));
  }

  function openProduct(product) {
    activeProduct = product;
    activeImage = 0;
    renderProduct();
    dialog.showModal();
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch (_) {
        // Fall through to the selection-based copy path.
      }
    }
    const temporary = document.createElement('textarea');
    temporary.value = text;
    temporary.style.position = 'fixed';
    temporary.style.opacity = '0';
    document.body.appendChild(temporary);
    temporary.select();
    document.execCommand('copy');
    temporary.remove();
  }

  async function shareProduct(product) {
    const nativeShare = typeof navigator.share === 'function'
      ? navigator.share({ text: product.name }).catch(() => undefined)
      : Promise.resolve();
    try { await copyText(product.name); } catch (_) { /* The native share menu may still open. */ }
    await nativeShare;
  }

  function configureWhatsapp() {
    const link = document.querySelector('#whatsappLink');
    let phone = String(store.whatsapp || '').replace(/\D/g, '');
    if (phone && phone.length <= 11 && !phone.startsWith('55')) phone = `55${phone}`;
    if (!phone) {
      link.addEventListener('click', event => event.preventDefault());
      return;
    }
    link.href = `https://wa.me/${phone}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.removeAttribute('aria-disabled');
  }

  function configureHangingStars() {
    const svg = document.querySelector('.hanging-stars');
    if (!svg) return;
    const pendants = [...svg.querySelectorAll('.hanging-pendant')].map(element => {
      const pivot = Number(element.dataset.pivot);
      element.style.transformOrigin = `${pivot}px 0px`;
      return { element, pivot, angle: 0, velocity: 0 };
    });
    let previousX = null;
    let frame = 0;
    let lastTime = 0;
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    function animate(time) {
      const dt = Math.min((time - (lastTime || time)) / 1000, 0.04);
      lastTime = time;
      let moving = false;
      for (const pendant of pendants) {
        // Spring force and air resistance make each string swing independently.
        pendant.velocity += (-pendant.angle * 22 - pendant.velocity * 2.8) * dt;
        pendant.angle += pendant.velocity * dt;
        pendant.element.style.transform = `rotate(${pendant.angle}deg)`;
        if (Math.abs(pendant.angle) > 0.03 || Math.abs(pendant.velocity) > 0.03) moving = true;
        else {
          pendant.angle = 0;
          pendant.velocity = 0;
          pendant.element.style.transform = '';
        }
      }
      if (moving) frame = requestAnimationFrame(animate);
      else { frame = 0; lastTime = 0; }
    }

    svg.addEventListener('pointermove', event => {
      const bounds = svg.getBoundingClientRect();
      const scale = 190 / bounds.width;
      const x = (event.clientX - bounds.left) * scale;
      if (previousX !== null) {
        const movement = clamp((x - previousX) * 1.8, -45, 45);
        for (const pendant of pendants) {
          const distance = Math.abs(x - pendant.pivot);
          const influence = Math.max(0, 1 - distance / 90);
          pendant.velocity += movement * influence;
        }
      }
      previousX = x;
      if (!frame) frame = requestAnimationFrame(animate);
    });
    svg.addEventListener('pointerleave', () => { previousX = null; });
  }

  function configureGift() {
    const gift = document.querySelector('.gift');
    if (!gift) return;
    let timeout;
    gift.addEventListener('click', () => {
      if (gift.classList.contains('peek')) return;
      gift.classList.add('peek');
      clearTimeout(timeout);
      timeout = setTimeout(() => gift.classList.remove('peek'), 2400);
    });
  }

  grid.addEventListener('click', event => {
    const tile = event.target.closest('[data-product]');
    if (!tile) return;
    const product = catalog.find(item => item.id === tile.dataset.product);
    if (product) openProduct(product);
  });
  document.querySelector('#closeProduct').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });

  configureWhatsapp();
  configureHangingStars();
  configureGift();
  renderCatalog();
})();
