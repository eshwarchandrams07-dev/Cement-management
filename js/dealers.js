/**
 * Nandi Traders - Dealers & Credit Ledger
 * Manages institutional buyers, sub-dealers, credit exposure, and payment receipts.
 */

import { store, getLocalDateStr, roundCurrency, isCreditOrderPaymentStatus, matchesDealerRecord, isMobileReadOnly, escapeHTML } from './state.js';
import { formatCurrency } from './dashboard.js';
import {
  calculateCustomerAging,
  getOrderAgingInfo,
  renderAgingBarHTML,
  renderAgingGridHTML,
  allocateDealerCreditOrdersFIFO,
  resolveOrderCreditDays
} from './aging.js';
import { openWhatsAppModal } from './whatsapp.js';

export { calculateCustomerAging, getOrderAgingInfo };

let activeDealerFilter = 'all';
let activeDealerSearch = '';

function syncDealerFilterButtons(activeFilter) {
  const filterBtns = document.querySelectorAll('.dealer-filter-btn');
  filterBtns.forEach(b => {
    const isActive = (b.getAttribute('data-filter') || 'all') === activeFilter;
    b.classList.toggle('active', isActive);
    b.classList.toggle('btn-primary', isActive);
    b.classList.toggle('btn-secondary', !isActive);
  });
}

export function initDealers() {
  renderDealersView();
  store.subscribe(renderDealersView);
  setupDealerListeners();
}

/**
 * Validates dealer registration and update input data.
 * Returns { valid: boolean, error?: string, data?: object }
 */
export function validateDealerInput(input, isEdit = false, currentId = null) {
  const cleanName = (input.name || '').trim();
  if (cleanName.length < 2) {
    return { valid: false, error: 'Dealer company or legal name must be at least 2 characters long.', field: 'name' };
  }

  const state = store.getState();
  const existing = (state.dealers || []).find(d => 
    d.name.toLowerCase() === cleanName.toLowerCase() && (!isEdit || d.id !== currentId)
  );
  if (existing) {
    return { 
      valid: false, 
      error: `A dealer with the name "${cleanName}" already exists in your directory (ID: ${existing.id}). Please use a unique business name.`, 
      field: 'name' 
    };
  }

  const cleanContact = (input.contactPerson || '').trim();
  if (!cleanContact) {
    return { valid: false, error: 'Contact person name is required.', field: 'contact' };
  }

  const cleanPhone = (input.phone || '').trim();
  const digits = cleanPhone.replace(/[^\d]/g, '');
  if (digits.length < 10) {
    return { valid: false, error: 'Please enter a valid phone number with at least 10 digits for WhatsApp communication.', field: 'phone' };
  }

  const cleanCity = (input.city || '').trim();
  if (!cleanCity) {
    return { valid: false, error: 'City / District is required.', field: 'city' };
  }

  const cleanGstin = (input.gstin || '').trim().toUpperCase();
  if (cleanGstin && cleanGstin !== 'UNREGISTERED' && cleanGstin !== 'N/A') {
    const gstinPattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    if (!gstinPattern.test(cleanGstin)) {
      return { 
        valid: false, 
        error: 'Invalid GSTIN format. Must be 15 alphanumeric characters (e.g. 29AAAAA0000A1Z5), or leave blank if unregistered.', 
        field: 'gstin' 
      };
    }
  }

  const rawLimit = input.creditLimit !== undefined && input.creditLimit !== '' ? input.creditLimit : 1000000;
  const numLimit = parseFloat(rawLimit);
  if (isNaN(numLimit) || numLimit < 0) {
    return { valid: false, error: 'Credit limit must be a positive number or ₹0.', field: 'limit' };
  }

  const rawDays = input.creditDays !== undefined && input.creditDays !== '' ? input.creditDays : 30;
  const numDays = parseInt(rawDays, 10);
  if (isNaN(numDays) || numDays < 0 || numDays > 365) {
    return { valid: false, error: 'Credit days must be between 0 and 365 days.', field: 'days' };
  }

  return {
    valid: true,
    data: {
      name: cleanName,
      contactPerson: cleanContact,
      phone: cleanPhone,
      city: cleanCity,
      type: input.type || 'Sub-Dealer Retail Network',
      gstin: cleanGstin || 'Unregistered',
      creditLimit: numLimit,
      creditDays: numDays,
      rating: input.rating || 'A'
    }
  };
}

export function renderDealersView() {
  const container = document.getElementById('dealers-grid-container');
  if (!container) return;

  const state = store.getState();
  const dealers = state.dealers || [];

  // Update filter pill counts
  const countAll = document.getElementById('dealer-count-all');
  const countOverdue = document.getElementById('dealer-count-overdue');
  const countAdvance = document.getElementById('dealer-count-advance');
  const countSettled = document.getElementById('dealer-count-settled');

  if (countAll) countAll.textContent = dealers.length;
  if (countOverdue) countOverdue.textContent = dealers.filter(d => roundCurrency(d.outstandingBalance) > 0).length;
  if (countAdvance) countAdvance.textContent = dealers.filter(d => roundCurrency(d.outstandingBalance) < 0).length;
  if (countSettled) countSettled.textContent = dealers.filter(d => roundCurrency(d.outstandingBalance) === 0).length;

  if (dealers.length === 0) {
    container.innerHTML = `
      <div class="cal-empty-state" style="grid-column: 1 / -1; background: var(--bg-surface); border: 1px dashed var(--border-medium); border-radius: var(--radius-md); padding: 48px 24px; text-align: center;">
        <div class="empty-icon" style="font-size: 42px; margin-bottom: 12px;">👥</div>
        <h3 style="margin: 0 0 6px 0; font-size: 18px; color: var(--text-primary);">${isMobileReadOnly() ? 'No Dealers in Loaded Snapshot' : 'No Dealers Registered Yet'}</h3>
        <p style="margin: 0 0 20px 0; font-size: 13px; color: var(--text-muted); max-width: 440px; margin-left: auto; margin-right: auto;">
          ${isMobileReadOnly() ? 'Open Settings (⚙️) in the top right to load your latest CemSteax backup snapshot from Google Drive or another online drive.' : 'Add your construction contractors, retail sub-dealers, builders, or RMC plants to begin booking cement indents and tracking credit ledgers.'}
        </p>
        ${isMobileReadOnly() ? '' : `<button class="btn btn-primary" id="btn-empty-register-dealer" onclick="document.getElementById('add-dealer-modal').classList.add('active')">
          ➕ Register New Dealer
        </button>`}
      </div>
    `;
    return;
  }

  // Filter dealers
  let filtered = dealers;
  if (activeDealerFilter === 'overdue') {
    filtered = dealers.filter(d => roundCurrency(d.outstandingBalance) > 0);
  } else if (activeDealerFilter === 'advance') {
    filtered = dealers.filter(d => roundCurrency(d.outstandingBalance) < 0);
  } else if (activeDealerFilter === 'settled') {
    filtered = dealers.filter(d => roundCurrency(d.outstandingBalance) === 0);
  }

  // Search dealers
  if (activeDealerSearch) {
    const q = activeDealerSearch.toLowerCase();
    filtered = filtered.filter(d => 
      (d.name && d.name.toLowerCase().includes(q)) ||
      (d.phone && d.phone.toLowerCase().includes(q)) ||
      (d.city && d.city.toLowerCase().includes(q)) ||
      (d.gstin && d.gstin.toLowerCase().includes(q)) ||
      (d.contactPerson && d.contactPerson.toLowerCase().includes(q))
    );
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="cal-empty-state" style="grid-column: 1 / -1; background: var(--bg-surface); border: 1px dashed var(--border-medium); border-radius: var(--radius-md); padding: 40px 24px; text-align: center;">
        <div style="font-size: 32px; margin-bottom: 10px;">🔍</div>
        <h3 style="margin: 0 0 6px 0; font-size: 16px; color: var(--text-primary);">No Dealers Match Your Filter</h3>
        <p style="margin: 0 0 16px 0; font-size: 13px; color: var(--text-muted);">
          Try searching for a different keyword or selecting "All Dealers".
        </p>
        <button class="btn btn-secondary btn-sm" id="btn-reset-dealer-filter">
          Clear Filters
        </button>
      </div>
    `;
    const resetBtn = document.getElementById('btn-reset-dealer-filter');
    if (resetBtn) {
      resetBtn.onclick = () => {
        activeDealerFilter = 'all';
        activeDealerSearch = '';
        const searchInput = document.getElementById('dealers-search-input');
        if (searchInput) searchInput.value = '';
        syncDealerFilterButtons('all');
        renderDealersView();
      };
    }
    return;
  }

  container.innerHTML = filtered.map(dealer => {
    const creditLimit = Math.max(0, Number(dealer.creditLimit) || 0);
    const balance = roundCurrency(dealer.outstandingBalance);
    const isAdvance = balance < 0;
    const isSettled = balance === 0;

    let utilizationPct = 0;
    if (creditLimit > 0) {
      utilizationPct = isAdvance ? 0 : Math.max(0, Math.round((balance / creditLimit) * 100));
    } else {
      utilizationPct = balance > 0 ? 100 : 0;
    }
    const barWidthPct = Math.min(100, utilizationPct);

    const availableCredit = isAdvance ? (creditLimit + Math.abs(balance)) : Math.max(0, creditLimit - balance);
    
    let barColor = 'var(--success)';
    if (utilizationPct > 70) barColor = 'var(--warning)';
    if (utilizationPct > 90) barColor = 'var(--danger)';

    const aging = calculateCustomerAging(dealer, state.orders || []);
    const isUrgent = aging.hasOverdue16;
    const isPastDue = aging.hasPastDue;
    const isAged16WithinTerms = !isUrgent && !isPastDue && aging.bucket_16_plus > 0;
    const isDue8 = aging.bucket_8_15 > 0;
    const safeName = escapeHTML(dealer.name);
    const safeId = escapeHTML(dealer.id);
    const safeCity = escapeHTML(dealer.city || 'Local');
    const safeContact = escapeHTML(dealer.contactPerson || dealer.name);
    const safePhone = escapeHTML(dealer.phone || 'No Phone');
    const safeGstin = escapeHTML(dealer.gstin || 'Unregistered');

    let statusBadgeHTML = '';
    if (isUrgent) {
      statusBadgeHTML = `<span class="badge-urgent-aging" style="font-size: 9.5px; padding: 1px 6px;">⚠️ 16+ Overdue</span>`;
    } else if (isPastDue) {
      statusBadgeHTML = `<span class="badge-urgent-aging" style="font-size: 9.5px; padding: 1px 6px;">⚠️ Overdue</span>`;
    } else if (isAged16WithinTerms) {
      statusBadgeHTML = `<span class="badge-due-aging" style="font-size: 9.5px; padding: 1px 6px;">⏳ 16+d (In Terms)</span>`;
    } else if (isAdvance) {
      statusBadgeHTML = `<span class="badge badge-success" style="font-size: 9.5px; padding: 1px 6px;">✅ Advance Balance</span>`;
    } else if (isSettled) {
      statusBadgeHTML = `<span class="badge badge-outline" style="font-size: 9.5px; padding: 1px 6px;">Settled (₹0)</span>`;
    }

    let agingSectionBadgeHTML = `<span class="badge-current-aging" style="font-size: 10px; padding: 2px 6px;">✅ Current</span>`;
    if (isUrgent) {
      agingSectionBadgeHTML = `<span class="badge-urgent-aging" style="font-size: 10px; padding: 2px 6px;">⚠️ Critical Follow-up (16+d)</span>`;
    } else if (isPastDue) {
      agingSectionBadgeHTML = `<span class="badge-urgent-aging" style="font-size: 10px; padding: 2px 6px;">⚠️ Past Credit Terms</span>`;
    } else if (isAged16WithinTerms) {
      agingSectionBadgeHTML = `<span class="badge-due-aging" style="font-size: 10px; padding: 2px 6px;">⏳ 16+d Aged (Within ${dealer.creditDays ?? 30}d Term)</span>`;
    } else if (isDue8) {
      agingSectionBadgeHTML = `<span class="badge-due-aging" style="font-size: 10px; padding: 2px 6px;">⏳ 8–15d Due</span>`;
    } else if (isAdvance) {
      agingSectionBadgeHTML = `<span class="badge-current-aging" style="font-size: 10px; padding: 2px 6px;">✅ Advance Balance</span>`;
    }

    return `
      <div class="glass-card dealer-card" style="${isUrgent || isPastDue ? 'border-left: 3.5px solid var(--danger);' : (isAdvance ? 'border-left: 3.5px solid var(--success);' : '')}">
        <div style="display: flex; justify-content: space-between; align-items: flex-start;">
          <div>
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <span style="font-family: var(--font-mono); font-size: 11px; color: var(--primary); font-weight: 700;">${safeId}</span>
              <span class="badge badge-outline" style="font-size: 10px;">Rating: ${escapeHTML(dealer.rating || 'A')}</span>
              ${statusBadgeHTML}
            </div>
            <h3 style="font-size: 16px; font-weight: 800; color: var(--text-primary); margin-top: 4px;">${safeName}</h3>
            <div style="font-size: 12px; color: var(--text-muted);">${escapeHTML(dealer.type || 'Buyer')} • ${safeCity}</div>
          </div>
          <div style="text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
            <div style="font-size: 11px; color: var(--text-muted);">Credit Terms</div>
            <div style="font-size: 13px; font-weight: 700; color: var(--brand-blue);">${dealer.creditDays ?? 30} Days Net</div>
            <button class="btn btn-xs btn-outline-danger delete-dealer-btn" data-id="${safeId}" data-name="${safeName}" data-bal="${balance}" title="Remove Dealer" style="margin-top: 4px; padding: 2px 6px; font-size: 11px;">
              🗑️ Delete
            </button>
          </div>
        </div>

        <div style="margin-top: 14px; background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 14px;">
          <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 6px;">
            <span style="color: var(--text-muted);">Credit Limit: <strong>${formatCurrency(creditLimit)}</strong></span>
            <span style="color: ${utilizationPct > 85 ? 'var(--danger)' : 'var(--text-secondary)'}; font-weight: 700;">
              ${utilizationPct}% Utilized
            </span>
          </div>
          <div class="meter-bar" style="height: 6px;">
            <div class="meter-fill" style="width: ${barWidthPct}%; background: ${barColor};"></div>
          </div>
          <div style="display: flex; justify-content: space-between; margin-top: 10px; font-size: 12.5px;">
            <div>
              <div style="font-size: 11px; color: var(--text-muted);">${isAdvance ? 'Advance Credit Balance' : 'Outstanding Balance'}</div>
              <div style="font-weight: 800; color: ${isAdvance ? 'var(--success)' : (balance > 0 ? 'var(--danger)' : 'var(--text-primary)')}; font-size: 14px;">
                ${isAdvance ? `${formatCurrency(Math.abs(balance))} (Advance Cr)` : (isSettled ? '₹0' : formatCurrency(balance))}
              </div>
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
              ${agingSectionBadgeHTML}
            </div>
            ${renderAgingGridHTML(aging, true)}
            ${renderAgingBarHTML(aging)}
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; color: var(--text-muted); margin-top: 8px;">
          <span>Contact: <strong>${safeContact}</strong> (${safePhone})</span>
          <span>GSTIN: <strong style="font-family: var(--font-mono); font-size: 11px;">${safeGstin}</strong></span>
        </div>

        <div style="display: flex; gap: 6px; margin-top: 12px; flex-wrap: wrap;">
          <button class="btn btn-sm btn-primary record-payment-btn" data-id="${safeId}" data-name="${safeName}" data-bal="${balance}" style="flex: 1; min-width: 110px;">
            💰 Record Payment
          </button>
          <button class="btn btn-sm btn-secondary view-statement-btn" data-id="${safeId}" data-name="${safeName}" style="flex: 1; min-width: 90px;">
            📜 Statement
          </button>
          <button class="btn btn-sm btn-outline-secondary edit-dealer-btn" data-id="${safeId}" title="Edit Dealer Profile & Credit Terms" style="padding: 4px 8px;">
            ✏️
          </button>
          ${balance > 0 ? `
            <button class="btn btn-sm btn-outline-success wa-remind-btn" data-id="${safeId}" data-name="${safeName}" title="Send WhatsApp Payment Reminder" style="padding: 4px 8px; color: #25d366;">
              💬
            </button>
          ` : ''}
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

  // Attach Edit Dealer Triggers
  container.querySelectorAll('.edit-dealer-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const dealerId = btn.getAttribute('data-id');
      openEditDealerModal(dealerId);
    });
  });

  // Attach WhatsApp Remind Triggers
  container.querySelectorAll('.wa-remind-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const dealerId = btn.getAttribute('data-id');
      if (typeof window.shareDealerDuesWhatsApp === 'function') {
        window.shareDealerDuesWhatsApp(dealerId);
      } else {
        window.showToast('WhatsApp reminder module ready', 'info');
      }
    });
  });

  // Attach Delete Dealer Triggers with Strict Safeguards
  container.querySelectorAll('.delete-dealer-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const dealerId = btn.getAttribute('data-id');
      const dealerName = btn.getAttribute('data-name');
      const bal = roundCurrency(btn.getAttribute('data-bal'));

      if (bal > 0) {
        window.showToast(`Cannot delete "${dealerName}": Active outstanding balance of ${formatCurrency(bal)}. Please record payment collections before removing.`, 'danger');
        alert(`⚠️ Action Blocked:\n\nCannot delete "${dealerName}" because they have an active outstanding balance of ${formatCurrency(bal)}.\n\nPlease record payment collections to settle the balance before removing this dealer.`);
        return;
      }

      if (bal < 0) {
        const advAmt = formatCurrency(Math.abs(bal));
        window.showToast(`Cannot delete "${dealerName}": Active advance credit balance of ${advAmt}. Please settle or refund before removing.`, 'danger');
        alert(`⚠️ Action Blocked:\n\nCannot delete "${dealerName}" because they have an active Advance Credit balance of ${advAmt} on file.\n\nPlease adjust or refund the advance balance before removing this dealer.`);
        return;
      }

      const orderCount = (state.orders || []).filter(o => matchesDealerRecord(o, dealerId, dealerName)).length;
      let msg = `Are you sure you want to remove ${dealerName} (${dealerId}) from your dealer directory?`;
      if (orderCount > 0) {
        msg = `⚠️ Warning: ${dealerName} has ${orderCount} order(s) on file.\n\nRemoving this dealer will delete their payment records. Are you sure you want to proceed?`;
      }

      if (confirm(msg)) {
        try {
          await store.deleteDealer(dealerId);
          window.showToast(`Dealer "${dealerName}" removed successfully`, 'info');
        } catch (err) {
          window.showToast(err.message, 'danger');
        }
      }
    });
  });
}

function parseTimestampMs(val) {
  if (!val) return 0;
  const raw = String(val).trim();
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)
    ? raw.replace(' ', 'T') + 'Z'
    : raw;
  const t = new Date(normalized).getTime();
  return Number.isFinite(t) ? t : 0;
}

function formatLedgerTimeLabel(val) {
  const ms = parseTimestampMs(val);
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function syncPaymentModeRefUI() {
  const modeEl = document.getElementById('payment-mode-select');
  const refGroup = document.getElementById('payment-ref-group');
  const refLabel = document.getElementById('payment-ref-label');
  const refInput = document.getElementById('payment-ref-input');
  const tsPreview = document.getElementById('payment-timestamp-preview');
  const mode = modeEl ? modeEl.value : 'RTGS / NEFT';

  if (tsPreview) {
    const now = new Date();
    const datePart = now.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
    const timePart = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    tsPreview.innerHTML = `<span>🕒</span><span>Auto-logged timestamp: <strong>${escapeHTML(datePart)}, ${escapeHTML(timePart)}</strong> (match amount on bank statement)</span>`;
  }

  if (refGroup) {
    if (mode === 'Cash') {
      refGroup.style.display = 'none';
      if (refInput) refInput.value = '';
    } else {
      refGroup.style.display = '';
      if (refLabel) {
        refLabel.innerHTML = mode.toLowerCase().includes('cheque')
          ? 'Cheque No. / Bank <span style="font-weight: 500; color: var(--text-muted);">(Optional)</span>'
          : 'Transaction UTR / Note <span style="font-weight: 500; color: var(--text-muted);">(Optional)</span>';
      }
      if (refInput) {
        refInput.placeholder = mode.toLowerCase().includes('cheque')
          ? 'Optional: cheque number or bank name'
          : 'Optional: bank UTR or short note';
      }
    }
  }
}

export function openPaymentModal(dealerId, dealerName, balance) {
  const modal = document.getElementById('record-payment-modal');
  if (!modal) return;

  const numBal = parseFloat(balance) || 0;
  document.getElementById('payment-dealer-id').value = dealerId;
  document.getElementById('payment-dealer-name-display').textContent = dealerName;

  const balanceEl = document.getElementById('payment-balance-display');
  if (balanceEl) {
    if (numBal < 0) {
      balanceEl.textContent = `${formatCurrency(Math.abs(numBal))} (Advance Credit on Account)`;
      balanceEl.style.color = 'var(--success)';
    } else if (numBal === 0) {
      balanceEl.textContent = '₹0 (Account Fully Clear)';
      balanceEl.style.color = 'var(--success)';
    } else {
      balanceEl.textContent = formatCurrency(numBal);
      balanceEl.style.color = 'var(--danger)';
    }
  }

  // Pre-fill amount with outstanding due if > 0, otherwise empty for advance collection
  const amtInput = document.getElementById('payment-amount-input');
  amtInput.value = numBal > 0 ? numBal : '';
  amtInput.placeholder = numBal > 0 ? `Enter amount up to ${formatCurrency(numBal)}` : 'Enter advance payment amount (₹)';

  const refInput = document.getElementById('payment-ref-input');
  if (refInput) {
    refInput.value = '';
  }
  syncPaymentModeRefUI();

  modal.classList.add('active');
  setTimeout(() => amtInput && amtInput.focus(), 80);
}

export function openEditDealerModal(dealerId) {
  const modal = document.getElementById('edit-dealer-modal');
  if (!modal) return;

  const state = store.getState();
  const dealer = (state.dealers || []).find(d => d.id === dealerId);
  if (!dealer) {
    window.showToast('Dealer not found in directory', 'danger');
    return;
  }

  document.getElementById('edit-dealer-id').value = dealer.id;
  document.getElementById('edit-dealer-name').value = dealer.name || '';
  document.getElementById('edit-dealer-contact').value = dealer.contactPerson || '';
  document.getElementById('edit-dealer-phone').value = dealer.phone || '';
  document.getElementById('edit-dealer-city').value = dealer.city || '';
  document.getElementById('edit-dealer-type').value = dealer.type || 'Sub-Dealer Retail Network';
  document.getElementById('edit-dealer-gstin').value = dealer.gstin && dealer.gstin !== 'Unregistered' ? dealer.gstin : '';
  document.getElementById('edit-dealer-limit').value = dealer.creditLimit !== undefined ? dealer.creditLimit : 1000000;
  document.getElementById('edit-dealer-days').value = dealer.creditDays !== undefined ? dealer.creditDays : 30;
  document.getElementById('edit-dealer-rating').value = dealer.rating || 'A';

  modal.classList.add('active');
  const nameInput = document.getElementById('edit-dealer-name');
  setTimeout(() => nameInput && nameInput.focus(), 80);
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

/**
 * Computes payment due date & overdue status from order date, payment terms, and FIFO settlement status
 */
function computePaymentDueDate(orderDateStr, paymentStatus, defaultCreditDays = 30, settlementInfo = null, dealerBalance = 0) {
  if (!orderDateStr) return { dateStr: 'N/A', status: 'normal', label: 'N/A', badgeClass: 'badge-outline' };

  const ps = (paymentStatus || '').toLowerCase();

  if (!isCreditOrderPaymentStatus(ps)) {
    if (ps.includes('advance')) {
      return { dateStr: orderDateStr, status: 'advance', label: '✅ Advance Paid', badgeClass: 'badge-current-aging' };
    }
    if (ps.includes('cash') || ps.includes('immediate') || ps.includes('upi') || ps.includes('paid')) {
      return { dateStr: orderDateStr, status: 'immediate', label: '⚡ Immediate UPI/Cash', badgeClass: 'badge-current-aging' };
    }
    return { dateStr: orderDateStr, status: 'settled', label: '✅ Settled', badgeClass: 'badge-current-aging' };
  }

  // If the dealer's account is settled/advance OR this specific invoice was paid off via FIFO
  if (roundCurrency(dealerBalance) <= 0 || settlementInfo?.settlementState === 'PAID') {
    return { dateStr: orderDateStr, status: 'settled', label: '✅ Paid / Settled', badgeClass: 'badge-current-aging' };
  }

  const creditDays = resolveOrderCreditDays(paymentStatus, defaultCreditDays);

  let oDate;
  if (typeof orderDateStr === 'string' && /^\d{4}-\d{2}-\d{2}/.test(orderDateStr.trim())) {
    const [y, m, d] = orderDateStr.trim().slice(0, 10).split('-').map(Number);
    oDate = new Date(y, m - 1, d);
  } else {
    oDate = new Date(orderDateStr);
  }
  if (isNaN(oDate.getTime())) {
    return { dateStr: orderDateStr, status: 'normal', label: `Due in ${creditDays}d`, badgeClass: 'badge-outline' };
  }

  const dueDate = new Date(oDate.getFullYear(), oDate.getMonth(), oDate.getDate() + creditDays);
  if (isNaN(dueDate.getTime())) {
    return { dateStr: orderDateStr, status: 'normal', label: `Due in ${creditDays}d`, badgeClass: 'badge-outline' };
  }
  const dueDateStr = getLocalDateStr(dueDate);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  dueDate.setHours(0, 0, 0, 0);

  const diffMs = dueDate.getTime() - today.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  const partialNote = settlementInfo?.settlementState === 'PARTIAL'
    ? ` • ${formatCurrency(settlementInfo.unpaidAmount)} due`
    : '';

  if (diffDays < 0) {
    return {
      dateStr: dueDateStr,
      status: 'overdue',
      label: `⚠️ Overdue by ${Math.abs(diffDays)}d (${dueDateStr})${partialNote}`,
      badgeClass: 'badge-urgent-aging'
    };
  } else if (diffDays <= 7) {
    return {
      dateStr: dueDateStr,
      status: 'due-soon',
      label: `⏳ Due in ${diffDays}d (${dueDateStr})${partialNote}`,
      badgeClass: 'badge-due-aging'
    };
  } else {
    return {
      dateStr: dueDateStr,
      status: 'on-schedule',
      label: `📅 Due: ${dueDateStr}${partialNote}`,
      badgeClass: 'badge-current-aging'
    };
  }
}

/**
 * Generates styled badge HTML for payment methods & terms
 */
function getPaymentMethodBadgeHTML(paymentMethod, isPaymentReceipt = false) {
  const method = paymentMethod || (isPaymentReceipt ? 'RTGS / NEFT' : 'Credit - 30 Days');
  const lower = method.toLowerCase();

  if (isPaymentReceipt) {
    if (lower.includes('rtgs') || lower.includes('neft')) {
      return `<span class="badge-pm badge-pm-rtgs">🏦 RTGS / NEFT</span>`;
    }
    if (lower.includes('upi') || lower.includes('imps')) {
      return `<span class="badge-pm badge-pm-rtgs">📱 UPI / IMPS</span>`;
    }
    if (lower.includes('cheque')) {
      return `<span class="badge-pm badge-pm-cheque">🏦 Cheque Clearance</span>`;
    }
    if (lower.includes('cash')) {
      return `<span class="badge-pm badge-pm-cash">💵 Cash Received</span>`;
    }
    return `<span class="badge-pm badge-pm-rtgs">💰 ${escapeHTML(method)}</span>`;
  }

  // Order Billing Terms
  if (lower === 'opening balance') {
    return `<span class="badge-pm badge-pm-credit">📌 Opening Balance</span>`;
  }
  if (lower.includes('credit')) {
    if (lower.includes('16+') || lower.includes('16 +') || lower.includes('16 plus')) {
      return `<span class="badge-pm badge-pm-credit">⏳ 16+ Days Credit</span>`;
    }
    const daysMatch = method.match(/(\d+)\+?\s*Days?/i);
    const label = daysMatch ? `⏳ ${daysMatch[1]}-Day Credit Term` : `⏳ Credit Terms`;
    return `<span class="badge-pm badge-pm-credit">${label}</span>`;
  }
  if (lower.includes('cash') || lower.includes('immediate')) {
    return `<span class="badge-pm badge-pm-cash">💵 Cash / Immediate UPI</span>`;
  }
  if (lower.includes('cheque')) {
    return `<span class="badge-pm badge-pm-cheque">🏦 Bank Cheque</span>`;
  }
  if (lower.includes('advance')) {
    return `<span class="badge-pm badge-pm-advance">✅ 100% Advance Received</span>`;
  }

  return `<span class="badge-pm badge-pm-credit">⏳ ${escapeHTML(method)}</span>`;
}

/**
 * Open Customer Account Ledger & Statement Modal
 */
export async function openStatementModal(dealerId, dealerName) {
  const modal = document.getElementById('dealer-statement-modal');
  if (!modal) return;

  const state = store.getState();
  const safeName = dealerName || '';
  const dealer = (state.dealers || []).find(d => d.id === dealerId) || {
    id: dealerId,
    name: safeName,
    creditLimit: 1000000,
    creditDays: 30,
    outstandingBalance: 0,
    gstin: 'N/A',
    contactPerson: safeName,
    phone: '',
    rating: 'A'
  };

  // Attempt to load full server payment history for this dealer cleanly (desktop only)
  let fetchedPayments = null;
  if (!isMobileReadOnly()) {
    try {
      const res = await fetch(`/api/dealers/${encodeURIComponent(dealerId)}/payments`, {
        signal: AbortSignal.timeout ? AbortSignal.timeout(1500) : undefined
      });
      const ct = (res.headers?.get('content-type') || '').toLowerCase();
      if (res.ok && ct.includes('application/json')) {
        const pBody = await res.json();
        if (Array.isArray(pBody.payments)) {
          fetchedPayments = pBody.payments;
        }
      }
    } catch (_) {}
  }

  const dealerBal = dealer.outstandingBalance !== undefined ? dealer.outstandingBalance : 0;
  const isAdvance = dealerBal < 0;

  // 1. Populate Customer Header Info
  const dealerNameEl = document.getElementById('statement-dealer-name');
  const gstinEl = document.getElementById('statement-dealer-gstin');
  const contactEl = document.getElementById('statement-dealer-contact');
  const termsEl = document.getElementById('statement-dealer-terms');
  const limitEl = document.getElementById('statement-dealer-limit');
  const balanceEl = document.getElementById('statement-dealer-balance');
  const ratingEl = document.getElementById('statement-dealer-rating');

  if (dealerNameEl) dealerNameEl.textContent = dealer.name || safeName;
  if (gstinEl) gstinEl.textContent = dealer.gstin || 'Unregistered';
  if (contactEl) contactEl.textContent = `${dealer.contactPerson || dealer.name}${dealer.phone ? ' (' + dealer.phone + ')' : ''}`;
  if (termsEl) termsEl.textContent = `${dealer.creditDays ?? 30} Days Net Terms`;
  if (limitEl) limitEl.textContent = formatCurrency(dealer.creditLimit || 0);
  
  if (balanceEl) {
    if (isAdvance) {
      balanceEl.textContent = `${formatCurrency(Math.abs(dealerBal))} (Advance Cr)`;
      balanceEl.style.color = 'var(--success)';
    } else if (dealerBal === 0) {
      balanceEl.textContent = '₹0 (Clear)';
      balanceEl.style.color = 'var(--text-primary)';
    } else {
      balanceEl.textContent = formatCurrency(dealerBal);
      balanceEl.style.color = 'var(--danger)';
    }
  }
  if (ratingEl) ratingEl.textContent = `Rating: ${dealer.rating || 'A'}`;

  // 2. Fetch Orders (Debits) and Payments (Credits)
  const dealerOrders = (state.orders || []).filter(o => matchesDealerRecord(o, dealerId, safeName));

  const localPayments = (state.payments || []).filter(p => matchesDealerRecord(p, dealerId, safeName));
  const paymentMap = new Map();
  localPayments.forEach(p => paymentMap.set(p.id, p));
  if (fetchedPayments) {
    fetchedPayments.forEach(p => paymentMap.set(p.id, p));
  }
  const dealerPayments = Array.from(paymentMap.values());

  const todayLocalStr = getLocalDateStr();
  const normalizeDateStr = (val) => {
    const s = String(val || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    return todayLocalStr;
  };
  const parseSortTime = (val) => parseTimestampMs(val);

  // Compute FIFO settlement status for credit orders so paid invoices show Settled instead of stale Overdue
  const fifoResult = allocateDealerCreditOrdersFIFO(dealer, dealerOrders);
  const fifoMap = new Map(fifoResult.allocations.map(a => [a.order.id, a]));

  // Orders/payments arrive newest-first from SQLite; reverse copies to derive chronological insertion sequence
  const chronologicalOrders = [...dealerOrders].reverse();
  const chronologicalPayments = [...dealerPayments].reverse();

  const orderEntries = [];
  const cashSettlementEntries = [];

  chronologicalOrders.forEach((o, idx) => {
    const sortDate = normalizeDateStr(o.orderDate);
    const sortTimestamp = parseSortTime(o.createdAt);
    const timeLabel = formatLedgerTimeLabel(o.createdAt);
    const settlementInfo = fifoMap.get(o.id) || null;
    const dueInfo = computePaymentDueDate(o.orderDate, o.paymentStatus, dealer.creditDays ?? 30, settlementInfo, dealerBal);
    const isCreditOrCheque = isCreditOrderPaymentStatus(o.paymentStatus);

    orderEntries.push({
      id: o.id,
      type: 'INVOICE',
      date: o.orderDate || todayLocalStr,
      timeLabel,
      sortDate,
      sortTimestamp,
      seq: idx,
      pairKey: !isCreditOrCheque ? o.id : null,
      subRank: 0,
      ref: o.id,
      title: `${o.brand} ${o.grade}`,
      details: `${o.quantityMT} MT (${(o.quantityBags || 0).toLocaleString()} Bags)`,
      paymentMethod: o.paymentStatus || `${dealer.creditDays ?? 30}-Day Credit`,
      dueInfo,
      debit: parseFloat(o.totalAmount) || 0,
      credit: 0
    });

    // Any non-credit/non-cheque order is self-settled at order time and does not accrue onto dealer.outstandingBalance
    if (!isCreditOrCheque) {
      const ps = String(o.paymentStatus || '').toLowerCase();
      const isAdv = ps.includes('advance');
      cashSettlementEntries.push({
        id: 'SETTLE-' + o.id,
        type: 'PAYMENT',
        date: o.orderDate || todayLocalStr,
        timeLabel,
        sortDate,
        sortTimestamp,
        seq: idx,
        pairKey: o.id,
        subRank: 1,
        ref: 'PAY-' + o.id.replace('ORD-', ''),
        title: isAdv ? 'Advance Payment Settlement' : 'Immediate Cash / UPI Settlement',
        details: `Instant Settlement for ${o.id} (${o.brand} ${o.grade})`,
        paymentMethod: o.paymentStatus || 'Cash / Immediate UPI',
        dueInfo: {
          dateStr: o.orderDate || todayLocalStr,
          status: 'settled',
          label: isAdv ? '✅ Advance Settled' : '⚡ Cash Settled',
          badgeClass: 'badge-current-aging'
        },
        debit: 0,
        credit: parseFloat(o.totalAmount) || 0
      });
    }
  });

  // Transform Payments to Ledger Entries
  const paymentEntries = chronologicalPayments.map((p, idx) => {
    const payDate = p.paymentDate || (p.createdAt ? p.createdAt.split('T')[0] : todayLocalStr);
    const timeLabel = formatLedgerTimeLabel(p.createdAt);
    const hasCustomRef = Boolean(p.referenceNo && p.referenceNo !== 'N/A');
    const modeLower = String(p.paymentMode || '').toLowerCase();
    const defaultDetails = modeLower.includes('cash')
      ? (timeLabel ? `Cash Counter Receipt • ${timeLabel}` : 'Cash Counter Receipt')
      : (timeLabel ? `Recorded at ${timeLabel} • Match amount on statement` : 'Bank Credit Receipt');
    return {
      id: p.id,
      type: 'PAYMENT',
      date: payDate,
      timeLabel,
      sortDate: normalizeDateStr(payDate),
      sortTimestamp: parseSortTime(p.createdAt),
      seq: 100000 + idx,
      pairKey: null,
      subRank: 2,
      ref: p.id,
      title: 'Payment Received',
      details: hasCustomRef ? `Ref: ${p.referenceNo}` : defaultDetails,
      paymentMethod: p.paymentMode || 'RTGS / NEFT',
      dueInfo: {
        dateStr: payDate,
        status: 'settled',
        label: '✅ Payment Credited',
        badgeClass: 'badge-current-aging'
      },
      debit: 0,
      credit: parseFloat(p.amount) || 0
    };
  });

  // Combine chronologically with a strictly antisymmetric comparator (oldest first for running balance)
  const allEntries = [...orderEntries, ...paymentEntries, ...cashSettlementEntries].sort((a, b) => {
    if (a.sortDate !== b.sortDate) {
      return a.sortDate < b.sortDate ? -1 : 1;
    }
    if (a.pairKey && a.pairKey === b.pairKey) {
      return a.subRank - b.subRank;
    }
    if (a.sortTimestamp && b.sortTimestamp && a.sortTimestamp !== b.sortTimestamp) {
      return a.sortTimestamp - b.sortTimestamp;
    }
    if (a.seq !== b.seq) {
      return a.seq - b.seq;
    }
    if (a.subRank !== b.subRank) {
      return a.subRank - b.subRank;
    }
    return String(a.id).localeCompare(String(b.id));
  });

  // If dealer has a brought-forward / legacy opening balance not reflected in recorded orders & payments,
  // include an explicit Opening Balance entry so running balance & KPIs match dealer.outstandingBalance.
  const computedRawNet = roundCurrency(
    allEntries.reduce((sum, item) => sum + item.debit - item.credit, 0)
  );
  const openingGap = roundCurrency(dealerBal - computedRawNet);
  if (Math.abs(openingGap) >= 0.01) {
    const earliestDate = allEntries.length > 0 ? allEntries[0].date : todayLocalStr;
    allEntries.unshift({
      id: 'OPENING-BALANCE',
      type: 'OPENING',
      date: earliestDate,
      sortDate: normalizeDateStr(earliestDate),
      sortTimestamp: 0,
      seq: -1,
      pairKey: null,
      subRank: -1,
      ref: 'OPENING',
      title: 'Opening / Brought Forward Balance',
      details: openingGap > 0 ? 'Prior receivable balance carried forward' : 'Prior advance credit carried forward',
      paymentMethod: 'Opening Balance',
      dueInfo: {
        dateStr: earliestDate,
        status: openingGap > 0 ? 'overdue' : 'settled',
        label: openingGap > 0 ? '📌 Prior Balance Due' : '✅ Prior Advance Credit',
        badgeClass: openingGap > 0 ? 'badge-due-aging' : 'badge-current-aging'
      },
      debit: openingGap > 0 ? openingGap : 0,
      credit: openingGap < 0 ? Math.abs(openingGap) : 0
    });
  }

  // Compute step-by-step Running Balance
  let running = 0;
  for (const item of allEntries) {
    running = roundCurrency(running + item.debit - item.credit);
    item.runningBalance = running;
  }

  // 3. Compute Summary Financial KPIs
  const totalDebits = roundCurrency(orderEntries.reduce((sum, e) => sum + e.debit, 0));
  const totalCredits = roundCurrency(
    paymentEntries.reduce((sum, e) => sum + e.credit, 0) +
    cashSettlementEntries.reduce((sum, e) => sum + e.credit, 0)
  );
  const netBalance = roundCurrency(running);
  const creditLimit = Math.max(0, Number(dealer.creditLimit) || 0);
  const availableCredit = netBalance < 0 ? (creditLimit + Math.abs(netBalance)) : Math.max(0, creditLimit - netBalance);
  const utilizationPct = creditLimit > 0
    ? (netBalance > 0 ? Math.max(0, Math.round((netBalance / creditLimit) * 100)) : 0)
    : (netBalance > 0 ? 100 : 0);

  // Populate Summary KPI Cards
  const kpiDebits = document.getElementById('statement-kpi-total-debits');
  const kpiOrdersCount = document.getElementById('statement-kpi-orders-count');
  const kpiCredits = document.getElementById('statement-kpi-total-credits');
  const kpiPaymentsCount = document.getElementById('statement-kpi-payments-count');
  const kpiNetBalance = document.getElementById('statement-kpi-net-balance');
  const kpiAgingHint = document.getElementById('statement-kpi-aging-hint');
  const kpiAvailableCredit = document.getElementById('statement-kpi-available-credit');
  const kpiUtilizationPct = document.getElementById('statement-kpi-utilization-pct');

  if (kpiDebits) kpiDebits.textContent = formatCurrency(totalDebits);
  if (kpiOrdersCount) kpiOrdersCount.textContent = `${orderEntries.length} Cement Invoices`;
  if (kpiCredits) kpiCredits.textContent = formatCurrency(totalCredits);
  if (kpiPaymentsCount) kpiPaymentsCount.textContent = `${paymentEntries.length + cashSettlementEntries.length} Credit Receipts`;
  
  if (kpiNetBalance) {
    if (netBalance < 0) {
      kpiNetBalance.textContent = `${formatCurrency(Math.abs(netBalance))} (Advance Cr)`;
      kpiNetBalance.style.color = 'var(--success)';
    } else if (netBalance === 0) {
      kpiNetBalance.textContent = '₹0';
      kpiNetBalance.style.color = 'var(--success)';
    } else {
      kpiNetBalance.textContent = formatCurrency(netBalance);
      kpiNetBalance.style.color = 'var(--danger)';
    }
  }

  if (kpiAgingHint) {
    if (netBalance < 0) kpiAgingHint.textContent = 'Advance Balance on File';
    else if (netBalance === 0) kpiAgingHint.textContent = 'Account Fully Reconciled';
    else kpiAgingHint.textContent = 'Live Outstanding Due';
  }

  if (kpiAvailableCredit) kpiAvailableCredit.textContent = formatCurrency(availableCredit);
  if (kpiUtilizationPct) kpiUtilizationPct.textContent = `${utilizationPct}% Limit Utilized`;

  // Update Filter Pill Counters
  const countAll = document.getElementById('statement-count-all');
  const countInvoices = document.getElementById('statement-count-invoices');
  const countPayments = document.getElementById('statement-count-payments');
  if (countAll) countAll.textContent = allEntries.length;
  if (countInvoices) countInvoices.textContent = orderEntries.length;
  if (countPayments) countPayments.textContent = paymentEntries.length + cashSettlementEntries.length;

  // 4. Receivables Aging Banner
  const aging = calculateCustomerAging(dealer, state.orders || []);
  let agingContainer = document.getElementById('statement-aging-container');
  if (agingContainer) {
    agingContainer.innerHTML = `
      <div class="statement-aging-banner" style="margin-bottom: 14px;">
        <div class="stmt-aging-card">
          <div class="stmt-aging-title">0–7 Days (Current)</div>
          <div class="stmt-aging-val" style="color: #10b981;">${formatCurrency(aging.bucket_0_7)}</div>
        </div>
        <div class="stmt-aging-card ${aging.bucket_8_15 > 0 ? 'has-due' : ''}">
          <div class="stmt-aging-title">8–15 Days (Due)</div>
          <div class="stmt-aging-val" style="color: #f59e0b;">${formatCurrency(aging.bucket_8_15)}</div>
        </div>
        <div class="stmt-aging-card ${aging.bucket_16_plus > 0 ? 'is-urgent' : ''}">
          <div class="stmt-aging-title">16+ Days (Critical)</div>
          <div class="stmt-aging-val" style="${aging.bucket_16_plus > 0 ? 'color: var(--danger);' : ''}">${formatCurrency(aging.bucket_16_plus)}</div>
        </div>
      </div>
      <div style="margin-bottom: 14px;">
        ${renderAgingBarHTML(aging)}
      </div>
    `;
  }

  // 5. Render Ledger Table Rows with Live Filters
  let activeFilter = 'all';
  let activeSearch = '';

  const filterBtns = modal.querySelectorAll('.statement-filter-btn');
  filterBtns.forEach(btn => {
    btn.classList.toggle('active', (btn.getAttribute('data-filter') || 'all') === 'all');
  });

  const tableBody = document.getElementById('statement-table-body');
  const tableFoot = document.getElementById('statement-table-foot');
  const searchInput = document.getElementById('statement-search-input');
  if (searchInput) {
    searchInput.value = '';
    activeSearch = '';
  }

  function renderLedgerTable() {
    if (!tableBody) return;

    // Filter by transaction type
    let filtered = allEntries;
    if (activeFilter === 'invoices') {
      filtered = allEntries.filter(e => e.type === 'INVOICE');
    } else if (activeFilter === 'payments') {
      filtered = allEntries.filter(e => e.type === 'PAYMENT');
    }

    // Filter by search query
    if (activeSearch) {
      const q = activeSearch.toLowerCase();
      filtered = filtered.filter(e => 
        (e.ref && e.ref.toLowerCase().includes(q)) ||
        (e.title && e.title.toLowerCase().includes(q)) ||
        (e.details && e.details.toLowerCase().includes(q)) ||
        (e.paymentMethod && e.paymentMethod.toLowerCase().includes(q)) ||
        (e.date && e.date.includes(q))
      );
    }

    let mobileLedgerWrap = document.getElementById('statement-mobile-cards');
    if (isMobileReadOnly() && !mobileLedgerWrap) {
      const tableWrap = tableBody.closest('.table-responsive') || tableBody.closest('.table-container') || tableBody.closest('table')?.parentNode;
      if (tableWrap && tableWrap.parentNode) {
        mobileLedgerWrap = document.createElement('div');
        mobileLedgerWrap.id = 'statement-mobile-cards';
        mobileLedgerWrap.className = 'mobile-card-list';
        tableWrap.parentNode.insertBefore(mobileLedgerWrap, tableWrap);
      }
    }

    if (filtered.length === 0) {
      if (isMobileReadOnly() && mobileLedgerWrap) {
        mobileLedgerWrap.innerHTML = `
          <div class="mobile-item-card" style="text-align: center; padding: 24px 16px; color: var(--text-muted);">
            <div style="font-size: 24px; margin-bottom: 6px;">📭</div>
            <div style="font-weight: 700; font-size: 13.5px; color: var(--text-primary);">No transactions match your filter</div>
            <div style="font-size: 12px; margin-top: 2px;">Try selecting "All Entries" or clearing your search.</div>
          </div>
        `;
      }
      tableBody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align: center; color: var(--text-muted); padding: 36px 16px;">
            <div style="font-size: 28px; margin-bottom: 8px;">📭</div>
            <div style="font-weight: 700; font-size: 14px; color: var(--text-primary);">No transactions match your filter</div>
            <div style="font-size: 12px; margin-top: 4px;">Try selecting "All Entries" or clearing your search term.</div>
          </td>
        </tr>
      `;
      if (tableFoot) tableFoot.innerHTML = '';
      return;
    }

    // Render Rows (Newest first for user-friendly reading, while runningBalance remains accurate)
    const displayRows = [...filtered].reverse();

    if (isMobileReadOnly() && mobileLedgerWrap) {
      mobileLedgerWrap.innerHTML = displayRows.map(entry => {
        const isInvoice = entry.type === 'INVOICE';
        const isOpening = entry.type === 'OPENING';
        const amtText = entry.debit > 0 ? `+${formatCurrency(entry.debit)}` : `-${formatCurrency(entry.credit)}`;
        const amtColor = entry.debit > 0 ? 'var(--text-primary)' : 'var(--success)';
        const balText = entry.runningBalance < 0
          ? `${formatCurrency(Math.abs(entry.runningBalance))} Cr`
          : formatCurrency(entry.runningBalance);
        return `
          <div class="mobile-item-card">
            <div class="mobile-card-top">
              <div class="mobile-card-main">
                <div class="mobile-card-title">${isOpening ? '📌' : (isInvoice ? '📄' : '💰')} ${escapeHTML(entry.title)}</div>
                <div class="mobile-card-sub">${escapeHTML(entry.date)}${entry.timeLabel ? ` • ${escapeHTML(entry.timeLabel)}` : ''} • ${escapeHTML(entry.ref)}</div>
              </div>
              <div class="mobile-card-right">
                <div class="mobile-card-amount" style="color: ${amtColor};">${amtText}</div>
                <div class="mobile-card-qty">Bal: ${balText}</div>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    tableBody.innerHTML = displayRows.map(entry => {
      const isInvoice = entry.type === 'INVOICE';
      const isOpening = entry.type === 'OPENING';
      const rowClass = isOpening ? 'ledger-row-opening' : (isInvoice ? 'ledger-row-debit' : 'ledger-row-credit');
      const safeRef = escapeHTML(entry.ref);
      const refBadge = isOpening
        ? `<span class="badge badge-outline" style="font-family: var(--font-mono); font-weight: 700; font-size: 11px;">📌 ${safeRef}</span>`
        : (isInvoice 
          ? `<span class="badge badge-outline" style="font-family: var(--font-mono); font-weight: 700; font-size: 11px;">📄 ${safeRef}</span>`
          : `<span class="badge badge-success" style="font-family: var(--font-mono); font-weight: 700; font-size: 11px;">💰 ${safeRef}</span>`);
      
      const methodBadge = getPaymentMethodBadgeHTML(entry.paymentMethod, !isInvoice && !isOpening);
      const dueBadge = `<span class="badge ${escapeHTML(entry.dueInfo.badgeClass)}" style="font-size: 10px; padding: 2px 7px;">${escapeHTML(entry.dueInfo.label)}</span>`;
      
      const debitText = entry.debit > 0 ? `+${formatCurrency(entry.debit)}` : '—';
      const creditText = entry.credit > 0 ? `-${formatCurrency(entry.credit)}` : '—';
      const balClass = entry.runningBalance > 0 ? 'ledger-running-due' : 'ledger-running-clear';

      const runningBalDisplay = entry.runningBalance < 0 
        ? `${formatCurrency(Math.abs(entry.runningBalance))} (Advance Cr)`
        : formatCurrency(entry.runningBalance);

      return `
        <tr class="${rowClass}">
          <td style="font-family: var(--font-mono); font-size: 11.5px; white-space: nowrap; color: var(--text-secondary);">
            <div>${escapeHTML(entry.date)}</div>
            ${entry.timeLabel ? `<div style="font-size: 10.5px; color: var(--text-muted); margin-top: 2px;">${escapeHTML(entry.timeLabel)}</div>` : ''}
          </td>
          <td>${refBadge}</td>
          <td>
            <div style="font-weight: 700; color: var(--text-primary); font-size: 12.5px;">${escapeHTML(entry.title)}</div>
            <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">${escapeHTML(entry.details)}</div>
          </td>
          <td>${methodBadge}</td>
          <td>${dueBadge}</td>
          <td style="text-align: right; font-family: var(--font-mono); font-size: 12.5px; color: ${entry.debit > 0 ? 'var(--text-primary)' : 'var(--text-muted)'}; font-weight: ${entry.debit > 0 ? '700' : 'normal'};">
            ${debitText}
          </td>
          <td style="text-align: right; font-family: var(--font-mono); font-size: 12.5px; color: ${entry.credit > 0 ? 'var(--success)' : 'var(--text-muted)'}; font-weight: ${entry.credit > 0 ? '800' : 'normal'};">
            ${creditText}
          </td>
          <td style="text-align: right; font-family: var(--font-mono); font-size: 13px; font-weight: 800;" class="${balClass}">
            ${runningBalDisplay}
          </td>
        </tr>
      `;
    }).join('');

    // Table Footer Total Row
    if (tableFoot) {
      const shownDebits = roundCurrency(filtered.reduce((s, e) => s + e.debit, 0));
      const shownCredits = roundCurrency(filtered.reduce((s, e) => s + e.credit, 0));
      const isFiltered = activeFilter !== 'all' || activeSearch !== '';
      const shownNet = roundCurrency(shownDebits - shownCredits);
      const footerFinalVal = isFiltered ? shownNet : netBalance;
      const footerFinalLabel = footerFinalVal < 0
        ? `${formatCurrency(Math.abs(footerFinalVal))} (Advance Cr)`
        : formatCurrency(footerFinalVal);

      tableFoot.innerHTML = `
        <tr>
          <td colspan="5" style="text-align: right; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); padding: 10px 14px;">
            ${isFiltered ? `Filtered Totals (${filtered.length} of ${allEntries.length} shown):` : `Statement Totals (${filtered.length} entries):`}
          </td>
          <td style="text-align: right; font-family: var(--font-mono); font-size: 13px; color: var(--text-primary); padding: 10px 14px;">
            ${formatCurrency(shownDebits)}
          </td>
          <td style="text-align: right; font-family: var(--font-mono); font-size: 13px; color: var(--success); padding: 10px 14px;">
            ${formatCurrency(shownCredits)}
          </td>
          <td style="text-align: right; font-family: var(--font-mono); font-size: 14px; color: ${footerFinalVal > 0 ? 'var(--danger)' : 'var(--success)'}; padding: 10px 14px;">
            ${isFiltered ? `Net: ${footerFinalLabel}` : footerFinalLabel}
          </td>
        </tr>
      `;
    }
  }

  // Initial Table Render
  renderLedgerTable();

  // 6. Setup Interactive Filter Toolbar
  filterBtns.forEach(btn => {
    btn.onclick = () => {
      filterBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeFilter = btn.getAttribute('data-filter') || 'all';
      renderLedgerTable();
    };
  });

  if (searchInput) {
    searchInput.oninput = (e) => {
      activeSearch = e.target.value.trim();
      renderLedgerTable();
    };
  }

  // 7. Setup 1-Click WhatsApp Statement Dispatch
  const waBtn = document.getElementById('btn-statement-share-whatsapp');
  if (waBtn) {
    waBtn.onclick = () => {
      const s = state.settings || {};
      const todayStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
      
      const recentSnippets = allEntries.slice(-4).reverse().map(e => {
        if (e.type === 'INVOICE') {
          return `• ${e.ref} (${e.title}): *+${formatCurrency(e.debit)}* [Terms: ${e.paymentMethod}]`;
        } else {
          return `• ${e.ref} (Payment): *-${formatCurrency(e.credit)}* [Mode: ${e.paymentMethod}]`;
        }
      }).join('\n');

      const waMsg = 
`📜 *CUSTOMER ACCOUNT STATEMENT & LEDGER*
*From:* ${s.companyName || 'CemSteax'}
${s.tradeTagline ? `_${s.tradeTagline}_\n` : ''}----------------------------------------
🏢 *Account:* ${dealer.name}
GSTIN: ${dealer.gstin || 'Unregistered'}
Statement Date: ${todayStr}

💼 *LEDGER ACCOUNT SUMMARY:*
• Total Cement Invoiced: ${formatCurrency(totalDebits)} (${orderEntries.length} Invoices)
• Total Payments & Settlements: ${formatCurrency(totalCredits)} (${paymentEntries.length + cashSettlementEntries.length} Receipts)
• *Net Ledger Balance:* *${netBalance < 0 ? `${formatCurrency(Math.abs(netBalance))} (Advance Credit)` : formatCurrency(netBalance)}*
• Credit Terms: ${dealer.creditDays || 30} Days Net
• Available Credit Headroom: ${formatCurrency(availableCredit)}

📋 *RECENT TRANSACTIONS:*
${recentSnippets || '• No recent transaction history on file.'}

🏦 *BANK PAYMENT RECONCILIATION DETAILS:*
Bank: ${s.bankName || 'HDFC Bank'}
A/C No: ${s.accountNumber || '50200084920199'}
IFSC Code: ${s.ifscCode || 'HDFC0001234'}
Branch: ${s.branchName || 'Peenya Industrial Area, Bangalore'}

Kindly share the transaction UTR / Cheque reference once the payment is initiated to update your credit ledger.
Thank you for your valued partnership!
📞 ${s.phone || '+91 80 2839 4410'}`;

      openWhatsAppModal({
        title: `💬 Send Account Statement to ${dealer.name}`,
        recipientName: dealer.name,
        defaultPhone: dealer.phone || '91',
        messageText: waMsg,
        actionType: 'statement'
      });
    };
  }

  modal.classList.add('active');
}

function setupDealerListeners() {
  // Record Payment Modal
  const payModal = document.getElementById('record-payment-modal');
  const payCloseBtn = document.getElementById('btn-close-payment-modal');
  const payCancelBtn = document.getElementById('btn-cancel-payment-modal');
  const payForm = document.getElementById('record-payment-form');

  const closePayFn = () => payModal && payModal.classList.remove('active');
  if (payCloseBtn) payCloseBtn.addEventListener('click', closePayFn);
  if (payCancelBtn) payCancelBtn.addEventListener('click', closePayFn);

  const payModeSelect = document.getElementById('payment-mode-select');
  if (payModeSelect) payModeSelect.addEventListener('change', syncPaymentModeRefUI);

  if (payForm) {
    payForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const dealerId = document.getElementById('payment-dealer-id').value;
      const amountVal = document.getElementById('payment-amount-input').value;
      const mode = document.getElementById('payment-mode-select').value;
      const refVal = mode === 'Cash'
        ? ''
        : document.getElementById('payment-ref-input').value.trim();

      const amount = parseFloat(amountVal);
      if (isNaN(amount) || amount <= 0) {
        window.showToast('Please enter a valid payment collection amount greater than ₹0.', 'warning');
        document.getElementById('payment-amount-input').focus();
        return;
      }

      const state = store.getState();
      if (refVal) {
        const dup = (state.payments || []).find(
          p => String(p.referenceNo || '').trim().toLowerCase() === refVal.toLowerCase()
        );
        if (dup) {
          const proceedDup = confirm(
            `⚠️ Reference "${refVal}" was already recorded on ${dup.paymentDate || 'a previous receipt'} (${formatCurrency(dup.amount)}).\n\nRecord this payment anyway?`
          );
          if (!proceedDup) return;
        }
      }
      const dealer = (state.dealers || []).find(d => d.id === dealerId);
      const currentBal = dealer ? Number(dealer.outstandingBalance) || 0 : 0;
      const dealerName = dealer ? dealer.name : 'Dealer';

      // Check for overpayment / advance credit confirmation
      if (currentBal > 0 && amount > currentBal) {
        const excess = amount - currentBal;
        const proceed = confirm(
          `⚠️ Notice: Payment of ${formatCurrency(amount)} exceeds the current outstanding balance of ${formatCurrency(currentBal)} by ${formatCurrency(excess)}.\n\n` +
          `An Advance Credit balance of ${formatCurrency(excess)} will be credited to ${dealerName}'s account for future cement orders.\n\n` +
          `Do you want to proceed and record this receipt?`
        );
        if (!proceed) return;
      }

      const submitBtn = payForm.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Recording Payment...';
      }

      try {
        await store.recordPayment(dealerId, amount, mode, refVal);
        closePayFn();
        payForm.reset();
        window.showToast(`Payment of ${formatCurrency(amount)} recorded successfully!`, 'success');
      } catch (err) {
        window.showToast(`Failed to record payment: ${err.message}`, 'danger');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Credit Dealer Account';
        }
      }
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
      const rawInput = {
        name: document.getElementById('new-dealer-name').value,
        contactPerson: document.getElementById('new-dealer-contact').value,
        phone: document.getElementById('new-dealer-phone').value,
        city: document.getElementById('new-dealer-city').value,
        type: document.getElementById('new-dealer-type').value,
        gstin: document.getElementById('new-dealer-gstin').value,
        creditLimit: document.getElementById('new-dealer-limit').value,
        creditDays: document.getElementById('new-dealer-days').value,
        rating: document.getElementById('new-dealer-rating').value
      };

      const check = validateDealerInput(rawInput, false);
      if (!check.valid) {
        window.showToast(check.error, 'warning');
        if (check.field === 'name') document.getElementById('new-dealer-name')?.focus();
        else if (check.field === 'phone') document.getElementById('new-dealer-phone')?.focus();
        else if (check.field === 'gstin') document.getElementById('new-dealer-gstin')?.focus();
        return;
      }

      const submitBtn = addForm.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Registering...';
      }

      try {
        await store.addDealer(check.data);
        closeAddFn();
        addForm.reset();
        window.showToast(`Dealer "${check.data.name}" registered successfully!`, 'success');
      } catch (err) {
        window.showToast(err.message, 'danger');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = '💾 Register Dealer';
        }
      }
    });
  }

  // Edit Dealer Modal listeners
  const editModal = document.getElementById('edit-dealer-modal');
  const editCloseBtn = document.getElementById('btn-close-edit-dealer-modal');
  const editCancelBtn = document.getElementById('btn-cancel-edit-dealer-modal');
  const editForm = document.getElementById('edit-dealer-form');

  const closeEditFn = () => editModal && editModal.classList.remove('active');
  if (editCloseBtn) editCloseBtn.addEventListener('click', closeEditFn);
  if (editCancelBtn) editCancelBtn.addEventListener('click', closeEditFn);

  if (editForm) {
    editForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const dealerId = document.getElementById('edit-dealer-id').value;
      const rawInput = {
        name: document.getElementById('edit-dealer-name').value,
        contactPerson: document.getElementById('edit-dealer-contact').value,
        phone: document.getElementById('edit-dealer-phone').value,
        city: document.getElementById('edit-dealer-city').value,
        type: document.getElementById('edit-dealer-type').value,
        gstin: document.getElementById('edit-dealer-gstin').value,
        creditLimit: document.getElementById('edit-dealer-limit').value,
        creditDays: document.getElementById('edit-dealer-days').value,
        rating: document.getElementById('edit-dealer-rating').value
      };

      const check = validateDealerInput(rawInput, true, dealerId);
      if (!check.valid) {
        window.showToast(check.error, 'warning');
        if (check.field === 'name') document.getElementById('edit-dealer-name')?.focus();
        else if (check.field === 'phone') document.getElementById('edit-dealer-phone')?.focus();
        else if (check.field === 'gstin') document.getElementById('edit-dealer-gstin')?.focus();
        return;
      }

      const submitBtn = editForm.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Updating...';
      }

      try {
        await store.updateDealer(dealerId, check.data);
        closeEditFn();
        window.showToast(`Dealer "${check.data.name}" profile updated successfully!`, 'success');
      } catch (err) {
        window.showToast(err.message, 'danger');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = '💾 Save Changes';
        }
      }
    });
  }

  // Reconcile Balances button listener
  const reconcileBtn = document.getElementById('btn-reconcile-dealer-balances');
  if (reconcileBtn) {
    reconcileBtn.addEventListener('click', async () => {
      reconcileBtn.disabled = true;
      reconcileBtn.textContent = '🔄 Reconciling...';
      try {
        await store.reconcileDealerBalances();
        window.showToast('All dealer ledger balances verified and reconciled against transactions!', 'success');
      } catch (err) {
        window.showToast(`Reconciliation error: ${err.message}`, 'danger');
      } finally {
        reconcileBtn.disabled = false;
        reconcileBtn.textContent = '🔄 Reconcile Balances';
      }
    });
  }

  // Dealers Search and Filter Toolbar listeners
  const filterButtons = document.querySelectorAll('.dealer-filter-btn');
  filterButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      activeDealerFilter = btn.getAttribute('data-filter') || 'all';
      syncDealerFilterButtons(activeDealerFilter);
      renderDealersView();
    });
  });

  const searchInput = document.getElementById('dealers-search-input');
  if (searchInput) {
    let dealerDebounceTimer = null;
    searchInput.addEventListener('input', (e) => {
      const val = e.target.value;
      clearTimeout(dealerDebounceTimer);
      dealerDebounceTimer = setTimeout(() => {
        activeDealerSearch = (val || '').trim();
        renderDealersView();
      }, 120);
    });
  }
}
