/**
 * Nandi Traders - Cement Stock Register & Inventory Controller
 * Provides clear physical bag tracking by brand & grade, inward unloading receipts, and audit logs.
 */

import { store, getBrandStockThreshold, escapeHTML, isMobileReadOnly } from './state.js';
import { formatCurrency, getGradeClass } from './dashboard.js';

export function initInventory() {
  renderInventoryView();
  store.subscribe(renderInventoryView);
  setupInventoryListeners();
}

export function renderInventoryView() {
  const state = store.getState();
  const brandTable = document.getElementById('brand-stock-table-body');
  const logsContainer = document.getElementById('stock-logs-table-body');

  // Compute total bags across all godowns
  let totalBags = 0;
  const brandStockMap = {};

  (state.godowns || []).forEach(g => {
    Object.entries(g.brands || {}).forEach(([bKey, bags]) => {
      brandStockMap[bKey] = (brandStockMap[bKey] || 0) + (bags || 0);
      totalBags += (bags || 0);
    });
  });

  const totalMT = (totalBags / 20);

  // Update KPI counters
  const bagsEl = document.getElementById('stock-total-bags');
  const mtEl = document.getElementById('stock-total-mt');
  const brandsEl = document.getElementById('stock-active-brands');
  const inwardCountEl = document.getElementById('stock-inward-count');

  if (bagsEl) bagsEl.textContent = `${totalBags.toLocaleString()} Bags`;
  if (mtEl) mtEl.textContent = `${totalMT.toFixed(1)} MT Total Volume`;
  if (brandsEl) {
    const inStockCount = Object.values(brandStockMap).filter(b => b > 0).length;
    brandsEl.textContent = `${inStockCount} Varieties In Stock`;
  }
  if (inwardCountEl) {
    const inwardLogs = (state.stockLogs || []).filter(l => l.type === 'INWARD').length;
    inwardCountEl.textContent = `${inwardLogs} Deliveries Logged`;
  }

  // 1. Render Brand-wise Stock Table (including any unlisted brands currently holding stock)
  if (brandTable) {
    const spotPrices = state.spotPrices || [];
    const seenKeys = new Set(spotPrices.map(sp => `${sp.brand} ${sp.grade}`));
    const itemsToRender = [...spotPrices];
    Object.keys(brandStockMap).forEach(k => {
      if (!seenKeys.has(k) && brandStockMap[k] > 0) {
        const parts = k.split(' ');
        itemsToRender.push({
          brand: parts[0] || k,
          grade: parts.slice(1).join(' ') || 'Standard',
          _fullKey: k
        });
      }
    });

    let mobileStockWrap = document.getElementById('inventory-mobile-cards');
    if (isMobileReadOnly() && !mobileStockWrap) {
      const tableWrap = brandTable.closest('.table-container');
      if (tableWrap && tableWrap.parentNode) {
        mobileStockWrap = document.createElement('div');
        mobileStockWrap.id = 'inventory-mobile-cards';
        mobileStockWrap.className = 'mobile-card-list';
        tableWrap.parentNode.insertBefore(mobileStockWrap, tableWrap);
      }
    }
    if (isMobileReadOnly() && mobileStockWrap) {
      if (itemsToRender.length === 0) {
        mobileStockWrap.innerHTML = `<div style="text-align: center; padding: 24px; color: var(--text-muted); font-size: 12.5px;">No stock data loaded yet. Connect Drive in ⚙️ Settings.</div>`;
      } else {
        mobileStockWrap.innerHTML = itemsToRender.map(item => {
          const brandKey = item._fullKey || `${item.brand} ${item.grade}`;
          const bags = brandStockMap[brandKey] || 0;
          const mt = (bags / 20).toFixed(1);
          const threshold = getBrandStockThreshold(item.brand, item.grade, state.settings);
          let statusBadge = `<span class="badge" style="background: rgba(100, 116, 139, 0.15); color: var(--text-muted);">Nil (0)</span>`;
          if (bags > 0 && bags < threshold) {
            statusBadge = `<span class="badge badge-danger">⚠️ Low</span>`;
          } else if (bags > 500) {
            statusBadge = `<span class="badge badge-confirmed">🟢 Good</span>`;
          } else if (bags > 0) {
            statusBadge = `<span class="badge badge-pending">🟢 In Stock</span>`;
          }
          return `
            <div class="mobile-item-card">
              <div class="mobile-card-top">
                <div class="mobile-card-main">
                  <div class="mobile-card-title">${escapeHTML(item.brand)}</div>
                  <div style="margin-top: 4px;"><span class="grade-tag ${getGradeClass(item.grade)}">${escapeHTML(item.grade)}</span></div>
                </div>
                <div class="mobile-card-right">
                  <div class="mobile-card-amount" style="color: ${bags > 0 ? 'var(--primary)' : 'var(--text-muted)'};">${bags.toLocaleString()} Bags</div>
                  <div class="mobile-card-qty">${mt} MT • ${statusBadge}</div>
                </div>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    brandTable.innerHTML = itemsToRender.map(item => {
      const brandKey = item._fullKey || `${item.brand} ${item.grade}`;
      const bags = brandStockMap[brandKey] || 0;
      const mt = (bags / 20).toFixed(1);
      const safeBrandKey = escapeHTML(brandKey);

      const threshold = getBrandStockThreshold(item.brand, item.grade, state.settings);
      let statusBadge = `<span class="badge" style="background: rgba(100, 116, 139, 0.15); color: var(--text-muted);">Nil Stock (0)</span>`;
      if (bags === 0) {
        statusBadge = `<span class="badge" style="background: rgba(100, 116, 139, 0.15); color: var(--text-muted);">Nil Stock (0)</span>`;
      } else if (bags < threshold) {
        statusBadge = `<span class="badge badge-danger" title="Physical stock (${bags} bags) is below your custom alert limit of ${threshold} bags">⚠️ Low (&lt; ${threshold})</span>`;
      } else if (bags > 500) {
        statusBadge = `<span class="badge badge-confirmed" title="Healthy stock (${bags} bags, alert limit: ${threshold})">🟢 Plentiful</span>`;
      } else {
        statusBadge = `<span class="badge badge-pending" title="Available in depot (${bags} bags, alert limit: ${threshold})">🟢 Available</span>`;
      }

      return `
        <tr>
          <td>
            <div style="font-weight: 800; color: var(--text-primary); font-size: 14px;">${escapeHTML(item.brand)}</div>
          </td>
          <td>
            <span class="grade-tag ${getGradeClass(item.grade)}">${escapeHTML(item.grade)}</span>
          </td>
          <td style="text-align: right;">
            <div style="font-weight: 800; font-size: 15px; color: ${bags > 0 ? 'var(--primary)' : 'var(--text-muted)'};">
              ${bags.toLocaleString()} <span style="font-size: 11px; font-weight: 600;">Bags</span>
            </div>
          </td>
          <td style="text-align: right;">
            <span style="font-weight: 700; font-size: 13px; color: var(--text-primary);">${mt} MT</span>
          </td>
          <td style="text-align: center;">
            ${statusBadge}
          </td>
          <td style="text-align: right;">
            <button class="btn btn-xs btn-primary btn-quick-inward" data-brand="${safeBrandKey}" title="Receive Inward Shipment for ${safeBrandKey}">
              + Inward Bags
            </button>
          </td>
        </tr>
      `;
    }).join('');

    // Attach quick inward triggers
    brandTable.querySelectorAll('.btn-quick-inward').forEach(btn => {
      btn.addEventListener('click', () => {
        const brandKey = btn.getAttribute('data-brand');
        openInwardModalWithBrand(brandKey);
      });
    });
  }

  // 2. Render Stock Movement Logs
  if (logsContainer) {
    const logs = state.stockLogs || [];
    let mobileLogsWrap = document.getElementById('stock-logs-mobile-cards');
    if (isMobileReadOnly() && !mobileLogsWrap) {
      const tableWrap = logsContainer.closest('.table-container');
      if (tableWrap && tableWrap.parentNode) {
        mobileLogsWrap = document.createElement('div');
        mobileLogsWrap.id = 'stock-logs-mobile-cards';
        mobileLogsWrap.className = 'mobile-card-list';
        tableWrap.parentNode.insertBefore(mobileLogsWrap, tableWrap);
      }
    }
    if (isMobileReadOnly() && mobileLogsWrap) {
      if (logs.length === 0) {
        mobileLogsWrap.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 20px; font-size: 12.5px;">No stock movements logged yet.</div>`;
      } else {
        mobileLogsWrap.innerHTML = logs.slice(0, 30).map(log => `
          <div class="mobile-item-card">
            <div class="mobile-card-top">
              <div class="mobile-card-main">
                <div class="mobile-card-title">${escapeHTML(log.brand)}</div>
                <div class="mobile-card-sub">${escapeHTML(log.date)} • ${escapeHTML(log.source)}</div>
              </div>
              <div class="mobile-card-right">
                <div class="mobile-card-amount">${(log.quantityBags || 0).toLocaleString()} Bags</div>
                <div class="mobile-card-qty">
                  <span class="badge ${log.type === 'INWARD' ? 'badge-confirmed' : 'badge-pending'}" style="font-size: 10px;">
                    ${log.type === 'INWARD' ? '⬇ IN' : '⬆ OUT'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        `).join('');
      }
    }
    if (logs.length === 0) {
      logsContainer.innerHTML = `
        <tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 32px;">No inward or outward movements logged yet.</td></tr>
      `;
    } else {
      logsContainer.innerHTML = logs.map(log => `
        <tr>
          <td><strong style="font-family: var(--font-mono); color: var(--primary); font-size: 12px;">${escapeHTML(log.id)}</strong></td>
          <td><span style="font-size: 12px; color: var(--text-muted);">${escapeHTML(log.date)}</span></td>
          <td>
            <span class="badge ${log.type === 'INWARD' ? 'badge-confirmed' : 'badge-pending'}">
              ${log.type === 'INWARD' ? '⬇ INWARD' : '⬆ OUTWARD'}
            </span>
          </td>
          <td><strong>${escapeHTML(log.brand)}</strong></td>
          <td>
            <strong style="color: var(--text-primary);">${(log.quantityBags || 0).toLocaleString()} Bags</strong>
            <span style="font-size: 11px; color: var(--text-muted);">(${((log.quantityBags || 0) / 20).toFixed(1)} MT)</span>
          </td>
          <td>
            <div style="font-size: 12px; color: var(--text-primary);">${escapeHTML(log.source)}</div>
            <div style="font-size: 10.5px; font-family: var(--font-mono); color: var(--text-muted);">${escapeHTML(log.challanNo)}</div>
          </td>
        </tr>
      `).join('');
    }
  }
}

function openInwardModalWithBrand(preselectedBrand) {
  const modal = document.getElementById('inward-stock-modal');
  if (!modal) return;

  populateInwardDropdowns();

  if (preselectedBrand) {
    const brandSelect = document.getElementById('inward-select-brand');
    if (brandSelect) {
      brandSelect.value = preselectedBrand;
    }
  }

  modal.classList.add('active');
}

if (typeof window !== 'undefined') {
  window.openInwardStockModal = (preselectedBrand = null) => openInwardModalWithBrand(preselectedBrand);
}

function setupInventoryListeners() {
  const inwardBtn = document.getElementById('btn-open-inward-modal');
  const modal = document.getElementById('inward-stock-modal');
  const closeBtn = document.getElementById('btn-close-inward-modal');
  const cancelBtn = document.getElementById('btn-cancel-inward-modal');
  const form = document.getElementById('inward-stock-form');

  if (inwardBtn && modal) {
    inwardBtn.addEventListener('click', () => {
      populateInwardDropdowns();
      modal.classList.add('active');
    });
  }

  const closeModal = () => modal && modal.classList.remove('active');
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

  // Sync Bags and MT
  const bagsInput = document.getElementById('inward-input-bags');
  const mtInput = document.getElementById('inward-input-mt');
  if (bagsInput && mtInput) {
    bagsInput.addEventListener('input', () => {
      const bags = Math.max(0, parseInt(bagsInput.value, 10) || 0);
      mtInput.value = parseFloat((bags / 20).toFixed(3));
    });
    mtInput.addEventListener('input', () => {
      const mt = Math.max(0, parseFloat(mtInput.value) || 0);
      bagsInput.value = Math.round(mt * 20);
    });
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const godownId = document.getElementById('inward-select-godown').value;
      const brandKey = document.getElementById('inward-select-brand').value;
      const bags = parseInt(bagsInput.value, 10) || 0;
      const source = document.getElementById('inward-input-source').value || 'Factory Direct Supply';
      const challan = document.getElementById('inward-input-challan').value || 'PLT-' + Math.floor(1000 + Math.random()*9000);

      if (bags <= 0) {
        window.showToast('Inward quantity must be greater than 0 bags.', 'warning');
        if (bagsInput) bagsInput.focus();
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.dataset.prevText = submitBtn.textContent;
        submitBtn.textContent = 'Recording...';
      }

      try {
        await store.addInwardStock({
          godownId,
          brandKey,
          quantityBags: bags,
          source,
          challanNo: challan
        });

        closeModal();
        form.reset();
        window.showToast(`Inward stock of ${bags.toLocaleString()} bags received into inventory!`, 'success');
      } catch (err) {
        window.showToast(err.message || 'Failed to record inward stock.', 'danger');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          if (submitBtn.dataset.prevText) submitBtn.textContent = submitBtn.dataset.prevText;
        }
      }
    });
  }
}

function populateInwardDropdowns() {
  const state = store.getState();
  const godownSelect = document.getElementById('inward-select-godown');
  if (godownSelect) {
    godownSelect.innerHTML = (state.godowns || []).map(g => `
      <option value="${escapeHTML(g.id)}">${escapeHTML(g.name)} (${escapeHTML(g.location)})</option>
    `).join('');
  }

  const brandSelect = document.getElementById('inward-select-brand');
  if (brandSelect) {
    brandSelect.innerHTML = (state.spotPrices || []).map(sp => `
      <option value="${escapeHTML(sp.brand)} ${escapeHTML(sp.grade)}">${escapeHTML(sp.brand)} ${escapeHTML(sp.grade)}</option>
    `).join('');
  }
}
