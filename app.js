/**
 * REVLINE VEHICLE — Main Application Controller
 * Handles Garage Booking Workflow, Automatic Repeat-Visit Pricing, Slot Selection,
 * Waiting Lounge Mini-Cafe, Separate QR/Cash Bills & PDF Export, Customer OTP / Owner Auth,
 * and the Full-Width Owner Dashboard.
 */
(function () {
  'use strict';

  const DataLayer = window.RevlineDataLayer;
  const PDFGen = window.RevlinePDF;

  const TIME_SLOTS = [
    '9:00 AM - 11:00 AM',
    '11:00 AM - 1:00 PM',
    '1:00 PM - 3:00 PM',
    '3:00 PM - 5:00 PM',
    '5:00 PM - 7:00 PM'
  ];

  const CAFE_MENU = [
    {
      id: 'tea',
      name: 'Classic Organic Tea',
      price: 40,
      tag: 'Organic Brew',
      desc: 'Single-estate organic Assam leaves steeped to a crisp, aromatic finish.'
    },
    {
      id: 'masala',
      name: 'Special Masala Chai',
      price: 60,
      tag: 'House Favorite',
      desc: 'Slow-simmered cardamom, fresh ginger, clove & crushed whole spices.'
    },
    {
      id: 'espresso',
      name: 'Italian Espresso',
      price: 100,
      tag: 'Double Shot',
      desc: 'Bold dark-roast extraction topped with rich, velvety golden crema.'
    },
    {
      id: 'cappuccino',
      name: 'Creamy Cappuccino',
      price: 120,
      tag: 'Artisan Roast',
      desc: 'Rich espresso balanced with silky steamed milk and dense micro-foam.'
    }
  ];

  const DEMO_OTP = '1234';
  const OWNER_CREDENTIALS = {
    username: 'owner',
    password: 'admin123'
  };
  const CAFE_CREDENTIALS = {
    username: 'cafe',
    password: 'cafe123'
  };

  // Application State (zero static pre-filled vehicle/slot/cafe values)
  const state = {
    vehicleType: null,
    serviceType: null,
    vehicleModel: '',
    vehicleReg: '',
    visitInfo: DataLayer.computeVisitPricing(0),
    selectedSlot: null,

    cafeQuantities: {
      tea: 0,
      masala: 0,
      espresso: 0,
      cappuccino: 0
    },

    servicePaymentMode: 'QR',
    cafePaymentMode: 'QR',

    serviceInvoiceId: generateInvoiceId('SVC'),
    serviceDateTime: formatDisplayDateTime(new Date()),
    serviceConfirmed: false,
    confirmedServiceSnapshot: null,

    cafeInvoiceId: generateInvoiceId('CAFE'),
    cafeDateTime: formatDisplayDateTime(new Date()),
    cafeConfirmed: false,
    confirmedCafeSnapshot: null,

    customerSession: DataLayer.getSavedCustomerSession(),
    ownerLoggedIn: false,
    cafeStaffLoggedIn: false,
    pendingAction: null, // 'service' | 'cafe' | null
    customerAuthMode: 'signup', // 'signup' | 'login'
    matchedRegisteredCustomer: null,
    otpSent: false,

    ownerRecords: [],
    ownerDataSource: 'localStorage',

    cafeOrders: [],
    cafeDashDataSource: 'localStorage',
    cafeDashStatusFilter: 'ALL',

    sessionCafeOrderIds: [],
    activeReadyOrderId: null,
    announcedReadyToastIds: new Set(),

    lastServiceQrPayload: '',
    lastCafeQrPayload: ''
  };

  let visitCheckSeq = 0;
  let mobileLookupSeq = 0;

  // =========================================================================
  // UTILITIES
  // =========================================================================
  function generateInvoiceId(prefix) {
    const now = new Date();
    const y = String(now.getFullYear()).slice(-2);
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `RV-${prefix}-${y}${m}${d}-${rand}`;
  }

  function formatDisplayDateTime(dateObj) {
    return new Date(dateObj).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  }

  function formatINR(amount) {
    return '₹' + Number(amount || 0).toLocaleString('en-IN');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const colors =
      type === 'error'
        ? 'bg-[#251616] border-[#ef4444]/60 text-white'
        : type === 'info'
          ? 'bg-[#1E1E1E] border-[#FF6D00]/60 text-white'
          : 'bg-[#17231B] border-[#22c55e]/60 text-white';

    const dotColor =
      type === 'error' ? 'bg-[#ef4444]' : type === 'info' ? 'bg-[#FF6D00]' : 'bg-[#22c55e]';

    const toast = document.createElement('div');
    toast.className = `toast-enter pointer-events-auto rounded-xl border px-4 py-3 shadow-2xl flex items-start gap-3 text-xs ${colors}`;
    toast.innerHTML = `
      <span class="w-2 h-2 rounded-full ${dotColor} mt-1 shrink-0"></span>
      <span class="leading-relaxed font-medium">${escapeHtml(message)}</span>
    `;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 4200);
  }

  function setInlineFeedback(elId, message, kind) {
    const el = document.getElementById(elId);
    if (!el) return;
    if (!message) {
      el.className = 'hidden rounded-lg px-4 py-3 text-xs font-medium';
      el.textContent = '';
      return;
    }
    const cls =
      kind === 'error'
        ? 'rounded-lg px-4 py-3 text-xs font-medium bg-[#ef4444]/10 border border-[#ef4444]/40 text-[#fca5a5]'
        : 'rounded-lg px-4 py-3 text-xs font-medium bg-[#22c55e]/10 border border-[#22c55e]/40 text-[#86efac]';
    el.className = cls;
    el.textContent = message;
  }

  // =========================================================================
  // INITIALIZATION & EVENT WIRING
  // =========================================================================
  function init() {
    clearInitialInputs();
    renderSlots();
    renderCafeMenu();
    bindNavigationEvents();
    bindBookingWorkflowEvents();
    bindCafeEvents();
    bindBillAndPaymentEvents();
    bindAuthEvents();
    bindOwnerDashboardEvents();
    bindCafeDashboardEvents();
    bindCustomerNotificationEvents();

    updateAuthHeaderUI();
    renderServiceBill();
    renderCafeBill();
    checkCustomerReadyOrders(false);
    initRealtimeSync();
  }

  function initRealtimeSync() {
    if (typeof DataLayer.subscribeRealtime !== 'function') return;
    DataLayer.subscribeRealtime({
      onGarageChange: () => {
        if (state.ownerLoggedIn) {
          loadOwnerDashboardData();
        }
        if (!state.ownerLoggedIn && !state.cafeStaffLoggedIn && state.vehicleReg && !state.serviceConfirmed) {
          triggerVisitHistoryCheck(state.vehicleReg);
        }
      },
      onCafeChange: () => {
        if (state.cafeStaffLoggedIn) {
          loadCafeDashboardData();
        }
        if (state.ownerLoggedIn) {
          loadOwnerDashboardData();
        }
        if (!state.ownerLoggedIn && !state.cafeStaffLoggedIn) {
          checkCustomerReadyOrders(true);
        }
      }
    });
  }

  function clearInitialInputs() {
    const idsToClear = [
      'vehicle-model',
      'vehicle-reg',
      'customer-name-input',
      'customer-mobile-input',
      'customer-otp-input',
      'owner-username-input',
      'owner-password-input',
      'cafe-username-input',
      'cafe-password-input',
      'owner-search-input',
      'cafe-dash-search'
    ];
    idsToClear.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
  }

  // =========================================================================
  // NAVIGATION (Zero auto-scroll bugs; smooth scroll to targeted section)
  // =========================================================================
  function bindNavigationEvents() {
    document.querySelectorAll('[data-scroll-target]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const targetId = btn.getAttribute('data-scroll-target');
        const targetEl = document.getElementById(targetId);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        closeMobileDrawer();
      });
    });

    document.querySelectorAll('[data-footer-info]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const info = btn.getAttribute('data-footer-info');
        if (info) {
          showToast(info, 'info');
        }
      });
    });

    const mobileToggle = document.getElementById('mobile-menu-toggle');
    const mobileDrawer = document.getElementById('mobile-nav-drawer');
    if (mobileToggle && mobileDrawer) {
      mobileToggle.addEventListener('click', (e) => {
        e.preventDefault();
        const isHidden = mobileDrawer.classList.contains('hidden');
        mobileDrawer.classList.toggle('hidden', !isHidden);
        mobileToggle.setAttribute('aria-expanded', String(isHidden));
      });
    }
  }

  function closeMobileDrawer() {
    const mobileToggle = document.getElementById('mobile-menu-toggle');
    const mobileDrawer = document.getElementById('mobile-nav-drawer');
    if (mobileDrawer && !mobileDrawer.classList.contains('hidden')) {
      mobileDrawer.classList.add('hidden');
    }
    if (mobileToggle) {
      mobileToggle.setAttribute('aria-expanded', 'false');
    }
  }

  // =========================================================================
  // GARAGE BOOKING WORKFLOW (Steps 1-4)
  // =========================================================================
  function bindBookingWorkflowEvents() {
    // Step 1: Vehicle Type
    document.querySelectorAll('[data-vehicle-type]').forEach((card) => {
      card.addEventListener('click', (e) => {
        e.preventDefault();
        const type = card.getAttribute('data-vehicle-type');
        state.vehicleType = type;
        resetServiceConfirmationIfNeeded();
        updateVehicleCardsUI();
        renderServiceBill();
      });
    });

    // Step 2: Service Type
    document.querySelectorAll('[data-service-type]').forEach((card) => {
      card.addEventListener('click', (e) => {
        e.preventDefault();
        const service = card.getAttribute('data-service-type');
        state.serviceType = service;
        resetServiceConfirmationIfNeeded();
        updateServiceCardsUI();
        renderServiceBill();
      });
    });

    // Step 3: Vehicle Make & Model
    const modelInput = document.getElementById('vehicle-model');
    if (modelInput) {
      modelInput.addEventListener('input', () => {
        state.vehicleModel = modelInput.value;
        resetServiceConfirmationIfNeeded();
        renderServiceBill();
      });
    }

    // Step 3: Registration Number (Auto-Uppercase, Trimmed + Live Visit Detection)
    const regInput = document.getElementById('vehicle-reg');
    if (regInput) {
      regInput.addEventListener('input', () => {
        const start = regInput.selectionStart;
        const end = regInput.selectionEnd;
        const upper = regInput.value.toUpperCase();
        if (regInput.value !== upper) {
          regInput.value = upper;
          if (typeof start === 'number' && typeof end === 'number') {
            regInput.setSelectionRange(start, end);
          }
        }
        state.vehicleReg = DataLayer.normalizeRegNumber(regInput.value);
        resetServiceConfirmationIfNeeded();
        triggerVisitHistoryCheck(state.vehicleReg);
      });

      regInput.addEventListener('blur', () => {
        const trimmedUpper = regInput.value.trim().toUpperCase();
        regInput.value = trimmedUpper;
        state.vehicleReg = DataLayer.normalizeRegNumber(trimmedUpper);
        triggerVisitHistoryCheck(state.vehicleReg);
      });
    }
  }

  function resetServiceConfirmationIfNeeded() {
    if (state.serviceConfirmed) {
      state.serviceConfirmed = false;
      state.confirmedServiceSnapshot = null;
      state.serviceInvoiceId = generateInvoiceId('SVC');
      state.serviceDateTime = formatDisplayDateTime(new Date());
      setInlineFeedback('svc-bill-feedback', '', '');
    }
  }

  function updateVehicleCardsUI() {
    const statusEl = document.getElementById('step1-status');
    if (statusEl) {
      statusEl.textContent = state.vehicleType ? `Selected: ${state.vehicleType}` : 'No vehicle selected';
      statusEl.className = state.vehicleType
        ? 'text-xs text-[#FF6D00] font-semibold'
        : 'text-xs text-[#B0B0B0] font-medium';
    }

    document.querySelectorAll('[data-vehicle-type]').forEach((card) => {
      const isSelected = card.getAttribute('data-vehicle-type') === state.vehicleType;
      card.classList.toggle('is-selected', isSelected);
      const badge = card.querySelector('.vehicle-check');
      if (badge) {
        badge.textContent = isSelected ? 'Selected' : 'Select';
        badge.className = isSelected
          ? 'vehicle-check text-xs font-heading uppercase tracking-wider px-3 py-1 rounded-full bg-[#FF6D00] text-[#121212] font-bold'
          : 'vehicle-check text-xs font-heading uppercase tracking-wider px-3 py-1 rounded-full border border-[#2C2C2C] text-[#B0B0B0]';
      }
    });
  }

  function updateServiceCardsUI() {
    const statusEl = document.getElementById('step2-status');
    if (statusEl) {
      statusEl.textContent = state.serviceType
        ? `Selected: ${state.serviceType} (2 Hours)`
        : 'No service selected';
      statusEl.className = state.serviceType
        ? 'text-xs text-[#FF6D00] font-semibold'
        : 'text-xs text-[#B0B0B0] font-medium';
    }

    document.querySelectorAll('[data-service-type]').forEach((card) => {
      const isSelected = card.getAttribute('data-service-type') === state.serviceType;
      card.classList.toggle('is-selected', isSelected);
    });
  }

  async function triggerVisitHistoryCheck(normalizedReg) {
    const seq = ++visitCheckSeq;
    const visitData = await DataLayer.checkVehicleVisits(normalizedReg);
    if (seq !== visitCheckSeq) return; // Discard stale async lookup

    if (visitData.error) {
      showToast(`Supabase Visit Check Error: ${visitData.error}`, 'error');
    }

    state.visitInfo = visitData;
    updateVisitDetectionBanner();
    renderServiceBill();
  }

  function updateVisitDetectionBanner() {
    const badge = document.getElementById('detected-visit-badge');
    const detail = document.getElementById('detected-visit-detail');
    const price = document.getElementById('detected-service-price');
    const banner = document.getElementById('visit-detection-banner');

    if (!state.vehicleReg) {
      if (badge) {
        badge.textContent = 'Awaiting Registration Number';
        badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#262626] text-[#B0B0B0]';
      }
      if (detail) {
        detail.textContent =
          'Enter your vehicle registration number above to automatically detect 1st, 2nd (50% OFF), or 3rd+ visit pricing.';
      }
      if (price) price.textContent = formatINR(1500);
      if (banner) banner.classList.remove('border-[#FF6D00]/60');
      return;
    }

    const v = state.visitInfo;
    if (v.visitNumber === 2) {
      if (badge) {
        badge.textContent = '2nd Visit — 50% OFF Applied!';
        badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FF6D00] text-[#121212]';
      }
      if (detail) {
        detail.textContent = `${state.vehicleReg} has 1 prior confirmed visit. Automatic 50% loyalty discount applied (₹750 instead of ₹1,500).`;
      }
      if (banner) banner.classList.add('border-[#FF6D00]/60');
    } else if (v.visitNumber >= 3) {
      if (badge) {
        badge.textContent = `${v.visitLabel} — Standard Charge`;
        badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#262626] text-white border border-[#3C3C3C]';
      }
      if (detail) {
        detail.textContent = `${state.vehicleReg} has ${v.priorVisits} prior confirmed visits. 3rd visit onwards uses standard 100% full charge (₹1,500).`;
      }
      if (banner) banner.classList.remove('border-[#FF6D00]/60');
    } else {
      if (badge) {
        badge.textContent = '1st Visit — Base Charge';
        badge.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#262626] text-white border border-[#3C3C3C]';
      }
      if (detail) {
        detail.textContent = `No prior service visits found for ${state.vehicleReg}. Base garage service charge applies (₹1,500). Next visit gets 50% OFF!`;
      }
      if (banner) banner.classList.remove('border-[#FF6D00]/60');
    }

    if (price) {
      price.textContent = formatINR(v.serviceFee);
    }
  }

  // Step 4: Slots (ALL AVAILABLE BY DEFAULT)
  function renderSlots() {
    const grid = document.getElementById('slots-grid');
    if (!grid) return;

    grid.innerHTML = TIME_SLOTS.map((slot) => {
      const isSelected = state.selectedSlot === slot;
      return `
        <button
          type="button"
          data-slot="${escapeHtml(slot)}"
          class="slot-card ${isSelected ? 'is-selected' : ''} rounded-xl p-5 text-left flex flex-col justify-between gap-4 cursor-pointer"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="slot-badge px-2.5 py-1 rounded-md text-[10px] font-heading font-bold uppercase tracking-wider border ${
              isSelected
                ? 'bg-[#121212] text-[#FF6D00] border-[#121212]'
                : 'bg-[#22c55e]/15 text-[#4ade80] border-[#22c55e]/30'
            }">
              ${isSelected ? 'SELECTED' : 'AVAILABLE'}
            </span>
            <span class="slot-subtext text-[11px] font-medium ${isSelected ? 'text-[#1E1E1E]' : 'text-[#B0B0B0]'}">
              2 Hrs
            </span>
          </div>
          <div>
            <span class="font-display text-lg font-bold tracking-wide block tabular-nums">
              ${escapeHtml(slot)}
            </span>
            <span class="slot-subtext text-[11px] mt-1 block ${isSelected ? 'text-[#1E1E1E] font-semibold' : 'text-[#8E8E8E]'}">
              ${isSelected ? 'Tap to deselect slot' : 'Click to reserve bay'}
            </span>
          </div>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const clickedSlot = btn.getAttribute('data-slot');
        state.selectedSlot = state.selectedSlot === clickedSlot ? null : clickedSlot;
        resetServiceConfirmationIfNeeded();
        renderSlots();
        updateSlotStatusUI();
        renderServiceBill();
      });
    });

    updateSlotStatusUI();
  }

  function updateSlotStatusUI() {
    const statusEl = document.getElementById('step4-status');
    if (!statusEl) return;
    if (state.selectedSlot) {
      statusEl.textContent = `Selected: ${state.selectedSlot}`;
      statusEl.className =
        'text-xs font-heading uppercase tracking-wider px-3 py-1.5 rounded-lg bg-[#FF6D00]/15 border border-[#FF6D00] text-[#FF6D00] font-bold';
    } else {
      statusEl.textContent = 'No slot selected';
      statusEl.className =
        'text-xs font-heading uppercase tracking-wider px-3 py-1.5 rounded-lg bg-[#1E1E1E] border border-[#2C2C2C] text-[#B0B0B0]';
    }
  }

  // =========================================================================
  // WAITING LOUNGE MINI-CAFE (Working +/- Quantity Controls)
  // =========================================================================
  function renderCafeMenu() {
    const grid = document.getElementById('cafe-menu-grid');
    if (!grid) return;

    grid.innerHTML = CAFE_MENU.map((item) => {
      const qty = state.cafeQuantities[item.id] || 0;
      const lineTotal = qty * item.price;

      return `
        <article class="industrial-card rounded-2xl p-5 flex flex-col justify-between gap-5 ${
          qty > 0 ? 'border-[#FF6D00]/70' : ''
        }">
          <div>
            <div class="flex items-center justify-between gap-2 mb-3">
              <span class="px-2.5 py-0.5 rounded-md bg-[#262626] text-[10px] font-heading font-bold uppercase tracking-wider text-[#FF6D00]">
                ${escapeHtml(item.tag)}
              </span>
              <span class="font-display text-xl font-bold text-white tabular-nums">${formatINR(item.price)}</span>
            </div>
            <h3 class="font-display text-xl font-bold uppercase tracking-wide text-white">${escapeHtml(item.name)}</h3>
            <p class="text-xs text-[#B0B0B0] mt-2 leading-relaxed">${escapeHtml(item.desc)}</p>
          </div>

          <div class="pt-4 border-t border-[#2C2C2C] space-y-3">
            <div class="flex items-center justify-between">
              <span class="text-xs text-[#B0B0B0] font-medium">Quantity</span>
              <div class="inline-flex items-center gap-2 bg-[#121212] border border-[#2C2C2C] rounded-lg p-1">
                <button
                  type="button"
                  data-cafe-action="dec"
                  data-cafe-id="${item.id}"
                  aria-label="Decrease ${escapeHtml(item.name)} quantity"
                  class="w-8 h-8 rounded-md bg-[#252525] hover:bg-[#333333] text-white font-bold text-base flex items-center justify-center transition-colors cursor-pointer"
                >
                  −
                </button>
                <span
                  id="cafe-qty-${item.id}"
                  class="w-8 text-center font-display text-base font-bold text-white tabular-nums"
                >
                  ${qty}
                </span>
                <button
                  type="button"
                  data-cafe-action="inc"
                  data-cafe-id="${item.id}"
                  aria-label="Increase ${escapeHtml(item.name)} quantity"
                  class="w-8 h-8 rounded-md bg-[#FF6D00] hover:bg-[#ff8524] text-[#121212] font-bold text-base flex items-center justify-center transition-colors cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div class="flex items-center justify-between text-xs">
              <span class="text-[#B0B0B0]">Line Total</span>
              <span id="cafe-line-${item.id}" class="font-bold tabular-nums ${
                qty > 0 ? 'text-[#FF6D00]' : 'text-[#B0B0B0]'
              }">
                ${formatINR(lineTotal)}
              </span>
            </div>
          </div>
        </article>
      `;
    }).join('');

    updateCafeSubtotalUI();
  }

  function bindCafeEvents() {
    const grid = document.getElementById('cafe-menu-grid');
    if (!grid) return;

    // Event delegation ensures +/- buttons are never blocked and never jump the page
    grid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cafe-action]');
      if (!btn) return;
      e.preventDefault();

      const action = btn.getAttribute('data-cafe-action');
      const id = btn.getAttribute('data-cafe-id');
      if (!id || !(id in state.cafeQuantities)) return;

      const current = state.cafeQuantities[id];
      const next = action === 'inc' ? current + 1 : Math.max(0, current - 1);
      if (next === current && action === 'dec') {
        return; // Already at minimum 0, keep button responsive without error
      }

      state.cafeQuantities[id] = next;

      if (state.cafeConfirmed) {
        state.cafeConfirmed = false;
        state.confirmedCafeSnapshot = null;
        state.cafeInvoiceId = generateInvoiceId('CAFE');
        state.cafeDateTime = formatDisplayDateTime(new Date());
        setInlineFeedback('cafe-bill-feedback', '', '');
      }

      renderCafeMenu();
      renderCafeBill();
    });
  }

  function getSelectedCafeItems() {
    return CAFE_MENU.map((item) => {
      const quantity = state.cafeQuantities[item.id] || 0;
      return {
        id: item.id,
        name: item.name,
        price: item.price,
        quantity,
        lineTotal: quantity * item.price
      };
    }).filter((item) => item.quantity > 0);
  }

  function getCafeSubtotal() {
    return getSelectedCafeItems().reduce((sum, item) => sum + item.lineTotal, 0);
  }

  function updateCafeSubtotalUI() {
    const subtotalEl = document.getElementById('cafe-live-subtotal');
    if (subtotalEl) {
      subtotalEl.textContent = formatINR(getCafeSubtotal());
    }
  }

  // =========================================================================
  // SEPARATE BILLS, QR / CASH PAYMENT & REAL PDF DOWNLOAD
  // =========================================================================
  function bindBillAndPaymentEvents() {
    // Payment Mode Toggles
    document.querySelectorAll('[data-payment-target]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const target = btn.getAttribute('data-payment-target');
        const mode = btn.getAttribute('data-payment-mode');

        if (target === 'service') {
          state.servicePaymentMode = mode;
          resetServiceConfirmationIfNeeded();
          renderServiceBill();
        } else if (target === 'cafe') {
          state.cafePaymentMode = mode;
          if (state.cafeConfirmed) {
            state.cafeConfirmed = false;
            state.confirmedCafeSnapshot = null;
            state.cafeInvoiceId = generateInvoiceId('CAFE');
            state.cafeDateTime = formatDisplayDateTime(new Date());
            setInlineFeedback('cafe-bill-feedback', '', '');
          }
          renderCafeBill();
        }
      });
    });

    // Confirm Service Booking
    const confirmServiceBtn = document.getElementById('confirm-service-btn');
    if (confirmServiceBtn) {
      confirmServiceBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleConfirmServiceClick();
      });
    }

    // Download Service Bill (PDF)
    const downloadServicePdfBtn = document.getElementById('download-service-pdf-btn');
    if (downloadServicePdfBtn) {
      downloadServicePdfBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleDownloadServicePDF();
      });
    }

    // Confirm Cafe Order
    const confirmCafeBtn = document.getElementById('confirm-cafe-btn');
    if (confirmCafeBtn) {
      confirmCafeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleConfirmCafeClick();
      });
    }

    // Download Cafe Bill (PDF)
    const downloadCafePdfBtn = document.getElementById('download-cafe-pdf-btn');
    if (downloadCafePdfBtn) {
      downloadCafePdfBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleDownloadCafePDF();
      });
    }
  }

  function buildCurrentServiceBillData() {
    if (state.serviceConfirmed && state.confirmedServiceSnapshot) {
      return state.confirmedServiceSnapshot;
    }

    const customerName = state.customerSession ? state.customerSession.name : 'Guest (Login to confirm)';
    const customerMobile = state.customerSession ? state.customerSession.mobile : '';

    return {
      invoiceId: state.serviceInvoiceId,
      dateTimeStr: state.serviceDateTime,
      customerName,
      customerMobile,
      vehicleType: state.vehicleType,
      vehicleModel: state.vehicleModel.trim(),
      vehicleReg: state.vehicleReg,
      serviceType: state.serviceType,
      slot: state.selectedSlot,
      visitNumber: state.visitInfo.visitNumber,
      visitLabel: state.visitInfo.visitLabel,
      discountPercent: state.visitInfo.discountPercent,
      ruleSummary: state.visitInfo.ruleSummary,
      serviceFee: state.visitInfo.serviceFee,
      paymentMode: state.servicePaymentMode
    };
  }

  function renderServiceBill() {
    const bill = buildCurrentServiceBillData();

    setText('svc-bill-invoice-id', bill.invoiceId);
    setText('svc-bill-datetime', bill.dateTimeStr);
    setText(
      'svc-bill-customer',
      bill.customerMobile ? `${bill.customerName} (${bill.customerMobile})` : bill.customerName
    );
    setText('svc-bill-vehicle-type', bill.vehicleType || '—');
    setText('svc-bill-vehicle-model', bill.vehicleModel || '—');
    setText('svc-bill-vehicle-reg', bill.vehicleReg || '—');
    setText('svc-bill-service-type', bill.serviceType ? `${bill.serviceType} (2 Hours)` : '—');
    setText('svc-bill-slot', bill.slot || '—');
    setText(
      'svc-bill-visit-tier',
      bill.discountPercent === 50
        ? `${bill.visitLabel} (50% OFF) — ${formatINR(bill.serviceFee)}`
        : `${bill.visitLabel} — ${formatINR(bill.serviceFee)}`
    );
    setText('svc-bill-total', formatINR(bill.serviceFee));

    const pill = document.getElementById('svc-bill-status-pill');
    if (pill) {
      if (state.serviceConfirmed) {
        pill.textContent = 'Confirmed';
        pill.className = 'px-3 py-1 rounded-full text-xs font-bold bg-[#22c55e]/20 text-[#4ade80] border border-[#22c55e]/40';
      } else {
        pill.textContent = 'Draft';
        pill.className = 'px-3 py-1 rounded-full text-xs font-semibold bg-[#262626] text-[#B0B0B0]';
      }
    }

    // Update payment buttons
    document.querySelectorAll('.svc-payment-btn').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.getAttribute('data-payment-mode') === bill.paymentMode);
    });

    const qrPanel = document.getElementById('svc-qr-panel');
    const cashPanel = document.getElementById('svc-cash-panel');

    if (bill.paymentMode === 'QR') {
      qrPanel.classList.remove('hidden');
      cashPanel.classList.add('hidden');
      setText('svc-qr-amount', formatINR(bill.serviceFee));

      const upiUri = `upi://pay?pa=revlinevehicle@upi&pn=REVLINE%20VEHICLE&am=${bill.serviceFee}&cu=INR&tn=${encodeURIComponent(
        bill.invoiceId
      )}`;
      setText('svc-qr-upi-note', `UPI ID: revlinevehicle@upi • Ref: ${bill.invoiceId}`);

      if (state.lastServiceQrPayload !== upiUri) {
        renderQRCode('svc-qr-code', upiUri);
        state.lastServiceQrPayload = upiUri;
      }
    } else {
      qrPanel.classList.add('hidden');
      cashPanel.classList.remove('hidden');
      setText('svc-cash-amount', formatINR(bill.serviceFee));
    }
  }

  function buildCurrentCafeBillData() {
    if (state.cafeConfirmed && state.confirmedCafeSnapshot) {
      return state.confirmedCafeSnapshot;
    }

    const items = getSelectedCafeItems();
    const cafeFee = items.reduce((sum, item) => sum + item.lineTotal, 0);
    const customerName = state.customerSession ? state.customerSession.name : 'Guest (Login to confirm)';
    const customerMobile = state.customerSession ? state.customerSession.mobile : '';

    return {
      invoiceId: state.cafeInvoiceId,
      dateTimeStr: state.cafeDateTime,
      customerName,
      customerMobile,
      items,
      cafeFee,
      paymentMode: state.cafePaymentMode
    };
  }

  function renderCafeBill() {
    const bill = buildCurrentCafeBillData();

    setText('cafe-bill-invoice-id', bill.invoiceId);
    setText('cafe-bill-datetime', bill.dateTimeStr);
    setText(
      'cafe-bill-customer',
      bill.customerMobile ? `${bill.customerName} (${bill.customerMobile})` : bill.customerName
    );
    setText('cafe-bill-total', formatINR(bill.cafeFee));

    const pill = document.getElementById('cafe-bill-status-pill');
    if (pill) {
      if (state.cafeConfirmed) {
        pill.textContent = 'Confirmed';
        pill.className = 'px-3 py-1 rounded-full text-xs font-bold bg-[#22c55e]/20 text-[#4ade80] border border-[#22c55e]/40';
      } else {
        pill.textContent = 'Draft';
        pill.className = 'px-3 py-1 rounded-full text-xs font-semibold bg-[#262626] text-[#B0B0B0]';
      }
    }

    // Render ONLY items where quantity > 0
    const listEl = document.getElementById('cafe-bill-items-list');
    if (listEl) {
      if (bill.items.length === 0) {
        listEl.innerHTML = `
          <div class="px-4 py-6 text-center text-xs text-[#8E8E8E]">
            No beverages added yet. Use the + / - buttons in the Mini-Cafe Lounge above.
          </div>
        `;
      } else {
        listEl.innerHTML = bill.items
          .map(
            (item) => `
            <div class="px-4 py-3 grid grid-cols-12 items-center text-xs">
              <span class="col-span-6 font-semibold text-white pr-2">${escapeHtml(item.name)}</span>
              <span class="col-span-2 text-right text-[#B0B0B0] tabular-nums">${item.quantity}</span>
              <span class="col-span-2 text-right text-[#B0B0B0] tabular-nums">${formatINR(item.price)}</span>
              <span class="col-span-2 text-right font-bold text-[#FF6D00] tabular-nums">${formatINR(item.lineTotal)}</span>
            </div>
          `
          )
          .join('');
      }
    }

    // Payment mode buttons
    document.querySelectorAll('.cafe-payment-btn').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.getAttribute('data-payment-mode') === bill.paymentMode);
    });

    const qrPanel = document.getElementById('cafe-qr-panel');
    const cashPanel = document.getElementById('cafe-cash-panel');
    const qrBox = document.getElementById('cafe-qr-code');
    const qrEmpty = document.getElementById('cafe-qr-empty');
    const qrCaption = document.getElementById('cafe-qr-caption');

    if (bill.paymentMode === 'QR') {
      qrPanel.classList.remove('hidden');
      cashPanel.classList.add('hidden');

      if (bill.cafeFee <= 0) {
        qrBox.classList.add('hidden');
        qrCaption.classList.add('hidden');
        qrEmpty.classList.remove('hidden');
      } else {
        qrBox.classList.remove('hidden');
        qrCaption.classList.remove('hidden');
        qrEmpty.classList.add('hidden');
        setText('cafe-qr-amount', formatINR(bill.cafeFee));

        const upiUri = `upi://pay?pa=revlinecafe@upi&pn=REVLINE%20MINI-CAFE&am=${bill.cafeFee}&cu=INR&tn=${encodeURIComponent(
          bill.invoiceId
        )}`;
        setText('cafe-qr-upi-note', `UPI ID: revlinecafe@upi • Ref: ${bill.invoiceId}`);

        if (state.lastCafeQrPayload !== upiUri) {
          renderQRCode('cafe-qr-code', upiUri);
          state.lastCafeQrPayload = upiUri;
        }
      }
    } else {
      qrPanel.classList.add('hidden');
      cashPanel.classList.remove('hidden');
      setText('cafe-cash-amount', formatINR(bill.cafeFee));
    }
  }

  function renderQRCode(containerId, payload) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';

    if (typeof window.QRCode === 'function') {
      new window.QRCode(container, {
        text: payload,
        width: 148,
        height: 148,
        colorDark: '#121212',
        colorLight: '#ffffff',
        correctLevel: window.QRCode.CorrectLevel.M
      });
    } else {
      container.innerHTML = `<div class="w-[148px] h-[148px] flex items-center justify-center text-[11px] text-[#121212] font-semibold text-center p-2">QR Generator Offline</div>`;
    }
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  function validateServiceBookingInputs() {
    if (!state.vehicleType) return 'Please select a Vehicle Type (Car or Bike) in Step 1.';
    if (!state.serviceType) return 'Please select a Service Type in Step 2.';
    if (!state.vehicleModel.trim()) return 'Please enter your Vehicle Make & Model in Step 3.';
    if (!state.vehicleReg || state.vehicleReg.length < 4) {
      return 'Please enter a valid Vehicle Registration Number in Step 3.';
    }
    if (!state.selectedSlot) return 'Please select a 2-hour Time Slot in Step 4.';
    return null;
  }

  async function handleConfirmServiceClick() {
    if (state.serviceConfirmed) {
      showToast('This Garage Service Booking is already confirmed.', 'info');
      return;
    }

    const validationError = validateServiceBookingInputs();
    if (validationError) {
      setInlineFeedback('svc-bill-feedback', validationError, 'error');
      showToast(validationError, 'error');
      return;
    }

    setInlineFeedback('svc-bill-feedback', '', '');

    if (!state.customerSession) {
      state.pendingAction = 'service';
      openLoginView(
        'customer',
        'Complete Customer OTP Login to confirm your Garage Service Booking automatically.'
      );
      return;
    }

    await confirmServiceBooking();
  }

  async function confirmServiceBooking() {
    const now = new Date();
    const visitPricing = await DataLayer.checkVehicleVisits(state.vehicleReg);
    if (visitPricing.error) {
      const errMsg = `Supabase Error checking vehicle visits: ${visitPricing.error}`;
      setInlineFeedback('svc-bill-feedback', errMsg, 'error');
      showToast(errMsg, 'error');
      return;
    }

    state.visitInfo = visitPricing;

    const snapshot = {
      invoiceId: state.serviceInvoiceId,
      dateTimeStr: formatDisplayDateTime(now),
      customerName: state.customerSession.name,
      customerMobile: state.customerSession.mobile,
      vehicleType: state.vehicleType,
      vehicleModel: state.vehicleModel.trim(),
      vehicleReg: state.vehicleReg,
      serviceType: state.serviceType,
      slot: state.selectedSlot,
      visitNumber: visitPricing.visitNumber,
      visitLabel: visitPricing.visitLabel,
      discountPercent: visitPricing.discountPercent,
      ruleSummary: visitPricing.ruleSummary,
      serviceFee: visitPricing.serviceFee,
      paymentMode: state.servicePaymentMode,
      createdAt: now.toISOString()
    };

    const { error } = await DataLayer.saveBooking(snapshot);
    if (error) {
      const errMsg = `Supabase Error saving booking: ${error}`;
      setInlineFeedback('svc-bill-feedback', errMsg, 'error');
      showToast(errMsg, 'error');
      return;
    }

    state.serviceConfirmed = true;
    state.confirmedServiceSnapshot = snapshot;
    state.serviceDateTime = snapshot.dateTimeStr;

    // Refresh vehicle visit count in step 3 while preserving confirmed bill snapshot
    const refreshedVisit = await DataLayer.checkVehicleVisits(state.vehicleReg);
    if (!refreshedVisit.error) {
      state.visitInfo = refreshedVisit;
      updateVisitDetectionBanner();
    }

    renderServiceBill();

    const msg = `Saved to Supabase! Service Booking Confirmed — Invoice ${snapshot.invoiceId} (${snapshot.vehicleReg}).`;
    setInlineFeedback('svc-bill-feedback', msg, 'success');
    showToast(msg, 'success');
  }

  async function handleConfirmCafeClick() {
    if (state.cafeConfirmed) {
      showToast('This Mini-Cafe Order is already confirmed.', 'info');
      return;
    }

    const items = getSelectedCafeItems();
    if (items.length === 0) {
      const msg = 'Please add at least one beverage in the Mini-Cafe Lounge before confirming.';
      setInlineFeedback('cafe-bill-feedback', msg, 'error');
      showToast(msg, 'error');
      return;
    }

    setInlineFeedback('cafe-bill-feedback', '', '');

    if (!state.customerSession) {
      state.pendingAction = 'cafe';
      openLoginView(
        'customer',
        'Complete Customer OTP Login to confirm your Mini-Cafe Lounge Order automatically.'
      );
      return;
    }

    await confirmCafeOrder();
  }

  async function confirmCafeOrder() {
    const items = getSelectedCafeItems();
    const cafeFee = items.reduce((sum, item) => sum + item.lineTotal, 0);
    const now = new Date();

    const snapshot = {
      invoiceId: state.cafeInvoiceId,
      dateTimeStr: formatDisplayDateTime(now),
      customerName: state.customerSession.name,
      customerMobile: state.customerSession.mobile,
      items,
      cafeFee,
      paymentMode: state.cafePaymentMode,
      status: 'Pending',
      readyAt: null,
      createdAt: now.toISOString()
    };

    const { error } = await DataLayer.saveCafeOrder(snapshot);
    if (error) {
      const errMsg = `Supabase Error saving Mini-Cafe order: ${error}`;
      setInlineFeedback('cafe-bill-feedback', errMsg, 'error');
      showToast(errMsg, 'error');
      return;
    }

    state.cafeConfirmed = true;
    state.confirmedCafeSnapshot = snapshot;
    state.cafeDateTime = snapshot.dateTimeStr;
    if (!state.sessionCafeOrderIds.includes(snapshot.invoiceId)) {
      state.sessionCafeOrderIds.push(snapshot.invoiceId);
    }

    renderCafeBill();

    const msg = `Saved to Supabase! Mini-Cafe Order Confirmed — Order ${snapshot.invoiceId} (${formatINR(cafeFee)}).`;
    setInlineFeedback('cafe-bill-feedback', msg, 'success');
    showToast(msg, 'success');
  }

  function handleDownloadServicePDF() {
    const bill = buildCurrentServiceBillData();
    if (!state.serviceConfirmed) {
      const validationError = validateServiceBookingInputs();
      if (validationError) {
        setInlineFeedback('svc-bill-feedback', validationError, 'error');
        showToast(validationError, 'error');
        return;
      }
    }

    try {
      PDFGen.downloadServiceBillPDF(bill);
      showToast(`Downloaded REVLINE-Service-Bill-${bill.invoiceId}.pdf`, 'success');
    } catch (err) {
      showToast(err.message || 'Unable to generate Service PDF.', 'error');
    }
  }

  function handleDownloadCafePDF() {
    const bill = buildCurrentCafeBillData();
    if (!bill.items || bill.items.length === 0) {
      const msg = 'Add at least one beverage in the Mini-Cafe Lounge to download a Cafe PDF bill.';
      setInlineFeedback('cafe-bill-feedback', msg, 'error');
      showToast(msg, 'error');
      return;
    }

    try {
      PDFGen.downloadCafeBillPDF(bill);
      showToast(`Downloaded REVLINE-Cafe-Bill-${bill.invoiceId}.pdf`, 'success');
    } catch (err) {
      showToast(err.message || 'Unable to generate Cafe PDF.', 'error');
    }
  }

  // =========================================================================
  // DEDICATED LOGIN PAGE VIEW (Customer OTP & Owner Login)
  // =========================================================================
  function bindAuthEvents() {
    const headerLoginBtn = document.getElementById('header-login-btn');
    if (headerLoginBtn) {
      headerLoginBtn.addEventListener('click', (e) => {
        e.preventDefault();
        state.pendingAction = null;
        openLoginView('customer');
      });
    }

    const headerLogoutBtn = document.getElementById('header-logout-btn');
    if (headerLogoutBtn) {
      headerLogoutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        state.customerSession = null;
        state.sessionCafeOrderIds = [];
        state.matchedRegisteredCustomer = null;
        state.otpSent = false;
        DataLayer.saveCustomerSession(null);

        const mobEl = document.getElementById('customer-mobile-input');
        const namEl = document.getElementById('customer-name-input');
        const otpEl = document.getElementById('customer-otp-input');
        if (mobEl) mobEl.value = '';
        if (namEl) namEl.value = '';
        if (otpEl) otpEl.value = '';

        updateAuthHeaderUI();
        renderServiceBill();
        renderCafeBill();
        hideCustomerReadyBanner();
        showToast('Logged out of customer account.', 'info');
      });
    }

    const backBtn = document.getElementById('back-to-website-btn');
    if (backBtn) {
      backBtn.addEventListener('click', (e) => {
        e.preventDefault();
        state.pendingAction = null;
        closeLoginView();
      });
    }

    const tabCustomer = document.getElementById('tab-customer-login');
    const tabOwner = document.getElementById('tab-owner-login');
    const tabCafe = document.getElementById('tab-cafe-login');
    if (tabCustomer) {
      tabCustomer.addEventListener('click', (e) => {
        e.preventDefault();
        switchLoginTab('customer');
      });
    }
    if (tabOwner) {
      tabOwner.addEventListener('click', (e) => {
        e.preventDefault();
        switchLoginTab('owner');
      });
    }
    if (tabCafe) {
      tabCafe.addEventListener('click', (e) => {
        e.preventDefault();
        switchLoginTab('cafe');
      });
    }

    // Customer Sign Up vs Returning Login mode toggle
    const modeSignupBtn = document.getElementById('customer-mode-signup');
    const modeLoginBtn = document.getElementById('customer-mode-login');
    const switchSignupBtn = document.getElementById('switch-to-signup-btn');
    if (modeSignupBtn) {
      modeSignupBtn.addEventListener('click', (e) => {
        e.preventDefault();
        setCustomerAuthMode('signup', true);
      });
    }
    if (modeLoginBtn) {
      modeLoginBtn.addEventListener('click', (e) => {
        e.preventDefault();
        setCustomerAuthMode('login', true);
      });
    }
    if (switchSignupBtn) {
      switchSignupBtn.addEventListener('click', (e) => {
        e.preventDefault();
        setCustomerAuthMode('signup', true);
        document.getElementById('customer-name-input')?.focus();
      });
    }

    // Mobile input: keep digits only and auto-detect returning registered customers
    const mobileInput = document.getElementById('customer-mobile-input');
    if (mobileInput) {
      mobileInput.addEventListener('input', () => {
        const cleaned = mobileInput.value.replace(/\D/g, '').slice(0, 10);
        if (mobileInput.value !== cleaned) {
          mobileInput.value = cleaned;
        }
        evaluateCustomerMobileLookup(cleaned);
      });
    }

    const otpInput = document.getElementById('customer-otp-input');
    if (otpInput) {
      otpInput.addEventListener('input', () => {
        otpInput.value = otpInput.value.replace(/\D/g, '').slice(0, 4);
      });
    }

    const sendOtpBtn = document.getElementById('send-otp-btn');
    if (sendOtpBtn) {
      sendOtpBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleSendOtp();
      });
    }

    const directLoginBtn = document.getElementById('direct-customer-login-btn');
    if (directLoginBtn) {
      directLoginBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleDirectCustomerLogin();
      });
    }

    const verifyOtpBtn = document.getElementById('verify-otp-btn');
    if (verifyOtpBtn) {
      verifyOtpBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleVerifyOtp();
      });
    }

    const resetCustomersBtn = document.getElementById('reset-registered-customers-btn');
    if (resetCustomersBtn) {
      resetCustomersBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleResetDemoCustomers();
      });
    }

    const ownerSubmitBtn = document.getElementById('owner-login-submit-btn');
    if (ownerSubmitBtn) {
      ownerSubmitBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleOwnerLogin();
      });
    }

    const cafeSubmitBtn = document.getElementById('cafe-login-submit-btn');
    if (cafeSubmitBtn) {
      cafeSubmitBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleCafeLogin();
      });
    }

    // Smooth Enter-key support on auth fields without any form reload/scroll jump
    const mobileEl = document.getElementById('customer-mobile-input');
    if (mobileEl) {
      mobileEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (state.customerAuthMode === 'login' || state.matchedRegisteredCustomer) {
            handleDirectCustomerLogin();
          } else {
            handleSendOtp();
          }
        }
      });
    }
    if (otpInput) {
      otpInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleVerifyOtp();
        }
      });
    }
    const ownerPassEl = document.getElementById('owner-password-input');
    if (ownerPassEl) {
      ownerPassEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleOwnerLogin();
        }
      });
    }
    const cafePassEl = document.getElementById('cafe-password-input');
    if (cafePassEl) {
      cafePassEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleCafeLogin();
        }
      });
    }
  }

  function openLoginView(defaultTab, pendingMessage) {
    closeMobileDrawer();
    const loginView = document.getElementById('login-page-view');
    const pendingBox = document.getElementById('login-pending-notice');
    const pendingText = document.getElementById('login-pending-text');

    if (pendingMessage && pendingBox && pendingText) {
      pendingText.textContent = pendingMessage;
      pendingBox.classList.remove('hidden');
    } else if (pendingBox) {
      pendingBox.classList.add('hidden');
    }

    // Reset transient errors & OTP UI cleanly
    setAuthError('customer-login-error', '');
    setAuthError('owner-login-error', '');
    setAuthError('cafe-login-error', '');

    state.otpSent = false;
    state.matchedRegisteredCustomer = null;

    setCustomerAuthMode('signup', false);

    const existingMobile = (document.getElementById('customer-mobile-input')?.value || '').trim();
    if (/^\d{10}$/.test(existingMobile)) {
      evaluateCustomerMobileLookup(existingMobile);
    }

    switchLoginTab(defaultTab || 'customer');

    if (loginView) {
      loginView.classList.remove('hidden');
      loginView.scrollTop = 0;
    }
  }

  function closeLoginView() {
    const loginView = document.getElementById('login-page-view');
    if (loginView) loginView.classList.add('hidden');
  }

  function switchLoginTab(tab) {
    const tabCustomer = document.getElementById('tab-customer-login');
    const tabOwner = document.getElementById('tab-owner-login');
    const tabCafe = document.getElementById('tab-cafe-login');
    const panelCustomer = document.getElementById('panel-customer-login');
    const panelOwner = document.getElementById('panel-owner-login');
    const panelCafe = document.getElementById('panel-cafe-login');

    const activeCls =
      'py-2.5 px-2 rounded-lg text-[11px] sm:text-xs font-heading font-bold uppercase tracking-wider bg-[#FF6D00] text-[#121212] transition-colors cursor-pointer';
    const inactiveCls =
      'py-2.5 px-2 rounded-lg text-[11px] sm:text-xs font-heading font-bold uppercase tracking-wider text-[#B0B0B0] hover:text-white transition-colors cursor-pointer';

    tabCustomer.className = tab === 'customer' ? activeCls : inactiveCls;
    tabOwner.className = tab === 'owner' ? activeCls : inactiveCls;
    tabCafe.className = tab === 'cafe' ? activeCls : inactiveCls;

    panelCustomer.classList.toggle('hidden', tab !== 'customer');
    panelOwner.classList.toggle('hidden', tab !== 'owner');
    panelCafe.classList.toggle('hidden', tab !== 'cafe');
  }

  function setAuthError(id, msg) {
    const el = document.getElementById(id);
    if (!el) return;
    if (!msg) {
      el.classList.add('hidden');
      el.textContent = '';
    } else {
      el.classList.remove('hidden');
      el.textContent = msg;
    }
  }

  function setCustomerAuthMode(mode, userTriggered) {
    // If an already-registered customer is currently matched, keep them in direct login mode
    if (mode === 'signup' && state.matchedRegisteredCustomer && userTriggered) {
      state.customerAuthMode = 'login';
      updateCustomerAuthModeUI();
      showToast(
        `${state.matchedRegisteredCustomer.mobile} is already OTP-verified. Direct Login is ready without OTP.`,
        'info'
      );
      return;
    }

    state.customerAuthMode = mode === 'login' ? 'login' : 'signup';
    state.otpSent = false;
    setAuthError('customer-login-error', '');
    updateCustomerAuthModeUI();
  }

  async function evaluateCustomerMobileLookup(mobile) {
    const seq = ++mobileLookupSeq;
    setAuthError('customer-login-error', '');

    if (!/^\d{10}$/.test(mobile)) {
      state.matchedRegisteredCustomer = null;
      state.otpSent = false;
      updateCustomerAuthModeUI();
      return;
    }

    const { profile, error } = await DataLayer.findRegisteredCustomer(mobile);
    if (seq !== mobileLookupSeq) return;

    if (error) {
      setAuthError('customer-login-error', `Supabase Error: ${error}`);
      showToast(`Supabase Customers Lookup Error: ${error}`, 'error');
      return;
    }

    if (profile) {
      state.matchedRegisteredCustomer = profile;
      state.customerAuthMode = 'login';
      state.otpSent = false;

      const nameInput = document.getElementById('customer-name-input');
      if (nameInput && profile.name) {
        nameInput.value = profile.name;
      }
    } else {
      state.matchedRegisteredCustomer = null;
    }

    updateCustomerAuthModeUI();
  }

  function updateCustomerAuthModeUI() {
    const modeSignupBtn = document.getElementById('customer-mode-signup');
    const modeLoginBtn = document.getElementById('customer-mode-login');
    const nameGroup = document.getElementById('customer-name-group');
    const sendOtpBtn = document.getElementById('send-otp-btn');
    const directLoginBtn = document.getElementById('direct-customer-login-btn');
    const otpBox = document.getElementById('otp-verification-box');
    const banner = document.getElementById('customer-recognition-banner');
    const bannerText = document.getElementById('customer-recognition-text');
    const switchSignupBtn = document.getElementById('switch-to-signup-btn');

    const activeModeCls =
      'py-2 px-3 rounded-lg text-[11px] font-heading font-bold uppercase tracking-wider bg-[#262626] text-white border border-[#FF6D00]/70 transition-colors cursor-pointer';
    const inactiveModeCls =
      'py-2 px-3 rounded-lg text-[11px] font-heading font-bold uppercase tracking-wider text-[#B0B0B0] hover:text-white border border-transparent transition-colors cursor-pointer';

    const isRegistered = Boolean(state.matchedRegisteredCustomer);
    const isLoginMode = state.customerAuthMode === 'login' || isRegistered;
    const mobileVal = (document.getElementById('customer-mobile-input')?.value || '').trim();

    if (modeSignupBtn) modeSignupBtn.className = isLoginMode ? inactiveModeCls : activeModeCls;
    if (modeLoginBtn) modeLoginBtn.className = isLoginMode ? activeModeCls : inactiveModeCls;

    if (isLoginMode) {
      // Never show Send OTP or OTP box in Direct Login or for returning customers
      sendOtpBtn?.classList.add('hidden');
      otpBox?.classList.add('hidden');
      directLoginBtn?.classList.remove('hidden');

      if (isRegistered) {
        nameGroup?.classList.remove('hidden');
        if (banner && bannerText) {
          banner.className =
            'rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 bg-[#22c55e]/10 border border-[#22c55e]/40 text-[#86efac]';
          bannerText.textContent = `Verified customer found (${state.matchedRegisteredCustomer.name}). Direct Login enabled — no OTP needed.`;
        }
        switchSignupBtn?.classList.add('hidden');
      } else {
        nameGroup?.classList.add('hidden');
        if (/^\d{10}$/.test(mobileVal)) {
          if (banner && bannerText) {
            banner.className =
              'rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 bg-[#FF6D00]/10 border border-[#FF6D00]/40 text-[#fed7aa]';
            bannerText.textContent = 'Mobile not verified yet. Switch to Sign Up to verify with OTP first.';
          }
          switchSignupBtn?.classList.remove('hidden');
        } else {
          banner?.classList.add('hidden');
          switchSignupBtn?.classList.add('hidden');
        }
      }
    } else {
      // Sign Up Mode (New Users)
      nameGroup?.classList.remove('hidden');
      directLoginBtn?.classList.add('hidden');
      sendOtpBtn?.classList.remove('hidden');
      if (sendOtpBtn) sendOtpBtn.textContent = state.otpSent ? 'Resend OTP' : 'Send OTP';
      otpBox?.classList.toggle('hidden', !state.otpSent);

      if (/^\d{10}$/.test(mobileVal)) {
        if (banner && bannerText) {
          banner.className =
            'rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 bg-[#121212] border border-[#2C2C2C] text-[#B0B0B0]';
          bannerText.textContent = 'New mobile number — verify once via OTP to create your account.';
        }
        switchSignupBtn?.classList.add('hidden');
      } else {
        banner?.classList.add('hidden');
        switchSignupBtn?.classList.add('hidden');
      }
    }
  }

  function handleResetDemoCustomers() {
    state.matchedRegisteredCustomer = null;
    state.otpSent = false;
    state.customerAuthMode = 'signup';

    const mobileEl = document.getElementById('customer-mobile-input');
    const nameEl = document.getElementById('customer-name-input');
    const otpEl = document.getElementById('customer-otp-input');
    if (mobileEl) mobileEl.value = '';
    if (nameEl) nameEl.value = '';
    if (otpEl) otpEl.value = '';

    setAuthError('customer-login-error', '');
    updateCustomerAuthModeUI();
    showToast('Customer form cleared.', 'info');
  }

  async function handleSendOtp() {
    const name = document.getElementById('customer-name-input').value.trim();
    const mobile = document.getElementById('customer-mobile-input').value.trim();

    if (!/^\d{10}$/.test(mobile)) {
      setAuthError('customer-login-error', 'Please enter a valid 10-digit mobile number.');
      return;
    }

    const { profile: existing, error } = await DataLayer.findRegisteredCustomer(mobile);
    if (error) {
      setAuthError('customer-login-error', `Supabase Error: ${error}`);
      showToast(`Supabase Error: ${error}`, 'error');
      return;
    }

    if (existing) {
      await evaluateCustomerMobileLookup(mobile);
      showToast('This number is already verified. Use the Login button directly.', 'info');
      return;
    }

    if (!name) {
      setAuthError('customer-login-error', 'Please enter your full name to sign up.');
      return;
    }

    setAuthError('customer-login-error', '');
    state.otpSent = true;
    updateCustomerAuthModeUI();

    const otpInput = document.getElementById('customer-otp-input');
    if (otpInput) {
      otpInput.value = '';
      otpInput.focus();
    }

    showToast(`OTP sent to ${mobile}. Use demo OTP: ${DEMO_OTP}`, 'info');
  }

  async function handleDirectCustomerLogin() {
    const mobile = document.getElementById('customer-mobile-input').value.trim();
    if (!/^\d{10}$/.test(mobile)) {
      setAuthError('customer-login-error', 'Please enter your registered 10-digit mobile number.');
      return;
    }

    const { profile, error } = await DataLayer.findRegisteredCustomer(mobile);
    if (error) {
      setAuthError('customer-login-error', `Supabase Error: ${error}`);
      showToast(`Supabase Error: ${error}`, 'error');
      return;
    }

    if (!profile) {
      state.matchedRegisteredCustomer = null;
      updateCustomerAuthModeUI();
      setAuthError(
        'customer-login-error',
        'This mobile number has not verified OTP yet. Please switch to Sign Up to verify via OTP first.'
      );
      return;
    }

    setAuthError('customer-login-error', '');
    const nameInputVal = document.getElementById('customer-name-input').value.trim();
    const finalName = nameInputVal || profile.name;

    await completeCustomerSignIn(finalName, profile.mobile, `Welcome back, ${finalName}! Logged in directly.`);
  }

  async function handleVerifyOtp() {
    const name = document.getElementById('customer-name-input').value.trim();
    const mobile = document.getElementById('customer-mobile-input').value.trim();
    const otp = document.getElementById('customer-otp-input').value.trim();

    if (!name || !/^\d{10}$/.test(mobile)) {
      setAuthError('customer-login-error', 'Please verify your name and 10-digit mobile number.');
      return;
    }
    if (otp !== DEMO_OTP) {
      setAuthError('customer-login-error', `Invalid OTP. Please enter ${DEMO_OTP} to verify.`);
      return;
    }

    setAuthError('customer-login-error', '');

    const { error } = await DataLayer.registerCustomerProfile(name, mobile);
    if (error) {
      setAuthError('customer-login-error', `Supabase Error: ${error}`);
      showToast(`Supabase Error creating customer: ${error}`, 'error');
      return;
    }

    await completeCustomerSignIn(
      name,
      mobile,
      `Saved to Supabase! Account verified for ${name}. Next time you can log in directly without OTP.`
    );
  }

  async function completeCustomerSignIn(name, mobile, welcomeMessage) {
    state.customerSession = {
      role: 'customer',
      name,
      mobile
    };
    DataLayer.saveCustomerSession(state.customerSession);

    // Reset transient auth state
    state.otpSent = false;
    state.matchedRegisteredCustomer = null;
    const otpInput = document.getElementById('customer-otp-input');
    if (otpInput) otpInput.value = '';
    updateCustomerAuthModeUI();

    updateAuthHeaderUI();
    closeLoginView();
    renderServiceBill();
    renderCafeBill();

    showToast(welcomeMessage || `Welcome, ${name}! Logged in successfully.`, 'success');

    // Automatically complete pending confirmation if triggered by Confirm button
    const action = state.pendingAction;
    state.pendingAction = null;

    if (action === 'service') {
      await confirmServiceBooking();
      document.getElementById('bills-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (action === 'cafe') {
      await confirmCafeOrder();
      document.getElementById('bills-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    await checkCustomerReadyOrders(true);
  }

  function updateAuthHeaderUI() {
    const loginBtn = document.getElementById('header-login-btn');
    const badge = document.getElementById('header-customer-badge');
    const nameEl = document.getElementById('header-customer-name');
    const mobileEl = document.getElementById('header-customer-mobile');

    if (state.customerSession) {
      loginBtn?.classList.add('hidden');
      badge?.classList.remove('hidden');
      badge?.classList.add('flex');
      if (nameEl) nameEl.textContent = state.customerSession.name;
      if (mobileEl) mobileEl.textContent = state.customerSession.mobile;
    } else {
      loginBtn?.classList.remove('hidden');
      badge?.classList.add('hidden');
      badge?.classList.remove('flex');
    }
  }

  async function handleOwnerLogin() {
    const username = document.getElementById('owner-username-input').value.trim();
    const password = document.getElementById('owner-password-input').value;

    if (username !== OWNER_CREDENTIALS.username || password !== OWNER_CREDENTIALS.password) {
      setAuthError('owner-login-error', 'Invalid Owner credentials. Use Owner Name: owner & Password: admin123.');
      return;
    }

    setAuthError('owner-login-error', '');
    state.pendingAction = null;
    state.ownerLoggedIn = true;

    // Clear password field
    document.getElementById('owner-password-input').value = '';

    closeLoginView();
    enterOwnerDashboardMode();
    await loadOwnerDashboardData();
    showToast('Signed in to REVLINE Owner Dashboard.', 'success');
  }

  async function handleCafeLogin() {
    const username = document.getElementById('cafe-username-input').value.trim();
    const password = document.getElementById('cafe-password-input').value;

    if (username !== CAFE_CREDENTIALS.username || password !== CAFE_CREDENTIALS.password) {
      setAuthError('cafe-login-error', 'Invalid Mini-Cafe credentials. Use Username: cafe & Password: cafe123.');
      return;
    }

    setAuthError('cafe-login-error', '');
    state.pendingAction = null;
    state.cafeStaffLoggedIn = true;
    state.ownerLoggedIn = false;

    document.getElementById('cafe-password-input').value = '';

    closeLoginView();
    enterCafeDashboardMode();
    await loadCafeDashboardData();
    showToast('Signed in to Mini-Cafe Orders Dashboard.', 'success');
  }

  // =========================================================================
  // OWNER DASHBOARD (Main Header Completely Hidden)
  // =========================================================================
  function enterOwnerDashboardMode() {
    document.getElementById('site-header')?.classList.add('hidden');
    document.getElementById('customer-app-view')?.classList.add('hidden');
    document.getElementById('cafe-dashboard-view')?.classList.add('hidden');
    document.getElementById('owner-dashboard-view')?.classList.remove('hidden');
  }

  function exitOwnerDashboardMode() {
    state.ownerLoggedIn = false;
    document.getElementById('owner-dashboard-view')?.classList.add('hidden');
    document.getElementById('site-header')?.classList.remove('hidden');
    document.getElementById('customer-app-view')?.classList.remove('hidden');
    checkCustomerReadyOrders(true);
  }

  function bindOwnerDashboardEvents() {
    const logoutBtn = document.getElementById('owner-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        exitOwnerDashboardMode();
        showToast('Logged out of Owner Dashboard.', 'info');
      });
    }

    const refreshBtn = document.getElementById('owner-refresh-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        await loadOwnerDashboardData();
        showToast('Dashboard records refreshed.', 'info');
      });
    }

    const searchInput = document.getElementById('owner-search-input');
    const serviceFilter = document.getElementById('owner-service-filter');
    const paymentFilter = document.getElementById('owner-payment-filter');

    [searchInput, serviceFilter, paymentFilter].forEach((el) => {
      if (!el) return;
      el.addEventListener('input', renderOwnerTable);
      el.addEventListener('change', renderOwnerTable);
    });
  }

  async function loadOwnerDashboardData() {
    const { serviceBookings, cafeOrders, combined, source, error } = await DataLayer.fetchAllBookings();
    if (error) {
      setText('owner-data-source', 'Supabase Error');
      showToast(`Supabase Error loading Owner Dashboard: ${error}`, 'error');
      return;
    }

    state.ownerRecords = combined;
    state.ownerDataSource = source;

    setText('owner-data-source', 'Supabase Live');

    const serviceRevenue = serviceBookings.reduce((sum, b) => sum + Number(b.serviceFee || 0), 0);
    const cafeRevenue = cafeOrders.reduce((sum, o) => sum + Number(o.cafeFee || 0), 0);
    const combinedRevenue = serviceRevenue + cafeRevenue;

    setText('kpi-total-bookings', String(combined.length));
    setText(
      'kpi-bookings-breakdown',
      `${serviceBookings.length} Service • ${cafeOrders.length} Mini-Cafe`
    );
    setText('kpi-service-revenue', formatINR(serviceRevenue));
    setText('kpi-cafe-revenue', formatINR(cafeRevenue));
    setText('kpi-combined-revenue', formatINR(combinedRevenue));

    renderOwnerTable();
  }

  function renderOwnerTable() {
    const searchVal = (document.getElementById('owner-search-input')?.value || '').trim().toLowerCase();
    const serviceFilter = document.getElementById('owner-service-filter')?.value || 'ALL';
    const paymentFilter = document.getElementById('owner-payment-filter')?.value || 'ALL';

    const filtered = state.ownerRecords.filter((rec) => {
      // Search by Customer Name, Mobile, or Vehicle Reg Number
      if (searchVal) {
        const hay = `${rec.customerName || ''} ${rec.customerMobile || ''} ${rec.vehicleReg || ''}`.toLowerCase();
        if (!hay.includes(searchVal)) return false;
      }

      // Service Type filter
      if (serviceFilter !== 'ALL') {
        if (serviceFilter === 'CAFE_ONLY') {
          if (rec.recordType !== 'cafe') return false;
        } else {
          if (rec.recordType !== 'service' || rec.serviceType !== serviceFilter) return false;
        }
      }

      // Payment Mode filter
      if (paymentFilter !== 'ALL' && rec.paymentMode !== paymentFilter) {
        return false;
      }

      return true;
    });

    setText('owner-table-count', `${filtered.length} ${filtered.length === 1 ? 'record' : 'records'}`);

    const tbody = document.getElementById('owner-records-tbody');
    const emptyState = document.getElementById('owner-empty-state');
    if (!tbody || !emptyState) return;

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      emptyState.classList.remove('hidden');
      return;
    }

    emptyState.classList.add('hidden');
    tbody.innerHTML = filtered
      .map((rec) => {
        const isService = rec.recordType === 'service';
        const cafeItemsText =
          !isService && Array.isArray(rec.items) && rec.items.length > 0
            ? rec.items.map((i) => `${escapeHtml(i.name)} × ${i.quantity}`).join(', ')
            : '—';

        const paymentBadge =
          rec.paymentMode === 'QR'
            ? '<span class="px-2 py-0.5 rounded bg-[#FF6D00]/15 text-[#FF6D00] font-bold">QR</span>'
            : '<span class="px-2 py-0.5 rounded bg-[#22c55e]/15 text-[#4ade80] font-bold">Cash</span>';

        const serviceFeeCell = isService
          ? `<span class="font-semibold text-white">${escapeHtml(rec.visitLabel || '')}</span><br><span class="text-[#FF6D00] font-bold tabular-nums">${formatINR(rec.serviceFee)}</span>`
          : '—';

        const serviceTypeBadge = isService
          ? `<span class="px-2 py-0.5 rounded bg-[#262626] text-white font-semibold">${escapeHtml(rec.serviceType)}</span>`
          : '<span class="px-2 py-0.5 rounded bg-[#FF6D00]/20 text-[#FF6D00] font-semibold">Mini-Cafe</span>';

        return `
          <tr class="hover:bg-[#191919] transition-colors align-top">
            <td class="py-3.5 px-4 font-semibold text-white whitespace-nowrap">${escapeHtml(rec.customerName)}</td>
            <td class="py-3.5 px-4 text-[#B0B0B0] tabular-nums whitespace-nowrap">${escapeHtml(rec.customerMobile)}</td>
            <td class="py-3.5 px-4 text-white whitespace-nowrap">${isService ? escapeHtml(rec.vehicleType) : '—'}</td>
            <td class="py-3.5 px-4 text-[#B0B0B0]">${isService ? escapeHtml(rec.vehicleModel) : '—'}</td>
            <td class="py-3.5 px-4 font-semibold text-white tracking-wider uppercase whitespace-nowrap">${isService ? escapeHtml(rec.vehicleReg) : '—'}</td>
            <td class="py-3.5 px-4 whitespace-nowrap">${serviceTypeBadge}</td>
            <td class="py-3.5 px-4 text-[#B0B0B0] tabular-nums whitespace-nowrap">${isService ? escapeHtml(rec.slot) : '—'}</td>
            <td class="py-3.5 px-4 whitespace-nowrap">${serviceFeeCell}</td>
            <td class="py-3.5 px-4 text-[#B0B0B0] min-w-[200px]">${cafeItemsText}</td>
            <td class="py-3.5 px-4 font-bold tabular-nums whitespace-nowrap ${!isService ? 'text-[#FF6D00]' : 'text-[#B0B0B0]'}">${
              !isService ? formatINR(rec.cafeFee) : '—'
            }</td>
            <td class="py-3.5 px-4 whitespace-nowrap">${paymentBadge}</td>
            <td class="py-3.5 px-4 text-[#B0B0B0] tabular-nums whitespace-nowrap">${escapeHtml(
              formatDisplayDateTime(rec.createdAt)
            )}</td>
          </tr>
        `;
      })
      .join('');
  }

  // =========================================================================
  // MINI-CAFE KITCHEN / ORDERS DASHBOARD (Main Header Completely Hidden)
  // =========================================================================
  function enterCafeDashboardMode() {
    document.getElementById('site-header')?.classList.add('hidden');
    document.getElementById('customer-app-view')?.classList.add('hidden');
    document.getElementById('owner-dashboard-view')?.classList.add('hidden');
    document.getElementById('cafe-dashboard-view')?.classList.remove('hidden');
  }

  function exitCafeDashboardMode() {
    state.cafeStaffLoggedIn = false;
    document.getElementById('cafe-dashboard-view')?.classList.add('hidden');
    document.getElementById('site-header')?.classList.remove('hidden');
    document.getElementById('customer-app-view')?.classList.remove('hidden');
    checkCustomerReadyOrders(true);
  }

  function bindCafeDashboardEvents() {
    const logoutBtn = document.getElementById('cafe-dash-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        exitCafeDashboardMode();
        showToast('Logged out of Mini-Cafe Orders Dashboard.', 'info');
      });
    }

    const refreshBtn = document.getElementById('cafe-dash-refresh-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        await loadCafeDashboardData();
        showToast('Mini-Cafe orders refreshed.', 'info');
      });
    }

    const searchInput = document.getElementById('cafe-dash-search');
    if (searchInput) {
      searchInput.addEventListener('input', renderCafeOrdersGrid);
    }

    document.querySelectorAll('[data-cafe-status-filter]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        state.cafeDashStatusFilter = btn.getAttribute('data-cafe-status-filter') || 'ALL';
        document.querySelectorAll('.cafe-filter-btn').forEach((b) => {
          const active = b.getAttribute('data-cafe-status-filter') === state.cafeDashStatusFilter;
          b.className = active
            ? 'cafe-filter-btn px-4 py-2.5 rounded-lg text-xs font-heading font-bold uppercase tracking-wider bg-[#FF6D00] text-[#121212] cursor-pointer'
            : 'cafe-filter-btn px-4 py-2.5 rounded-lg text-xs font-heading font-bold uppercase tracking-wider bg-[#262626] text-[#B0B0B0] hover:text-white cursor-pointer';
        });
        renderCafeOrdersGrid();
      });
    });

    const grid = document.getElementById('cafe-orders-grid');
    if (grid) {
      grid.addEventListener('click', async (e) => {
        const completeBtn = e.target.closest('[data-cafe-complete]');
        if (completeBtn) {
          e.preventDefault();
          const invoiceId = completeBtn.getAttribute('data-cafe-complete');
          if (invoiceId) {
            await handleMarkCafeOrderComplete(invoiceId);
          }
          return;
        }

        const alertBtn = e.target.closest('[data-cafe-alert]');
        if (alertBtn) {
          e.preventDefault();
          const invoiceId = alertBtn.getAttribute('data-cafe-alert');
          if (invoiceId) {
            handleSendWhatsAppAlert(invoiceId);
          }
        }
      });
    }
  }

  async function loadCafeDashboardData() {
    const { cafeOrders, source, error } = await DataLayer.fetchCafeOrders();
    if (error) {
      setText('cafe-dash-data-source', 'Supabase Error');
      showToast(`Supabase Error loading Mini-Cafe orders: ${error}`, 'error');
      return;
    }

    state.cafeOrders = cafeOrders;
    state.cafeDashDataSource = source;

    setText('cafe-dash-data-source', 'Supabase Live');

    const total = cafeOrders.length;
    const readyCount = cafeOrders.filter((o) => o.status === 'Ready').length;
    const pendingCount = total - readyCount;

    setText('cafe-hdr-pending', String(pendingCount));
    setText('cafe-hdr-ready', String(readyCount));
    setText('cafe-hdr-total', String(total));

    setText('cafe-kpi-pending', String(pendingCount));
    setText('cafe-kpi-ready', String(readyCount));
    setText('cafe-kpi-total', String(total));

    renderCafeOrdersGrid();
  }

  function renderCafeOrdersGrid() {
    const grid = document.getElementById('cafe-orders-grid');
    const emptyState = document.getElementById('cafe-dash-empty-state');
    if (!grid || !emptyState) return;

    const searchVal = (document.getElementById('cafe-dash-search')?.value || '').trim().toLowerCase();

    const filtered = state.cafeOrders.filter((order) => {
      if (state.cafeDashStatusFilter !== 'ALL' && order.status !== state.cafeDashStatusFilter) {
        return false;
      }
      if (searchVal) {
        const hay = `${order.invoiceId || ''} ${order.customerName || ''} ${order.customerMobile || ''}`.toLowerCase();
        if (!hay.includes(searchVal)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      grid.innerHTML = '';
      emptyState.classList.remove('hidden');
      return;
    }

    emptyState.classList.add('hidden');
    grid.innerHTML = filtered
      .map((order) => {
        const isReady = order.status === 'Ready';
        const statusBadge = isReady
          ? '<span class="px-3 py-1 rounded-full text-[11px] font-heading font-bold uppercase tracking-wider bg-[#22c55e]/20 text-[#4ade80] border border-[#22c55e]/40">Ready</span>'
          : '<span class="px-3 py-1 rounded-full text-[11px] font-heading font-bold uppercase tracking-wider bg-[#FF6D00]/20 text-[#FF6D00] border border-[#FF6D00]/50">Preparing / Pending</span>';

        const paymentBadge =
          order.paymentMode === 'QR'
            ? '<span class="px-2 py-0.5 rounded bg-[#FF6D00]/15 text-[#FF6D00] font-bold">QR</span>'
            : '<span class="px-2 py-0.5 rounded bg-[#22c55e]/15 text-[#4ade80] font-bold">Cash</span>';

        const itemsHtml = Array.isArray(order.items)
          ? order.items
              .map(
                (item) => `
              <div class="flex items-center justify-between py-2 border-b border-[#242424] last:border-b-0 text-xs">
                <span class="text-white font-medium">
                  <span class="text-[#FF6D00] font-bold tabular-nums">${item.quantity}x</span>
                  ${escapeHtml(item.name)}
                </span>
                <span class="font-bold text-white tabular-nums">${formatINR(item.lineTotal)}</span>
              </div>
            `
              )
              .join('')
          : '';

        const actionArea = isReady
          ? `
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div class="text-xs text-[#4ade80] font-semibold flex items-center gap-1.5">
                <svg class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                <span>Customer Notified${order.readyAt ? ' • ' + escapeHtml(formatDisplayDateTime(order.readyAt)) : ''}</span>
              </div>
              <button
                type="button"
                data-cafe-alert="${escapeHtml(order.invoiceId)}"
                class="btn-secondary px-4 py-2.5 rounded-xl text-xs font-heading font-semibold uppercase tracking-wider cursor-pointer"
              >
                Send WhatsApp / SMS Alert
              </button>
            </div>
          `
          : `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                data-cafe-complete="${escapeHtml(order.invoiceId)}"
                class="btn-primary py-3 px-4 rounded-xl text-xs font-heading uppercase tracking-wider cursor-pointer"
              >
                Mark Complete &amp; Notify Customer
              </button>
              <button
                type="button"
                data-cafe-alert="${escapeHtml(order.invoiceId)}"
                class="btn-secondary py-3 px-4 rounded-xl text-xs font-heading font-semibold uppercase tracking-wider cursor-pointer"
              >
                Send WhatsApp / SMS Alert
              </button>
            </div>
          `;

        return `
          <article class="industrial-card rounded-2xl p-6 flex flex-col justify-between gap-5 ${
            isReady ? 'border-[#22c55e]/40' : 'border-[#FF6D00]/40'
          }">
            <div class="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#2C2C2C]">
              <div>
                <span class="text-xs font-heading font-bold tracking-wider uppercase text-[#FF6D00] tabular-nums block">
                  ${escapeHtml(order.invoiceId)}
                </span>
                <span class="text-[11px] text-[#B0B0B0] tabular-nums block mt-0.5">
                  ${escapeHtml(formatDisplayDateTime(order.createdAt))}
                </span>
              </div>
              ${statusBadge}
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3 bg-[#121212] border border-[#2C2C2C] rounded-xl px-4 py-3 text-xs">
              <div>
                <span class="text-[#B0B0B0] block text-[11px]">Customer</span>
                <span class="font-bold text-white text-sm">${escapeHtml(order.customerName)}</span>
              </div>
              <div class="text-right">
                <span class="text-[#B0B0B0] block text-[11px]">Mobile</span>
                <span class="font-semibold text-[#FF6D00] tabular-nums text-sm">${escapeHtml(order.customerMobile)}</span>
              </div>
            </div>

            <div class="rounded-xl bg-[#121212] border border-[#2C2C2C] px-4 py-2">
              ${itemsHtml}
            </div>

            <div class="flex items-center justify-between bg-[#181818] border border-[#2C2C2C] rounded-xl px-4 py-3">
              <div class="flex items-center gap-2 text-xs">
                <span class="text-[#B0B0B0]">Payment:</span>
                ${paymentBadge}
              </div>
              <div class="text-right">
                <span class="text-[11px] text-[#B0B0B0] uppercase font-heading tracking-wider mr-2">Total Cafe Bill</span>
                <span class="font-display text-2xl font-bold text-[#FF6D00] tabular-nums">${formatINR(order.cafeFee)}</span>
              </div>
            </div>

            ${actionArea}
          </article>
        `;
      })
      .join('');
  }

  async function handleMarkCafeOrderComplete(invoiceId) {
    const { order, error } = await DataLayer.markCafeOrderReady(invoiceId);
    if (error) {
      showToast(`Supabase Error updating order status: ${error}`, 'error');
      return;
    }

    await loadCafeDashboardData();

    const targetLabel = order ? `${order.customerName} (${order.customerMobile})` : invoiceId;
    showToast(
      `Saved to Supabase! Order ${invoiceId} marked Ready & customer notified (${targetLabel}): "Aapka Mini-Cafe order ready ho gaya hai!"`,
      'success'
    );
  }

  function handleSendWhatsAppAlert(invoiceId) {
    const order = state.cafeOrders.find((o) => o.invoiceId === invoiceId);
    if (!order) return;

    const alertText = `Hello ${order.customerName}, Aapka Mini-Cafe order (${order.invoiceId}) ready ho gaya hai! Please collect it from the Waiting Lounge Mini-Cafe counter.`;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(alertText).catch(() => {});
    }

    const cleanMobile = String(order.customerMobile || '').replace(/\D/g, '');
    const waUrl = `https://wa.me/91${cleanMobile}?text=${encodeURIComponent(alertText)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    showToast(`WhatsApp / SMS alert prepared & copied for ${order.customerName} (${order.customerMobile}).`, 'info');
  }

  // =========================================================================
  // CUSTOMER LIVE ORDER READY NOTIFICATION
  // =========================================================================
  function bindCustomerNotificationEvents() {
    const dismissBtn = document.getElementById('customer-ready-dismiss-btn');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (state.activeReadyOrderId) {
          DataLayer.dismissReadyOrderId(state.activeReadyOrderId);
        }
        hideCustomerReadyBanner();
      });
    }

    // Live cross-tab sync when Mini-Cafe Staff marks an order Ready in another tab
    window.addEventListener('storage', (e) => {
      if (e.key && e.key.includes('revline_cafe_orders')) {
        checkCustomerReadyOrders(true);
        if (state.cafeStaffLoggedIn) {
          loadCafeDashboardData();
        }
        if (state.ownerLoggedIn) {
          loadOwnerDashboardData();
        }
      }
    });

    // Periodic refresh while customer view is visible (supports Supabase multi-device updates)
    setInterval(() => {
      if (!state.ownerLoggedIn && !state.cafeStaffLoggedIn) {
        checkCustomerReadyOrders(true);
      }
    }, 4000);
  }

  async function checkCustomerReadyOrders(notifyWithToast) {
    if (state.ownerLoggedIn || state.cafeStaffLoggedIn) return;

    const { cafeOrders, error } = await DataLayer.fetchCafeOrders();
    if (error) return;
    const dismissedIds = DataLayer.getDismissedReadyIds();
    const customerMobile = state.customerSession ? state.customerSession.mobile : null;

    const matchingReadyOrders = cafeOrders.filter((order) => {
      if (order.status !== 'Ready') return false;
      if (dismissedIds.includes(order.invoiceId)) return false;

      const matchesLoggedInCustomer = customerMobile && order.customerMobile === customerMobile;
      const matchesSessionOrder = state.sessionCafeOrderIds.includes(order.invoiceId);
      return Boolean(matchesLoggedInCustomer || matchesSessionOrder);
    });

    if (matchingReadyOrders.length === 0) {
      hideCustomerReadyBanner();
      return;
    }

    // Show the newest ready order for this customer
    const readyOrder = matchingReadyOrders[0];
    showCustomerReadyBanner(readyOrder);

    if (notifyWithToast && !state.announcedReadyToastIds.has(readyOrder.invoiceId)) {
      state.announcedReadyToastIds.add(readyOrder.invoiceId);
      showToast(
        `Aapka Mini-Cafe order (${readyOrder.invoiceId}) ready ho gaya hai! Please collect it from the Waiting Lounge Mini-Cafe counter.`,
        'success'
      );
    }
  }

  function showCustomerReadyBanner(order) {
    const banner = document.getElementById('customer-ready-notification-banner');
    const orderIdEl = document.getElementById('customer-ready-order-id');
    const itemsEl = document.getElementById('customer-ready-items-list');
    if (!banner) return;

    state.activeReadyOrderId = order.invoiceId;
    if (orderIdEl) orderIdEl.textContent = `Order ${order.invoiceId}`;
    if (itemsEl) {
      const itemsSummary = Array.isArray(order.items)
        ? order.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')
        : '';
      itemsEl.textContent = itemsSummary ? `Items: ${itemsSummary}` : '';
    }

    banner.classList.remove('hidden');
  }

  function hideCustomerReadyBanner() {
    const banner = document.getElementById('customer-ready-notification-banner');
    state.activeReadyOrderId = null;
    if (banner) banner.classList.add('hidden');
  }

  // Boot application
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
