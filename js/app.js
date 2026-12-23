/* CeroDesperdicio — lógica de la aplicación (prototipo funcional). */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     Constantes y utilidades
     ------------------------------------------------------------------ */

  const DATA = window.CDV_DATA;
  const STORAGE_KEY = 'cerodesperdicio.v1';
  const VERSION = 2;
  const COMMISSION_RATE = 0.1;
  const BUSINESS_VENUE_ID = 'v-negocio';
  const myVenueId = () => (state && state.business ? state.business.id : null);
  const VIEWS = ['explorar', 'reservas', 'panel'];

  const VENUES = new Map(DATA.venues.map((venue) => [venue.id, venue]));

  const CATEGORIES = {
    panaderia: { label: 'Panadería', icon: 'i-bread' },
    restaurante: { label: 'Restaurante', icon: 'i-fork' },
    cafeteria: { label: 'Cafetería', icon: 'i-cup' },
  };

  const money = new Intl.NumberFormat('es-BO', {
    style: 'currency',
    currency: 'BOB',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  const intFmt = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 0 });
  const decFmt = new Intl.NumberFormat('es-BO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const dateFmt = new Intl.DateTimeFormat('es-BO', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const moneyStr = (value) => money.format(value);
  const round2 = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
  const sum = (list, fn) => list.reduce((acc, item) => acc + fn(item), 0);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const normalize = (text) =>
    String(text)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const escapeHtml = (value) =>
    String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  const uid = () => `id-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
  const makeCode = () => `CD-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`;
  const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const venueOf = (offer) =>
    VENUES.get(offer.venueId) || {
      name: 'Negocio aliado',
      zone: 'Santa Cruz',
      address: 'Santa Cruz',
      distance: 0,
    };

  // Register (or remove) the user-created business in the venues map so its
  // offers render in the catalog under the business name.
  function registerBusinessVenue() {
    if (state && state.business) {
      VENUES.set(state.business.id, {
        id: state.business.id,
        name: state.business.name,
        category: state.business.category,
        zone: state.business.zone || 'Santa Cruz',
        address: state.business.address || state.business.zone || '',
        distance: 0,
      });
    } else {
      VENUES.delete(BUSINESS_VENUE_ID);
    }
  }

  const distanceLabel = (venue) => (venue.distance === 0 ? 'Tu negocio' : `${decFmt.format(venue.distance)} km`);
  const discountOf = (offer) =>
    offer.originalPrice > offer.price ? Math.round((1 - offer.price / offer.originalPrice) * 100) : 0;
  const unitLabel = (offer) => offer.unit || 'unidades';
  const isActive = (offer) => !offer.paused && offer.stock > 0;

  /* ------------------------------------------------------------------
     Elementos del DOM
     ------------------------------------------------------------------ */

  const els = {
    views: $$('.view'),
    tabs: $$('.tab'),
    cartButton: $('#cartButton'),
    cartCount: $('#cartCount'),
    resCount: $('#resCount'),
    cartSr: $('#cartSr'),
    drawer: $('#cartDrawer'),
    overlay: $('#overlay'),
    detailDialog: $('#offerDetail'),
    detailOverlay: $('#detailOverlay'),
    detailBody: $('#offerDetailBody'),
    closeCart: $('#closeCart'),
    clearCart: $('#clearCart'),
    cartBody: $('#cartBody'),
    cartFoot: $('#cartFoot'),
    cartTotals: $('#cartTotals'),
    cartSplit: $('#cartSplit'),
    confirmReservation: $('#confirmReservation'),
    offerGrid: $('#offerGrid'),
    offersEmpty: $('#offersEmpty'),
    resultsMeta: $('#resultsMeta'),
    searchInput: $('#searchInput'),
    sortSelect: $('#sortSelect'),
    chips: $$('#categoryChips .chip'),
    reservationsList: $('#reservationsList'),
    reservationsEmpty: $('#reservationsEmpty'),
    offerForm: $('#offerForm'),
    businessSetup: $('#businessSetup'),
    businessForm: $('#businessForm'),
    panelContent: $('#panelContent'),
    panelBusinessName: $('#panelBusinessName'),
    panelBusinessNote: $('#panelBusinessNote'),
    panelStatus: $('#panelStatus'),
    resetDemo: $('#resetDemo'),
    manageList: $('#manageList'),
    manageEmpty: $('#manageEmpty'),
    manageMeta: $('#manageMeta'),
    heroTyped: $('#heroTyped'),
    heroOffers: $('#heroOffers'),
    heroSaving: $('#heroSaving'),
    heroVenues: $('#heroVenues'),
    discountHint: $('#discountHint'),
    toasts: $('#toasts'),
    clearFilters: $('#clearFilters'),
  };

  /* ------------------------------------------------------------------
     Estado
     ------------------------------------------------------------------ */

  let state;
  let storageOk = true;
  let activeView = 'explorar';
  let drawerOpen = false;
  let drawerTimer = null;
  let lastFocused = null;
  let detailOpen = false;
  let detailTimer = null;
  let detailLastFocused = null;
  let detailQty = 1;
  let detailMax = 1;
  let revealObserver = null;

  const filters = { query: '', category: 'all', sort: 'relevance' };

  /* ------------------------------------------------------------------
     Semilla y persistencia
     ------------------------------------------------------------------ */

  function snapshotItem(offer, qty) {
    const venue = venueOf(offer);
    return {
      offerId: offer.id,
      title: offer.title,
      venueId: offer.venueId,
      venueName: venue.name,
      category: offer.category,
      pickupFrom: offer.pickupFrom,
      pickupTo: offer.pickupTo,
      qty,
      price: offer.price,
      originalPrice: offer.originalPrice,
    };
  }

  function computeTotals(items) {
    const total = round2(sum(items, (item) => item.price * item.qty));
    const originalTotal = round2(sum(items, (item) => item.originalPrice * item.qty));
    const savings = round2(originalTotal - total);
    const commission = round2(total * COMMISSION_RATE);
    const payout = round2(total - commission);
    return { total, originalTotal, savings, commission, payout };
  }

  function buildSeedReservation(baseState, daysAgo, entries) {
    const items = entries.map(([offerId, qty]) =>
      snapshotItem(baseState.offers.find((offer) => offer.id === offerId), qty)
    );
    const created = new Date();
    created.setDate(created.getDate() - daysAgo);
    created.setHours(daysAgo === 0 ? 12 : 18, 30, 0, 0);
    return {
      id: uid(),
      code: makeCode(),
      owner: 'others',
      status: 'reserved',
      createdAt: created.toISOString(),
      items,
      ...computeTotals(items),
    };
  }

  function createSeedState() {
    const fresh = {
      version: VERSION,
      business: null,
      offers: DATA.offers.map((offer) => ({ ...offer, paused: false })),
      cart: [],
      reservations: [],
    };

    [
      { daysAgo: 3, entries: [['o3', 2], ['o1', 1]] },
      { daysAgo: 2, entries: [['o5', 1], ['o4', 2]] },
      { daysAgo: 1, entries: [['o1', 3], ['o10', 2], ['o6', 1]] },
      { daysAgo: 0, entries: [['o8', 2], ['o9', 1]] },
    ].forEach(({ daysAgo, entries }) => {
      fresh.reservations.push(buildSeedReservation(fresh, daysAgo, entries));
    });

    return fresh;
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createSeedState();
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        ![1, VERSION].includes(parsed.version) ||
        !Array.isArray(parsed.offers) ||
        !Array.isArray(parsed.cart) ||
        !Array.isArray(parsed.reservations)
      ) {
        return createSeedState();
      }
      // Migrate v1 state: no business existed yet, so the user creates one first.
      parsed.business = parsed.business || null;
      parsed.version = VERSION;
      return parsed;
    } catch (error) {
      storageOk = false;
      return createSeedState();
    }
  }

  function saveState() {
    if (!storageOk) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      storageOk = false;
    }
  }

  /* ------------------------------------------------------------------
     Carrito
     ------------------------------------------------------------------ */

  function reconcileCart() {
    state.cart = state.cart
      .map((line) => {
        const offer = state.offers.find((item) => item.id === line.offerId);
        if (!offer || offer.paused || offer.stock <= 0) return null;
        return { offerId: line.offerId, qty: clamp(line.qty, 0, offer.stock) };
      })
      .filter((line) => line && line.qty > 0);
  }

  function cartEntries() {
    return state.cart
      .map((line) => ({
        line,
        offer: state.offers.find((offer) => offer.id === line.offerId),
      }))
      .filter((entry) => entry.offer);
  }

  function addToCart(offerId, qty = 1) {
    const offer = state.offers.find((item) => item.id === offerId);
    if (!offer || !isActive(offer)) {
      toast('Esa oferta ya no está disponible', 'error');
      renderOffers();
      return false;
    }

    const line = state.cart.find((item) => item.offerId === offerId);
    const inCart = line ? line.qty : 0;
    const available = offer.stock - inCart;

    if (available <= 0) {
      toast(`Ya agregaste todas las unidades disponibles de «${offer.title}»`, 'info');
      return false;
    }

    const addCount = Math.min(qty, available);
    if (line) line.qty += addCount;
    else state.cart.push({ offerId, qty: addCount });

    saveState();
    renderCart();
    if (addCount < qty) {
      toast(`Solo se agregaron ${addCount} ${unitLabel(offer)} disponibles`, 'info');
    } else {
      toast('Agregado al carrito', 'success');
    }

    els.cartButton.classList.remove('pulse');
    void els.cartButton.offsetWidth;
    els.cartButton.classList.add('pulse');
    return true;
  }

  function changeQty(offerId, delta) {
    const line = state.cart.find((item) => item.offerId === offerId);
    const offer = state.offers.find((item) => item.id === offerId);
    if (!line || !offer) return;

    const next = line.qty + delta;
    if (next <= 0) {
      removeLine(offerId);
      return;
    }
    if (next > offer.stock) {
      toast(`Solo quedan ${offer.stock} ${unitLabel(offer)} disponibles`, 'error');
      return;
    }

    line.qty = next;
    saveState();
    renderCart();
  }

  function removeLine(offerId) {
    state.cart = state.cart.filter((line) => line.offerId !== offerId);
    saveState();
    renderCart();
  }

  function clearCart() {
    if (!state.cart.length) return;
    state.cart = [];
    saveState();
    renderCart();
    toast('Carrito vaciado', 'info');
  }

  function confirmReservation() {
    const entries = cartEntries();
    if (!entries.length) return;

    const problem = entries.find(({ offer, line }) => offer.paused || offer.stock < line.qty);
    if (problem) {
      toast(`«${problem.offer.title}» ya no tiene stock suficiente`, 'error');
      reconcileCart();
      renderCart();
      return;
    }

    const items = entries.map(({ offer, line }) => snapshotItem(offer, line.qty));
    const totals = computeTotals(items);
    const reservation = {
      id: uid(),
      code: makeCode(),
      owner: 'client',
      status: 'reserved',
      createdAt: new Date().toISOString(),
      items,
      ...totals,
    };

    entries.forEach(({ offer, line }) => {
      offer.stock = clamp(offer.stock - line.qty, 0, 99);
    });

    state.reservations.unshift(reservation);
    state.cart = [];
    saveState();
    renderAll();
    closeCart();
    toast(`Pedido ${reservation.code} confirmado. Muestra el código al retirar.`, 'success');
    navigate('reservas');
  }

  /* ------------------------------------------------------------------
     Render: hero y catálogo
     ------------------------------------------------------------------ */

  /* Types the hero headline letter by letter, like a typewriter, then
     holds the full phrase for 10 seconds before erasing and looping.
     The full phrase already lives in the markup: with JS disabled or
     reduced-motion enabled it is simply shown as-is, never animated. */
  function typeHeroTitle() {
    const el = els.heroTyped;
    if (!el) return;
    const text = el.textContent.trim();
    if (!text) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const TYPE_MS = 85;    // per letter while writing
    const HOLD_MS = 10000; // full phrase stays on screen
    const ERASE_MS = 28;   // per letter while deleting
    const PAUSE_MS = 500;  // beat before the next round

    el.textContent = '';
    let index = 0;

    const typeTick = () => {
      index += 1;
      el.textContent = text.slice(0, index);
      if (index < text.length) {
        window.setTimeout(typeTick, TYPE_MS);
      } else {
        window.setTimeout(eraseTick, HOLD_MS);
      }
    };

    const eraseTick = () => {
      index -= 1;
      el.textContent = text.slice(0, index);
      if (index > 0) {
        window.setTimeout(eraseTick, ERASE_MS);
      } else {
        window.setTimeout(typeTick, PAUSE_MS);
      }
    };

    window.setTimeout(typeTick, 350);
  }

  /* Animates a stat number counting between values (ease-out cubic).
     Starts from whatever is currently displayed (0 on first load, so the
     numbers count up from zero), is skipped entirely for reduced-motion,
     and is a no-op when the target value is unchanged. A per-element
     token cancels stale loops if renderHero runs again mid-animation. */
  function countUp(el, target, { suffix = '', delay = 0 } = {}) {
    if (!el) return;
    const format = (value) => `${intFmt.format(value)}${suffix}`;
    const token = (el._countToken || 0) + 1;
    el._countToken = token;

    const finish = () => {
      if (el._countToken === token) el.textContent = format(target);
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }

    const parsed = Number.parseInt((el.textContent || '').replace(/\D/g, ''), 10);
    const startValue = Number.isFinite(parsed) ? parsed : 0;
    if (startValue === target) {
      finish();
      return;
    }

    const DURATION = 1000;
    const begin = () => {
      if (el._countToken !== token) return;
      const t0 = performance.now();
      const step = (now) => {
        if (el._countToken !== token) return;
        const progress = Math.min((now - t0) / DURATION, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = format(Math.round(startValue + (target - startValue) * eased));
        if (progress < 1) {
          el._countRaf = requestAnimationFrame(step);
        } else {
          finish();
        }
      };
      el._countRaf = requestAnimationFrame(step);
    };

    if (delay > 0) {
      window.setTimeout(begin, delay);
    } else {
      begin();
    }
  }

  function renderHero() {
    const active = state.offers.filter(isActive);
    const average = active.length ? Math.round(sum(active, discountOf) / active.length) : 0;

    /* Slight stagger so the three numbers count up in cascade. */
    countUp(els.heroOffers, active.length);
    countUp(els.heroSaving, average, { suffix: ' %', delay: 180 });
    countUp(els.heroVenues, new Set(active.map((offer) => offer.venueId)).size, { delay: 360 });
  }

  function visibleOffers() {
    let list = state.offers.filter(isActive);
    const query = normalize(filters.query);

    if (query) {
      list = list.filter((offer) => {
        const venue = venueOf(offer);
        const haystack = normalize(
          [offer.title, offer.description, offer.allergens, venue.name, venue.zone, (CATEGORIES[offer.category] || {}).label].join(' ')
        );
        return haystack.includes(query);
      });
    }

    if (filters.category !== 'all') {
      list = list.filter((offer) => offer.category === filters.category);
    }

    switch (filters.sort) {
      case 'discount':
        list.sort((a, b) => discountOf(b) - discountOf(a));
        break;
      case 'price-asc':
        list.sort((a, b) => a.price - b.price);
        break;
      case 'distance':
        list.sort((a, b) => venueOf(a).distance - venueOf(b).distance);
        break;
      default:
        break;
    }

    return list;
  }

  /* The offer "image" is a designed CSS media area (no external assets, so
     the site keeps working offline): per-category gradient banner, a large
     frosted-circle category icon, the category chip and — overlaid, much
     bigger than before — the discount badge. Reused by the detail view. */
  function offerMedia(offer, { large = false, showHint = false } = {}) {
    const categoryKey = CATEGORIES[offer.category] ? offer.category : 'panaderia';
    const category = CATEGORIES[categoryKey];
    const discount = discountOf(offer);

    return `
      <div class="offer-media media-${categoryKey}" aria-hidden="true">
        <span class="offer-media-icon">${icon(category.icon)}</span>
        <span class="cat-chip">${icon(category.icon)}${category.label}</span>
        ${discount > 0 ? `<span class="discount-badge${large ? ' discount-badge--lg' : ''}">−${discount}%</span>` : ''}
        ${showHint ? '<span class="offer-media-hint">Ver detalle</span>' : ''}
      </div>
    `;
  }

  function offerCard(offer, index = 0) {
    const venue = venueOf(offer);
    const discount = discountOf(offer);

    /* Card stays lean by design: media, title, location, price and the
       Agregar button. Description, pickup window, stock and allergens
       live only in the detail dialog (offerDetailHtml) on click. */
    return `
      <article class="offer-card reveal" style="--reveal-delay:${(index % 4) * 80}ms" data-offer-id="${offer.id}" tabindex="0" aria-haspopup="dialog" aria-label="Ver detalle de ${escapeHtml(offer.title)}">
        ${offerMedia(offer, { showHint: true })}
        <h3 class="offer-title">${escapeHtml(offer.title)}</h3>
        <p class="offer-venue">
          ${icon('i-pin')}
          <span>${escapeHtml(venue.name)}</span>
          <span class="dot">·</span>${escapeHtml(venue.zone)}
          <span class="dot">·</span>${distanceLabel(venue)}
        </p>
        <div class="offer-foot">
          <div class="price-block">
            <span class="price">${moneyStr(offer.price)}</span>
            ${discount > 0 ? `<span class="price-old">${moneyStr(offer.originalPrice)}</span>` : ''}
          </div>
          <button class="btn btn-primary btn-sm" data-add="${offer.id}">${icon('i-plus')} Agregar</button>
        </div>
      </article>
    `;
  }

  // Maximum units of an offer that can still be added: stock minus what is
  // already in the cart, never below zero.
  function detailAvailable(offer) {
    if (!offer) return 0;
    const line = state.cart.find((item) => item.offerId === offer.id);
    const inCart = line ? line.qty : 0;
    return Math.max(0, offer.stock - inCart);
  }

  // Repaint the detail quantity stepper, savings and add-button total after
  // detailQty changes. No-op when the dialog is not showing those controls.
  function paintDetailQty() {
    const out = $('[data-detail-qty-out]', els.detailDialog);
    const dec = $('[data-detail-dec]', els.detailDialog);
    const inc = $('[data-detail-inc]', els.detailDialog);
    const savings = $('[data-detail-savings]', els.detailDialog);
    const addBtn = $('[data-add-detail]', els.detailDialog);
    if (!out || !addBtn) return;
    out.textContent = detailQty;
    dec.disabled = detailQty <= 1;
    inc.disabled = detailQty >= detailMax;
    if (savings) savings.textContent = moneyStr(Number(addBtn.dataset.unitSavings || 0) * detailQty);
    if (!addBtn.classList.contains('is-added')) {
      addBtn.textContent = `+ Agregar · ${moneyStr(Number(addBtn.dataset.unitPrice) * detailQty)}`;
    }
  }

  /* Full detail shown when a card is activated: a per-category gradient
     cover with a floating category icon and rotated discount badge, then a
     cream sheet overlapping it holding the category pill, serif title,
     description, store card, pickup/stock data cards, allergen chips and a
     dashed-top purchase zone with a quantity stepper and the add button. */
  function offerDetailHtml(offer) {
    const venue = venueOf(offer);
    const categoryKey = CATEGORIES[offer.category] ? offer.category : 'panaderia';
    const category = CATEGORIES[categoryKey];
    const discount = discountOf(offer);
    const low = offer.stock <= 2;
    const own = Boolean(myVenueId()) && venue.id === offer.venueId && offer.venueId === myVenueId();
    const initial = (venue.name || 'N').trim().charAt(0).toUpperCase() || 'N';
    const chips = (offer.allergens || 'Sin alérgenos declarados')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => `<span class="detail-chip">${escapeHtml(item)}</span>`)
      .join('');
    const canAdd = detailAvailable(offer);
    const storeLine = `${escapeHtml(venue.address || venue.zone)}${venue.address && venue.zone && venue.address !== venue.zone ? ` · ${escapeHtml(venue.zone)}` : ''}`;

    return `
      <div class="detail-cover-wrap">
        <div class="offer-media detail-cover media-${categoryKey}" aria-hidden="true">
          <span class="offer-media-icon detail-cover-icon">${icon(category.icon)}</span>
          ${discount > 0 ? `<span class="discount-badge">−${discount}%</span>` : ''}
        </div>
        <button class="detail-close-btn" id="closeDetail" data-close-detail aria-label="Cerrar detalle">${icon('i-close')}</button>
      </div>
      <div class="detail-sheet">
        <span class="detail-category">${escapeHtml(category.label)}</span>
        <h2 class="detail-title" id="detailTitle">${escapeHtml(offer.title)}</h2>
        <p class="detail-desc">${escapeHtml(offer.description)}</p>
        <div class="detail-store">
          <span class="detail-store-logo" aria-hidden="true">${escapeHtml(initial)}</span>
          <div>
            <strong>${escapeHtml(venue.name)}${own ? ' <em class="detail-own">Tu negocio</em>' : ''}</strong>
            <span>${storeLine}</span>
          </div>
        </div>
        <div class="detail-data">
          <div class="detail-dato"><small>Retiro</small><b>${escapeHtml(offer.pickupFrom)}–${escapeHtml(offer.pickupTo)}</b></div>
          <div class="detail-dato ${low ? 'is-low' : ''}"><small>Disponibles</small><b>${low ? 'Últimas' : 'Quedan'} ${offer.stock} ${escapeHtml(unitLabel(offer))}</b></div>
        </div>
        <p class="detail-allergens">Alérgenos:${chips}</p>
        <div class="detail-buy">
          <div class="detail-buy-row">
            <div>
              <div class="detail-price">${moneyStr(offer.price)}${discount > 0 ? ` <s>${moneyStr(offer.originalPrice)}</s>` : ''}</div>
              ${discount > 0 ? `<p class="detail-saving">Ahorras <span data-detail-savings>${moneyStr((offer.originalPrice - offer.price) * detailQty)}</span></p>` : ''}
            </div>
            <div class="detail-qty" role="group" aria-label="Cantidad">
              <button type="button" data-detail-dec aria-label="Quitar uno" ${canAdd <= 1 ? 'disabled' : ''}>−</button>
              <output data-detail-qty-out aria-live="polite">1</output>
              <button type="button" data-detail-inc aria-label="Agregar uno" ${canAdd <= 1 ? 'disabled' : ''}>+</button>
            </div>
          </div>
          <button type="button" class="detail-add-btn" data-add-detail="${offer.id}" data-unit-price="${offer.price}" data-unit-savings="${Math.max(0, offer.originalPrice - offer.price)}" ${canAdd <= 0 ? 'disabled' : ''}>${canAdd <= 0 ? 'Ya está en tu carrito' : `+ Agregar · ${moneyStr(offer.price)}`}</button>
        </div>
      </div>
    `;
  }

  function openOfferDetail(offerId, trigger) {
    const offer = state.offers.find((item) => item.id === offerId);
    if (!offer || !isActive(offer)) return;

    detailLastFocused = trigger && typeof trigger.focus === 'function' ? trigger : document.activeElement;
    detailQty = 1;
    detailMax = detailAvailable(offer);
    els.detailBody.innerHTML = offerDetailHtml(offer);
    els.detailDialog.hidden = false;
    els.detailOverlay.hidden = false;
    document.body.classList.add('no-scroll');
    detailOpen = true;

    window.requestAnimationFrame(() => {
      els.detailDialog.classList.add('is-open');
      els.detailOverlay.classList.add('is-open');
    });

    const closeButton = $('#closeDetail', els.detailDialog);
    if (closeButton) closeButton.focus();
  }

  function closeOfferDetail() {
    if (!detailOpen) return;
    detailOpen = false;
    els.detailDialog.classList.remove('is-open');
    els.detailOverlay.classList.remove('is-open');
    if (!drawerOpen) document.body.classList.remove('no-scroll');

    window.clearTimeout(detailTimer);
    detailTimer = window.setTimeout(() => {
      els.detailDialog.hidden = true;
      els.detailOverlay.hidden = true;
    }, 230);

    if (detailLastFocused && typeof detailLastFocused.focus === 'function' && detailLastFocused.isConnected) {
      detailLastFocused.focus();
    }
  }

  function trapDetailFocus(event) {
    if (!detailOpen || event.key !== 'Tab') return;
    const focusables = $$('button, [href], input, select, textarea', els.detailDialog).filter(
      (element) => !element.disabled && element.offsetParent !== null
    );
    if (!focusables.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function resultsLabel(list) {
    if (!list.length) return 'Sin resultados con esos filtros.';
    const base = `${list.length} ${list.length === 1 ? 'oferta disponible' : 'ofertas disponibles'}`;
    return filters.query ? `${base} para «${filters.query}»` : `${base} en Santa Cruz`;
  }

  function renderOffers() {
    const list = visibleOffers();
    els.offerGrid.innerHTML = list.map((offer, index) => offerCard(offer, index)).join('');
    observeReveals(els.offerGrid);
    els.offersEmpty.hidden = list.length > 0;
    els.resultsMeta.textContent = resultsLabel(list);
  }

  /* ------------------------------------------------------------------
     Render: carrito
     ------------------------------------------------------------------ */

  function cartItemHtml({ offer, line }) {
    const venue = venueOf(offer);
    return `
      <li class="cart-item">
        <div class="cart-item-top">
          <div>
            <p class="cart-item-title">${escapeHtml(offer.title)}</p>
            <p class="cart-item-sub">${escapeHtml(venue.name)} · retiro ${escapeHtml(offer.pickupFrom)}–${escapeHtml(offer.pickupTo)}</p>
          </div>
          <button class="icon-btn" data-remove="${offer.id}" aria-label="Quitar ${escapeHtml(offer.title)} del carrito">
            ${icon('i-trash')}
          </button>
        </div>
        <div class="cart-item-bottom">
          <div class="qty-control">
            <button data-dec="${offer.id}" aria-label="Quitar una unidad de ${escapeHtml(offer.title)}">${icon('i-minus')}</button>
            <span>${line.qty}</span>
            <button data-inc="${offer.id}" aria-label="Agregar una unidad de ${escapeHtml(offer.title)}">${icon('i-plus')}</button>
          </div>
          <span class="cart-line-price">${moneyStr(round2(offer.price * line.qty))}</span>
        </div>
      </li>
    `;
  }

  function renderCart() {
    const entries = cartEntries();
    const count = sum(entries, (entry) => entry.line.qty);

    els.cartCount.textContent = intFmt.format(count);
    els.cartCount.hidden = count === 0;
    els.cartSr.textContent = count ? `${count} artículos en tu carrito` : 'Tu carrito está vacío';
    els.clearCart.hidden = count === 0;

    if (!entries.length) {
      els.cartBody.innerHTML = `
        <div class="cart-empty">
          ${icon('i-cart')}
          <p><strong>Tu carrito está vacío</strong></p>
          <p class="muted">Agrega ofertas del día y retíralas en cada local.</p>
        </div>
      `;
      els.cartFoot.hidden = true;
      return;
    }

    els.cartBody.innerHTML = `<ul class="cart-list">${entries.map(cartItemHtml).join('')}</ul>`;

    const items = entries.map(({ offer, line }) => snapshotItem(offer, line.qty));
    const totals = computeTotals(items);

    els.cartFoot.hidden = false;
    els.cartTotals.innerHTML = `
      <div><dt>Precio habitual</dt><dd>${moneyStr(totals.originalTotal)}</dd></div>
      <div class="totals-strong"><dt>Total a pagar</dt><dd>${moneyStr(totals.total)}</dd></div>
      <div class="totals-save"><dt>Ahorras</dt><dd>${moneyStr(totals.savings)} (${Math.round((totals.savings / (totals.originalTotal || 1)) * 100)} %)</dd></div>
    `;
    els.cartSplit.textContent = `El negocio recibe ${moneyStr(totals.payout)} · Comisión CeroDesperdicio ${moneyStr(totals.commission)}`;
  }

  /* ------------------------------------------------------------------
     Render: reservas
     ------------------------------------------------------------------ */

  function reservationCard(reservation) {
    const cancelled = reservation.status === 'cancelled';

    return `
      <article class="reservation-card ${cancelled ? 'is-cancelled' : ''}">
        <header class="res-head">
          <div>
            <p class="eyebrow">Código de retiro</p>
            <p class="res-code">${escapeHtml(reservation.code)}</p>
          </div>
          <span class="status-pill ${cancelled ? 'is-paused' : 'is-active'}">${cancelled ? 'Cancelada' : 'Confirmada'}</span>
        </header>

        <ul class="res-items">
          ${reservation.items
            .map(
              (item) => `
            <li>
              <div class="res-item-main">
                <span class="res-item-title">${item.qty} × ${escapeHtml(item.title)}</span>
                <span class="res-item-sub">${escapeHtml(item.venueName)} · retiro ${escapeHtml(item.pickupFrom)}–${escapeHtml(item.pickupTo)}</span>
              </div>
              <span class="res-item-price">${moneyStr(round2(item.price * item.qty))}</span>
            </li>`
            )
            .join('')}
        </ul>

        <div class="res-meta">
          <p>${icon('i-clock')} Pedido el ${dateFmt.format(new Date(reservation.createdAt))}</p>
          <p>${icon('i-check')} Pagas al retirar. Muestra el código en el local.</p>
        </div>

        <footer class="res-foot">
          <div class="res-total">
            <span>Total a pagar al retirar</span>
            <strong>${moneyStr(reservation.total)}</strong>
          </div>
          ${cancelled ? '' : `<button class="btn btn-outline btn-sm" data-cancel="${reservation.id}">Cancelar pedido</button>`}
        </footer>
      </article>
    `;
  }

  function renderReservations() {
    const mine = state.reservations.filter((reservation) => reservation.owner === 'client');
    const activeCount = mine.filter((reservation) => reservation.status === 'reserved').length;

    els.resCount.textContent = intFmt.format(activeCount);
    els.resCount.hidden = activeCount === 0;
    els.reservationsEmpty.hidden = mine.length > 0;
    els.reservationsList.innerHTML = mine.map(reservationCard).join('');
  }

  /* ------------------------------------------------------------------
     Render: panel del negocio
     ------------------------------------------------------------------ */

  function manageRow(offer) {
    const status = offer.paused
      ? ['is-paused', 'Pausada']
      : offer.stock === 0
        ? ['is-soldout', 'Agotada']
        : ['is-active', 'Activa'];

    return `
      <li class="manage-row">
        <div class="manage-main">
          <p class="manage-title">${escapeHtml(offer.title)}</p>
          <p class="manage-sub">${moneyStr(offer.price)} <s>${moneyStr(offer.originalPrice)}</s> · retiro ${escapeHtml(offer.pickupFrom)}–${escapeHtml(offer.pickupTo)}</p>
        </div>
        <div class="qty-control qty-mini">
          <button data-stock-dec="${offer.id}" aria-label="Reducir stock de ${escapeHtml(offer.title)}">${icon('i-minus')}</button>
          <span>${offer.stock}</span>
          <button data-stock-inc="${offer.id}" aria-label="Aumentar stock de ${escapeHtml(offer.title)}">${icon('i-plus')}</button>
        </div>
        <div class="manage-foot">
          <span class="status-pill ${status[0]}">${status[1]}</span>
          <div class="manage-actions">
            <button class="btn btn-outline btn-sm" data-toggle="${offer.id}">
              ${offer.paused ? `${icon('i-play')} Reanudar` : `${icon('i-pause')} Pausar`}
            </button>
            <button class="btn btn-danger-ghost btn-sm" data-delete="${offer.id}">Eliminar</button>
          </div>
        </div>
      </li>
    `;
  }

  function renderPanel() {
    const hasBusiness = Boolean(state.business);
    els.businessSetup.hidden = hasBusiness;
    els.panelContent.hidden = !hasBusiness;
    els.panelStatus.hidden = !hasBusiness;
    els.panelBusinessName.textContent = hasBusiness ? state.business.name : 'Creá tu negocio';
    els.panelBusinessNote.textContent = hasBusiness
      ? 'Publica tus excedentes del día y sigue la recuperación en tiempo real.'
      : 'Todavía no creaste tu negocio. Completá el formulario para empezar — acá no hay datos precargados.';
    if (!hasBusiness) {
      paintBusinessPreview();
      return;
    }

    const myOffers = state.offers.filter((offer) => offer.venueId === myVenueId());
    const active = myOffers.filter(isActive);
    const unitsAvailable = sum(myOffers.filter((offer) => !offer.paused), (offer) => offer.stock);

    const soldItems = state.reservations
      .filter((reservation) => reservation.status !== 'cancelled')
      .flatMap((reservation) => reservation.items)
      .filter((item) => item.venueId === myVenueId());

    const unitsSold = sum(soldItems, (item) => item.qty);
    const gross = round2(sum(soldItems, (item) => item.price * item.qty));
    const net = round2(gross * (1 - COMMISSION_RATE));

    $('#mActive').textContent = intFmt.format(active.length);
    $('#mUnits').textContent = intFmt.format(unitsAvailable);
    $('#mSold').textContent = intFmt.format(unitsSold);
    $('#mRevenue').textContent = moneyStr(net);

    els.manageMeta.textContent = myOffers.length
      ? `${myOffers.length} ${myOffers.length === 1 ? 'publicación' : 'publicaciones'} · ajusta el stock con los botones`
      : '';
    els.manageEmpty.hidden = myOffers.length > 0;
    els.manageList.innerHTML = myOffers.map(manageRow).join('');
  }

  /* ------------------------------------------------------------------
     Formulario de publicación
     ------------------------------------------------------------------ */

  const FIELD_BY_KEY = {
    title: 'f-title',
    category: 'f-category',
    qty: 'f-qty',
    originalPrice: 'f-original',
    price: 'f-price',
    from: 'f-from',
    to: 'f-to',
    description: 'f-description',
    allergens: 'f-allergens',
  };

  function readForm() {
    return {
      title: $('#f-title').value.trim(),
      category: $('#f-category').value,
      qty: $('#f-qty').value,
      unit: $('#f-unit').value,
      originalPrice: $('#f-original').value,
      price: $('#f-price').value,
      description: $('#f-description').value.trim(),
      from: $('#f-from').value,
      to: $('#f-to').value,
      allergens: $('#f-allergens').value.trim(),
    };
  }

  function validateOffer(values) {
    const errors = {};

    if (values.title.length < 3) errors.title = 'Escribe un nombre de al menos 3 caracteres.';
    if (values.title.length > 60) errors.title = 'Máximo 60 caracteres.';
    if (!CATEGORIES[values.category]) errors.category = 'Elige una categoría válida.';

    const qty = Number(values.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
      errors.qty = 'La cantidad debe ser un entero entre 1 y 99.';
    }

    const original = Number(values.originalPrice);
    if (!Number.isFinite(original) || original <= 0) {
      errors.originalPrice = 'Ingresa un precio habitual mayor a 0.';
    }

    const price = Number(values.price);
    if (!Number.isFinite(price) || price <= 0) {
      errors.price = 'Ingresa un precio con descuento mayor a 0.';
    } else if (Number.isFinite(original) && price >= original) {
      errors.price = 'El precio con descuento debe ser menor al habitual.';
    }

    if (!values.from) errors.from = 'Indica la hora de inicio del retiro.';
    if (!values.to) errors.to = 'Indica la hora de cierre del retiro.';
    if (values.from && values.to && values.from >= values.to) {
      errors.to = 'La hora de cierre debe ser posterior al inicio.';
    }

    if (values.description.length > 120) errors.description = 'Máximo 120 caracteres.';
    if (values.allergens.length > 80) errors.allergens = 'Máximo 80 caracteres.';

    return errors;
  }

  function showErrors(errors) {
    Object.entries(FIELD_BY_KEY).forEach(([key, id]) => {
      const input = document.getElementById(id);
      const holder = document.querySelector(`[data-error="${key}"]`);
      const message = errors[key] || '';

      if (holder) holder.textContent = message;
      if (input) {
        input.setAttribute('aria-invalid', message ? 'true' : 'false');
        const field = input.closest('.field');
        if (field) field.classList.toggle('has-error', Boolean(message));
      }
    });
  }

  function updateDiscountHint() {
    const original = Number($('#f-original').value);
    const price = Number($('#f-price').value);

    if (Number.isFinite(original) && Number.isFinite(price) && original > 0 && price > 0 && price < original) {
      const percent = Math.round((1 - price / original) * 100);
      els.discountHint.textContent = `Descuento del ${percent} % · el cliente ahorra ${moneyStr(round2(original - price))} por unidad.`;
      els.discountHint.classList.add('is-good');
    } else {
      els.discountHint.textContent = 'El descuento se calcula automáticamente.';
      els.discountHint.classList.remove('is-good');
    }
  }

  /* ------------------------------------------------------------------
     Business creation (first-run setup; no preset business data)
     ------------------------------------------------------------------ */

  const BIZ_FIELD_BY_KEY = {
    bizName: 'f-biz-name',
    bizCategory: 'f-biz-category',
    bizZone: 'f-biz-zone',
    bizAddress: 'f-biz-address',
  };

  // Repaint the live business preview from the current form values.
  function paintBusinessPreview() {
    const nameInput = $('#f-biz-name');
    if (!nameInput) return;
    const nombre = nameInput.value.trim();
    const lugar = [$('#f-biz-address').value.trim(), $('#f-biz-zone').value.trim()].filter(Boolean).join(', ');
    const vNombre = $('#vNombre');
    const vInicial = $('#vInicial');
    const vRubro = $('#vRubro');
    const vLugar = $('#vLugar');
    const aviso = $('#bizAviso');
    if (vNombre) vNombre.textContent = nombre || 'Nombre de tu negocio';
    if (vInicial) vInicial.textContent = nombre ? nombre.charAt(0).toUpperCase() : '';
    if (vRubro) vRubro.textContent = (CATEGORIES[$('#f-biz-category').value] || {}).label || 'Panadería';
    if (vLugar) vLugar.textContent = lugar || 'Tu zona';
    if (aviso) aviso.textContent = '';
  }

  // Mirror of showErrors() for the business setup form ([data-biz-error] holders).
  function showBizErrors(errors) {
    Object.entries(BIZ_FIELD_BY_KEY).forEach(([key, id]) => {
      const input = document.getElementById(id);
      const holder = document.querySelector(`[data-biz-error="${key}"]`);
      const message = errors[key] || '';

      if (holder) holder.textContent = message;
      if (input) {
        input.setAttribute('aria-invalid', message ? 'true' : 'false');
        const field = input.closest('.field');
        if (field) field.classList.toggle('has-error', Boolean(message));
      }
    });

    const aviso = $('#bizAviso');
    if (aviso) {
      const firstMessage = Object.keys(BIZ_FIELD_BY_KEY).map((bizKey) => errors[bizKey]).find(Boolean) || '';
      aviso.textContent = firstMessage;
    }
  }

  function handleCreateBusiness(event) {
    event.preventDefault();

    const name = $('#f-biz-name').value.trim();
    const category = $('#f-biz-category').value;
    const zone = $('#f-biz-zone').value.trim();
    const address = $('#f-biz-address').value.trim();

    const errors = {};
    if (name.length < 2) errors.bizName = 'Escribe el nombre de tu negocio (mínimo 2 caracteres).';
    else if (name.length > 60) errors.bizName = 'Máximo 60 caracteres.';
    if (!CATEGORIES[category]) errors.bizCategory = 'Elige un rubro válido.';
    if (!zone) errors.bizZone = 'Indica la zona de tu negocio.';
    else if (zone.length > 40) errors.bizZone = 'Máximo 40 caracteres.';
    if (address.length > 80) errors.bizAddress = 'Máximo 80 caracteres.';

    showBizErrors(errors);

    const firstKey = Object.keys(BIZ_FIELD_BY_KEY).find((key) => errors[key]);
    if (firstKey) {
      const input = document.getElementById(BIZ_FIELD_BY_KEY[firstKey]);
      if (input) input.focus();
      toast('Revisa los campos marcados', 'error');
      return;
    }

    state.business = { id: BUSINESS_VENUE_ID, name, category, zone, address };
    registerBusinessVenue();
    saveState();
    renderAll();
    toast(`Negocio «${name}» creado. Ya podés publicar tu primera oferta.`, 'success');
  }

  function handlePublish(event) {
    event.preventDefault();
    if (!myVenueId()) {
      toast('Primero creá tu negocio', 'error');
      return;
    }

    const values = readForm();
    const errors = validateOffer(values);
    showErrors(errors);

    const firstKey = Object.keys(FIELD_BY_KEY).find((key) => errors[key]);
    if (firstKey) {
      const input = document.getElementById(FIELD_BY_KEY[firstKey]);
      if (input) input.focus();
      toast('Revisa los campos marcados', 'error');
      return;
    }

    const offer = {
      id: uid(),
      venueId: myVenueId(),
      category: values.category,
      title: values.title,
      description: values.description || 'Excedente del día publicado por el negocio.',
      originalPrice: Number(values.originalPrice),
      price: Number(values.price),
      stock: Number(values.qty),
      unit: values.unit,
      pickupFrom: values.from,
      pickupTo: values.to,
      allergens: values.allergens || 'Sin alérgenos declarados',
      paused: false,
    };

    state.offers.unshift(offer);
    saveState();
    els.offerForm.reset();
    showErrors({});
    updateDiscountHint();
    renderAll();
    toast(`Publicaste «${offer.title}»`, 'success');
  }

  /* ------------------------------------------------------------------
     Acciones del panel
     ------------------------------------------------------------------ */

  function adjustStock(offerId, delta) {
    const offer = state.offers.find((item) => item.id === offerId);
    if (!offer) return;
    offer.stock = clamp(offer.stock + delta, 0, 99);
    saveState();
    reconcileCart();
    renderAll();
  }

  function toggleOffer(offerId) {
    const offer = state.offers.find((item) => item.id === offerId);
    if (!offer) return;
    offer.paused = !offer.paused;
    saveState();
    reconcileCart();
    renderAll();
    toast(offer.paused ? 'Publicación pausada' : 'Publicación reanudada', 'info');
  }

  function handleManageClick(event) {
    const stockInc = event.target.closest('[data-stock-inc]');
    const stockDec = event.target.closest('[data-stock-dec]');
    const toggle = event.target.closest('[data-toggle]');
    const remove = event.target.closest('[data-delete]');

    if (stockInc) {
      adjustStock(stockInc.dataset.stockInc, 1);
      return;
    }
    if (stockDec) {
      adjustStock(stockDec.dataset.stockDec, -1);
      return;
    }
    if (toggle) {
      toggleOffer(toggle.dataset.toggle);
      return;
    }
    if (remove) {
      const offer = state.offers.find((item) => item.id === remove.dataset.delete);
      if (!offer) return;

      if (remove.dataset.armed === '1') {
        state.offers = state.offers.filter((item) => item.id !== offer.id);
        state.cart = state.cart.filter((line) => line.offerId !== offer.id);
        saveState();
        renderAll();
        toast('Publicación eliminada', 'success');
        return;
      }

      remove.dataset.armed = '1';
      remove.textContent = '¿Confirmar?';
      remove.classList.add('is-armed');
      window.setTimeout(() => {
        if (remove.isConnected) {
          delete remove.dataset.armed;
          remove.textContent = 'Eliminar';
          remove.classList.remove('is-armed');
        }
      }, 3500);
    }
  }

  function handleCancelReservation(button) {
    const reservation = state.reservations.find((item) => item.id === button.dataset.cancel);
    if (!reservation || reservation.status === 'cancelled') return;

    if (button.dataset.armed === '1') {
      reservation.status = 'cancelled';
      reservation.items.forEach((item) => {
        const offer = state.offers.find((candidate) => candidate.id === item.offerId);
        if (offer) offer.stock = clamp(offer.stock + item.qty, 0, 99);
      });
      saveState();
      renderAll();
      toast('Pedido cancelado. Las unidades vuelven al catálogo.', 'info');
      return;
    }

    button.dataset.armed = '1';
    button.textContent = '¿Confirmar cancelación?';
    button.classList.add('is-armed');
    window.setTimeout(() => {
      if (button.isConnected && button.dataset.armed) {
        delete button.dataset.armed;
        button.textContent = 'Cancelar pedido';
        button.classList.remove('is-armed');
      }
    }, 3500);
  }

  /* ------------------------------------------------------------------
     Filtros
     ------------------------------------------------------------------ */

  function setCategory(category, activeChip) {
    filters.category = category;
    els.chips.forEach((chip) => {
      const isOn = activeChip ? chip === activeChip : chip.dataset.category === category;
      chip.classList.toggle('is-active', isOn);
      chip.setAttribute('aria-pressed', String(isOn));
    });
  }

  function clearFilters() {
    filters.query = '';
    filters.category = 'all';
    filters.sort = 'relevance';
    els.searchInput.value = '';
    els.sortSelect.value = 'relevance';
    setCategory('all');
    renderOffers();
  }

  /* ------------------------------------------------------------------
     Navegación y drawer
     ------------------------------------------------------------------ */

  function navigate(view, options = {}) {
    if (!VIEWS.includes(view)) view = 'explorar';
    activeView = view;

    els.views.forEach((section) => {
      section.hidden = section.dataset.view !== view;
    });

    els.tabs.forEach((tab) => {
      const isOn = tab.dataset.goto === view;
      tab.classList.toggle('is-active', isOn);
      if (isOn) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });

    if (drawerOpen) closeCart();
    if (detailOpen) closeOfferDetail();
    if (view === 'reservas') renderReservations();
    if (!options.keepScroll) {
      window.scrollTo({ top: 0, behavior: prefersReduced() ? 'auto' : 'smooth' });
    }
  }

  function openCart() {
    renderCart();
    lastFocused = document.activeElement;
    els.drawer.hidden = false;
    els.overlay.hidden = false;

    window.requestAnimationFrame(() => {
      els.drawer.classList.add('is-open');
      els.overlay.classList.add('is-open');
    });

    document.body.classList.add('no-scroll');
    drawerOpen = true;
    els.closeCart.focus();
  }

  function closeCart() {
    if (!drawerOpen) return;
    drawerOpen = false;
    els.drawer.classList.remove('is-open');
    els.overlay.classList.remove('is-open');
    document.body.classList.remove('no-scroll');

    window.clearTimeout(drawerTimer);
    drawerTimer = window.setTimeout(() => {
      els.drawer.hidden = true;
      els.overlay.hidden = true;
    }, 280);

    if (lastFocused && typeof lastFocused.focus === 'function' && lastFocused.isConnected) {
      lastFocused.focus();
    }
  }

  function trapFocus(event) {
    if (!drawerOpen || event.key !== 'Tab') return;
    const focusables = $$('button, [href], input, select, textarea', els.drawer).filter(
      (element) => !element.disabled && element.offsetParent !== null
    );
    if (!focusables.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function toast(message, type = 'info') {
    const duplicate = Array.from(els.toasts.children).find((child) => child.dataset.message === message);
    if (duplicate) duplicate.remove();

    const node = document.createElement('div');
    node.className = `toast toast-${type}`;
    node.setAttribute('role', 'status');
    node.dataset.message = message;
    node.textContent = message;
    els.toasts.appendChild(node);

    while (els.toasts.children.length > 3) {
      els.toasts.firstElementChild.remove();
    }

    window.requestAnimationFrame(() => node.classList.add('is-in'));
    window.setTimeout(() => {
      node.classList.remove('is-in');
      window.setTimeout(() => node.remove(), 350);
    }, 3200);
  }

  function handleReset() {
    if (els.resetDemo.dataset.armed === '1') {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch (error) {
        /* sin almacenamiento disponible */
      }
      state = createSeedState();
      registerBusinessVenue();
      if (els.businessForm) els.businessForm.reset();
      showBizErrors({});
      saveState();
      clearFilters();
      renderAll();
      navigate('explorar');
      toast('Datos de la demo restaurados', 'info');
      return;
    }

    els.resetDemo.dataset.armed = '1';
    els.resetDemo.textContent = '¿Confirmar reinicio?';
    window.setTimeout(() => {
      if (els.resetDemo.isConnected) {
        delete els.resetDemo.dataset.armed;
        els.resetDemo.textContent = 'Reiniciar datos de la demo';
      }
    }, 3500);
  }

  /* ------------------------------------------------------------------
     Scroll reveal (IntersectionObserver)
     ------------------------------------------------------------------ */

  /* Observe every not-yet-revealed .reveal element inside a scope
     (Document or Element both support querySelectorAll). */
  function observeReveals(scope) {
    if (!revealObserver) return;
    scope.querySelectorAll('.reveal:not(.is-visible)').forEach((element) => {
      revealObserver.observe(element);
    });
  }

  /* Enable reveal animations unless the user prefers reduced motion or the
     browser lacks IntersectionObserver; then elements simply stay visible. */
  function setupScrollReveal() {
    if (prefersReduced() || !('IntersectionObserver' in window)) return;

    document.documentElement.classList.add('is-reveal-enabled');
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          /* Clear the entrance delay once it has played, so later hover
             transitions on the element are not delayed by it. */
          if (entry.target.style.getPropertyValue('--reveal-delay')) {
            window.setTimeout(() => entry.target.style.removeProperty('--reveal-delay'), 900);
          }
          revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    observeReveals(document);
  }

  /* ------------------------------------------------------------------
     Render global
     ------------------------------------------------------------------ */

  function renderAll() {
    renderHero();
    renderOffers();
    renderReservations();
    renderPanel();
    renderCart();
  }

  /* ------------------------------------------------------------------
     Eventos
     ------------------------------------------------------------------ */

  function bindEvents() {
    document.addEventListener('click', (event) => {
      const goto = event.target.closest('[data-goto]');
      if (goto) {
        event.preventDefault();
        navigate(goto.dataset.goto);
        return;
      }

      const scroll = event.target.closest('[data-scroll]');
      if (scroll) {
        event.preventDefault();
        const target = document.getElementById(scroll.dataset.scroll);
        if (target) target.scrollIntoView({ behavior: prefersReduced() ? 'auto' : 'smooth', block: 'start' });
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && detailOpen) closeOfferDetail();
      else if (event.key === 'Escape' && drawerOpen) closeCart();
      trapDetailFocus(event);
      trapFocus(event);
    });

    els.searchInput.addEventListener('input', (event) => {
      filters.query = event.target.value;
      renderOffers();
    });

    els.sortSelect.addEventListener('change', (event) => {
      filters.sort = event.target.value;
      renderOffers();
    });

    $('#categoryChips').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-category]');
      if (!chip) return;
      setCategory(chip.dataset.category, chip);
      renderOffers();
    });

    els.cartButton.addEventListener('click', openCart);
    els.closeCart.addEventListener('click', closeCart);
    els.overlay.addEventListener('click', closeCart);
    els.confirmReservation.addEventListener('click', confirmReservation);
    els.clearCart.addEventListener('click', clearCart);

    els.offerGrid.addEventListener('click', (event) => {
      const button = event.target.closest('[data-add]');
      if (button) {
        addToCart(button.dataset.add);
        return;
      }
      const card = event.target.closest('[data-offer-id]');
      if (card) openOfferDetail(card.dataset.offerId, card);
    });

    /* Cards are keyboard-openable: Enter/Space on the focused card opens its
       detail (native button activation is left untouched). */
    els.offerGrid.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const card = event.target.closest('[data-offer-id]');
      if (!card || event.target !== card) return;
      event.preventDefault();
      openOfferDetail(card.dataset.offerId, card);
    });

    /* Detail dialog: close button / backdrop, quantity stepper, and its
       add button (data-add-detail) — adds detailQty units to the cart,
       briefly confirms in place, then closes. */
    els.detailDialog.addEventListener('click', (event) => {
      if (event.target.closest('[data-close-detail]')) {
        closeOfferDetail();
        return;
      }
      if (event.target.closest('[data-detail-dec]')) {
        detailQty = Math.max(1, detailQty - 1);
        paintDetailQty();
        return;
      }
      if (event.target.closest('[data-detail-inc]')) {
        detailQty = Math.min(detailMax, detailQty + 1);
        paintDetailQty();
        return;
      }
      const detailAdd = event.target.closest('[data-add-detail]');
      if (detailAdd) {
        if (detailAdd.classList.contains('is-added')) return;
        const added = addToCart(detailAdd.dataset.addDetail, detailQty);
        if (!added) {
          const offer = state.offers.find((item) => item.id === detailAdd.dataset.addDetail);
          detailMax = detailAvailable(offer);
          detailQty = clamp(detailQty, 1, Math.max(1, detailMax));
          paintDetailQty();
          return;
        }
        detailAdd.classList.add('is-added');
        detailAdd.disabled = true;
        detailAdd.textContent = '✓ Agregado al carrito';
        const dec = $('[data-detail-dec]', els.detailDialog);
        const inc = $('[data-detail-inc]', els.detailDialog);
        if (dec) dec.disabled = true;
        if (inc) inc.disabled = true;
        window.setTimeout(closeOfferDetail, 650);
      }
    });
    els.detailOverlay.addEventListener('click', closeOfferDetail);

    els.cartBody.addEventListener('click', (event) => {
      const inc = event.target.closest('[data-inc]');
      const dec = event.target.closest('[data-dec]');
      const remove = event.target.closest('[data-remove]');

      if (inc) changeQty(inc.dataset.inc, 1);
      else if (dec) changeQty(dec.dataset.dec, -1);
      else if (remove) removeLine(remove.dataset.remove);
    });

    if (els.businessForm) {
      els.businessForm.addEventListener('submit', handleCreateBusiness);
      els.businessForm.addEventListener('input', paintBusinessPreview);
      els.businessForm.addEventListener('change', paintBusinessPreview);
    }
    els.offerForm.addEventListener('submit', handlePublish);
    ['f-original', 'f-price'].forEach((id) => {
      document.getElementById(id).addEventListener('input', updateDiscountHint);
    });

    els.manageList.addEventListener('click', handleManageClick);

    els.reservationsList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-cancel]');
      if (button) handleCancelReservation(button);
    });

    els.clearFilters.addEventListener('click', clearFilters);
    if (els.resetDemo) els.resetDemo.addEventListener('click', handleReset);
  }

  /* ------------------------------------------------------------------
     Inicio
     ------------------------------------------------------------------ */

  function init() {
    state = loadState();
    registerBusinessVenue();
    reconcileCart();
    bindEvents();
    setupScrollReveal();
    typeHeroTitle();
    renderAll();
    navigate('explorar', { keepScroll: true });
    updateDiscountHint();
    saveState();
  }

  init();
})();
