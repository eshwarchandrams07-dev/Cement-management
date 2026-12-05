/**
 * Nandi Traders - Sales Calendar & Daily Billing Audit Controller
 * Allows the business owner to inspect bags sold, total tonnage, revenue,
 * brand-wise breakdown, and all generated tax bills for any chosen date.
 */

import { store, isMobileReadOnly, resolveOrderGstRate, escapeHTML } from './state.js';
import { formatCurrency, getGradeClass } from './dashboard.js';
import { openInvoiceModal } from './invoicing.js';
import { shareOrderInvoiceWhatsApp } from './whatsapp.js';

let selectedDate = getTodayDateStr();
let viewingYear = new Date().getFullYear();
let viewingMonth = new Date().getMonth(); // 0-indexed

export function initSalesCalendar() {
  setupCalendarListeners();
  renderSalesCalendar();
  store.subscribe(renderSalesCalendar);
}

export function getTodayDateStr() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateYMD(d) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getSelectedCalendarDate() {
  return selectedDate;
}

export function setSelectedDate(dateStr) {
  if (!dateStr) return;
  selectedDate = dateStr;
  const [y, m] = dateStr.split('-').map(Number);
  viewingYear = y;
  viewingMonth = m - 1;
  renderSalesCalendar();
}
export function openOrderForCalendarDate(targetDate = null) {
  const d = targetDate || selectedDate || getTodayDateStr();
  if (typeof window.openNewOrderModal === 'function') {
    window.openNewOrderModal(d);
  } else {
    const btn = document.getElementById('btn-open-new-order-modal');
    if (btn) btn.click();
  }
}

if (typeof window !== 'undefined') {
  window.setSelectedCalendarDate = setSelectedDate;
  window.getSelectedCalendarDate = getSelectedCalendarDate;
  window.openOrderForCalendarDate = openOrderForCalendarDate;
  window.getCalendarViewingYear = () => viewingYear;
  window.getCalendarViewingMonth = () => viewingMonth;
}

function setupCalendarListeners() {
  // Navigation: Previous & Next Month
  const prevBtn = document.getElementById('btn-cal-prev');
  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      viewingMonth--;
      if (viewingMonth < 0) {
        viewingMonth = 11;
        viewingYear--;
      }
      renderSalesCalendar();
    });
  }

  const nextBtn = document.getElementById('btn-cal-next');
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      viewingMonth++;
      if (viewingMonth > 11) {
        viewingMonth = 0;
        viewingYear++;
      }
      renderSalesCalendar();
    });
  }

  // Today Button
  const todayBtn = document.getElementById('btn-cal-today');
  if (todayBtn) {
    todayBtn.addEventListener('click', () => {
      const today = getTodayDateStr();
      setSelectedDate(today);
    });
  }

  // Full Width / Split View Toggle Button
  const expandBtn = document.getElementById('btn-toggle-cal-expand');
  const calLayout = document.querySelector('.sales-calendar-layout');
  if (expandBtn && calLayout) {
    // Always stack calendar cleanly on mobile read-only screens
    const savedLayout = isMobileReadOnly() ? 'stacked' : localStorage.getItem('cal_layout_preference');
    if (savedLayout === 'stacked') {
      calLayout.classList.add('cal-layout-stacked');
      calLayout.classList.remove('cal-layout-split');
      expandBtn.textContent = '⇥ Split View';
      expandBtn.classList.remove('btn-outline-secondary');
      expandBtn.classList.add('btn-primary');
      expandBtn.title = 'Switch to Side-by-Side Split View';
    } else {
      calLayout.classList.add('cal-layout-split');
      calLayout.classList.remove('cal-layout-stacked');
      expandBtn.textContent = '↔ Full Width';
      expandBtn.classList.remove('btn-primary');
      expandBtn.classList.add('btn-outline-secondary');
      expandBtn.title = 'Expand Calendar to Full Width';
    }

    expandBtn.addEventListener('click', () => {
      const willBeStacked = !calLayout.classList.contains('cal-layout-stacked');
      if (willBeStacked) {
        calLayout.classList.add('cal-layout-stacked');
        calLayout.classList.remove('cal-layout-split');
        expandBtn.textContent = '⇥ Split View';
        expandBtn.classList.remove('btn-outline-secondary');
        expandBtn.classList.add('btn-primary');
        expandBtn.title = 'Switch to Side-by-Side Split View';
        localStorage.setItem('cal_layout_preference', 'stacked');
      } else {
        calLayout.classList.remove('cal-layout-stacked');
        calLayout.classList.add('cal-layout-split');
        expandBtn.textContent = '↔ Full Width';
        expandBtn.classList.remove('btn-primary');
        expandBtn.classList.add('btn-outline-secondary');
        expandBtn.title = 'Expand Calendar to Full Width';
        localStorage.setItem('cal_layout_preference', 'split');
      }
    });
  }

  // Native Date Picker Input
  const datePickerInput = document.getElementById('cal-date-picker-input');
  if (datePickerInput) {
    datePickerInput.addEventListener('change', (e) => {
      if (e.target.value) {
        setSelectedDate(e.target.value);
      }
    });
  }

  // Quick Date Chips
  const chipToday = document.getElementById('chip-cal-today');
  if (chipToday) {
    chipToday.addEventListener('click', () => setSelectedDate(getTodayDateStr()));
  }

  const chipYesterday = document.getElementById('chip-cal-yesterday');
  if (chipYesterday) {
    chipYesterday.addEventListener('click', () => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      setSelectedDate(formatDateYMD(d));
    });
  }

  const chipTomorrow = document.getElementById('chip-cal-tomorrow');
  if (chipTomorrow) {
    chipTomorrow.addEventListener('click', () => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      setSelectedDate(formatDateYMD(d));
    });
  }

  const chipFuture = document.getElementById('chip-cal-future');
  if (chipFuture) {
    chipFuture.addEventListener('click', () => {
      const d = new Date();
      d.setDate(d.getDate() + 2);
      setSelectedDate(formatDateYMD(d));
    });
  }

  const toolbarOrderBtn = document.getElementById('btn-cal-toolbar-order');
  if (toolbarOrderBtn) {
    toolbarOrderBtn.addEventListener('click', (e) => {
      e.preventDefault();
      openOrderForCalendarDate(selectedDate);
    });
  }
}

export function renderSalesCalendar() {
  const calendarSection = document.getElementById('view-daily-sales');
  if (!calendarSection) return;

  const state = store.getState();
  const orders = state.orders || [];

  // Group all orders by orderDate
  const salesByDate = {};
  orders.forEach(order => {
    const d = order.orderDate;
    if (!d) return;
    if (!salesByDate[d]) {
      salesByDate[d] = {
        totalBags: 0,
        totalMT: 0,
        totalRevenue: 0,
        orders: [],
        brandMap: {}
      };
    }
    salesByDate[d].totalBags += (order.quantityBags || 0);
    salesByDate[d].totalMT += (order.quantityMT || 0);
    salesByDate[d].totalRevenue += (order.totalAmount || 0);
    salesByDate[d].orders.push(order);

    const brandKey = order.brand || 'Other';
    salesByDate[d].brandMap[brandKey] = (salesByDate[d].brandMap[brandKey] || 0) + (order.quantityBags || 0);
  });

  // 1. Update Month Header and Date Picker Input
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const monthTitleEl = document.getElementById('cal-month-title');
  if (monthTitleEl) {
    monthTitleEl.textContent = `${monthNames[viewingMonth]} ${viewingYear}`;
  }

  const datePickerInput = document.getElementById('cal-date-picker-input');
  if (datePickerInput) {
    datePickerInput.value = selectedDate;
  }

  // 2. Render Calendar Days Grid
  renderCalendarDays(salesByDate);

  // 3. Render Daily Sales & Invoices for selectedDate
  renderDailyDetails(selectedDate, salesByDate[selectedDate]);
}

function renderCalendarDays(salesByDate) {
  const grid = document.getElementById('cal-days-grid');
  if (!grid) return;

  const todayStr = getTodayDateStr();

  // First day of month (0 = Sun, 1 = Mon...)
  const firstDayIndex = new Date(viewingYear, viewingMonth, 1).getDay();
  // Total days in this month
  const daysInMonth = new Date(viewingYear, viewingMonth + 1, 0).getDate();
  // Total days in previous month
  const prevMonthDays = new Date(viewingYear, viewingMonth, 0).getDate();

  let html = '';

  // Leading days from previous month
  for (let i = firstDayIndex - 1; i >= 0; i--) {
    const dayNum = prevMonthDays - i;
    const prevMonthNum = viewingMonth === 0 ? 12 : viewingMonth;
    const prevYearNum = viewingMonth === 0 ? viewingYear - 1 : viewingYear;
    const dateStr = `${prevYearNum}-${String(prevMonthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    html += createDayCell(dayNum, dateStr, true, salesByDate, todayStr);
  }

  // Days of current month
  for (let day = 1; day <= daysInMonth; day++) {
    const currentMonthNum = viewingMonth + 1;
    const dateStr = `${viewingYear}-${String(currentMonthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    html += createDayCell(day, dateStr, false, salesByDate, todayStr);
  }

  // Trailing days from next month to fill grid (42 cells total for 6 rows)
  const totalRendered = firstDayIndex + daysInMonth;
  const trailingDays = totalRendered % 7 === 0 ? 0 : 7 - (totalRendered % 7);
  for (let nextDay = 1; nextDay <= trailingDays; nextDay++) {
    const nextMonthNum = viewingMonth === 11 ? 1 : viewingMonth + 2;
    const nextYearNum = viewingMonth === 11 ? viewingYear + 1 : viewingYear;
    const dateStr = `${nextYearNum}-${String(nextMonthNum).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`;
    html += createDayCell(nextDay, dateStr, true, salesByDate, todayStr);
  }

  grid.innerHTML = html;

  // Add click & double-click listeners to all day cells
  grid.querySelectorAll('.cal-day-cell').forEach(cell => {
    cell.addEventListener('click', () => {
      const d = cell.getAttribute('data-date');
      if (d) {
        setSelectedDate(d);
      }
    });
    cell.addEventListener('dblclick', () => {
      if (isMobileReadOnly()) return;
      const d = cell.getAttribute('data-date');
      if (d) {
        setSelectedDate(d);
        if (window.openNewOrderModal) {
          window.openNewOrderModal(d);
        }
      }
    });
  });
}

function createDayCell(dayNum, dateStr, isMuted, salesByDate, todayStr) {
  const isSelected = dateStr === selectedDate;
  const isToday = dateStr === todayStr;
  const isFuture = dateStr > todayStr;
  const dayData = salesByDate[dateStr];
  const hasSales = dayData && dayData.totalBags > 0;

  let classes = 'cal-day-cell';
  if (isMuted) classes += ' cal-day-muted';
  if (isSelected) classes += ' cal-day-selected';
  if (isToday) classes += ' cal-day-today';
  if (hasSales) classes += ' cal-day-has-sales';
  if (isFuture) classes += ' cal-day-future';

  let salesBadge = '';
  if (hasSales) {
    const bagText = dayData.totalBags >= 1000 
      ? `${(dayData.totalBags / 1000).toFixed(1)}k` 
      : `${dayData.totalBags}`;
    const pillClass = isFuture ? 'cal-sales-pill cal-pill-future' : 'cal-sales-pill';
    const icon = isFuture ? '⏳' : '🛍️';
    salesBadge = `
      <div class="cal-badge-wrap">
        <span class="${pillClass}" title="${dayData.totalBags.toLocaleString()} bags (${dayData.orders.length} orders${isFuture ? ' - Advance' : ''})">
          ${icon} ${bagText}
        </span>
      </div>
    `;
  }

  return `
    <div class="${classes}" data-date="${dateStr}" title="${dateStr}${hasSales ? `: ${dayData.totalBags} bags${isFuture ? ' (Advance Booking)' : ' sold'}` : ''}">
      <div class="cal-day-header">
        <span class="cal-day-number">${dayNum}</span>
        ${isToday ? '<span class="cal-today-tag">Today</span>' : (isFuture && hasSales ? '<span class="cal-future-tag">Advance</span>' : '')}
      </div>
      ${salesBadge}
    </div>
  `;
}

function formatFriendlyDate(dateStr) {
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

export function formatFriendlyDateShort(dateStr) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
  } catch (e) {
    return dateStr;
  }
}

function renderDailyDetails(dateStr, dayData) {
  // Update Date Header
  const dateTitle = document.getElementById('cal-selected-date-title');
  if (dateTitle) {
    dateTitle.textContent = formatFriendlyDate(dateStr);
  }

  const dateSub = document.getElementById('cal-selected-date-sub');
  const isFuture = dateStr > getTodayDateStr();
  if (dateSub) {
    if (dayData && dayData.orders.length > 0) {
      dateSub.textContent = isFuture
        ? `Scheduled advance bookings and future delivery commitments for this date.`
        : `Showing all cement dispatches and GST tax invoices generated on this date.`;
    } else {
      dateSub.textContent = isFuture
        ? `No advance orders scheduled yet for this future date.`
        : `No trading or dispatches registered for this date.`;
    }
  }

  // Update Audit Card Action Button
  const auditAddBtn = document.getElementById('btn-cal-audit-add-order');
  if (auditAddBtn) {
    auditAddBtn.textContent = `➕ ${isFuture ? 'Pre-Book for ' : 'Add Bill for '} ${formatFriendlyDateShort(dateStr)}`;
    auditAddBtn.onclick = (e) => {
      e?.preventDefault?.();
      openOrderForCalendarDate(dateStr);
    };
  }

  // Update KPI Metric Cards
  const bagsEl = document.getElementById('cal-metric-bags');
  const mtEl = document.getElementById('cal-metric-mt');
  const revenueEl = document.getElementById('cal-metric-revenue');
  const ordersCountEl = document.getElementById('cal-metric-orders-count');
  const brandPillsEl = document.getElementById('cal-metric-brand-breakdown');

  const totalBags = dayData ? dayData.totalBags : 0;
  const totalMT = Number((totalBags / 20).toFixed(3));
  const totalRevenue = dayData ? dayData.totalRevenue : 0;
  const orderCount = dayData ? dayData.orders.length : 0;

  if (bagsEl) bagsEl.textContent = `${totalBags.toLocaleString()} Bags`;
  if (mtEl) mtEl.textContent = `${totalMT.toFixed(1)} MT`;
  if (revenueEl) revenueEl.textContent = formatCurrency(totalRevenue);
  if (ordersCountEl) ordersCountEl.textContent = `${orderCount} ${orderCount === 1 ? 'Bill' : 'Bills'}`;

  // Brand Breakdown Pills
  if (brandPillsEl) {
    if (dayData && Object.keys(dayData.brandMap).length > 0) {
      brandPillsEl.innerHTML = Object.entries(dayData.brandMap).map(([brand, bags]) => {
        const pct = totalBags > 0 ? Math.round((bags / totalBags) * 100) : 0;
        return `
          <span class="brand-share-chip">
            <strong>${escapeHTML(brand)}:</strong> ${bags.toLocaleString()} bags <span class="share-pct">(${pct}%)</span>
          </span>
        `;
      }).join('');
    } else {
      brandPillsEl.innerHTML = `<span style="font-size: 12px; color: var(--text-muted);">No brand sales on this date</span>`;
    }
  }

  // Render Table or Zero-State
  const billsContainer = document.getElementById('cal-bills-list-container');
  if (!billsContainer) return;

  if (!dayData || dayData.orders.length === 0) {
    const isFuture = dateStr > getTodayDateStr();
    billsContainer.innerHTML = `
      <div class="cal-empty-state">
        <div class="empty-icon">${isFuture ? '⏳' : '📦'}</div>
        <h4 style="margin: 0 0 6px 0; font-size: 16px; color: var(--text-primary);">
          ${isFuture ? 'No Advance Bookings on ' : 'No Bills on '} ${formatFriendlyDate(dateStr)}
        </h4>
        <p style="margin: 0 0 16px 0; font-size: 13px; color: var(--text-muted); max-width: 440px;">
          ${isFuture
            ? (isMobileReadOnly() ? 'No advance bookings scheduled for this date in the loaded snapshot.' : 'Customer needs cement on this future date? Pre-book their delivery now to reserve cement stock and generate their bill in advance.')
            : (isMobileReadOnly() ? 'Zero cement bags were billed or dispatched on this day. Select another active date on the calendar above.' : 'Zero cement bags were billed or dispatched on this day. Select another active date on the calendar above or record a new order.')}
        </p>
        ${isMobileReadOnly() ? '' : `<button class="btn btn-sm btn-primary" id="btn-cal-book-order">
          ➕ ${isFuture ? 'Pre-Book Cement Order for ' + formatFriendlyDate(dateStr) : 'Book New Cement Order'}
        </button>`}
      </div>
    `;

    const bookBtn = document.getElementById('btn-cal-book-order');
    if (bookBtn) {
      bookBtn.addEventListener('click', (e) => {
        e?.preventDefault?.();
        openOrderForCalendarDate(dateStr);
      });
    }
    return;
  }

  const state = store.getState();

  if (isMobileReadOnly()) {
    billsContainer.innerHTML = `
      <div class="mobile-card-list">
        ${dayData.orders.map(order => {
          const invYear = order.orderDate && /^\d{4}/.test(order.orderDate) ? order.orderDate.slice(2, 4) : String(new Date().getFullYear()).slice(-2);
          const invNo = `INV-${invYear}/${String(order.id || '').replace('ORD-', '')}`;
          const safeId = escapeHTML(order.id);
          return `
            <div class="mobile-item-card">
              <div class="mobile-card-top">
                <div class="mobile-card-main">
                  <div class="mobile-card-title">${escapeHTML(order.dealerName)}</div>
                  <div class="mobile-card-sub">${escapeHTML(invNo)} • ${escapeHTML(order.paymentStatus || 'Cash')}</div>
                </div>
                <div class="mobile-card-right">
                  <div class="mobile-card-amount">${formatCurrency(order.totalAmount || 0)}</div>
                  <div class="mobile-card-qty">${(order.quantityBags || 0).toLocaleString()} Bags</div>
                </div>
              </div>
              <div class="mobile-card-bottom">
                <span class="grade-tag ${getGradeClass(order.grade)}">${escapeHTML(order.brand)} ${escapeHTML(order.grade)}</span>
                <div class="mobile-card-actions">
                  <button class="btn btn-xs btn-secondary btn-cal-view-invoice" data-order-id="${safeId}">🧾 Bill</button>
                  <button class="btn btn-xs btn-whatsapp btn-cal-share-wa" data-order-id="${safeId}">💬 WA</button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else {
    // Table of all bills
    const rowsHtml = dayData.orders.map(order => {
      const invYear = order.orderDate && /^\d{4}/.test(order.orderDate) ? order.orderDate.slice(2, 4) : String(new Date().getFullYear()).slice(-2);
      const invNo = `INV-${invYear}/${String(order.id || '').replace('ORD-', '')}`;
      const orderGstPct = resolveOrderGstRate(order, state.settings);
      const safeId = escapeHTML(order.id);

      return `
        <tr>
          <td>
            <div style="font-weight: 800; color: var(--accent); font-family: monospace; font-size: 13px;">${escapeHTML(invNo)}</div>
            <div style="font-size: 11px; color: var(--text-muted);">${safeId}</div>
          </td>
          <td>
            <div style="font-weight: 700; color: var(--text-primary);">${escapeHTML(order.dealerName)}</div>
            <div style="font-size: 11px; color: var(--text-muted);">Payment: <strong>${escapeHTML(order.paymentStatus || 'Cash / Immediate UPI')}</strong></div>
          </td>
          <td>
            <div style="font-weight: 700; color: var(--text-primary);">${escapeHTML(order.brand)} ${escapeHTML(order.grade)}</div>
            <div style="font-size: 11px; color: var(--text-muted);">Rate: ₹${order.ratePerBag}/bag</div>
          </td>
          <td>
            <div style="font-weight: 800; color: var(--accent); font-size: 14px;">
              ${(order.quantityBags || 0).toLocaleString()} <span style="font-size: 11px; font-weight: 600; color: var(--text-muted);">Bags</span>
            </div>
            <div style="font-size: 11px; color: var(--text-muted);">${(order.quantityMT || 0)} MT</div>
          </td>
          <td>
            <div style="font-weight: 800; color: var(--text-primary); font-size: 14px;">
              ${formatCurrency(order.totalAmount || 0)}
            </div>
            <div style="font-size: 10px; color: var(--text-muted);">Incl. ${orderGstPct}% GST (₹${(order.taxAmount || 0).toLocaleString()})</div>
          </td>
          <td>
            <div style="font-size: 12px; font-weight: 600; color: var(--text-primary);">🚛 ${escapeHTML(order.truckNo || 'Unassigned')}</div>
            <div style="font-size: 10px; font-family: monospace; color: var(--text-muted);">e-Way: ${escapeHTML(order.eWayBill || 'N/A')}</div>
          </td>
          <td>
            <div style="display: flex; gap: 6px; justify-content: flex-end;">
              <button class="btn btn-sm btn-outline-primary btn-cal-view-invoice" data-order-id="${safeId}" title="View & Print Official GST Tax Invoice">
                🧾 View Bill
              </button>
              <button class="btn btn-sm btn-outline-secondary btn-cal-share-wa" data-order-id="${safeId}" title="Share Invoice on WhatsApp">
                💬
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    billsContainer.innerHTML = `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Tax Invoice / Order</th>
              <th>Dealer / Consignee</th>
              <th>Brand & Grade</th>
              <th>Bags Sold</th>
              <th>Invoice Total (₹)</th>
              <th>Dispatch Vehicle</th>
              <th style="text-align: right;">Bill Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;
  }

  // Attach button listeners
  billsContainer.querySelectorAll('.btn-cal-view-invoice').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-order-id');
      if (orderId) openInvoiceModal(orderId);
    });
  });

  billsContainer.querySelectorAll('.btn-cal-share-wa').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-order-id');
      if (orderId) shareOrderInvoiceWhatsApp(orderId);
    });
  });
}
