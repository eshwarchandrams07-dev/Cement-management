/**
 * Nandi Traders - Receivables Aging Engine
 * Computes FIFO-based aging buckets (0-30 days, 31-60 days, 60+ days)
 * for customer credit and outstanding dues.
 */

import { formatCurrency } from './dashboard.js';

/**
 * Calculate FIFO Receivables Aging for a given customer.
 * 
 * @param {Object} dealer Customer/Dealer record with outstandingBalance, creditDays
 * @param {Array} orders Array of orders in the application state
 * @param {String|Date} referenceDate Optional reference date (default: today)
 * @returns {Object} Aging breakdown: { bucket_0_30, bucket_31_60, bucket_60_plus, total, hasOverdue60, hasOverdue31 }
 */
export function calculateCustomerAging(dealer, orders = [], referenceDate = null) {
  const balance = Math.max(0, dealer ? (dealer.outstandingBalance || 0) : 0);
  if (balance === 0) {
    return {
      bucket_0_30: 0,
      bucket_31_60: 0,
      bucket_60_plus: 0,
      total: 0,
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

  let b0_30 = 0;
  let b31_60 = 0;
  let b60_plus = 0;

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

      if (diffDays <= 30) {
        b0_30 += unpaidAmt;
      } else if (diffDays <= 60) {
        b31_60 += unpaidAmt;
      } else {
        b60_plus += unpaidAmt;
      }
    }
  }

  // Pre-existing legacy debt exceeding recorded orders belongs to the oldest bucket (60+)
  const accounted = b0_30 + b31_60 + b60_plus;
  if (balance > accounted) {
    b60_plus += (balance - accounted);
  }

  // Exact integer rupee alignment
  b0_30 = Math.round(b0_30);
  b31_60 = Math.round(b31_60);
  b60_plus = Math.round(b60_plus);

  const sum = b0_30 + b31_60 + b60_plus;
  if (sum !== balance) {
    b60_plus += (balance - sum);
  }

  return {
    bucket_0_30: b0_30,
    bucket_31_60: b31_60,
    bucket_60_plus: b60_plus,
    total: balance,
    hasOverdue60: b60_plus > 0,
    hasOverdue31: b31_60 > 0
  };
}

/**
 * Get the aging category and days overdue for an individual order.
 */
export function getOrderAgingInfo(orderDateStr, referenceDate = null) {
  if (!orderDateStr) return { days: 0, label: '0–30 Days', badgeClass: 'aging-badge-0-30' };

  const refDate = referenceDate ? new Date(referenceDate) : new Date();
  refDate.setHours(0, 0, 0, 0);

  const oDate = new Date(orderDateStr);
  oDate.setHours(0, 0, 0, 0);

  const days = Math.max(0, Math.floor((refDate.getTime() - oDate.getTime()) / (1000 * 60 * 60 * 24)));

  if (days <= 30) {
    return { days, label: `${days}d (0–30d)`, badgeClass: 'aging-badge-0-30', bucket: '0-30' };
  } else if (days <= 60) {
    return { days, label: `${days}d (31–60d)`, badgeClass: 'aging-badge-31-60', bucket: '31-60' };
  } else {
    return { days, label: `${days}d (60+d Overdue)`, badgeClass: 'aging-badge-60-plus', bucket: '60+' };
  }
}

/**
 * Render a 3-segment stacked distribution progress bar.
 */
export function renderAgingBarHTML(aging) {
  if (!aging || aging.total <= 0) {
    return `<div class="aging-bar-empty">No outstanding balance</div>`;
  }

  const pct0 = Math.round((aging.bucket_0_30 / aging.total) * 100);
  const pct31 = Math.round((aging.bucket_31_60 / aging.total) * 100);
  const pct60 = Math.max(0, 100 - pct0 - pct31);

  return `
    <div class="aging-meter-bar" title="Aging Breakdown: 0-30d: ${pct0}%, 31-60d: ${pct31}%, 60+d: ${pct60}%">
      ${aging.bucket_0_30 > 0 ? `<div class="aging-meter-seg seg-0-30" style="width: ${pct0}%;"></div>` : ''}
      ${aging.bucket_31_60 > 0 ? `<div class="aging-meter-seg seg-31-60" style="width: ${pct31}%;"></div>` : ''}
      ${aging.bucket_60_plus > 0 ? `<div class="aging-meter-seg seg-60-plus" style="width: ${pct60}%;"></div>` : ''}
    </div>
  `;
}

/**
 * Render a compact 3-column aging bucket grid.
 */
export function renderAgingGridHTML(aging, compact = false) {
  const is60Urgent = aging.bucket_60_plus > 0;
  const is31Due = aging.bucket_31_60 > 0;

  return `
    <div class="aging-bucket-grid ${compact ? 'compact' : ''}">
      <div class="aging-bucket-col aging-0-30">
        <div class="aging-bucket-label">0–30 Days</div>
        <div class="aging-bucket-val">${formatCurrency(aging.bucket_0_30)}</div>
      </div>
      <div class="aging-bucket-col aging-31-60 ${is31Due ? 'has-due' : ''}">
        <div class="aging-bucket-label">31–60 Days</div>
        <div class="aging-bucket-val">${formatCurrency(aging.bucket_31_60)}</div>
      </div>
      <div class="aging-bucket-col aging-60-plus ${is60Urgent ? 'is-urgent' : ''}">
        <div class="aging-bucket-label">60+ Days</div>
        <div class="aging-bucket-val">${formatCurrency(aging.bucket_60_plus)}</div>
      </div>
    </div>
  `;
}
