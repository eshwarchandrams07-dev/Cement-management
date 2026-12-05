/**
 * Nandi Traders - Orders & Billing Management
 * Practical, streamlined cement order entry with on-the-fly customer creation,
 * direct factory indenting, automatic MT<->Bags conversion, GST calculations, and WhatsApp.
 */

import { store, isMobileReadOnly, roundCurrency, escapeHTML } from './state.js';
import { formatCurrency, getStatusBadgeClass, getGradeClass } from './dashboard.js';
import { openInvoiceModal } from './invoicing.js';
import { shareOrderInvoiceWhatsApp } from './whatsapp.js';
import { getSelectedCalendarDate, setSelectedDate, formatDateYMD, getTodayDateStr } from './salesCalendar.js';

let currentFilter = 'ALL';
let searchQuery = '';
let currentPage = 1;
let pageSize = 15;
let dateFrom = '';
let dateTo = '';

export function formatFriendlyDate(dateStr) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-IN', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  } catch (e) {
    return dateStr;
  }
}

export function initOrders() {
  renderOrdersTable();
  store.subscribe(renderOrdersTable);
  setupOrderListeners();
}

export function renderOrdersTable() {
  const container = document.getElementById('orders-table-body');
  if (!container) return;

  const state = store.getState();
  let orders = state.orders || [];

  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    orders = orders.filter(o => 
      o.id.toLowerCase().includes(q) ||
      o.dealerName.toLowerCase().includes(q) ||
      o.brand.toLowerCase().includes(q) ||
      (o.truckNo && o.truckNo.toLowerCase().includes(q))
    );
  }

  if (dateFrom) {
    orders = orders.filter(o => o.orderDate >= dateFrom);
  }
  if (dateTo) {
    orders = orders.filter(o => o.orderDate <= dateTo);
  }

  const totalFiltered = orders.length;

  // Mobile card container placed before the desktop table
  let mobileCardsWrap = document.getElementById('orders-mobile-cards');
  if (isMobileReadOnly() && !mobileCardsWrap) {
    const tableWrap = container.closest('.table-container');
    if (tableWrap && tableWrap.parentNode) {
      mobileCardsWrap = document.createElement('div');
      mobileCardsWrap.id = 'orders-mobile-cards';
      mobileCardsWrap.className = 'mobile-card-list';
      tableWrap.parentNode.insertBefore(mobileCardsWrap, tableWrap);
    }
  }

  if (totalFiltered === 0) {
    const emptyMsg = isMobileReadOnly()
      ? 'No orders found. Try clearing filters or connect Drive in Settings.'
      : 'Try adjusting search terms, date ranges, or click <strong>+ Create New Indent</strong> above.';
    if (mobileCardsWrap) {
      mobileCardsWrap.innerHTML = `
        <div class="glass-card" style="text-align: center; padding: 32px 16px; color: var(--text-muted);">
          <div style="font-size: 28px; margin-bottom: 8px;">📦</div>
          <strong style="color: var(--text-primary);">No orders found</strong>
          <div style="font-size: 12px; margin-top: 4px;">${emptyMsg}</div>
        </div>
      `;
    }
    container.innerHTML = `
      <tr>
        <td colspan="7" style="text-align: center; padding: 40px; color: var(--text-muted);">
          <div style="font-size: 28px; margin-bottom: 8px;">📦</div>
          <strong>No orders match your filter criteria.</strong><br/>
          <span style="font-size: 12px;">${emptyMsg}</span>
        </td>
      </tr>
    `;
    renderOrdersPagination(0, 1, 0, 0);
    return;
  }

  const numPageSize = pageSize === 'ALL' ? totalFiltered : parseInt(pageSize, 10);
  const totalPages = numPageSize > 0 ? Math.ceil(totalFiltered / numPageSize) : 1;

  if (currentPage > totalPages) currentPage = totalPages || 1;
  if (currentPage < 1) currentPage = 1;

  const startIndex = (currentPage - 1) * numPageSize;
  const pagedOrders = pageSize === 'ALL' ? orders : orders.slice(startIndex, startIndex + numPageSize);

  if (isMobileReadOnly() && mobileCardsWrap) {
    mobileCardsWrap.innerHTML = pagedOrders.map(order => {
      const safeId = escapeHTML(order.id);
      const safeDealer = escapeHTML(order.dealerName);
      const safeBrand = escapeHTML(order.brand);
      const safeGrade = escapeHTML(order.grade);
      const truckText = order.truckNo && order.truckNo !== 'Unassigned' ? `🚚 ${escapeHTML(order.truckNo)}` : escapeHTML(order.paymentStatus || 'Cash');
      return `
        <div class="mobile-item-card">
          <div class="mobile-card-top">
            <div class="mobile-card-main">
              <div class="mobile-card-title">${safeDealer}</div>
              <div class="mobile-card-sub">${safeId} • ${escapeHTML(order.orderDate)} • ${truckText}</div>
            </div>
            <div class="mobile-card-right">
              <div class="mobile-card-amount">${formatCurrency(order.totalAmount)}</div>
              <div class="mobile-card-qty">${(order.quantityBags || 0).toLocaleString()} Bags</div>
            </div>
          </div>
          <div class="mobile-card-bottom">
            <span class="grade-tag ${getGradeClass(order.grade)}">${safeBrand} ${safeGrade}</span>
            <div class="mobile-card-actions">
              <button class="btn btn-xs btn-secondary view-invoice-btn" data-id="${safeId}">🧾 Bill</button>
              <button class="btn btn-xs btn-whatsapp share-wa-order-btn" data-id="${safeId}">💬 WA</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    mobileCardsWrap.querySelectorAll('.view-invoice-btn').forEach(btn => {
      btn.addEventListener('click', () => openInvoiceModal(btn.getAttribute('data-id')));
    });
    mobileCardsWrap.querySelectorAll('.share-wa-order-btn').forEach(btn => {
      btn.addEventListener('click', () => shareOrderInvoiceWhatsApp(btn.getAttribute('data-id')));
    });
  }

  container.innerHTML = pagedOrders.map(order => {
    const isDirect = order.godownId === 'DIRECT_PLANT';
    const safeId = escapeHTML(order.id);
    const safeDealer = escapeHTML(order.dealerName);
    const safeBrand = escapeHTML(order.brand);
    const safeGrade = escapeHTML(order.grade);
    return `
      <tr>
        <td>
          <strong style="font-family: var(--font-mono); color: var(--primary); font-size: 13px;">${safeId}</strong>
          <div style="font-size: 11px; color: var(--text-muted);">${escapeHTML(order.orderDate)}</div>
        </td>
        <td>
          <div style="font-weight: 700; color: var(--text-primary); font-size: 13.5px;">${safeDealer}</div>
          <div style="font-size: 11px; color: var(--text-muted);">
            ${isDirect ? '🏭 Direct Plant Loading' : '📦 Godown Stock'} • ${escapeHTML(order.paymentStatus || 'Cash')}
          </div>
        </td>
        <td>
          <span class="grade-tag ${getGradeClass(order.grade)}">${safeBrand} ${safeGrade}</span>
        </td>
        <td>
          <strong style="color: var(--primary); font-size: 14px;">${(order.quantityBags || 0).toLocaleString()} Bags</strong>
          <div style="font-size: 11px; color: var(--text-secondary);">${order.quantityMT} MT</div>
        </td>
        <td>
          <strong style="font-size: 14px; color: var(--text-primary);">${formatCurrency(order.totalAmount)}</strong>
          <div style="font-size: 10.5px; color: var(--text-muted);">₹${order.ratePerBag}/bag + GST</div>
        </td>
        <td>
          <div style="font-size: 12px; font-weight: 600;">${escapeHTML(order.truckNo || 'Direct Transport')}</div>
          <div style="font-size: 10.5px; font-family: monospace; color: var(--text-muted);">e-Way: ${escapeHTML(order.eWayBill || 'N/A')}</div>
        </td>
        <td>
          <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            <button class="btn btn-sm btn-secondary view-invoice-btn" data-id="${safeId}" title="Generate Official GST Tax Invoice">
              🧾 Bill
            </button>
            <button class="btn btn-sm btn-whatsapp share-wa-order-btn" data-id="${safeId}" title="Send Invoice & Dispatch Summary via WhatsApp">
              💬 WA
            </button>
            <button class="btn btn-sm btn-outline-danger cancel-order-btn" data-id="${safeId}" data-dealer="${safeDealer}" data-bags="${order.quantityBags || 0}" data-brand="${safeBrand} ${safeGrade}" data-amount="${order.totalAmount || 0}" title="Cancel & Reverse Order">
              ❌ Cancel
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Attach dynamic row events
  container.querySelectorAll('.view-invoice-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      openInvoiceModal(orderId);
    });
  });

  container.querySelectorAll('.share-wa-order-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      shareOrderInvoiceWhatsApp(orderId);
    });
  });

  container.querySelectorAll('.cancel-order-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const orderId = btn.getAttribute('data-id');
      const dealerName = btn.getAttribute('data-dealer');
      const bags = btn.getAttribute('data-bags');
      const brand = btn.getAttribute('data-brand');
      const amount = parseFloat(btn.getAttribute('data-amount')) || 0;

      const confirmMsg = `Cancel & Reverse Order ${orderId} for "${dealerName}"?\n\nThis will automatically:\n• Put ${bags} bags of ${brand} back into godown stock\n• Reverse ${formatCurrency(amount)} from ${dealerName}'s ledger balance\n• Restore customer's credit limit headroom\n\nProceed with cancellation?`;

      if (confirm(confirmMsg)) {
        try {
          await store.deleteOrder(orderId);
          window.showToast(`Order ${orderId} cancelled: ${bags} bags returned to stock & ${formatCurrency(amount)} reversed from ledger!`, 'success');
        } catch (err) {
          window.showToast(`Failed to cancel order: ${err.message}`, 'danger');
        }
      }
    });
  });

  renderOrdersPagination(totalFiltered, totalPages, startIndex, pagedOrders.length);
}

/**
 * Render Orders Pagination Controls Bar
 */
function renderOrdersPagination(totalFiltered, totalPages, startIndex, countOnPage) {
  const container = document.getElementById('orders-pagination-container');
  if (!container) return;

  if (totalFiltered === 0) {
    container.innerHTML = '';
    return;
  }

  const startDisplay = totalFiltered > 0 ? startIndex + 1 : 0;
  const endDisplay = startIndex + countOnPage;

  container.innerHTML = `
    <div class="pagination-bar">
      <div class="pagination-info">
        Showing <strong>${startDisplay}–${endDisplay}</strong> of <strong>${totalFiltered}</strong> orders
      </div>

      <div class="pagination-controls">
        <div class="pagination-page-size">
          <label for="orders-page-size-select">Per page:</label>
          <select id="orders-page-size-select" class="form-control-sm">
            <option value="15" ${pageSize == 15 ? 'selected' : ''}>15</option>
            <option value="25" ${pageSize == 25 ? 'selected' : ''}>25</option>
            <option value="50" ${pageSize == 50 ? 'selected' : ''}>50</option>
            <option value="100" ${pageSize == 100 ? 'selected' : ''}>100</option>
            <option value="ALL" ${pageSize === 'ALL' ? 'selected' : ''}>All</option>
          </select>
        </div>

        <div class="pagination-buttons">
          <button class="btn btn-sm btn-secondary page-nav-btn" data-page="1" ${currentPage === 1 ? 'disabled' : ''} title="First Page">«</button>
          <button class="btn btn-sm btn-secondary page-nav-btn" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''} title="Previous Page">‹</button>
          
          <span class="pagination-current-text">Page <strong>${currentPage}</strong> of <strong>${totalPages}</strong></span>
          
          <button class="btn btn-sm btn-secondary page-nav-btn" data-page="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''} title="Next Page">›</button>
          <button class="btn btn-sm btn-secondary page-nav-btn" data-page="${totalPages}" ${currentPage >= totalPages ? 'disabled' : ''} title="Last Page">»</button>
        </div>
      </div>
    </div>
  `;

  // Attach page size listener
  const sizeSelect = document.getElementById('orders-page-size-select');
  if (sizeSelect) {
    sizeSelect.addEventListener('change', (e) => {
      pageSize = e.target.value === 'ALL' ? 'ALL' : parseInt(e.target.value, 10);
      currentPage = 1;
      renderOrdersTable();
    });
  }

  // Attach navigation buttons
  container.querySelectorAll('.page-nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetPage = parseInt(btn.getAttribute('data-page'), 10);
      if (targetPage && targetPage >= 1 && targetPage <= totalPages) {
        currentPage = targetPage;
        renderOrdersTable();
      }
    });
  });
}

function setupOrderListeners() {
  // Search input
  const searchInput = document.getElementById('order-search-input');
  if (searchInput) {
    let orderDebounceTimer = null;
    searchInput.addEventListener('input', (e) => {
      const val = e.target.value;
      clearTimeout(orderDebounceTimer);
      orderDebounceTimer = setTimeout(() => {
        searchQuery = val;
        renderOrdersTable();
      }, 120);
    });
  }

  // Date Range Filter Inputs
  const dateFromInput = document.getElementById('order-date-from');
  const dateToInput = document.getElementById('order-date-to');
  const clearDatesBtn = document.getElementById('btn-clear-order-dates');

  if (dateFromInput) {
    dateFromInput.addEventListener('change', (e) => {
      dateFrom = e.target.value;
      currentPage = 1;
      renderOrdersTable();
    });
  }

  if (dateToInput) {
    dateToInput.addEventListener('change', (e) => {
      dateTo = e.target.value;
      currentPage = 1;
      renderOrdersTable();
    });
  }

  if (clearDatesBtn) {
    clearDatesBtn.addEventListener('click', () => {
      dateFrom = '';
      dateTo = '';
      if (dateFromInput) dateFromInput.value = '';
      if (dateToInput) dateToInput.value = '';
      currentPage = 1;
      renderOrdersTable();
    });
  }

  // Modal Setup
  const openModalBtn = document.getElementById('btn-open-new-order-modal');
  const modalOverlay = document.getElementById('new-order-modal');
  const closeModalBtn = document.getElementById('btn-close-order-modal');
  const cancelModalBtn = document.getElementById('btn-cancel-order-modal');
  const orderForm = document.getElementById('new-order-form');

  if (openModalBtn && modalOverlay) {
    openModalBtn.addEventListener('click', () => {
      let calDate = null;
      if (typeof getSelectedCalendarDate === 'function') calDate = getSelectedCalendarDate();
      if (!calDate) {
        const picker = document.getElementById('cal-date-picker-input');
        if (picker && picker.value) calDate = picker.value;
      }
      openNewOrderModal(calDate);
    });
  }

  const closeFn = () => modalOverlay && modalOverlay.classList.remove('active');
  if (closeModalBtn) closeModalBtn.addEventListener('click', closeFn);
  if (cancelModalBtn) cancelModalBtn.addEventListener('click', closeFn);

  // Modal Date input and quick chips
  const dateInput = document.getElementById('order-input-date');
  const syncBadgeText = document.getElementById('order-date-sync-text');

  function updateModalDate(dateStr, label = 'Auto-selected from Calendar') {
    if (!dateInput) return;
    dateInput.value = dateStr;
    dateInput.setAttribute('value', dateStr);
    if (syncBadgeText) {
      syncBadgeText.textContent = `${formatFriendlyDate(dateStr)} (${label})`;
    }
    const todayStr = typeof getTodayDateStr === 'function' ? getTodayDateStr() : new Date().toISOString().split('T')[0];
    const preorderCheckbox = document.getElementById('order-input-is-preorder');
    if (preorderCheckbox) {
      if (dateStr > todayStr) {
        preorderCheckbox.checked = true;
      }
    }
  }

  if (dateInput) {
    dateInput.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val) {
        updateModalDate(val, 'Custom Selected');
        if (typeof setSelectedDate === 'function') setSelectedDate(val);
      }
    });
  }

  const modalChipToday = document.getElementById('modal-chip-today');
  if (modalChipToday) {
    modalChipToday.addEventListener('click', () => {
      const today = typeof getTodayDateStr === 'function' ? getTodayDateStr() : new Date().toISOString().split('T')[0];
      updateModalDate(today, 'Today');
    });
  }

  const modalChipTomorrow = document.getElementById('modal-chip-tomorrow');
  if (modalChipTomorrow) {
    modalChipTomorrow.addEventListener('click', () => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      const tomStr = typeof formatDateYMD === 'function' ? formatDateYMD(d) : d.toISOString().split('T')[0];
      updateModalDate(tomStr, 'Tomorrow');
    });
  }

  const modalChipFuture = document.getElementById('modal-chip-future');
  if (modalChipFuture) {
    modalChipFuture.addEventListener('click', () => {
      const d = new Date();
      d.setDate(d.getDate() + 2);
      const futStr = typeof formatDateYMD === 'function' ? formatDateYMD(d) : d.toISOString().split('T')[0];
      updateModalDate(futStr, 'Day After Tomorrow');
    });
  }

  const modalChipSyncCal = document.getElementById('modal-chip-sync-cal');
  if (modalChipSyncCal) {
    modalChipSyncCal.addEventListener('click', () => {
      let calDate = null;
      if (typeof getSelectedCalendarDate === 'function') calDate = getSelectedCalendarDate();
      if (!calDate) {
        const picker = document.getElementById('cal-date-picker-input');
        if (picker && picker.value) calDate = picker.value;
      }
      if (!calDate) {
        calDate = typeof getTodayDateStr === 'function' ? getTodayDateStr() : new Date().toISOString().split('T')[0];
      }
      updateModalDate(calDate, 'Active Calendar Date');
    });
  }

  // Auto-calculation in modal
  const mtInput = document.getElementById('order-input-mt');
  const bagsInput = document.getElementById('order-input-bags');
  const brandSelect = document.getElementById('order-select-brand');
  const rateInput = document.getElementById('order-input-rate');
  const freightInput = document.getElementById('order-input-freight');
  const customerInput = document.getElementById('order-input-customer');
  const phoneInput = document.getElementById('order-input-phone');

  // Customer auto-fill phone if existing
  if (customerInput && phoneInput) {
    customerInput.addEventListener('input', () => {
      const state = store.getState();
      const val = customerInput.value.trim().toLowerCase();
      const found = (state.dealers || []).find(d => d.name.toLowerCase() === val);
      if (found && found.phone && !phoneInput.value) {
        phoneInput.value = found.phone;
      }
    });
  }

  const dispatchSourceSelect = document.getElementById('order-dispatch-source');
  const stockIndicatorEl = document.getElementById('order-stock-indicator');
  const stockErrorEl = document.getElementById('order-stock-error');
  const submitBtn = orderForm ? orderForm.querySelector('button[type="submit"]') : null;

  function updateStockAvailability() {
    if (!stockIndicatorEl) return { isValid: true, available: Infinity };

    const source = dispatchSourceSelect ? dispatchSourceSelect.value : 'GODOWN_STOCK';
    const brandVal = brandSelect ? brandSelect.value : '';
    const bags = parseInt(bagsInput ? bagsInput.value : 0, 10) || 0;

    if (source === 'DIRECT_PLANT') {
      stockIndicatorEl.innerHTML = `<span class="badge" style="background: rgba(59, 130, 246, 0.15); color: #3b82f6; font-size: 11px;">🏭 Direct Plant Delivery (Plant Trailer to Site — Unrestricted by local shop stock)</span>`;
      if (stockErrorEl) stockErrorEl.style.display = 'none';
      if (bagsInput) bagsInput.classList.remove('input-error');
      if (submitBtn) submitBtn.disabled = false;
      return { isValid: true, available: Infinity };
    }

    // Shop stock check
    const state = store.getState();
    const godown = (state.godowns || []).find(g => g.id === 'GDN-001') || (state.godowns || [])[0];
    const availableBags = (godown && godown.brands && godown.brands[brandVal]) || 0;
    const availableMT = (availableBags / 20).toFixed(1);

    if (availableBags === 0) {
      stockIndicatorEl.innerHTML = `<span class="badge" style="background: rgba(239, 68, 68, 0.15); color: var(--danger); font-size: 11px; font-weight: 700;">🛑 Out of Stock in Shop (0 Bags Available)</span>`;
      if (stockErrorEl) {
        stockErrorEl.style.display = 'block';
        stockErrorEl.textContent = `❌ Zero stock in shop! Inward stock first or choose Direct Factory Delivery.`;
      }
      if (bagsInput) bagsInput.classList.add('input-error');
      if (submitBtn) submitBtn.disabled = true;
      return { isValid: false, available: 0 };
    }

    if (bags > availableBags) {
      stockIndicatorEl.innerHTML = `<span class="badge" style="background: rgba(239, 68, 68, 0.15); color: var(--danger); font-size: 11px; font-weight: 700;">⚠️ Shop Stock: ${availableBags.toLocaleString()} Bags (${availableMT} MT)</span>`;
      if (stockErrorEl) {
        stockErrorEl.style.display = 'block';
        stockErrorEl.textContent = `❌ Insufficient stock! Requested ${bags.toLocaleString()} bags, but only ${availableBags.toLocaleString()} bags are in shop.`;
      }
      if (bagsInput) bagsInput.classList.add('input-error');
      if (submitBtn) submitBtn.disabled = true;
      return { isValid: false, available: availableBags };
    }

    const remainingAfter = availableBags - bags;
    stockIndicatorEl.innerHTML = `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: var(--success); font-size: 11px; font-weight: 700;">🟢 In Shop Stock: ${availableBags.toLocaleString()} Bags (${availableMT} MT)</span> <span style="font-size: 10.5px; color: var(--text-muted);">(${remainingAfter.toLocaleString()} bags left after sale)</span>`;
    if (stockErrorEl) stockErrorEl.style.display = 'none';
    if (bagsInput) bagsInput.classList.remove('input-error');
    if (submitBtn) submitBtn.disabled = false;
    return { isValid: true, available: availableBags };
  }

  if (mtInput && bagsInput) {
    mtInput.addEventListener('input', () => {
      const mt = Math.max(0, parseFloat(mtInput.value) || 0);
      bagsInput.value = Math.round(mt * 20);
      calculateModalSummary();
      updateStockAvailability();
    });

    bagsInput.addEventListener('input', () => {
      const bags = Math.max(0, parseInt(bagsInput.value, 10) || 0);
      mtInput.value = parseFloat((bags / 20).toFixed(3));
      calculateModalSummary();
      updateStockAvailability();
    });
  }

  if (brandSelect && rateInput) {
    brandSelect.addEventListener('change', () => {
      const selectedOption = brandSelect.options[brandSelect.selectedIndex];
      const defaultRate = selectedOption.getAttribute('data-rate') || 395;
      rateInput.value = defaultRate;
      calculateModalSummary();
      updateStockAvailability();
    });
  }

  if (dispatchSourceSelect) {
    dispatchSourceSelect.addEventListener('change', () => {
      updateStockAvailability();
    });
  }

  if (rateInput) rateInput.addEventListener('input', calculateModalSummary);
  if (freightInput) freightInput.addEventListener('input', calculateModalSummary);

  // Form Submission
  if (orderForm) {
    orderForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const state = store.getState();
      
      const customerName = document.getElementById('order-input-customer').value.trim();
      const customerPhone = (document.getElementById('order-input-phone')?.value || '').trim();
      
      if (!customerName) {
        window.showToast('Please enter customer or contractor name', 'warning');
        return;
      }

      const dispatchSource = document.getElementById('order-dispatch-source').value;
      const godownId = dispatchSource === 'DIRECT_PLANT' ? 'DIRECT_PLANT' : 'GDN-001';

      const brandVal = brandSelect.value;
      const selectedOption = brandSelect.options[brandSelect.selectedIndex];
      const brand = (selectedOption && selectedOption.dataset.brand) || brandVal.split(' ')[0];
      const grade = (selectedOption && selectedOption.dataset.grade) || brandVal.split(' ').slice(1).join(' ');

      const bags = parseInt(bagsInput.value, 10) || 0;
      const mt = parseFloat((bags / 20).toFixed(3));
      const rate = parseFloat(rateInput.value) || 0;
      const freight = Math.max(0, roundCurrency(parseFloat(freightInput.value) || 0));

      if (bags <= 0 || mt <= 0) {
        window.showToast('Quantity must be greater than 0 bags.', 'warning');
        if (bagsInput) bagsInput.focus();
        return;
      }
      if (rate <= 0) {
        window.showToast('Rate per bag must be greater than ₹0.', 'warning');
        if (rateInput) rateInput.focus();
        return;
      }

      // Enforce Shop Stock Validation
      const stockCheck = updateStockAvailability();
      if (!stockCheck.isValid) {
        window.showToast(stockErrorEl ? stockErrorEl.textContent : `Cannot sell ${bags} bags! Exceeds available shop stock.`, 'danger');
        if (bagsInput) bagsInput.focus();
        return;
      }

      const paymentTerm = document.getElementById('order-select-payment').value;
      let orderCreditDays = 30;
      if (paymentTerm.includes('7')) orderCreditDays = 7;
      else if (paymentTerm.includes('15')) orderCreditDays = 15;
      else if (paymentTerm.includes('16')) orderCreditDays = 16;
      else if (paymentTerm.includes('30')) orderCreditDays = 30;
      else if (paymentTerm.includes('45')) orderCreditDays = 45;
      else if (paymentTerm.includes('60')) orderCreditDays = 60;
      else if (paymentTerm.includes('Cash') || paymentTerm.includes('Advance')) orderCreditDays = 0;
      else if (paymentTerm.includes('Cheque')) orderCreditDays = 30;

      const settings = state.settings || {};
      const parsedGst = Number(settings.gstRate);
      const gstPct = (settings.gstRate !== undefined && settings.gstRate !== null && settings.gstRate !== '' && !isNaN(parsedGst)) ? Math.max(0, parsedGst) : 18;

      const baseAmount = roundCurrency(bags * rate);
      const taxable = roundCurrency(baseAmount + freight);
      const taxAmount = roundCurrency(taxable * (gstPct / 100));
      const totalAmount = roundCurrency(taxable + taxAmount);

      const vehicleNo = document.getElementById('order-input-truck').value.trim() || 'Direct Dispatch Trailer';
      const todayStr = typeof getTodayDateStr === 'function' ? getTodayDateStr() : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
      const orderDate = document.getElementById('order-input-date')?.value || todayStr;
      const isPreorder = (document.getElementById('order-input-is-preorder')?.checked || orderDate > todayStr) ? 1 : 0;

      const existingDealer = (state.dealers || []).find(d => d.name.toLowerCase() === customerName.toLowerCase());
      const dealerName = existingDealer ? existingDealer.name : customerName;

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.dataset.prevText = submitBtn.textContent;
        submitBtn.textContent = 'Saving Order...';
      }

      try {
        // Let backend createOrderTransaction create missing dealers atomically inside SQLite transaction
        await store.addOrder({
          dealerId: existingDealer ? existingDealer.id : undefined,
          dealerName,
          dealerPhone: customerPhone,
          paymentTermsDays: orderCreditDays,
          brand,
          grade,
          quantityMT: mt,
          quantityBags: bags,
          ratePerBag: rate,
          baseAmount,
          freightAmount: freight,
          gstRate: gstPct,
          taxAmount,
          totalAmount,
          status: 'Confirmed',
          godownId,
          truckNo: vehicleNo,
          eWayBill: '2810' + Math.floor(10000000 + Math.random() * 90000000),
          orderDate,
          paymentStatus: paymentTerm,
          isPreorder
        });

        closeFn();
        orderForm.reset();
        if (mtInput) mtInput.value = '2.5';
        if (bagsInput) bagsInput.value = '50';

        // If calendar controller is available, navigate to that order date
        if (typeof setSelectedDate === 'function') {
          setSelectedDate(orderDate);
        } else if (window.setSelectedCalendarDate) {
          window.setSelectedCalendarDate(orderDate);
        }

        window.showToast(`Order created for ${dealerName} (${bags} bags) scheduled for ${formatFriendlyDate(orderDate)}!`, 'success');
      } catch (err) {
        window.showToast(err.message || 'Order rejected due to stock limits', 'danger');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          if (submitBtn.dataset.prevText) submitBtn.textContent = submitBtn.dataset.prevText;
        }
      }
    });
  }
}

export function openNewOrderModal(targetDate = null, isPreorder = false) {
  const modalOverlay = document.getElementById('new-order-modal');
  if (!modalOverlay) return;

  let effectiveDate = targetDate;
  if (!effectiveDate && typeof getSelectedCalendarDate === 'function') {
    effectiveDate = getSelectedCalendarDate();
  }
  if (!effectiveDate) {
    const calPicker = document.getElementById('cal-date-picker-input');
    if (calPicker && calPicker.value) {
      effectiveDate = calPicker.value;
    }
  }
  if (!effectiveDate) {
    effectiveDate = typeof getTodayDateStr === 'function' ? getTodayDateStr() : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
  }

  const mtInput = document.getElementById('order-input-mt');
  const bagsInput = document.getElementById('order-input-bags');
  if (mtInput && bagsInput) {
    mtInput.value = '2.5';
    bagsInput.value = '50';
  }

  populateOrderFormDropdowns(effectiveDate);
  calculateModalSummary();

  const preorderCheckbox = document.getElementById('order-input-is-preorder');
  if (preorderCheckbox) {
    const todayStr = typeof getTodayDateStr === 'function' ? getTodayDateStr() : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
    preorderCheckbox.checked = isPreorder || (effectiveDate > todayStr);
  }

  modalOverlay.classList.add('active');
}
if (typeof window !== 'undefined') {
  window.openNewOrderModal = openNewOrderModal;
}

function populateOrderFormDropdowns(effectiveDate = null) {
  const state = store.getState();

  // Populate Customer Datalist
  const datalist = document.getElementById('dealer-datalist');
  if (datalist) {
    datalist.innerHTML = (state.dealers || []).map(d => `
      <option value="${escapeHTML(d.name)}">${d.phone ? 'Phone: ' + escapeHTML(d.phone) : ''}</option>
    `).join('');
  }

  // Populate Delivery / Billing Date
  const dateInput = document.getElementById('order-input-date');
  const syncBadgeText = document.getElementById('order-date-sync-text');

  if (dateInput && effectiveDate) {
    dateInput.value = effectiveDate;
    dateInput.setAttribute('value', effectiveDate);
  }
  if (syncBadgeText && effectiveDate) {
    const todayStr = typeof getTodayDateStr === 'function' ? getTodayDateStr() : new Date().toISOString().split('T')[0];
    const isToday = effectiveDate === todayStr;
    syncBadgeText.textContent = `${formatFriendlyDate(effectiveDate)} (${isToday ? 'Today' : 'Auto-selected from Calendar'})`;
  }

  // Populate Brands with live Shop Stock note
  const brandSelect = document.getElementById('order-select-brand');
  const godown = (state.godowns || []).find(g => g.id === 'GDN-001') || (state.godowns || [])[0];
  const brandsStock = (godown && godown.brands) || {};

  const brandsList = (state.spotPrices && state.spotPrices.length > 0) 
    ? state.spotPrices 
    : [
        { brand: 'ACC Concrete+', grade: 'OPC 53', price: 395 },
        { brand: 'Ramco Supercrete', grade: 'PPC', price: 385 },
        { brand: 'Priya Gold', grade: 'OPC 53', price: 375 },
        { brand: 'Zuari Power', grade: 'PPC', price: 365 }
      ];

  if (brandSelect) {
    brandSelect.innerHTML = brandsList.map(sp => {
      const bKey = `${sp.brand} ${sp.grade}`;
      const stockCount = brandsStock[bKey] || 0;
      const stockLabel = stockCount > 0 ? `(${stockCount} bags in shop)` : `(Out of stock in shop)`;
      return `<option value="${escapeHTML(bKey)}" data-brand="${escapeHTML(sp.brand)}" data-grade="${escapeHTML(sp.grade)}" data-rate="${sp.price}" data-stock="${stockCount}">${escapeHTML(sp.brand)} ${escapeHTML(sp.grade)} — ${stockLabel}</option>`;
    }).join('');
    
    const rateInput = document.getElementById('order-input-rate');
    if (rateInput && brandsList[0]) {
      rateInput.value = brandsList[0].price;
    }
  }

  // Trigger live stock availability update
  const dispatchSource = document.getElementById('order-dispatch-source');
  if (dispatchSource) {
    dispatchSource.dispatchEvent(new Event('change'));
  }
}

function calculateModalSummary() {
  const bags = Math.max(0, parseInt(document.getElementById('order-input-bags')?.value, 10) || 0);
  const rate = Math.max(0, parseFloat(document.getElementById('order-input-rate')?.value) || 0);
  const freight = Math.max(0, roundCurrency(parseFloat(document.getElementById('order-input-freight')?.value) || 0));

  const settings = store.getState().settings || {};
  const parsedGst = Number(settings.gstRate);
  const gstPct = (settings.gstRate !== undefined && settings.gstRate !== null && settings.gstRate !== '' && !isNaN(parsedGst)) ? Math.max(0, parsedGst) : 18;

  const base = roundCurrency(bags * rate);
  const taxable = roundCurrency(base + freight);
  const gst = roundCurrency(taxable * (gstPct / 100));
  const grandTotal = roundCurrency(taxable + gst);

  const baseEl = document.getElementById('order-calc-base');
  const gstEl = document.getElementById('order-calc-gst');
  const totalEl = document.getElementById('order-calc-total');

  if (baseEl) baseEl.textContent = formatCurrency(base);
  if (gstEl) gstEl.textContent = `${formatCurrency(gst)} (${gstPct}% GST)`;
  if (totalEl) totalEl.textContent = formatCurrency(grandTotal);
}
