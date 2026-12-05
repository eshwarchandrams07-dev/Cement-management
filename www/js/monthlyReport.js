/**
 * Nandi Traders - Monthly Sales Audit & PDF Export Controller
 * Generates comprehensive, GST-compliant monthly sales statements for the business owner.
 * Supports direct .pdf file download and browser print-to-PDF formatting.
 */

import { store, computeDistributorTagline, isAutoDistributorTagline, isMobileReadOnly, resolveOrderGstRate, escapeHTML } from './state.js';
import { formatCurrency } from './dashboard.js';

let viewingYear = new Date().getFullYear();
let viewingMonth = new Date().getMonth(); // 0-indexed (0 = Jan, 8 = Sep)

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export function initMonthlyReport() {
  setupMonthlyReportListeners();
  if (typeof window !== 'undefined') {
    window.openMonthlyReportModal = openMonthlyReportModal;
    window.downloadMonthlySalesPDF = downloadCurrentMonthlySalesPDF;
  }
}

export function openMonthlyReportModal(year, month) {
  if (year !== undefined && year !== null) viewingYear = Number(year);
  if (month !== undefined && month !== null) viewingMonth = Number(month);

  const state = store.getState();
  const orders = state.orders || [];
  if (year === undefined && month === undefined && orders.length > 0) {
    const currentPrefix = `${viewingYear}-${String(viewingMonth + 1).padStart(2, '0')}`;
    const hasCurrentMonthOrders = orders.some(o => o.orderDate && o.orderDate.startsWith(currentPrefix));
    if (!hasCurrentMonthOrders) {
      const sortedDates = orders.map(o => o.orderDate).filter(Boolean).sort().reverse();
      if (sortedDates.length > 0) {
        const [y, m] = sortedDates[0].split('-');
        if (y && m) {
          viewingYear = Number(y);
          viewingMonth = Number(m) - 1;
        }
      }
    }
  }

  const modal = document.getElementById('monthly-sales-modal');
  if (!modal) return;

  // Populate Year dropdown if not populated
  populateMonthYearSelectors();

  // Update Select values
  const monthSelect = document.getElementById('select-monthly-report-month');
  const yearSelect = document.getElementById('select-monthly-report-year');
  if (monthSelect) monthSelect.value = String(viewingMonth);
  if (yearSelect) yearSelect.value = String(viewingYear);

  renderMonthlyReport(viewingYear, viewingMonth);
  modal.classList.add('active');
}

function populateMonthYearSelectors() {
  const yearSelect = document.getElementById('select-monthly-report-year');
  const monthSelect = document.getElementById('select-monthly-report-month');

  if (monthSelect && monthSelect.children.length === 0) {
    monthSelect.innerHTML = MONTH_NAMES.map((name, idx) => `
      <option value="${idx}">${name}</option>
    `).join('');
  }

  if (yearSelect && yearSelect.children.length === 0) {
    const currentYr = new Date().getFullYear();
    const years = [currentYr - 2, currentYr - 1, currentYr, currentYr + 1];
    yearSelect.innerHTML = years.map(y => `
      <option value="${y}">${y}</option>
    `).join('');
  }
}

function setupMonthlyReportListeners() {
  const modal = document.getElementById('monthly-sales-modal');
  const closeBtn = document.getElementById('btn-close-monthly-modal');
  const cancelBtn = document.getElementById('btn-cancel-monthly-modal');
  const downloadBtn = document.getElementById('btn-download-monthly-pdf');
  const printBtn = document.getElementById('btn-print-monthly-report');
  const monthSelect = document.getElementById('select-monthly-report-month');
  const yearSelect = document.getElementById('select-monthly-report-year');
  const orientationSelect = document.getElementById('select-monthly-report-orientation');

  if (closeBtn && modal) {
    closeBtn.addEventListener('click', () => modal.classList.remove('active'));
  }
  if (cancelBtn && modal) {
    cancelBtn.addEventListener('click', () => modal.classList.remove('active'));
  }

  if (monthSelect) {
    monthSelect.addEventListener('change', (e) => {
      viewingMonth = Number(e.target.value);
      renderMonthlyReport(viewingYear, viewingMonth);
    });
  }

  if (yearSelect) {
    yearSelect.addEventListener('change', (e) => {
      viewingYear = Number(e.target.value);
      renderMonthlyReport(viewingYear, viewingMonth);
    });
  }

  if (orientationSelect) {
    orientationSelect.addEventListener('change', (e) => {
      const isLandscape = e.target.value === 'landscape';
      const doc = document.getElementById('monthly-report-document');
      if (doc) {
        if (isLandscape) {
          doc.classList.add('report-preview-landscape');
        } else {
          doc.classList.remove('report-preview-landscape');
        }
      }
    });
  }

  if (downloadBtn) {
    downloadBtn.addEventListener('click', () => {
      downloadCurrentMonthlySalesPDF();
    });
  }

  if (printBtn) {
    printBtn.addEventListener('click', () => {
      window.print();
    });
  }

  // Quick launch buttons in topbars or page headers
  const triggerBtns = document.querySelectorAll('.btn-trigger-monthly-sales-pdf');
  triggerBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      let targetYear = (typeof window.getCalendarViewingYear === 'function') ? window.getCalendarViewingYear() : viewingYear;
      let targetMonth = (typeof window.getCalendarViewingMonth === 'function') ? window.getCalendarViewingMonth() : viewingMonth;

      const calMonthTitle = document.getElementById('cal-month-title');
      if (calMonthTitle && calMonthTitle.textContent && typeof window.getCalendarViewingYear !== 'function') {
        const parts = calMonthTitle.textContent.trim().split(' ');
        if (parts.length === 2) {
          const mIdx = MONTH_NAMES.indexOf(parts[0]);
          const yNum = Number(parts[1]);
          if (mIdx !== -1 && !isNaN(yNum)) {
            targetMonth = mIdx;
            targetYear = yNum;
          }
        }
      }

      openMonthlyReportModal(targetYear, targetMonth);
    });
  });
}

export function renderMonthlyReport(year, month) {
  const container = document.getElementById('monthly-sales-printable-content');
  if (!container) return;

  const state = store.getState();
  const orders = state.orders || [];
  const rawTagline = (state.settings && state.settings.tradeTagline) || '';
  const isCustomTagline = rawTagline && !isAutoDistributorTagline(rawTagline);
  const effectiveTagline = isCustomTagline ? rawTagline.trim() : computeDistributorTagline(state.spotPrices || []);

  const settings = state.settings || {
    companyName: 'CemSteax',
    tradeTagline: effectiveTagline,
    address: 'Plot 42, Industrial Area, Bangalore Road, Karnataka - 560099',
    gstin: '29AAAPL9090K1Z2',
    stateCode: '29 (Karnataka)',
    email: 'billing@nanditraders.com',
    phone: '+91 98765 43210',
    hsnCode: '2523',
    bankName: 'State Bank of India',
    accountNumber: '39482019482',
    ifscCode: 'SBIN0004021',
    branchName: 'Main Commercial Hub Branch',
    termsAndConditions: '1. Goods once sold will not be taken back or exchanged.\n2. Interest @ 18% p.a. will be charged if bill is not settled within credit tenure.'
  };

  const monthName = MONTH_NAMES[month];
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

  // Filter orders for selected month
  const monthlyOrders = orders
    .filter(o => o.orderDate && o.orderDate.startsWith(monthPrefix))
    .sort((a, b) => a.orderDate.localeCompare(b.orderDate));

  // Aggregate Metrics
  const totalBags = monthlyOrders.reduce((sum, o) => sum + (o.quantityBags || 0), 0);
  const totalMT = monthlyOrders.reduce((sum, o) => sum + (o.quantityMT || 0), 0);
  const totalBase = monthlyOrders.reduce((sum, o) => sum + (o.baseAmount || 0), 0);
  const totalFreight = monthlyOrders.reduce((sum, o) => sum + (o.freightAmount || 0), 0);
  const totalTax = monthlyOrders.reduce((sum, o) => sum + (o.taxAmount || 0), 0);
  const totalRevenue = monthlyOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const cgst = totalTax / 2;
  const sgst = totalTax / 2;

  // Brand-wise Breakdown
  const brandStats = {};
  monthlyOrders.forEach(order => {
    const brand = order.brand || 'Other';
    if (!brandStats[brand]) {
      brandStats[brand] = { bags: 0, mt: 0, revenue: 0, orderCount: 0 };
    }
    brandStats[brand].bags += (order.quantityBags || 0);
    brandStats[brand].mt += (order.quantityMT || 0);
    brandStats[brand].revenue += (order.totalAmount || 0);
    brandStats[brand].orderCount += 1;
  });

  // Daily Breakdown
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dailyStats = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dayOrders = monthlyOrders.filter(o => o.orderDate === dateStr);
    if (dayOrders.length > 0) {
      const dayBags = dayOrders.reduce((s, o) => s + (o.quantityBags || 0), 0);
      const dayMT = dayOrders.reduce((s, o) => s + (o.quantityMT || 0), 0);
      const dayRev = dayOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
      const dayTax = dayOrders.reduce((s, o) => s + (o.taxAmount || 0), 0);
      const dayDateObj = new Date(year, month, d);
      const dayName = dayDateObj.toLocaleDateString('en-IN', { weekday: 'short' });
      dailyStats.push({
        dateStr,
        dayNum: d,
        dayName,
        bags: dayBags,
        mt: dayMT,
        revenue: dayRev,
        tax: dayTax,
        orderCount: dayOrders.length
      });
    }
  }

  // Payment Status Summary (classify Cash, Immediate UPI, Advance Paid accurately)
  const paidRevenue = monthlyOrders.filter(o => {
    const ps = (o.paymentStatus || '').toLowerCase();
    return !ps.includes('credit') && !ps.includes('cheque') &&
      (ps.includes('cash') || ps.includes('immediate') || ps.includes('upi') || ps.includes('advance') || ps.includes('paid'));
  }).reduce((s, o) => s + (parseFloat(o.totalAmount) || 0), 0);
  const creditRevenue = totalRevenue - paidRevenue;

  const orderGstSet = new Set(monthlyOrders.map(o => resolveOrderGstRate(o, settings)));
  const gstPct = orderGstSet.size === 1
    ? [...orderGstSet][0]
    : (() => {
        const parsedGst = Number(settings.gstRate);
        return (settings.gstRate !== undefined && settings.gstRate !== null && settings.gstRate !== '' && !isNaN(parsedGst))
          ? Math.max(0, parsedGst)
          : 18;
      })();
  const isMixedGstRates = orderGstSet.size > 1;
  const halfGstStr = (gstPct / 2).toFixed(gstPct % 2 === 0 ? 0 : 1);
  const effectiveTotalMT = Number((totalBags / 20).toFixed(3));

  // Check current orientation preference
  const orientationSelect = document.getElementById('select-monthly-report-orientation');
  const isLandscape = !orientationSelect || orientationSelect.value === 'landscape';

  // Render HTML
  container.innerHTML = `
    <div class="monthly-sales-report monthly-sales-printable ${isLandscape ? 'report-preview-landscape' : ''}" id="monthly-report-document">
      <!-- 1. OFFICIAL COMPANY & REPORT HEADER -->
      <div class="monthly-report-header">
        <div class="header-branding">
          <img src="assets/cemstex_cover.png" alt="CemSteax Logo" class="report-logo" onerror="this.style.display='none'">
          <div class="header-company-info">
            <h1 class="company-name">${escapeHTML(settings.companyName)}</h1>
            <div class="company-tagline">${escapeHTML(effectiveTagline)}</div>
            <div class="company-address">${escapeHTML(settings.address)}</div>
            <div class="company-gst-row">
              <strong>GSTIN:</strong> ${escapeHTML(settings.gstin)} &nbsp;|&nbsp; 
              <strong>State Code:</strong> ${escapeHTML(settings.stateCode)} &nbsp;|&nbsp; 
              <strong>HSN Code:</strong> ${escapeHTML(settings.hsnCode)} (Cement)
            </div>
            <div class="company-contact">
              <strong>Email:</strong> ${escapeHTML(settings.email)} &nbsp;|&nbsp; 
              <strong>Phone:</strong> ${escapeHTML(settings.phone)}
            </div>
          </div>
        </div>

        <div class="header-report-meta">
          <div class="report-badge">OFFICIAL BUSINESS REPORT</div>
          <h2 class="report-title">Monthly Sales & Billing Register</h2>
          <div class="report-period">
            Period: <strong>${escapeHTML(monthName)} ${year}</strong>
          </div>
          <div class="report-meta-item">
            <span>Ref No:</span> <strong>NT/MS-${year}/${String(month + 1).padStart(2, '0')}</strong>
          </div>
          <div class="report-meta-item">
            <span>Generated on:</span> ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} at ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
          </div>
          <div class="report-meta-item">
            <span>Access Level:</span> <strong>Business Owner Confidential</strong>
          </div>
        </div>
      </div>

      <hr class="report-divider" />

      <!-- 2. EXECUTIVE KPI SUMMARY -->
      <div class="monthly-kpis-grid">
        <div class="monthly-kpi-card">
          <div class="kpi-label">Gross Landed Turnover</div>
          <div class="kpi-value text-primary font-mono">${formatCurrency(totalRevenue)}</div>
          <div class="kpi-sub">Total sales incl. ${isMixedGstRates ? 'applicable GST' : `${gstPct}% GST`} & Freight</div>
        </div>

        <div class="monthly-kpi-card">
          <div class="kpi-label">Dispatched Volume</div>
          <div class="kpi-value font-mono">${totalBags.toLocaleString()} <span class="kpi-unit">Bags</span></div>
          <div class="kpi-sub">Equivalent to <strong>${effectiveTotalMT.toFixed(1)} Metric Tons</strong></div>
        </div>

        <div class="monthly-kpi-card">
          <div class="kpi-label">GST Tax Collected (${isMixedGstRates ? 'Mixed' : `${gstPct}%`})</div>
          <div class="kpi-value text-warning font-mono">${formatCurrency(totalTax)}</div>
          <div class="kpi-sub">CGST: ₹${cgst.toLocaleString('en-IN', { maximumFractionDigits: 0 })} | SGST: ₹${sgst.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
        </div>

        <div class="monthly-kpi-card">
          <div class="kpi-label">Invoices / Orders</div>
          <div class="kpi-value font-mono">${monthlyOrders.length} <span class="kpi-unit">Bills</span></div>
          <div class="kpi-sub">
            Cash: ${formatCurrency(paidRevenue)} &bull; Credit: ${formatCurrency(creditRevenue)}
          </div>
        </div>
      </div>

      <!-- 3. BRAND CONTRIBUTION & VELOCITY TABLE -->
      <div class="report-section">
        <div class="section-title">
          <span>🏭 Manufacturer Brand Performance (${escapeHTML(monthName)} ${year})</span>
        </div>
        <table class="report-table brand-table">
          <colgroup>
            <col style="width: 28%;">
            <col style="width: 15%;">
            <col style="width: 13%;">
            <col style="width: 18%;">
            <col style="width: 16%;">
            <col style="width: 10%;">
          </colgroup>
          <thead>
            <tr>
              <th>Brand</th>
              <th style="text-align: right;">Bags Sold</th>
              <th style="text-align: right;">Volume (MT)</th>
              <th style="text-align: right;">Gross Value (₹)</th>
              <th style="text-align: right;">Volume Share (%)</th>
              <th style="text-align: right;">Bills</th>
            </tr>
          </thead>
          <tbody>
            ${Object.keys(brandStats).length > 0 ? Object.entries(brandStats).map(([brand, data]) => {
              const sharePct = totalBags > 0 ? ((data.bags / totalBags) * 100).toFixed(1) : 0;
              const brandMt = Number((data.bags / 20).toFixed(1));
              return `
                <tr>
                  <td><strong>${escapeHTML(brand)} Cement</strong></td>
                  <td style="text-align: right; font-weight: 700;">${data.bags.toLocaleString()}</td>
                  <td style="text-align: right;">${brandMt.toFixed(1)} MT</td>
                  <td style="text-align: right; font-weight: 700;" class="font-mono">${formatCurrency(data.revenue)}</td>
                  <td style="text-align: right;">
                    <span style="font-weight: 600;">${sharePct}%</span>
                    <span class="progress-bar-wrap" style="display: inline-block; width: 45px; height: 5px; background: #e2e8f0; border-radius: 3px; overflow: hidden; vertical-align: middle; margin-left: 6px;">
                      <span style="display: block; width: ${sharePct}%; height: 100%; background: #d97706;"></span>
                    </span>
                  </td>
                  <td style="text-align: right;">${data.orderCount}</td>
                </tr>
              `;
            }).join('') : `
              <tr>
                <td colspan="6" style="text-align: center; color: #64748b; padding: 16px;">
                  No brand dispatches recorded for ${escapeHTML(monthName)} ${year}.
                </td>
              </tr>
            `}
          </tbody>
          ${Object.keys(brandStats).length > 0 ? `
            <tfoot>
              <tr class="table-total-row">
                <th>Total Across All Brands</th>
                <th style="text-align: right;">${totalBags.toLocaleString()} Bags</th>
                <th style="text-align: right;">${effectiveTotalMT.toFixed(1)} MT</th>
                <th style="text-align: right;" class="font-mono">${formatCurrency(totalRevenue)}</th>
                <th style="text-align: right;">100.0%</th>
                <th style="text-align: right;">${monthlyOrders.length}</th>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      </div>

      <!-- 4. DAILY SALES PROGRESSION -->
      ${dailyStats.length > 0 ? `
        <div class="report-section">
          <div class="section-title">
            <span>📅 Day-by-Day Sales Progression (${dailyStats.length} Active Days)</span>
          </div>
          <table class="report-table daily-table">
            <colgroup>
              <col style="width: 16%;">
              <col style="width: 10%;">
              <col style="width: 15%;">
              <col style="width: 13%;">
              <col style="width: 18%;">
              <col style="width: 18%;">
              <col style="width: 10%;">
            </colgroup>
            <thead>
              <tr>
                <th>Date</th>
                <th>Day</th>
                <th style="text-align: right;">Bags Sold</th>
                <th style="text-align: right;">Volume (MT)</th>
                <th style="text-align: right;">GST (₹)</th>
                <th style="text-align: right;">Daily Turnover (₹)</th>
                <th style="text-align: right;">Bills</th>
              </tr>
            </thead>
            <tbody>
              ${dailyStats.map(d => `
                <tr>
                  <td><strong>${escapeHTML(d.dateStr)}</strong></td>
                  <td>${escapeHTML(d.dayName)}</td>
                  <td style="text-align: right; font-weight: 700;">${d.bags.toLocaleString()}</td>
                  <td style="text-align: right;">${((d.bags || 0) / 20).toFixed(1)} MT</td>
                  <td style="text-align: right;" class="font-mono">₹${d.tax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                  <td style="text-align: right; font-weight: 700;" class="font-mono">${formatCurrency(d.revenue)}</td>
                  <td style="text-align: right;">${d.orderCount}</td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr class="table-total-row">
                <th colspan="2">Monthly Total</th>
                <th style="text-align: right;">${totalBags.toLocaleString()} Bags</th>
                <th style="text-align: right;">${effectiveTotalMT.toFixed(1)} MT</th>
                <th style="text-align: right;" class="font-mono">₹${totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</th>
                <th style="text-align: right;" class="font-mono">${formatCurrency(totalRevenue)}</th>
                <th style="text-align: right;">${monthlyOrders.length}</th>
              </tr>
            </tfoot>
          </table>
        </div>
      ` : ''}

      <!-- 5. ITEMIZED TAX INVOICE & DISPATCH REGISTER -->
      <div class="report-section">
        <div class="section-title">
          <span>🧾 Itemized Tax Invoice & Order Register (${monthlyOrders.length} Records)</span>
        </div>
        <table class="report-table itemized-table">
          <colgroup>
            <col style="width: 12%;">
            <col style="width: 17%;">
            <col style="width: 13%;">
            <col style="width: 9%;">
            <col style="width: 8%;">
            <col style="width: 11%;">
            <col style="width: 10%;">
            <col style="width: 12%;">
            <col style="width: 8%;">
          </colgroup>
          <thead>
            <tr>
              <th>Inv # / Date</th>
              <th>Dealer / Consignee</th>
              <th>Brand & Grade</th>
              <th style="text-align: right;">Qty</th>
              <th style="text-align: right;">Rate (₹)</th>
              <th style="text-align: right;">Taxable (₹)</th>
              <th style="text-align: right;">GST ${isMixedGstRates ? '(₹)' : `${gstPct}% (₹)`}</th>
              <th style="text-align: right;">Invoice Total (₹)</th>
              <th>Dispatch Vehicle</th>
            </tr>
          </thead>
          <tbody>
            ${monthlyOrders.length > 0 ? monthlyOrders.map(order => {
              const yrSuffix = order.orderDate && /^\d{4}/.test(order.orderDate) ? order.orderDate.slice(2, 4) : String(year).slice(-2);
              const invNo = `INV-${yrSuffix}/${String(order.id || '').replace('ORD-', '')}`;
              const taxable = (order.baseAmount || 0) + (order.freightAmount || 0);
              const orderGst = resolveOrderGstRate(order, settings);
              return `
                <tr>
                  <td>
                    <div class="pdf-cell-title font-mono">${escapeHTML(invNo)}</div>
                    <div class="pdf-cell-sub">${escapeHTML(order.orderDate)}</div>
                  </td>
                  <td>
                    <div class="pdf-cell-title">${escapeHTML(order.dealerName)}</div>
                    <div class="pdf-cell-sub">${escapeHTML(order.paymentStatus || 'Immediate')}</div>
                  </td>
                  <td>
                    <div class="pdf-cell-title">${escapeHTML(order.brand)}</div>
                    <div class="pdf-cell-sub">${escapeHTML(order.grade)}</div>
                  </td>
                  <td style="text-align: right;">
                    <div class="pdf-cell-title">${(order.quantityBags || 0).toLocaleString()} <span style="font-size: 8.5px; font-weight: normal; color: #64748b;">Bags</span></div>
                    <div class="pdf-cell-sub">${order.quantityMT} MT</div>
                  </td>
                  <td style="text-align: right;" class="font-mono">
                    ₹${(order.ratePerBag || 0).toFixed(2)}
                  </td>
                  <td style="text-align: right;" class="font-mono">
                    ₹${taxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td style="text-align: right;" class="font-mono">
                    ₹${(order.taxAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    ${isMixedGstRates ? `<div class="pdf-cell-sub">${orderGst}%</div>` : ''}
                  </td>
                  <td style="text-align: right; font-weight: 800; color: #0f172a;" class="font-mono">
                    ${formatCurrency(order.totalAmount || 0)}
                  </td>
                  <td>
                    <div class="pdf-cell-title" style="font-size: 9px;">🚛 ${escapeHTML(order.truckNo || 'N/A')}</div>
                    <div class="pdf-cell-sub" style="color: #64748b;">${order.eWayBill && order.eWayBill !== 'N/A' ? 'e-Way: ' + escapeHTML(order.eWayBill) : 'Direct Plant'}</div>
                  </td>
                </tr>
              `;
            }).join('') : `
              <tr>
                <td colspan="9" style="text-align: center; color: #64748b; padding: 20px;">
                  No cement orders or bills recorded in ${escapeHTML(monthName)} ${year}.
                </td>
              </tr>
            `}
          </tbody>
          ${monthlyOrders.length > 0 ? `
            <tfoot>
              <tr class="table-total-row">
                <th colspan="3">Total (${monthlyOrders.length} Invoices)</th>
                <th style="text-align: right;">${totalBags.toLocaleString()} Bags</th>
                <th style="text-align: right;">-</th>
                <th style="text-align: right;" class="font-mono">₹${(totalBase + totalFreight).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</th>
                <th style="text-align: right;" class="font-mono">₹${totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</th>
                <th style="text-align: right; color: #d97706;" class="font-mono">${formatCurrency(totalRevenue)}</th>
                <th>-</th>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      </div>

      <!-- 6. TAX AUDIT & BANKING SUMMARY -->
      <div class="report-footer-section">
        <div class="footer-col">
          <div class="footer-box">
            <div class="box-title">Bank Details for Statutory Reconciliation</div>
            <div class="box-content">
              <strong>Bank Name:</strong> ${escapeHTML(settings.bankName)}<br/>
              <strong>Account No:</strong> ${escapeHTML(settings.accountNumber)}<br/>
              <strong>IFSC Code:</strong> ${escapeHTML(settings.ifscCode)}<br/>
              <strong>Branch:</strong> ${escapeHTML(settings.branchName)}
            </div>
          </div>
        </div>

        <div class="footer-col">
          <div class="footer-box">
            <div class="box-title">GST Statutory Declaration (HSN ${escapeHTML(settings.hsnCode || '2523')})</div>
            <div class="box-content">
              Total Taxable Value: <strong>₹${(totalBase + totalFreight).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong><br/>
              Central GST (${isMixedGstRates ? 'CGST Share' : `CGST ${halfGstStr}%`}): <strong>₹${cgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong><br/>
              State GST (${isMixedGstRates ? 'SGST Share' : `SGST ${halfGstStr}%`}): <strong>₹${sgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong><br/>
              Total GST Deposited / Payable: <strong>₹${totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
            </div>
          </div>
        </div>

        <div class="footer-col sign-off-col">
          <div style="font-size: 11.5px; font-weight: 700; color: #0f172a; line-height: 1.3;">For ${escapeHTML(settings.companyName)}</div>
          <div class="signature-line"></div>
          <div style="font-size: 10.5px; font-weight: 700; color: #0f172a; line-height: 1.3;">Authorised Signatory</div>
          <div style="font-size: 9.5px; color: #64748b; margin-top: 3px; line-height: 1.3;">This is a system-generated audit report.</div>
        </div>
      </div>
    </div>
  `;
}

export async function downloadCurrentMonthlySalesPDF() {
  const monthName = MONTH_NAMES[viewingMonth];
  const year = viewingYear;
  const orientationSelect = document.getElementById('select-monthly-report-orientation');
  const orientation = orientationSelect ? orientationSelect.value : 'landscape';
  const isLandscape = orientation === 'landscape';

  const compName = store.getState()?.settings?.companyName || 'CemSteax';
  const safeCompany = compName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${safeCompany}_Monthly_Sales_${monthName}_${year}_${orientation}.pdf`;

  const reportElement = document.getElementById('monthly-report-document');
  if (!reportElement) {
    if (window.showToast) window.showToast('Please open the monthly sales report first.', 'warning');
    return;
  }

  // 1. If running inside Electron Desktop App, use pristine native vector PDF generation
  if (window.desktopAPI && typeof window.desktopAPI.savePdf === 'function') {
    if (window.showToast) {
      window.showToast(`Generating pristine vector PDF for ${monthName} ${year}...`, 'info');
    }
    try {
      const result = await window.desktopAPI.savePdf({
        defaultFilename: filename,
        landscape: isLandscape
      });
      if (result.success) {
        if (window.showToast) {
          window.showToast(`✅ Saved ${filename} successfully!`, 'success');
        }
        return;
      } else if (result.canceled) {
        return; // User canceled save dialog
      }
      console.warn('[PDF] Native export returned error, falling back to engine:', result.error);
    } catch (desktopErr) {
      console.warn('[PDF] Native export exception, falling back to engine:', desktopErr);
    }
  }

  // 2. Browser fallback using isolated DOM sandbox to guarantee zero clipping & 300 DPI clarity
  if (window.showToast) {
    window.showToast(`Preparing high-definition PDF download for ${monthName} ${year}...`, 'info');
  }

  if (typeof window.html2pdf === 'function') {
    // Reset CSS zoom during PDF export to prevent coordinate calculation mismatches
    const origZoom = document.documentElement.style.zoom;
    document.documentElement.style.zoom = '1';
    document.documentElement.classList.add('exporting-pdf');

    // Create an isolated sandbox on document.body completely detached from modal flexbox centering & overflow
    const sandbox = document.createElement('div');
    sandbox.id = 'pdf-export-isolated-sandbox';
    sandbox.style.position = 'fixed';
    sandbox.style.left = '0';
    sandbox.style.top = '0';
    sandbox.style.width = isLandscape ? '1060px' : '750px';
    sandbox.style.background = '#ffffff';
    sandbox.style.zIndex = '9999999';
    sandbox.style.margin = '0';
    sandbox.style.padding = '0';
    sandbox.style.boxSizing = 'border-box';
    sandbox.style.overflow = 'visible';

    // Deep clone the report element
    const clonedReport = reportElement.cloneNode(true);
    clonedReport.classList.add('pdf-export-mode');
    if (isLandscape) {
      clonedReport.classList.add('pdf-landscape-mode');
    } else {
      clonedReport.classList.remove('pdf-landscape-mode');
    }
    clonedReport.style.margin = '0';
    clonedReport.style.boxShadow = 'none';
    clonedReport.style.border = 'none';
    clonedReport.style.width = isLandscape ? '1060px' : '750px';

    sandbox.appendChild(clonedReport);
    document.body.appendChild(sandbox);

    const cleanup = () => {
      if (sandbox && sandbox.parentNode) {
        sandbox.parentNode.removeChild(sandbox);
      }
      document.documentElement.classList.remove('exporting-pdf');
      if (origZoom) {
        document.documentElement.style.zoom = origZoom;
      } else {
        document.documentElement.style.removeProperty('zoom');
      }
    };

    const opt = {
      margin: [7, 7, 7, 7],
      filename: filename,
      image: { type: 'jpeg', quality: 1.0 },
      html2canvas: {
        scale: isMobileReadOnly() ? 2 : 3, // High resolution rendering safe for mobile WebView memory
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        scrollX: 0,
        scrollY: 0,
        x: 0,
        y: 0,
        width: isLandscape ? 1060 : 750,
        windowWidth: isLandscape ? 1080 : 780
      },
      jsPDF: {
        unit: 'mm',
        format: 'a4',
        orientation: orientation
      },
      pagebreak: {
        mode: ['css', 'legacy'],
        avoid: ['tr', '.monthly-kpi-card', '.footer-box', '.sign-off-col', '.section-title', '.report-footer-section', '.table-total-row']
      }
    };

    if (window.AndroidNativeBridge && typeof window.AndroidNativeBridge.savePdf === 'function') {
      window.html2pdf().set(opt).from(clonedReport).outputPdf('datauristring')
        .then((dataUri) => {
          cleanup();
          try {
            const res = JSON.parse(window.AndroidNativeBridge.savePdf(dataUri, filename) || '{}');
            if (res.success) {
              if (window.showToast) {
                window.showToast(`✅ Saved PDF to ${res.location || 'Downloads'}`, 'success');
              }
            } else {
              throw new Error(res.error || 'Could not save PDF on device');
            }
          } catch (bridgeErr) {
            console.error('Android PDF Bridge Error:', bridgeErr);
            if (window.showToast) {
              window.showToast(`Failed to save PDF: ${bridgeErr.message}`, 'danger');
            }
          }
        })
        .catch((err) => {
          cleanup();
          console.error('PDF Generation Error:', err);
          if (window.showToast) {
            window.showToast('Failed to generate Monthly PDF on device.', 'danger');
          }
        });
      return;
    }

    window.html2pdf().set(opt).from(clonedReport).save()
      .then(() => {
        cleanup();
        if (window.showToast) {
          window.showToast(`✅ Downloaded ${filename} successfully!`, 'success');
        }
      })
      .catch((err) => {
        cleanup();
        console.error('PDF Generation Error:', err);
        if (isMobileReadOnly()) {
          if (window.showToast) {
            window.showToast('Failed to generate Monthly PDF on device.', 'danger');
          }
        } else {
          if (window.showToast) {
            window.showToast('Failed to generate PDF via engine. Opening print view instead.', 'warning');
          }
          window.print();
        }
      });
  } else if (!isMobileReadOnly()) {
    // Fallback to window.print()
    if (window.showToast) {
      window.showToast('Opening print dialog. Select "Save as PDF" to save your report.', 'info');
    }
    window.print();
  } else if (window.showToast) {
    window.showToast('PDF engine unavailable on this device.', 'warning');
  }
}
