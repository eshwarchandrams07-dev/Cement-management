/**
 * Nandi Traders - Receivables Aging Engine
 * Computes FIFO-based aging buckets (0-7 days, 8-15 days, 16+ days)
 * for customer credit and outstanding dues.
 */

import { formatCurrency } from './dashboard.js';
import { roundCurrency, isCreditOrderPaymentStatus, matchesDealerRecord } from './state.js';

function parseLocalDate(dateInput) {
  if (dateInput instanceof Date) {
    const d = new Date(dateInput.getTime());
    d.setHours(0, 0, 0, 0);
    return d;
  }
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput.trim())) {
    const [y, m, d] = dateInput.trim().slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const d = dateInput ? new Date(dateInput) : new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Resolves effective credit term days for an order given its paymentStatus and dealer default.
 */
export function resolveOrderCreditDays(paymentStatus, defaultCreditDays = 30) {
  const parsedDefault = parseInt(defaultCreditDays, 10);
  const safeDefault = isNaN(parsedDefault) ? 30 : Math.max(0, parsedDefault);
  const ps = String(paymentStatus || '').toLowerCase();

  if (!isCreditOrderPaymentStatus(ps)) {
    if (ps.includes('cash') || ps.includes('immediate') || ps.includes('advance') || ps.includes('upi') || ps.includes('paid')) {
      return 0;
    }
  }
  if (/16\+/.test(ps)) {
    return safeDefault >= 16 ? safeDefault : 16;
  }
  const daysMatch = ps.match(/(\d+)\s*(?:days?|d)\b/i);
  if (daysMatch) {
    return parseInt(daysMatch[1], 10);
  }
  return safeDefault;
}

/**
 * Computes chronological FIFO settlement allocation across a dealer's credit orders.
 */
export function allocateDealerCreditOrdersFIFO(dealer, orders = [], referenceDate = null) {
  const balance = Math.max(0, roundCurrency(dealer ? dealer.outstandingBalance : 0));
  const refDate = parseLocalDate(referenceDate);
  const defaultCreditDays = dealer?.creditDays ?? 30;

  const dealerOrders = (orders || []).filter(o =>
    matchesDealerRecord(o, dealer?.id, dealer?.name)
  );

  const creditOrders = dealerOrders.filter(o => isCreditOrderPaymentStatus(o.paymentStatus));

  // Sort chronologically ascending (oldest first for FIFO allocation)
  creditOrders.sort((a, b) => {
    const dateDiff = parseLocalDate(a.orderDate).getTime() - parseLocalDate(b.orderDate).getTime();
    if (dateDiff !== 0) return dateDiff;
    const cA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const cB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (cA && cB && cA !== cB) return cA - cB;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  const totalCreditBilled = creditOrders.reduce((sum, o) => sum + (parseFloat(o.totalAmount) || 0), 0);
  let paymentsApplied = balance <= 0 ? totalCreditBilled : Math.max(0, totalCreditBilled - balance);

  const allocations = [];
  for (const order of creditOrders) {
    const orderAmt = parseFloat(order.totalAmount) || 0;
    if (orderAmt <= 0) continue;

    let paidAmount = 0;
    let unpaidAmount = 0;
    if (paymentsApplied >= orderAmt) {
      paidAmount = orderAmt;
      paymentsApplied -= orderAmt;
    } else {
      paidAmount = paymentsApplied;
      unpaidAmount = orderAmt - paymentsApplied;
      paymentsApplied = 0;
    }

    const oDate = parseLocalDate(order.orderDate);
    const ageDays = Math.max(0, Math.round((refDate.getTime() - oDate.getTime()) / (1000 * 60 * 60 * 24)));
    const termDays = resolveOrderCreditDays(order.paymentStatus, defaultCreditDays);
    const daysPastDue = ageDays - termDays;
    const settlementState = unpaidAmount <= 0.01 ? 'PAID' : (paidAmount > 0.01 ? 'PARTIAL' : 'UNPAID');

    allocations.push({
      order,
      orderAmt,
      paidAmount: roundCurrency(paidAmount),
      unpaidAmount: roundCurrency(unpaidAmount),
      settlementState,
      ageDays,
      termDays,
      daysPastDue
    });
  }

  return { balance, allocations };
}

/**
 * Calculate FIFO Receivables Aging for a given customer.
 * 
 * @param {Object} dealer Customer/Dealer record with outstandingBalance, creditDays
 * @param {Array} orders Array of orders in the application state
 * @param {String|Date} referenceDate Optional reference date (default: today)
 * @returns {Object} Aging breakdown: { bucket_0_7, bucket_8_15, bucket_16_plus, total, overdueAmount, hasPastDue, hasOverdue16, hasOverdue8 }
 */
export function calculateCustomerAging(dealer, orders = [], referenceDate = null) {
  const balance = Math.max(0, roundCurrency(dealer ? dealer.outstandingBalance : 0));
  if (balance < 0.01) {
    return {
      bucket_0_7: 0,
      bucket_8_15: 0,
      bucket_16_plus: 0,
      // Backward compatibility aliases
      bucket_0_30: 0,
      bucket_31_60: 0,
      bucket_60_plus: 0,
      total: 0,
      overdueAmount: 0,
      overdue16PlusAmount: 0,
      hasPastDue: false,
      hasOverdue16: false,
      hasOverdue8: false,
      hasOverdue60: false,
      hasOverdue31: false
    };
  }

  const { allocations } = allocateDealerCreditOrdersFIFO(dealer, orders, referenceDate);

  let b0_7 = 0;
  let b8_15 = 0;
  let b16_plus = 0;
  let overdueAmt = 0;
  let overdue16PlusAmt = 0;

  for (const item of allocations) {
    if (item.unpaidAmount <= 0) continue;

    if (item.ageDays <= 7) {
      b0_7 += item.unpaidAmount;
    } else if (item.ageDays <= 15) {
      b8_15 += item.unpaidAmount;
    } else {
      b16_plus += item.unpaidAmount;
    }

    if (item.daysPastDue > 0) {
      overdueAmt += item.unpaidAmount;
      if (item.ageDays > 15) {
        overdue16PlusAmt += item.unpaidAmount;
      }
    }
  }

  // Pre-existing legacy debt exceeding recorded orders belongs to the oldest bucket (16+) and is past due
  const accounted = b0_7 + b8_15 + b16_plus;
  if (balance > accounted) {
    const legacyGap = balance - accounted;
    b16_plus += legacyGap;
    overdueAmt += legacyGap;
    overdue16PlusAmt += legacyGap;
  }

  // Exact integer rupee alignment without collapsing aging buckets
  b0_7 = Math.max(0, Math.round(b0_7));
  b8_15 = Math.max(0, Math.round(b8_15));
  b16_plus = Math.max(0, Math.round(b16_plus));

  const targetBalance = Math.max(0, Math.round(balance));
  const diff = targetBalance - (b0_7 + b8_15 + b16_plus);
  if (diff > 0) {
    if (b16_plus > 0) b16_plus += diff;
    else if (b8_15 > 0) b8_15 += diff;
    else b0_7 += diff;
  } else if (diff < 0) {
    let rem = -diff;
    const d0 = Math.min(b0_7, rem);
    b0_7 -= d0;
    rem -= d0;
    const d8 = Math.min(b8_15, rem);
    b8_15 -= d8;
    rem -= d8;
    const d16 = Math.min(b16_plus, rem);
    b16_plus -= d16;
  }

  const roundedOverdue = Math.min(targetBalance, Math.max(0, Math.round(overdueAmt)));
  const roundedOverdue16 = Math.min(b16_plus, Math.max(0, Math.round(overdue16PlusAmt)));

  return {
    bucket_0_7: b0_7,
    bucket_8_15: b8_15,
    bucket_16_plus: b16_plus,
    // Backward compatibility aliases
    bucket_0_30: b0_7,
    bucket_31_60: b8_15,
    bucket_60_plus: b16_plus,
    total: targetBalance,
    overdueAmount: roundedOverdue,
    overdue16PlusAmount: roundedOverdue16,
    hasPastDue: roundedOverdue > 0,
    hasOverdue16: roundedOverdue16 > 0,
    hasOverdue8: b8_15 > 0,
    hasOverdue60: roundedOverdue16 > 0,
    hasOverdue31: b8_15 > 0
  };
}

/**
 * Get the aging category and days overdue for an individual order.
 */
export function getOrderAgingInfo(orderDateStr, referenceDate = null) {
  if (!orderDateStr) return { days: 0, label: '0–7 Days', badgeClass: 'aging-badge-0-7', bucket: '0-7' };

  const refDate = parseLocalDate(referenceDate);
  const oDate = parseLocalDate(orderDateStr);

  const days = Math.max(0, Math.round((refDate.getTime() - oDate.getTime()) / (1000 * 60 * 60 * 24)));

  if (days <= 7) {
    return { days, label: `${days}d (0–7d)`, badgeClass: 'aging-badge-0-7', bucket: '0-7' };
  } else if (days <= 15) {
    return { days, label: `${days}d (8–15d)`, badgeClass: 'aging-badge-8-15', bucket: '8-15' };
  } else {
    return { days, label: `${days}d (16+d Overdue)`, badgeClass: 'aging-badge-16-plus', bucket: '16+' };
  }
}

/**
 * Render a 3-segment stacked distribution progress bar.
 */
export function renderAgingBarHTML(aging) {
  if (!aging || aging.total <= 0) {
    return `<div class="aging-bar-empty">No outstanding balance</div>`;
  }

  const b0_7 = aging.bucket_0_7 !== undefined ? aging.bucket_0_7 : (aging.bucket_0_30 || 0);
  const b8_15 = aging.bucket_8_15 !== undefined ? aging.bucket_8_15 : (aging.bucket_31_60 || 0);
  const b16_plus = aging.bucket_16_plus !== undefined ? aging.bucket_16_plus : (aging.bucket_60_plus || 0);

  const pct0 = Math.round((b0_7 / aging.total) * 100);
  const pct8 = Math.round((b8_15 / aging.total) * 100);
  const pct16 = Math.max(0, 100 - pct0 - pct8);

  return `
    <div class="aging-meter-bar" title="Aging Breakdown: 0-7d: ${pct0}%, 8-15d: ${pct8}%, 16+d: ${pct16}%">
      ${b0_7 > 0 ? `<div class="aging-meter-seg seg-0-7" style="width: ${pct0}%;"></div>` : ''}
      ${b8_15 > 0 ? `<div class="aging-meter-seg seg-8-15" style="width: ${pct8}%;"></div>` : ''}
      ${b16_plus > 0 ? `<div class="aging-meter-seg seg-16-plus" style="width: ${pct16}%;"></div>` : ''}
    </div>
  `;
}

/**
 * Render a compact 3-column aging bucket grid.
 */
export function renderAgingGridHTML(aging, compact = false) {
  const b0_7 = aging.bucket_0_7 !== undefined ? aging.bucket_0_7 : (aging.bucket_0_30 || 0);
  const b8_15 = aging.bucket_8_15 !== undefined ? aging.bucket_8_15 : (aging.bucket_31_60 || 0);
  const b16_plus = aging.bucket_16_plus !== undefined ? aging.bucket_16_plus : (aging.bucket_60_plus || 0);

  const is16Urgent = b16_plus > 0;
  const is8Due = b8_15 > 0;

  return `
    <div class="aging-bucket-grid ${compact ? 'compact' : ''}">
      <div class="aging-bucket-col aging-0-7">
        <div class="aging-bucket-label">0–7 Days</div>
        <div class="aging-bucket-val">${formatCurrency(b0_7)}</div>
      </div>
      <div class="aging-bucket-col aging-8-15 ${is8Due ? 'has-due' : ''}">
        <div class="aging-bucket-label">8–15 Days</div>
        <div class="aging-bucket-val">${formatCurrency(b8_15)}</div>
      </div>
      <div class="aging-bucket-col aging-16-plus ${is16Urgent ? 'is-urgent' : ''}">
        <div class="aging-bucket-label">16+ Days</div>
        <div class="aging-bucket-val">${formatCurrency(b16_plus)}</div>
      </div>
    </div>
  `;
}
