/**
 * Nandi Traders - Dashboard Controller
 * Computes KPIs, renders Brand Velocity Hub (Brand Share & 7-Day Actual Dispatch Trend),
 * operational alerts, interactive KPI navigation, and live dispatches.
 */

import { store, getBrandStockThreshold, getLocalDateStr, roundCurrency, matchesDealerRecord, isMobileReadOnly, escapeHTML } from './state.js';
import { calculateCustomerAging, renderAgingBarHTML, renderAgingGridHTML } from './aging.js';
import { openInvoiceModal } from './invoicing.js';
import { shareOrderInvoiceWhatsApp } from './whatsapp.js';

let currentBrandVelocityView = 'brand-share';
let currentDashboardOrdersFilter = 'ALL';
let currentPreordersFilter = 'TODAY';
let hasUserChangedPreordersFilter = false;

if (typeof window !== 'undefined') {
  if (!window.openInvoiceModal) window.openInvoiceModal = openInvoiceModal;
  if (!window.shareOrderInvoiceWhatsApp) window.shareOrderInvoiceWhatsApp = shareOrderInvoiceWhatsApp;
  window.renderBrandVelocityHub = renderBrandVelocityHub;
  window.renderDashboard = renderDashboard;
  window.setPreordersFilter = function(filter) {
    hasUserChangedPreordersFilter = true;
    currentPreordersFilter = filter;
    const state = store.getState();
    renderPreordersReminderWidget(state.orders);
  };
}

export function formatCurrency(amount) {
  return '₹' + Number(amount || 0).toLocaleString('en-IN');
}

export function initDashboard() {
  renderDashboard();
  store.subscribe(renderDashboard);
  setupDashboardListeners();
}

function setupDashboardListeners() {
  // Brand Velocity View Switcher
  const brandShareBtn = document.getElementById('btn-view-brand-share');
  const dispatchTrendBtn = document.getElementById('btn-view-dispatch-trend');

  if (brandShareBtn && dispatchTrendBtn) {
    brandShareBtn.addEventListener('click', () => {
      currentBrandVelocityView = 'brand-share';
      brandShareBtn.classList.add('active');
      dispatchTrendBtn.classList.remove('active');
      renderBrandVelocityHub();
    });

    dispatchTrendBtn.addEventListener('click', () => {
      currentBrandVelocityView = 'dispatch-trend';
      dispatchTrendBtn.classList.add('active');
      brandShareBtn.classList.remove('active');
      renderBrandVelocityHub();
    });
  }

  // Dashboard Recent Orders Filter Pills
  const filterRow = document.getElementById('dashboard-orders-filter-row');
  if (filterRow) {
    filterRow.querySelectorAll('.recent-filter-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        filterRow.querySelectorAll('.recent-filter-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        currentDashboardOrdersFilter = pill.getAttribute('data-dash-filter') || 'ALL';
        const state = store.getState();
        renderDashboardRecentOrders(state.orders);
      });
    });
  }
}

export function renderDashboard() {
  const state = store.getState();

  // 1. Calculate Aggregate Metrics
  const totalGMV = state.orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const totalVolumeBags = state.orders.reduce((sum, o) => sum + (parseInt(o.quantityBags, 10) || 0), 0);
  const totalVolumeMT = Number((totalVolumeBags / 20).toFixed(3));

  const totalOutstanding = roundCurrency(
    (state.dealers || []).reduce((sum, d) => {
      const bal = roundCurrency(d.outstandingBalance);
      return bal > 0 ? sum + bal : sum;
    }, 0)
  );
  const totalCreditLimit = state.dealers.reduce((sum, d) => sum + (d.creditLimit || 0), 0);
  const creditUtilizationPct = totalCreditLimit ? Math.round((totalOutstanding / totalCreditLimit) * 100) : 0;

  const totalGodownCapacity = state.godowns.reduce((sum, g) => sum + g.maxCapacityMT, 0);
  const totalGodownStock = state.godowns.reduce((sum, g) => sum + g.currentStockMT, 0);
  const stockUtilizationPct = totalGodownCapacity ? Math.round((totalGodownStock / totalGodownCapacity) * 100) : 0;

  // Total physical cement bags in stock across all godowns irrespective of company/brand
  let totalGodownBags = 0;
  (state.godowns || []).forEach(g => {
    if (g.brands) {
      Object.values(g.brands).forEach(bags => {
        totalGodownBags += (Number(bags) || 0);
      });
    }
  });
  if (totalGodownBags === 0 && totalGodownStock > 0) {
    totalGodownBags = Math.round(totalGodownStock * 20);
  }

  const pendingOrders = state.orders.filter(o => o.status === 'Pending').length;
  const navOrderCounter = document.getElementById('nav-order-counter');
  if (navOrderCounter) {
    navOrderCounter.textContent = (state.orders || []).length;
  }

  // 2. Render Interactive KPI Cards with Navigation Clues
  const kpiGrid = document.getElementById('kpi-grid-container');
  if (kpiGrid) {
    kpiGrid.innerHTML = `
      <div class="glass-card kpi-card interactive" onclick="document.querySelector('[data-tab=\\'orders\\']').click()" style="--accent-color: #d97706; --accent-light: rgba(217, 119, 6, 0.08);" title="Click to view Orders & Invoices">
        <div class="kpi-header">
          <span class="kpi-title">Gross Turnover</span>
          <div class="kpi-icon">
            <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          </div>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value">${formatCurrency(totalGMV)}</span>
        </div>
        <div class="kpi-sub">
          <span class="kpi-trend positive">↑ Active</span> Across ${state.orders.length} Indents
        </div>
        <div class="kpi-click-hint"><span>View all orders →</span></div>
      </div>

      <div class="glass-card kpi-card interactive" onclick="document.querySelector('[data-tab=\\'orders\\']').click()" style="--accent-color: #2563eb; --accent-light: rgba(37, 99, 235, 0.08);" title="Click to view Volume Dispatches">
        <div class="kpi-header">
          <span class="kpi-title">Dispatched Volume</span>
          <div class="kpi-icon">
            <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>
          </div>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value">${totalVolumeMT.toLocaleString()} <span style="font-size: 14px; font-weight: 600;">MT</span></span>
        </div>
        <div class="kpi-sub">
          Equivalent to <strong style="color: var(--text-primary);">${totalVolumeBags.toLocaleString()} Bags</strong> (50kg)
        </div>
        <div class="kpi-click-hint"><span>Inspect dispatch log →</span></div>
      </div>

      <div class="glass-card kpi-card interactive" onclick="document.querySelector('[data-tab=\\'dealers\\']').click()" style="--accent-color: #e11d48; --accent-light: rgba(225, 29, 72, 0.08);" title="Click to open Dealers & Ledger">
        <div class="kpi-header">
          <span class="kpi-title">Dealer Receivables</span>
          <div class="kpi-icon">
            <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z"/></svg>
          </div>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value">${formatCurrency(totalOutstanding)}</span>
        </div>
        <div class="kpi-sub">
          <strong>${creditUtilizationPct}%</strong> of ₹${(totalCreditLimit / 10000000).toFixed(2)} Cr Credit Pool
        </div>
        <div class="kpi-click-hint"><span>Manage dealer ledger →</span></div>
      </div>

      <div class="glass-card kpi-card interactive" onclick="document.querySelector('[data-tab=\\'inventory\\']').click()" style="--accent-color: #059669; --accent-light: rgba(5, 150, 105, 0.08);" title="Click to view Cement Stock & Godowns">
        <div class="kpi-header">
          <span class="kpi-title">Shop Cement Stock</span>
          <div class="kpi-icon">
            <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>
          </div>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value">${totalGodownBags.toLocaleString()} <span style="font-size: 14px; font-weight: 600;">Bags</span></span>
        </div>
        <div class="kpi-sub">
          Available at <strong style="color: var(--success);">${escapeHTML(state.settings.companyName || 'Main Shop')}</strong>
        </div>
        <div class="kpi-click-hint"><span>View stock register →</span></div>
      </div>
    `;
  }

  // 3. Render Smart Operational Alerts Banner
  renderOperationalAlerts(state);

  // 3b. Render Pre-Booked Delivery Reminders Widget (1-Day Notice & Delivery Day)
  renderPreordersReminderWidget(state.orders);

  // 4. Render Brand Velocity Hub (Brand Share & 7-Day Actual Dispatch Trend)
  renderBrandVelocityHub();

  // 5. Render Recent Orders on Dashboard
  renderDashboardRecentOrders(state.orders);

  // 6. Render Customer Outstanding Dues Widget
  renderDashboardDues(state.dealers);
}

/**
 * Render Smart Operational Alerts (Low stock, 60+ days overdue receivables)
 */
function renderOperationalAlerts(state) {
  const banner = document.getElementById('dashboard-alert-banner');
  if (!banner) return;

  const alerts = [];

  // Check 1: Custom User Cement Stock Reminders (Per-Brand Configurable Thresholds)
  const shopGodown = state.godowns[0];
  if (shopGodown && shopGodown.brands) {
    const lowStockBrands = [];
    Object.entries(shopGodown.brands).forEach(([brandKey, bags]) => {
      const sp = (state.spotPrices || []).find(p => `${p.brand} ${p.grade}` === brandKey);
      const brand = sp ? sp.brand : brandKey.split(' ')[0];
      const grade = sp ? sp.grade : brandKey.split(' ').slice(1).join(' ');
      const threshold = getBrandStockThreshold(brand, grade, state.settings);

      if (bags < threshold) {
        lowStockBrands.push({
          brandKey,
          brand,
          grade,
          bags: bags || 0,
          threshold
        });
      }
    });

    if (lowStockBrands.length > 0) {
      let desc = '';
      if (lowStockBrands.length === 1) {
        const item = lowStockBrands[0];
        desc = `<strong>${escapeHTML(item.brandKey)}</strong> has only <strong>${item.bags} bags</strong> in shop (below your set alert limit of ${item.threshold} bags). Plan factory replenishment.`;
      } else if (lowStockBrands.length <= 3) {
        const listStr = lowStockBrands.map(b => `<strong>${escapeHTML(b.brandKey)}</strong> (${b.bags}/${b.threshold} bags)`).join(', ');
        desc = `${lowStockBrands.length} brand grade(s) are below your set alert limits: ${listStr}. Plan factory replenishment.`;
      } else {
        const sampleStr = lowStockBrands.slice(0, 2).map(b => `${escapeHTML(b.brandKey)} (${b.bags}/${b.threshold})`).join(', ');
        desc = `${lowStockBrands.length} brand grade(s) have fallen below their set replenishment limits in shop (e.g. ${sampleStr}). Plan factory replenishment.`;
      }

      alerts.push({
        type: 'warning',
        icon: '⚠️',
        title: 'Depot Stock Low',
        desc: desc,
        actionText: isMobileReadOnly() ? 'View Stock →' : 'Inward Stock →',
        actionFn: isMobileReadOnly()
          ? "document.querySelector('[data-tab=\\'inventory\\']').click()"
          : "if(window.openInwardStockModal){window.openInwardStockModal()}else{document.querySelector('[data-tab=\\'inventory\\']').click()}"
      });
    }
  }

  // Check 2: Any dealer with overdue receivables past credit terms
  const orders = state.orders || [];
  const urgentDealers = state.dealers
    .map(d => {
      if (roundCurrency(d.outstandingBalance) <= 0) return null;
      const aging = calculateCustomerAging(d, orders);
      return aging.hasPastDue ? { dealer: d, aging } : null;
    })
    .filter(Boolean);

  if (urgentDealers.length > 0) {
    const totalUrgent = roundCurrency(
      urgentDealers.reduce((sum, item) => sum + (item.aging.overdueAmount || 0), 0)
    );
    alerts.push({
      type: 'danger',
      icon: '🛑',
      title: 'Urgent Receivables Follow-Up',
      desc: `${urgentDealers.length} customer(s) have ${formatCurrency(totalUrgent)} in overdue credit dues past agreed terms.`,
      actionText: 'Review Overdue →',
      actionFn: "document.querySelector('[data-tab=\\'dealers\\']').click()"
    });
  }

  if (alerts.length === 0) {
    banner.className = 'dashboard-alert-banner';
    banner.style.display = 'none';
    banner.innerHTML = '';
    return;
  }

  // Display the highest priority alert
  const alert = alerts.find(a => a.type === 'danger') || alerts[0];
  banner.className = `dashboard-alert-banner active ${alert.type === 'danger' ? 'danger' : ''}`;
  banner.style.display = 'flex';
  banner.innerHTML = `
    <div class="alert-banner-content">
      <span class="alert-banner-icon">${alert.icon}</span>
      <div>
        <strong style="color: var(--text-primary); font-size: 13px;">${alert.title}:</strong>
        <span style="color: var(--text-secondary); margin-left: 6px;">${alert.desc}</span>
      </div>
    </div>
    <button class="btn btn-sm ${alert.type === 'danger' ? 'btn-danger' : 'btn-primary'}" onclick="${alert.actionFn}" style="white-space: nowrap; font-size: 11.5px; padding: 4px 12px;">
      ${alert.actionText}
    </button>
  `;
}

/**
 * Render Brand Velocity Hub:
 * - View 1 (Default): Brand Volume Share, Revenue, and Real-Time Shop Stock
 * - View 2: Actual 7-Day Rolling Dispatch Trend (Bar Chart with Real Order Data)
 */
export function renderBrandVelocityHub() {
  const container = document.getElementById('brand-velocity-container');
  if (!container) return;

  const state = store.getState();
  const orders = state.orders || [];
  const shopGodown = state.godowns[0] || { brands: {} };

  // Dynamically derive active brands from spotPrices
  const PALETTE = ['#c82319', '#2563eb', '#059669', '#d97706', '#6366f1', '#0284c7', '#b91c1c', '#475569'];
  const uniqueBrands = [...new Set((state.spotPrices || []).map(sp => sp.brand))];
  const brandConfigs = uniqueBrands.length > 0
    ? uniqueBrands.map((b, i) => ({
        key: b,
        name: b.toLowerCase().includes('cement') ? b : `${b} Cement`,
        color: PALETTE[i % PALETTE.length]
      }))
    : [
        { key: 'ACC', name: 'ACC Cement', color: '#c82319' },
        { key: 'Ramco', name: 'Ramco Cement', color: '#2563eb' }
      ];

  const subEl = document.getElementById('dashboard-brand-subtitle');
  if (subEl) {
    subEl.textContent = uniqueBrands.length > 0 
      ? `${uniqueBrands.join(' • ')} performance & live depot stock`
      : 'Active brand performance & live depot stock';
  }

  const totalVolumeBagsAll = orders.reduce((sum, o) => sum + (parseInt(o.quantityBags, 10) || 0), 0);
  const totalVolumeMT = Number((totalVolumeBagsAll / 20).toFixed(3)) || 1;

  // Calculate stats for each brand (exact brand match to avoid prefix collisions)
  const brandStats = brandConfigs.map(cfg => {
    const cfgLower = cfg.key.toLowerCase().trim();
    const brandOrders = orders.filter(o => o.brand && o.brand.toLowerCase().trim() === cfgLower);
    const bagsSold = brandOrders.reduce((sum, o) => sum + (parseInt(o.quantityBags, 10) || 0), 0);
    const mtSold = Number((bagsSold / 20).toFixed(3));
    const revenue = brandOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const sharePct = Math.round((mtSold / totalVolumeMT) * 100) || 0;

    // Sum stock on hand from shop godown
    const brandKeysForCfg = new Set(
      (state.spotPrices || [])
        .filter(sp => sp.brand && sp.brand.toLowerCase().trim() === cfgLower)
        .map(sp => `${sp.brand} ${sp.grade}`.toLowerCase().trim())
    );
    let stockBags = 0;
    if (shopGodown.brands) {
      for (const [gradeName, qty] of Object.entries(shopGodown.brands)) {
        const gLower = gradeName.toLowerCase().trim();
        if (brandKeysForCfg.has(gLower) || (brandKeysForCfg.size === 0 && gLower.startsWith(cfgLower + ' '))) {
          stockBags += (qty || 0);
        }
      }
    }

    return {
      ...cfg,
      bagsSold,
      mtSold,
      revenue,
      sharePct,
      stockBags,
      orderCount: brandOrders.length
    };
  });

  // Calculate Grade Split (OPC 53 vs PPC vs Others)
  let opc53Bags = 0;
  let ppcBags = 0;
  let otherBags = 0;
  let totalBags = 0;

  orders.forEach(o => {
    const qty = o.quantityBags || 0;
    totalBags += qty;
    const grade = (o.grade || '').toUpperCase();
    if (grade.includes('53')) opc53Bags += qty;
    else if (grade.includes('PPC')) ppcBags += qty;
    else otherBags += qty;
  });

  const opc53Pct = totalBags ? Math.round((opc53Bags / totalBags) * 100) : 0;
  const ppcPct = totalBags ? Math.round((ppcBags / totalBags) * 100) : 0;
  const otherPct = totalBags ? Math.max(0, 100 - opc53Pct - ppcPct) : 0;

  if (currentBrandVelocityView === 'brand-share') {
    // VIEW 1: BRAND SHARE & DEPOT STOCK
    container.innerHTML = `
      <div class="brand-card-grid">
        ${brandStats.map(b => `
          <div class="brand-card" style="--brand-accent: ${b.color};">
            <div class="brand-card-header">
              <span class="brand-name-badge">
                <span class="brand-logo-pill"></span>
                ${escapeHTML(b.name)}
              </span>
              <span class="brand-stock-pill ${b.stockBags < 50 ? 'low' : ''}" title="Current live stock sitting in shop godown">
                📦 In-Stock: ${b.stockBags.toLocaleString()} Bags
              </span>
            </div>

            <div class="brand-stats-row">
              <div>
                <span class="brand-volume-main">${b.bagsSold.toLocaleString()}</span>
                <span style="font-size: 12px; color: var(--text-muted); font-weight: 600;"> Bags</span>
                <span style="font-size: 11.5px; color: var(--text-secondary); margin-left: 4px;">(${b.mtSold.toFixed(1)} MT)</span>
              </div>
              <div class="brand-rev-sub">${formatCurrency(b.revenue)}</div>
            </div>

            <div class="brand-progress-wrap">
              <div class="brand-progress-meta">
                <span>Volume Share: <strong>${b.sharePct}%</strong></span>
                <span>${b.orderCount} Indent(s)</span>
              </div>
              <div class="brand-progress-bar">
                <div class="brand-progress-fill" style="width: ${b.sharePct}%;"></div>
              </div>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- Cement Grade Composition (OPC 53 vs PPC) -->
      <div class="grade-distribution-container">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted);">
            Grade Ratio (OPC 53 vs PPC)
          </span>
          <span style="font-size: 11.5px; color: var(--text-secondary); font-weight: 600;">
            Total Sold: <strong>${totalBags.toLocaleString()} Bags</strong>
          </span>
        </div>

        <div class="grade-bar-segmented">
          <div class="grade-seg-opc53" style="width: ${opc53Pct}%;" title="OPC 53 Grade: ${opc53Bags.toLocaleString()} Bags (${opc53Pct}%)"></div>
          <div class="grade-seg-ppc" style="width: ${ppcPct}%;" title="PPC Grade: ${ppcBags.toLocaleString()} Bags (${ppcPct}%)"></div>
          ${otherPct > 0 ? `<div class="grade-seg-other" style="width: ${otherPct}%;" title="Other Grades: ${otherBags.toLocaleString()} Bags (${otherPct}%)"></div>` : ''}
        </div>

        <div class="grade-legend">
          <div class="grade-legend-item">
            <span class="grade-dot" style="background: #3b82f6;"></span>
            <span>OPC 53 Grade: <strong>${opc53Pct}%</strong> (${opc53Bags.toLocaleString()} Bags)</span>
          </div>
          <div class="grade-legend-item">
            <span class="grade-dot" style="background: #10b981;"></span>
            <span>PPC Grade: <strong>${ppcPct}%</strong> (${ppcBags.toLocaleString()} Bags)</span>
          </div>
          ${otherPct > 0 ? `
            <div class="grade-legend-item">
              <span class="grade-dot" style="background: #f59e0b;"></span>
              <span>Special/OPC 43: <strong>${otherPct}%</strong> (${otherBags.toLocaleString()} Bags)</span>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  } else {
    // VIEW 2: 7-DAY ROLLING ACTUAL DISPATCH BAR CHART
    renderSevenDayDispatchChart(container, orders);
  }
}

/**
 * Render Actual 7-Day Dispatch Trend Bar Chart (Real Data from state.orders)
 */
function renderSevenDayDispatchChart(container, orders) {
  // Generate date array for last 7 calendar days
  const dayStats = [];
  const now = new Date();

  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dateStr = getLocalDateStr(d);
    
    // Label
    let label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    if (i === 0) label = 'Today';
    else if (i === 1) label = 'Yesterday';

    // Find orders matching this date
    const dayOrders = orders.filter(o => o.orderDate === dateStr);
    const bags = dayOrders.reduce((sum, o) => sum + (parseInt(o.quantityBags, 10) || 0), 0);
    const mt = Number((bags / 20).toFixed(3));
    const gmv = dayOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    dayStats.push({
      date: dateStr,
      label,
      bags,
      mt,
      gmv,
      orderCount: dayOrders.length
    });
  }

  const total7DayBags = dayStats.reduce((sum, d) => sum + d.bags, 0);
  const total7DayGMV = dayStats.reduce((sum, d) => sum + d.gmv, 0);
  const maxBags = Math.max(...dayStats.map(d => d.bags), 500) * 1.25;

  const width = 600;
  const height = 180;
  const paddingX = 30;
  const paddingY = 24;
  const chartW = width - paddingX * 2;
  const chartH = height - paddingY * 2;
  const barWidth = 44;
  const step = chartW / 7;

  container.innerHTML = `
    <div class="real-chart-wrapper">
      <div class="real-chart-stats-summary">
        <div class="chart-stat-chip">
          <div class="chart-stat-label">7-Day Dispatches</div>
          <div class="chart-stat-val" style="color: var(--primary);">${total7DayBags.toLocaleString()} <span style="font-size: 12px; color: var(--text-muted);">Bags</span></div>
        </div>
        <div class="chart-stat-chip">
          <div class="chart-stat-label">7-Day Billed Revenue</div>
          <div class="chart-stat-val" style="color: var(--text-primary);">${formatCurrency(total7DayGMV)}</div>
        </div>
        <div class="chart-stat-chip">
          <div class="chart-stat-label">Daily Average</div>
          <div class="chart-stat-val" style="color: var(--brand-blue);">${Math.round(total7DayBags / 7).toLocaleString()} <span style="font-size: 12px; color: var(--text-muted);">Bags/day</span></div>
        </div>
      </div>

      <svg viewBox="0 0 ${width} ${height}" class="real-dispatch-chart-svg" preserveAspectRatio="none">
        <defs>
          <linearGradient id="barActiveGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#c82319"/>
            <stop offset="100%" stop-color="#991b1b"/>
          </linearGradient>
          <linearGradient id="barTodayGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2563eb"/>
            <stop offset="100%" stop-color="#1d4ed8"/>
          </linearGradient>
        </defs>

        <!-- Horizontal Guideline -->
        <line x1="${paddingX}" y1="${height - paddingY}" x2="${width - paddingX}" y2="${height - paddingY}" stroke="var(--border-medium)" stroke-width="1" class="real-chart-guideline"/>

        <!-- 7 Daily Bars -->
        ${dayStats.map((d, i) => {
          const x = paddingX + i * step + (step - barWidth) / 2;
          const barH = d.bags > 0 ? Math.max(12, (d.bags / maxBags) * chartH) : 0;
          const y = height - paddingY - barH;
          const isToday = i === 6;
          const fill = isToday ? 'url(#barTodayGradient)' : 'url(#barActiveGradient)';

          return `
            <!-- Bar or Empty Placeholder -->
            ${d.bags > 0 ? `
              <rect x="${x}" y="${y}" width="${barWidth}" height="${barH}" rx="5" ry="5" fill="${fill}" class="real-chart-bar">
                <title>${d.label} (${d.date}): ${d.bags} Bags (${d.mt} MT) - ${formatCurrency(d.gmv)}</title>
              </rect>
              <!-- Bag Value Label on Top -->
              <text x="${x + barWidth / 2}" y="${y - 6}" fill="var(--text-primary)" class="real-chart-bar-val" font-size="11" font-weight="800" text-anchor="middle" font-family="var(--font-mono)">
                ${d.bags}
              </text>
            ` : `
              <rect x="${x}" y="${height - paddingY - 8}" width="${barWidth}" height="8" rx="2" ry="2" fill="var(--border-subtle)" stroke="var(--border-medium)" stroke-dasharray="2 2" class="real-chart-empty-bar"/>
              <text x="${x + barWidth / 2}" y="${height - paddingY - 12}" fill="var(--text-muted)" class="real-chart-empty-val" font-size="10" font-weight="600" text-anchor="middle" font-family="var(--font-mono)">
                0
              </text>
            `}

            <!-- Day Label Below -->
            <text x="${x + barWidth / 2}" y="${height - 6}" fill="${isToday ? 'var(--brand-blue)' : 'var(--text-secondary)'}" class="real-chart-day-label ${isToday ? 'today' : ''}" font-size="11" font-weight="${isToday ? '800' : '600'}" text-anchor="middle">
              ${d.label}
            </text>
          `;
        }).join('')}
      </svg>
    </div>
  `;
}

/**
 * Render Recent Orders Table with Filter Support
 */
export function renderDashboardRecentOrders(orders) {
  const container = document.getElementById('dashboard-recent-orders');
  if (!container) return;

  let filteredOrders = Array.isArray(orders) ? [...orders] : [];
  if (currentDashboardOrdersFilter === 'Confirmed') {
    filteredOrders = filteredOrders.filter(o => (o.status || 'Confirmed') === 'Confirmed');
  } else if (currentDashboardOrdersFilter === 'Delivered') {
    filteredOrders = filteredOrders.filter(o => o.status === 'Delivered');
  } else if (currentDashboardOrdersFilter === 'Credit') {
    filteredOrders = filteredOrders.filter(o => {
      const ps = (o.paymentStatus || '').toLowerCase();
      return ps.includes('credit') || ps.includes('cheque');
    });
  }

  const recent = filteredOrders.slice(0, 5);

  if (recent.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 32px 16px; color: var(--text-muted);">
        <div style="font-size: 24px; margin-bottom: 6px;">📦</div>
        <strong style="color: var(--text-primary); font-size: 13.5px;">${currentDashboardOrdersFilter === 'ALL' ? 'No customer orders recorded yet' : `No ${currentDashboardOrdersFilter} orders found`}</strong>
        <p style="font-size: 12px; margin: 4px 0 0 0;">${currentDashboardOrdersFilter === 'ALL' ? (isMobileReadOnly() ? 'Open Settings (⚙️) to load your latest Drive backup file.' : "Click '+ Create New Indent' to record your first cement sales dispatch.") : 'Try switching filter pills above.'}</p>
      </div>
    `;
    return;
  }

  if (isMobileReadOnly()) {
    container.innerHTML = `
      <div class="mobile-card-list">
        ${recent.map(o => {
          const safeId = escapeHTML(o.id);
          return `
            <div class="mobile-item-card">
              <div class="mobile-card-top">
                <div class="mobile-card-main">
                  <div class="mobile-card-title">${escapeHTML(o.dealerName)}</div>
                  <div class="mobile-card-sub">${safeId} • ${escapeHTML(o.orderDate)}</div>
                </div>
                <div class="mobile-card-right">
                  <div class="mobile-card-amount">${formatCurrency(o.totalAmount)}</div>
                  <div class="mobile-card-qty">${(o.quantityBags || 0).toLocaleString()} Bags</div>
                </div>
              </div>
              <div class="mobile-card-bottom">
                <span class="grade-tag ${getGradeClass(o.grade)}">${escapeHTML(o.brand)} ${escapeHTML(o.grade)}</span>
                <div class="mobile-card-actions">
                  <button class="btn btn-xs btn-secondary btn-dash-invoice" data-id="${safeId}">🧾 Bill</button>
                  <button class="btn btn-xs btn-whatsapp btn-dash-wa" data-id="${safeId}">💬 WA</button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else {
    container.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Order ID & Date</th>
            <th>Dealer / Contractor</th>
            <th>Grade & Brand</th>
            <th>Volume</th>
            <th>Value (₹)</th>
            <th>Vehicle / e-Way</th>
            <th style="text-align: right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${recent.map(o => {
            const safeId = escapeHTML(o.id);
            return `
            <tr>
              <td>
                <strong style="font-family: var(--font-mono); color: var(--primary); font-size: 13px;">${safeId}</strong>
                <div style="font-size: 11px; color: var(--text-muted);">${escapeHTML(o.orderDate)}</div>
              </td>
              <td>
                <div style="font-weight: 700; color: var(--text-primary); font-size: 13.5px;">${escapeHTML(o.dealerName)}</div>
                <div style="font-size: 11px; color: var(--text-muted);">${escapeHTML(o.paymentStatus || 'Net 30')}</div>
              </td>
              <td>
                <span class="grade-tag ${getGradeClass(o.grade)}">${escapeHTML(o.brand)} ${escapeHTML(o.grade)}</span>
              </td>
              <td>
                <strong style="color: var(--primary); font-size: 13.5px;">${(o.quantityBags || 0).toLocaleString()} Bags</strong>
                <div style="font-size: 11px; color: var(--text-secondary);">${o.quantityMT} MT</div>
              </td>
              <td>
                <strong style="font-size: 13.5px; color: var(--text-primary);">${formatCurrency(o.totalAmount)}</strong>
              </td>
              <td>
                <div style="font-size: 12px; font-weight: 600;">${escapeHTML(o.truckNo || 'Direct Transport')}</div>
                <div style="font-size: 10px; font-family: var(--font-mono); color: var(--text-muted);">e-Way: ${escapeHTML(o.eWayBill || 'N/A')}</div>
              </td>
              <td style="text-align: right;">
                <div style="display: inline-flex; gap: 4px;">
                  <button class="btn btn-xs btn-secondary btn-dash-invoice" data-id="${safeId}" title="View GST Tax Invoice" style="padding: 2px 7px; font-size: 11px;">
                    🧾 Bill
                  </button>
                  <button class="btn btn-xs btn-whatsapp btn-dash-wa" data-id="${safeId}" title="Send Invoice via WhatsApp" style="padding: 2px 7px; font-size: 11px;">
                    💬 WA
                  </button>
                </div>
              </td>
            </tr>
          `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  // Attach dynamic button listeners
  container.querySelectorAll('.btn-dash-invoice').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      openInvoiceModal(orderId);
    });
  });

  container.querySelectorAll('.btn-dash-wa').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      shareOrderInvoiceWhatsApp(orderId);
    });
  });
}

/**
 * Render Customer Outstanding Dues Widget with 1-Click WhatsApp Reminders
 */
export function renderDashboardDues(dealers) {
  const container = document.getElementById('dashboard-dues-summary');
  if (!container) return;

  const withDues = (dealers || []).filter(d => roundCurrency(d.outstandingBalance) > 0);
  
  if (withDues.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 32px 16px; color: var(--text-muted);">
        <div style="font-size: 26px; margin-bottom: 6px;">🎉</div>
        <strong style="color: var(--text-primary); font-size: 13.5px;">No Pending Overdue Accounts</strong>
        <p style="font-size: 12px; margin: 4px 0 0 0;">All customer accounts and bills are fully settled.</p>
      </div>
    `;
    return;
  }

  const state = store.getState();
  const orders = state.orders || [];

  // Calculate Receivables Aging for each customer with dues
  const duesWithAging = withDues.map(d => {
    const aging = calculateCustomerAging(d, orders);
    return { dealer: d, aging };
  });

  // Sort customers with overdue past-term amounts first, then 16+ days, then 8-15 days
  duesWithAging.sort((a, b) => {
    if (a.aging.overdue16PlusAmount !== b.aging.overdue16PlusAmount) {
      return b.aging.overdue16PlusAmount - a.aging.overdue16PlusAmount;
    }
    if (a.aging.overdueAmount !== b.aging.overdueAmount) {
      return b.aging.overdueAmount - a.aging.overdueAmount;
    }
    if (a.aging.bucket_16_plus > 0 && b.aging.bucket_16_plus === 0) return -1;
    if (b.aging.bucket_16_plus > 0 && a.aging.bucket_16_plus === 0) return 1;
    if (a.aging.bucket_16_plus > 0 && b.aging.bucket_16_plus > 0) {
      return b.aging.bucket_16_plus - a.aging.bucket_16_plus;
    }
    if (a.aging.bucket_8_15 > 0 && b.aging.bucket_8_15 === 0) return -1;
    if (b.aging.bucket_8_15 > 0 && a.aging.bucket_8_15 === 0) return 1;
    if (a.aging.bucket_8_15 > 0 && b.aging.bucket_8_15 > 0) {
      return b.aging.bucket_8_15 - a.aging.bucket_8_15;
    }
    return (b.dealer.outstandingBalance || 0) - (a.dealer.outstandingBalance || 0);
  });

  const escapeAttr = (str) => String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  container.innerHTML = duesWithAging.slice(0, 4).map(({ dealer: d, aging }) => {
    const dealerOrders = orders.filter(o => matchesDealerRecord(o, d.id, d.name));
    const latestOrder = dealerOrders.length > 0 ? dealerOrders[0] : null;
    
    let termsDisplay = `${d.creditDays ?? 30} Days Net`;
    if (latestOrder && latestOrder.paymentStatus) {
      termsDisplay = latestOrder.paymentStatus;
    } else if (d.creditDays !== undefined && d.creditDays !== null) {
      termsDisplay = `${d.creditDays} Days Net`;
    }

    const isUrgent = aging.hasOverdue16;
    const isPastDue = aging.hasPastDue;
    const isDue8 = aging.bucket_8_15 > 0;
    const safeName = escapeAttr(d.name);
    const safeId = escapeAttr(d.id);

    let dueBadgeHTML = `<span class="badge-current-aging">✅ 0–7 Days</span>`;
    if (isUrgent) {
      dueBadgeHTML = `<span class="badge-urgent-aging">⚠️ 16+ Days Overdue</span>`;
    } else if (isPastDue) {
      dueBadgeHTML = `<span class="badge-urgent-aging">⚠️ Past Due Terms</span>`;
    } else if (aging.bucket_16_plus > 0) {
      dueBadgeHTML = `<span class="badge-due-aging">⏳ 16+d (In Terms)</span>`;
    } else if (isDue8) {
      dueBadgeHTML = `<span class="badge-due-aging">⏳ 8–15 Days</span>`;
    }

    return `
      <div class="dashboard-due-card ${isUrgent || isPastDue ? 'urgent-card' : ''}">
        <div class="due-card-header">
          <div style="min-width: 0;">
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              <span class="due-dealer-name">${safeName}</span>
              ${dueBadgeHTML}
            </div>
            <div class="due-dealer-sub">
              ${escapeAttr(d.city || state.settings?.city || 'Local')} • Terms: <strong style="color: var(--brand-blue);">${escapeAttr(termsDisplay)}</strong>
            </div>
          </div>
          <div class="due-card-actions">
            <div class="due-total-amount">${formatCurrency(d.outstandingBalance)}</div>
            <div class="due-btn-group">
              <button type="button" class="btn btn-xs btn-outline-primary btn-due-record" data-id="${safeId}" data-name="${safeName}" data-bal="${d.outstandingBalance}" style="padding: 2px 7px; font-size: 10px;" title="Record payment receipt">
                💰 Record
              </button>
              <button type="button" class="btn-wa-remind btn-due-wa" data-id="${safeId}" title="Send WhatsApp payment reminder">
                💬 Remind
              </button>
            </div>
          </div>
        </div>

        <div class="due-aging-section">
          ${renderAgingGridHTML(aging, true)}
          ${renderAgingBarHTML(aging)}
        </div>
      </div>
    `;
  }).join('');

  container.querySelectorAll('.btn-due-record').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const name = btn.getAttribute('data-name');
      const bal = Number(btn.getAttribute('data-bal')) || 0;
      if (window.openPaymentModalForDealer) {
        window.openPaymentModalForDealer(id, name, bal);
      } else {
        document.querySelector('[data-tab="dealers"]')?.click();
      }
    });
  });

  container.querySelectorAll('.btn-due-wa').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      if (window.shareDealerDuesWhatsApp) {
        window.shareDealerDuesWhatsApp(id);
      }
    });
  });
}

export function getStatusBadgeClass(status) {
  switch (status) {
    case 'Confirmed': return 'badge-confirmed';
    case 'Pending': return 'badge-pending';
    case 'Dispatched': return 'badge-confirmed';
    case 'Available': return 'badge-confirmed';
    case 'Loading': return 'badge-pending';
    case 'Idle': return 'badge-outline';
    default: return 'badge-outline';
  }
}

export function getGradeClass(grade) {
  if (!grade) return 'white';
  if (grade.includes('53')) return 'opc-53';
  if (grade.includes('43')) return 'opc-43';
  if (grade.includes('PPC')) return 'ppc';
  if (grade.includes('PSC') || grade.includes('Slag')) return 'psc';
  return 'white';
}

/**
 * Render Pre-Booked Delivery Reminder Widget - Clean & Modern UI
 * Displays upcoming dispatches 1 day before delivery (1-Day Notice) and on the day of delivery,
 * plus upcoming bookings, so the cement dealer never forgets an upcoming dispatch.
 * Handles multiple pre-order customers gracefully with filter tabs, clean pill tags, and precision layout.
 */
export function renderPreordersReminderWidget(orders = []) {
  const container = document.getElementById('dashboard-preorders-container');
  if (!container) return;

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${day}`;

  const tmr = new Date(now);
  tmr.setDate(tmr.getDate() + 1);
  const tmrYear = tmr.getFullYear();
  const tmrMonth = String(tmr.getMonth() + 1).padStart(2, '0');
  const tmrDay = String(tmr.getDate()).padStart(2, '0');
  const tomorrowStr = `${tmrYear}-${tmrMonth}-${tmrDay}`;

  function getDiffDays(dStr) {
    if (!dStr) return null;
    const parts1 = dStr.split('-').map(Number);
    const parts2 = todayStr.split('-').map(Number);
    const d1 = new Date(parts1[0], parts1[1] - 1, parts1[2]);
    const d2 = new Date(parts2[0], parts2[1] - 1, parts2[2]);
    return Math.round((d1.getTime() - d2.getTime()) / (1000 * 60 * 60 * 24));
  }

  // Filter: Orders that are scheduled for Today, Tomorrow, or future advance bookings
  const allUpcoming = (orders || []).filter(o => {
    if (!o.orderDate) return false;
    const diff = getDiffDays(o.orderDate);
    return diff !== null && diff >= 0;
  }).sort((a, b) => {
    const diffA = getDiffDays(a.orderDate);
    const diffB = getDiffDays(b.orderDate);
    if (diffA !== diffB) return diffA - diffB;
    return (b.quantityBags || 0) - (a.quantityBags || 0);
  });

  const todayOrders = allUpcoming.filter(o => getDiffDays(o.orderDate) === 0);
  const tomorrowOrders = allUpcoming.filter(o => getDiffDays(o.orderDate) === 1);
  const plus2Orders = allUpcoming.filter(o => getDiffDays(o.orderDate) >= 2);
  const hasToday = todayOrders.length > 0;

  if (allUpcoming.length === 0) {
    container.innerHTML = `
      <div class="preorders-widget-header">
        <div class="preorders-widget-title">
          <span class="preorder-bell-icon">🔔</span>
          <span class="preorder-title-text">Delivery Reminders</span>
        </div>
        <button class="btn-preorder-add" onclick="if(window.openNewOrderModal){window.openNewOrderModal(null, true);}else{document.getElementById('btn-open-new-order-modal').click();}" title="Pre-Book a new cement delivery">
          + Pre-Book
        </button>
      </div>
      <div class="preorder-empty-clean">
        <div class="preorder-empty-badge">✅</div>
        <div class="preorder-empty-text">
          <div class="empty-primary">All Dispatches Clear</div>
          <div class="empty-secondary">No cement deliveries scheduled for today or upcoming days</div>
        </div>
      </div>
    `;
    return;
  }

  // Auto-select tab if user hasn't explicitly clicked one yet
  if (!hasUserChangedPreordersFilter) {
    if (todayOrders.length > 0) {
      currentPreordersFilter = 'TODAY';
    } else if (tomorrowOrders.length > 0) {
      currentPreordersFilter = 'TOMORROW';
    } else if (plus2Orders.length > 0) {
      currentPreordersFilter = 'PLUS2';
    } else {
      currentPreordersFilter = 'TODAY';
    }
  }

  // Filter based on active tab
  let visibleOrders = todayOrders;
  let filterLabel = 'Today';
  if (currentPreordersFilter === 'TOMORROW') {
    visibleOrders = tomorrowOrders;
    filterLabel = 'Tomorrow';
  } else if (currentPreordersFilter === 'PLUS2') {
    visibleOrders = plus2Orders;
    filterLabel = '+2 Days';
  } else {
    currentPreordersFilter = 'TODAY';
    visibleOrders = todayOrders;
    filterLabel = 'Today';
  }

  container.innerHTML = `
    <div class="preorders-widget-header">
      <div class="preorders-widget-title">
        <span class="preorder-bell-icon">🔔</span>
        <span class="preorder-title-text">Delivery Reminders</span>
        ${hasToday ? '<span class="preorder-pulse-dot" title="Active deliveries scheduled for today!"></span>' : ''}
      </div>

      <div class="preorder-filter-group">
        <button class="preorder-filter-chip chip-today ${currentPreordersFilter === 'TODAY' ? 'active' : ''}" onclick="window.setPreordersFilter('TODAY')" title="Deliveries scheduled for Today">
          Today <span class="chip-count">(${todayOrders.length})</span>
        </button>
        <button class="preorder-filter-chip chip-tomorrow ${currentPreordersFilter === 'TOMORROW' ? 'active' : ''}" onclick="window.setPreordersFilter('TOMORROW')" title="Deliveries scheduled for Tomorrow">
          Tomorrow <span class="chip-count">(${tomorrowOrders.length})</span>
        </button>
        <button class="preorder-filter-chip chip-plus2 ${currentPreordersFilter === 'PLUS2' ? 'active' : ''}" onclick="window.setPreordersFilter('PLUS2')" title="Deliveries scheduled for +2 days and beyond">
          +2 <span class="chip-count">(${plus2Orders.length})</span>
        </button>
      </div>

      <button class="btn-preorder-add" onclick="if(window.openNewOrderModal){window.openNewOrderModal(null, true);}else{document.getElementById('btn-open-new-order-modal').click();}" title="Pre-Book a new cement delivery">
        + Pre-Book
      </button>
    </div>

    <div class="preorders-list-scroll">
      ${visibleOrders.length === 0 ? `
        <div class="preorder-empty-clean" style="padding: 16px 12px; margin: 4px 0;">
          <div class="preorder-empty-badge" style="font-size: 1.25rem;">📦</div>
          <div class="preorder-empty-text">
            <div class="empty-primary" style="font-size: 13px;">No Dispatches for ${filterLabel}</div>
            <div class="empty-secondary" style="font-size: 11px;">${isMobileReadOnly() ? 'No scheduled deliveries in this snapshot' : 'Click "+ Pre-Book" to schedule a delivery'}</div>
          </div>
        </div>
      ` : visibleOrders.map(o => {
        const diff = getDiffDays(o.orderDate);
        let pillClass = 'pill-future';
        let pillLabel = `+${diff}d`;
        let rowClass = '';

        if (diff === 0) {
          pillClass = 'pill-today';
          pillLabel = '<span class="pill-dot"></span>Today';
          rowClass = 'row-today';
        } else if (diff === 1) {
          pillClass = 'pill-tomorrow';
          pillLabel = 'Tomorrow';
          rowClass = 'row-tomorrow';
        } else if (diff === 2) {
          pillClass = 'pill-plus2';
          pillLabel = '+2 Days';
          rowClass = 'row-plus2';
        }

        const bagsNum = parseInt(o.quantityBags, 10) || 0;
        const bags = bagsNum.toLocaleString();
        const mt = (bagsNum / 20).toFixed(1);
        const customerName = escapeHTML(o.dealerName || 'Direct Customer');
        const brandGrade = escapeHTML(`${o.brand || 'Cement'} ${o.grade || ''}`.trim());
        const truckInfo = o.truckNo && o.truckNo !== 'Unassigned' && o.truckNo !== 'Direct Dispatch Trailer'
          ? ` • 🚚 ${escapeHTML(o.truckNo)}`
          : '';
        const safeOrderId = escapeHTML(o.id);

        return `
          <div class="preorder-card-row ${rowClass}">
            <div class="preorder-pill-col">
              <span class="preorder-status-pill ${pillClass}">
                ${pillLabel}
              </span>
            </div>

            <div class="preorder-info-col">
              <div class="preorder-customer-name" title="${customerName}">${customerName}</div>
              <div class="preorder-brand-line" title="${brandGrade}${truckInfo}">${brandGrade}${truckInfo}</div>
            </div>

            <div class="preorder-qty-block">
              <div class="preorder-qty-bags">
                <span class="qty-num">${bags}</span>
                <span class="qty-unit">Bags</span>
              </div>
              <div class="preorder-qty-mt">${mt} MT</div>
            </div>

            <div class="preorder-actions-col">
              <button type="button" class="btn-preorder-icon btn-preorder-bill" data-order-id="${safeOrderId}" title="View & Print Bill">
                🧾
              </button>
              <button type="button" class="btn-preorder-icon btn-preorder-wa" data-order-id="${safeOrderId}" title="Send WhatsApp Delivery Notice">
                💬
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  container.querySelectorAll('.btn-preorder-bill').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-order-id');
      if (id) openInvoiceModal(id);
    });
  });
  container.querySelectorAll('.btn-preorder-wa').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-order-id');
      if (id) shareOrderInvoiceWhatsApp(id);
    });
  });
}
