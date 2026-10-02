/**
 * Nandi Traders - Dealers & Credit Ledger
 * Manages institutional buyers, sub-dealers, credit exposure, and payment receipts.
 */

import { store } from './state.js';
import { formatCurrency } from './dashboard.js';
import { calculateCustomerAging, getOrderAgingInfo, renderAgingBarHTML, renderAgingGridHTML } from './aging.js';

export { calculateCustomerAging, getOrderAgingInfo };

export function initDealers() {
  renderDealersView();
  store.subscribe(renderDealersView);
  setupDealerListeners();
}

export function renderDealersView() {
  const container = document.getElementById('dealers-grid-container');
  if (!container) return;

  const state = store.getState();
  const dealers = state.dealers || [];

  if (dealers.length === 0) {
    container.innerHTML = `
      <div class="cal-empty-state" style="grid-column: 1 / -1; background: var(--bg-surface); border: 1px dashed var(--border-medium); border-radius: var(--radius-md); padding: 48px 24px;">
        <div class="empty-icon" style="font-size: 42px; margin-bottom: 12px;">👥</div>
        <h3 style="margin: 0 0 6px 0; font-size: 18px; color: var(--text-primary);">No Dealers Registered Yet</h3>
        <p style="margin: 0 0 20px 0; font-size: 13px; color: var(--text-muted); max-width: 440px;">
          Add your construction contractors, retail sub-dealers, builders, or RMC plants to begin booking cement indents and tracking credit ledgers.
        </p>
        <button class="btn btn-primary" id="btn-empty-register-dealer" onclick="document.getElementById('add-dealer-modal').classList.add('active')">
          ➕ Register New Dealer
        </button>
      </div>
    `;
    return;
  }

  container.innerHTML = dealers.map(dealer => {
    const availableCredit = Math.max(0, dealer.creditLimit - dealer.outstandingBalance);
    const utilizationPct = Math.min(100, Math.round((dealer.outstandingBalance / dealer.creditLimit) * 100));
    
    let barColor = 'var(--success)';
    if (utilizationPct > 70) barColor = 'var(--warning)';
    if (utilizationPct > 90) barColor = 'var(--danger)';

    const aging = calculateCustomerAging(dealer, state.orders || []);
    const isUrgent = aging.bucket_60_plus > 0;
    const isDue31 = aging.bucket_31_60 > 0;

    return `
      <div class="glass-card dealer-card" style="${isUrgent ? 'border-left: 3.5px solid var(--danger);' : ''}">
        <div style="display: flex; justify-content: space-between; align-items: flex-start;">
          <div>
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <span style="font-family: var(--font-mono); font-size: 11px; color: var(--primary); font-weight: 700;">${dealer.id}</span>
              <span class="badge badge-outline" style="font-size: 10px;">Rating: ${dealer.rating || 'A'}</span>
              ${isUrgent ? `<span class="badge-urgent-aging" style="font-size: 9.5px; padding: 1px 6px;">⚠️ 60+ Overdue</span>` : ''}
            </div>
            <h3 style="font-size: 16px; font-weight: 800; color: var(--text-primary); margin-top: 4px;">${dealer.name}</h3>
            <div style="font-size: 12px; color: var(--text-muted);">${dealer.type || 'Buyer'} • ${dealer.city || 'Karnataka'}</div>
          </div>
          <div style="text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
            <div style="font-size: 11px; color: var(--text-muted);">Credit Terms</div>
            <div style="font-size: 13px; font-weight: 700; color: var(--brand-blue);">${dealer.creditDays || 30} Days Net</div>
            <button class="btn btn-xs btn-outline-danger delete-dealer-btn" data-id="${dealer.id}" data-name="${dealer.name}" title="Remove Dealer" style="margin-top: 4px; padding: 2px 6px; font-size: 11px;">
              🗑️ Delete
            </button>
          </div>
        </div>

        <div style="margin-top: 14px; background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 14px;">
          <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 6px;">
            <span style="color: var(--text-muted);">Credit Limit: <strong>${formatCurrency(dealer.creditLimit)}</strong></span>
            <span style="color: ${utilizationPct > 85 ? 'var(--danger)' : 'var(--text-secondary)'}; font-weight: 700;">
              ${utilizationPct}% Utilized
            </span>
          </div>
          <div class="meter-bar" style="height: 6px;">
            <div class="meter-fill" style="width: ${utilizationPct}%; background: ${barColor};"></div>
          </div>
          <div style="display: flex; justify-content: space-between; margin-top: 10px; font-size: 12.5px;">
            <div>
              <div style="font-size: 11px; color: var(--text-muted);">Outstanding Balance</div>
              <div style="font-weight: 800; color: var(--danger); font-size: 14px;">${formatCurrency(dealer.outstandingBalance)}</div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 11px; color: var(--text-muted);">Available Credit Headroom</div>
              <div style="font-weight: 800; color: var(--success); font-size: 14px;">${formatCurrency(availableCredit)}</div>
            </div>
          </div>

          <!-- Receivables Aging (FIFO Breakdown) -->
          <div style="margin-top: 12px; padding-top: 10px; border-top: 1px dashed var(--border-subtle);">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted);">Receivables Aging (FIFO)</span>
              ${isUrgent ? `<span class="badge-urgent-aging" style="font-size: 10px; padding: 2px 6px;">⚠️ Critical Follow-up</span>` : (isDue31 ? `<span class="badge-due-aging" style="font-size: 10px; padding: 2px 6px;">⏳ 31–60d Due</span>` : `<span class="badge-current-aging" style="font-size: 10px; padding: 2px 6px;">✅ Current</span>`)}
            </div>
            ${renderAgingGridHTML(aging, true)}
            ${renderAgingBarHTML(aging)}
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; color: var(--text-muted); margin-top: 8px;">
          <span>Contact: <strong>${dealer.contactPerson || dealer.name}</strong></span>
          <span>GSTIN: <strong style="font-family: var(--font-mono); font-size: 11px;">${dealer.gstin || 'N/A'}</strong></span>
        </div>

        <div style="display: flex; gap: 8px; margin-top: 12px;">
          <button class="btn btn-sm btn-primary record-payment-btn" data-id="${dealer.id}" data-name="${dealer.name}" data-bal="${dealer.outstandingBalance}" style="flex: 1;">
            💰 Record Payment
          </button>
          <button class="btn btn-sm btn-secondary view-statement-btn" data-id="${dealer.id}" data-name="${dealer.name}">
            📜 Statement
          </button>
        </div>
      </div>
    `;
  }).join('');

  // Attach Payment Modal Triggers
  container.querySelectorAll('.record-payment-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const dealerId = btn.getAttribute('data-id');
      const dealerName = btn.getAttribute('data-name');
      const balance = btn.getAttribute('data-bal');
      openPaymentModal(dealerId, dealerName, balance);
    });
  });

  // Attach Statement Triggers
  container.querySelectorAll('.view-statement-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const dealerId = btn.getAttribute('data-id');
      const dealerName = btn.getAttribute('data-name');
      openStatementModal(dealerId, dealerName);
    });
  });

  // Attach Delete Dealer Triggers
  container.querySelectorAll('.delete-dealer-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const dealerId = btn.getAttribute('data-id');
      const dealerName = btn.getAttribute('data-name');
      if (confirm(`Are you sure you want to remove ${dealerName} (${dealerId}) from your dealer directory?`)) {
        store.deleteDealer(dealerId);
        window.showToast(`Dealer ${dealerName} removed`, 'info');
      }
    });
  });
}

export function openPaymentModal(dealerId, dealerName, balance) {
  const modal = document.getElementById('record-payment-modal');
  if (!modal) return;

  document.getElementById('payment-dealer-id').value = dealerId;
  document.getElementById('payment-dealer-name-display').textContent = dealerName;
  document.getElementById('payment-balance-display').textContent = formatCurrency(balance);
  document.getElementById('payment-amount-input').value = balance;

  modal.classList.add('active');
}

if (typeof window !== 'undefined') {
  window.openPaymentModalForDealer = (dealerId, dealerName, balance) => {
    const dealersTab = document.querySelector('[data-tab="dealers"]');
    if (dealersTab) dealersTab.click();
    setTimeout(() => {
      openPaymentModal(dealerId, dealerName, balance);
    }, 50);
  };
}


function openStatementModal(dealerId, dealerName) {
  const modal = document.getElementById('dealer-statement-modal');
  if (!modal) return;

  const state = store.getState();
  const dealerOrders = state.orders.filter(o => o.dealerId === dealerId || (o.dealerName && o.dealerName.toLowerCase() === dealerName.toLowerCase()));
  const dealer = state.dealers.find(d => d.id === dealerId);

  document.getElementById('statement-dealer-name').textContent = dealerName;
  document.getElementById('statement-dealer-gstin').textContent = dealer ? dealer.gstin : '';
  document.getElementById('statement-dealer-limit').textContent = dealer ? formatCurrency(dealer.creditLimit) : '';
  document.getElementById('statement-dealer-balance').textContent = dealer ? formatCurrency(dealer.outstandingBalance) : '';

  // Receivables Aging Banner
  const aging = calculateCustomerAging(dealer, state.orders || []);
  let agingContainer = document.getElementById('statement-aging-container');
  if (!agingContainer) {
    agingContainer = document.createElement('div');
    agingContainer.id = 'statement-aging-container';
    const tableContainer = modal.querySelector('.table-container');
    if (tableContainer && tableContainer.parentNode) {
      tableContainer.parentNode.insertBefore(agingContainer, tableContainer);
    }
  }

  if (agingContainer) {
    agingContainer.innerHTML = `
      <div class="statement-aging-banner">
        <div class="stmt-aging-card">
          <div class="stmt-aging-title">0–30 Days (Current)</div>
          <div class="stmt-aging-val" style="color: #10b981;">${formatCurrency(aging.bucket_0_30)}</div>
        </div>
        <div class="stmt-aging-card ${aging.bucket_31_60 > 0 ? 'has-due' : ''}">
          <div class="stmt-aging-title">31–60 Days (Aging)</div>
          <div class="stmt-aging-val" style="color: #f59e0b;">${formatCurrency(aging.bucket_31_60)}</div>
        </div>
        <div class="stmt-aging-card ${aging.bucket_60_plus > 0 ? 'is-urgent' : ''}">
          <div class="stmt-aging-title">60+ Days (Critical)</div>
          <div class="stmt-aging-val" style="${aging.bucket_60_plus > 0 ? 'color: var(--danger);' : ''}">${formatCurrency(aging.bucket_60_plus)}</div>
        </div>
      </div>
      <div style="margin-bottom: 14px;">
        ${renderAgingBarHTML(aging)}
      </div>
    `;
  }

  const tableHead = modal.querySelector('.data-table thead tr');
  if (tableHead) {
    tableHead.innerHTML = `
      <th>Order Ref</th>
      <th>Date</th>
      <th>Brand & Grade</th>
      <th>Volume</th>
      <th>Debit Value (₹)</th>
      <th>Age / Overdue</th>
      <th>Status</th>
    `;
  }

  const tableBody = document.getElementById('statement-table-body');
  if (tableBody) {
    if (dealerOrders.length === 0) {
      tableBody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #64748b; padding: 20px;">No historical orders on file.</td></tr>`;
    } else {
      tableBody.innerHTML = dealerOrders.map(o => {
        const agingInfo = getOrderAgingInfo(o.orderDate);
        return `
          <tr>
            <td style="font-family: monospace; font-weight: 700;">${o.id}</td>
            <td>${o.orderDate}</td>
            <td>${o.brand} ${o.grade}</td>
            <td>${o.quantityMT} MT (${o.quantityBags} Bags)</td>
            <td>${formatCurrency(o.totalAmount)}</td>
            <td><span class="badge ${agingInfo.badgeClass}">${agingInfo.label}</span></td>
            <td><span class="badge ${o.status === 'Delivered' ? 'badge-delivered' : 'badge-in-transit'}">${o.status}</span></td>
          </tr>
        `;
      }).join('');
    }
  }

  modal.classList.add('active');
}

function setupDealerListeners() {
  const payModal = document.getElementById('record-payment-modal');
  const payCloseBtn = document.getElementById('btn-close-payment-modal');
  const payCancelBtn = document.getElementById('btn-cancel-payment-modal');
  const payForm = document.getElementById('record-payment-form');

  const closePayFn = () => payModal && payModal.classList.remove('active');
  if (payCloseBtn) payCloseBtn.addEventListener('click', closePayFn);
  if (payCancelBtn) payCancelBtn.addEventListener('click', closePayFn);

  if (payForm) {
    payForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const dealerId = document.getElementById('payment-dealer-id').value;
      const amount = document.getElementById('payment-amount-input').value;
      const mode = document.getElementById('payment-mode-select').value;
      const ref = document.getElementById('payment-ref-input').value;

      store.recordPayment(dealerId, amount, mode, ref);
      closePayFn();
      payForm.reset();
      window.showToast(`Payment of ${formatCurrency(amount)} recorded successfully!`, 'success');
    });
  }

  // Statement modal close
  const stmtModal = document.getElementById('dealer-statement-modal');
  const stmtClose = document.getElementById('btn-close-statement-modal');
  if (stmtClose && stmtModal) {
    stmtClose.addEventListener('click', () => stmtModal.classList.remove('active'));
  }

  // Add Dealer Modal listeners
  const addModal = document.getElementById('add-dealer-modal');
  const addCloseBtn = document.getElementById('btn-close-add-dealer-modal');
  const addCancelBtn = document.getElementById('btn-cancel-add-dealer-modal');
  const addForm = document.getElementById('add-dealer-form');
  const openAddBtn = document.getElementById('btn-open-add-dealer-modal');

  const closeAddFn = () => addModal && addModal.classList.remove('active');
  if (openAddBtn) openAddBtn.addEventListener('click', () => addModal && addModal.classList.add('active'));
  if (addCloseBtn) addCloseBtn.addEventListener('click', closeAddFn);
  if (addCancelBtn) addCancelBtn.addEventListener('click', closeAddFn);

  if (addForm) {
    addForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newDealer = {
        name: document.getElementById('new-dealer-name').value.trim(),
        contactPerson: document.getElementById('new-dealer-contact').value.trim(),
        phone: document.getElementById('new-dealer-phone').value.trim(),
        city: document.getElementById('new-dealer-city').value.trim(),
        gstin: document.getElementById('new-dealer-gstin').value.trim().toUpperCase(),
        creditLimit: parseFloat(document.getElementById('new-dealer-limit').value) || 1000000,
        creditDays: parseInt(document.getElementById('new-dealer-days').value, 10) || 30,
        type: document.getElementById('new-dealer-type').value,
        rating: document.getElementById('new-dealer-rating').value
      };

      await store.addDealer(newDealer);
      closeAddFn();
      addForm.reset();
      window.showToast(`Dealer "${newDealer.name}" registered successfully!`, 'success');
    });
  }
}
