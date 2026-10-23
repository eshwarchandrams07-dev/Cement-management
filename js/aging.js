/**
 * Nandi Traders - Receivables Aging Engine
 * Computes FIFO-based aging buckets (0-7 days, 8-15 days, 16+ days)
 * for customer credit and outstanding dues.
 */

import { formatCurrency } from './dashboard.js';

/**
 * Calculate FIFO Receivables Aging for a given customer.
 * 
 * @param {Object} dealer Customer/Dealer record with outstandingBalance, creditDays
 * @param {Array} orders Array of orders in the application state
 * @param {String|Date} referenceDate Optional reference date (default: today)
 * @returns {Object} Aging breakdown: { bucket_0_7, bucket_8_15, bucket_16_plus, total, hasOverdue16, hasOverdue8 }
 */
export function calculateCustomerAging(dealer, orders = [], referenceDate = null) {
  const balance = Math.max(0, dealer ? (dealer.outstandingBalance || 0) : 0);
  if (balance === 0) {
    return {
      bucket_0_7: 0,
      bucket_8_15: 0,
      bucket_16_plus: 0,
      // Backward compatibility aliases
      bucket_0_30: 0,
      bucket_31_60: 0,
      bucket_60_plus: 0,
      total: 0,
      hasOverdue16: false,
      hasOverdue8: false,
      hasOverdue60: false,
      hasOverdue31: false
    };
  }

  const refDate = referenceDate ? new Date(referenceDate) : new Date();
  refDate.setHours(0, 0, 0, 0);

  // Match orders for this dealer
  const dealerOrders = orders.filter(o =>
    o.dealerId === dealer.id ||
    (o.dealerName && dealer.name && o.dealerName.toLowerCase() === dealer.name.toLowerCase())
  );

  // Identify orders that contributed to credit/cheque balance
  let creditOrders = dealerOrders.filter(o => {
    const ps = (o.paymentStatus || '').toLowerCase();
    return ps.includes('credit') || ps.includes('cheque') || (!ps.includes('cash') && !ps.includes('advance'));
  });

  if (creditOrders.length === 0 && dealerOrders.length > 0) {
    creditOrders = dealerOrders;
  }

  // Sort chronologically ascending (oldest first for FIFO allocation)
  creditOrders.sort((a, b) => new Date(a.orderDate) - new Date(b.orderDate));

  const totalCreditBilled = creditOrders.reduce((sum, o) => sum + (parseFloat(o.totalAmount) || 0), 0);
  let paymentsApplied = Math.max(0, totalCreditBilled - balance);

  let b0_7 = 0;
  let b8_15 = 0;
  let b16_plus = 0;

  for (const order of creditOrders) {
    const orderAmt = parseFloat(order.totalAmount) || 0;
    if (orderAmt <= 0) continue;

    if (paymentsApplied >= orderAmt) {
      // Fully paid off by past payments
      paymentsApplied -= orderAmt;
    } else {
      // Partially or fully unpaid order
      const unpaidAmt = orderAmt - paymentsApplied;
      paymentsApplied = 0;

      const oDate = new Date(order.orderDate);
      oDate.setHours(0, 0, 0, 0);
      const diffDays = Math.max(0, Math.floor((refDate.getTime() - oDate.getTime()) / (1000 * 60 * 60 * 24)));

      if (diffDays <= 7) {
        b0_7 += unpaidAmt;
      } else if (diffDays <= 15) {
        b8_15 += unpaidAmt;
      } else {
        b16_plus += unpaidAmt;
      }
    }
  }

  // Pre-existing legacy debt exceeding recorded orders belongs to the oldest bucket (16+)
  const accounted = b0_7 + b8_15 + b16_plus;
  if (balance > accounted) {
    b16_plus += (balance - accounted);
  }

  // Exact integer rupee alignment
  b0_7 = Math.max(0, Math.round(b0_7));
  b8_15 = Math.max(0, Math.round(b8_15));
  b16_plus = Math.max(0, Math.round(b16_plus));

  const sum = b0_7 + b8_15 + b16_plus;
  if (sum !== balance) {
    if (balance >= b0_7 + b8_15) {
      b16_plus = balance - b0_7 - b8_15;
    } else if (balance >= b0_7) {
      b8_15 = balance - b0_7;
      b16_plus = 0;
    } else {
      b0_7 = balance;
      b8_15 = 0;
      b16_plus = 0;
    }
  }

  return {
    bucket_0_7: b0_7,
    bucket_8_15: b8_15,
    bucket_16_plus: b16_plus,
    // Backward compatibility aliases
    bucket_0_30: b0_7,
    bucket_31_60: b8_15,
    bucket_60_plus: b16_plus,
    total: balance,
    hasOverdue16: b16_plus > 0,
    hasOverdue8: b8_15 > 0,
    hasOverdue60: b16_plus > 0,
    hasOverdue31: b8_15 > 0
  };
}

/**
 * Get the aging category and days overdue for an individual order.
 */
export function getOrderAgingInfo(orderDateStr, referenceDate = null) {
  if (!orderDateStr) return { days: 0, label: '0–7 Days', badgeClass: 'aging-badge-0-7', bucket: '0-7' };

  const refDate = referenceDate ? new Date(referenceDate) : new Date();
  refDate.setHours(0, 0, 0, 0);

  const oDate = new Date(orderDateStr);
  oDate.setHours(0, 0, 0, 0);

  const days = Math.max(0, Math.floor((refDate.getTime() - oDate.getTime()) / (1000 * 60 * 60 * 24)));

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
