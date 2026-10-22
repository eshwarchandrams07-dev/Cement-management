/**
 * Nandi Traders - Admin Daily Rate Manager (Depot Circular Prices)
 * Enables live input of morning factory & depot circular prices, calculates real-time
 * ₹ / % deltas on keystroke, and persists directly to SQLite database.
 */

import { store } from './state.js';

export function initRateManager() {
  setupRateManagerListeners();
  renderRateManager();
  store.subscribe(renderRateManager);
}

/**
 * Renders both the modal table and the settings view table
 */
export function renderRateManager() {
  const state = store.getState();
  const spotPrices = state.spotPrices || [];

  renderRateTable('modal-rate-table-body', spotPrices, 'modal');
  renderRateTable('settings-rate-table-body', spotPrices, 'settings');
}

function renderRateTable(containerId, spotPrices, prefix) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = spotPrices.map((item, index) => {
    const isUp = item.change && item.change.startsWith('+');
    const isDown = item.change && item.change.startsWith('-');

    return `
      <tr data-index="${index}" data-brand="${item.brand}" data-grade="${item.grade}">
        <td>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="badge" style="font-weight: 800; font-size: 11px; padding: 3px 8px; border-radius: 4px; background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); color: var(--text-primary);">
              ${item.brand}
            </span>
            <span style="font-weight: 600; color: var(--text-primary); font-size: 13px;">${item.grade}</span>
          </div>
        </td>
        <td style="text-align: right;">
          <span style="font-family: var(--font-mono); font-weight: 600; color: var(--text-muted); font-size: 13px;">
            ₹${item.prevPrice || item.price}
          </span>
        </td>
        <td style="text-align: right;">
          <span style="font-family: var(--font-mono); font-weight: 700; color: var(--text-primary); font-size: 14px;">
            ₹${item.price}
          </span>
        </td>
        <td style="width: 150px; text-align: right;">
          <div style="display: inline-flex; align-items: center; gap: 4px; justify-content: flex-end;">
            <span style="font-weight: 700; color: var(--text-muted); font-size: 13px;">₹</span>
            <input 
              type="number" 
              step="0.5" 
              min="100" 
              max="1500" 
              class="form-input rate-input" 
              id="${prefix}-rate-input-${index}"
              data-brand="${item.brand}"
              data-grade="${item.grade}"
              data-prev="${item.prevPrice || item.price}"
              data-current="${item.price}"
              value="${item.price}" 
              style="width: 100px; text-align: right; font-family: var(--font-mono); font-weight: 800; padding: 6px 8px;"
            >
          </div>
        </td>
        <td style="text-align: center; width: 150px;">
          <span 
            class="badge delta-badge ${isUp ? 'up' : isDown ? 'down' : 'neutral'}" 
            id="${prefix}-delta-badge-${index}"
            style="font-family: var(--font-mono); font-size: 11px; font-weight: 700; padding: 4px 8px;"
          >
            ${isUp ? '▲ ' : isDown ? '▼ ' : '● '}${item.change || '0.00%'}
          </span>
        </td>
      </tr>
    `;
  }).join('');

  // Attach live calculation listeners for this table
  attachLiveCalcListeners(prefix, spotPrices);
}

function attachLiveCalcListeners(prefix, spotPrices) {
  spotPrices.forEach((item, index) => {
    const input = document.getElementById(`${prefix}-rate-input-${index}`);
    const badge = document.getElementById(`${prefix}-delta-badge-${index}`);
    if (!input || !badge) return;

    input.addEventListener('input', () => {
      const newPrice = parseFloat(input.value);
      const prevPrice = parseFloat(input.dataset.prev) || item.price;

      if (isNaN(newPrice) || newPrice <= 0) {
        badge.textContent = '--';
        badge.className = 'badge delta-badge neutral';
        return;
      }

      const diff = newPrice - prevPrice;
      const pct = prevPrice > 0 ? ((diff / prevPrice) * 100).toFixed(2) : '0.00';

      if (diff > 0) {
        badge.textContent = `▲ +₹${diff.toFixed(1)} (+${pct}%)`;
        badge.className = 'badge delta-badge up';
      } else if (diff < 0) {
        badge.textContent = `▼ -₹${Math.abs(diff).toFixed(1)} (${pct}%)`;
        badge.className = 'badge delta-badge down';
      } else {
        badge.textContent = `● No Change (0.00%)`;
        badge.className = 'badge delta-badge neutral';
      }
    });
  });
}

export function openRateManagerModal() {
  const modal = document.getElementById('rate-manager-modal');
  if (modal) {
    renderRateManager();
    modal.classList.add('active');
  }
}

function setupRateManagerListeners() {
  // 1. Open Rate Manager Modal from Dashboard or Settings
  const openDashBtn = document.getElementById('btn-open-rate-manager-dash');
  const openSettingsBtn = document.getElementById('btn-open-rate-manager-settings');
  const modal = document.getElementById('rate-manager-modal');

  if (openDashBtn && modal) {
    openDashBtn.addEventListener('click', openRateManagerModal);
  }
  if (openSettingsBtn && modal) {
    openSettingsBtn.addEventListener('click', openRateManagerModal);
  }

  // 2. Close Rate Manager Modal
  const closeBtn = document.getElementById('btn-close-rate-modal');
  const cancelBtn = document.getElementById('btn-cancel-rate-modal');
  if (closeBtn && modal) {
    closeBtn.addEventListener('click', () => modal.classList.remove('active'));
  }
  if (cancelBtn && modal) {
    cancelBtn.addEventListener('click', () => modal.classList.remove('active'));
  }

  // 3. Save from Modal Form
  const modalSaveBtn = document.getElementById('btn-save-rate-modal');
  if (modalSaveBtn) {
    modalSaveBtn.addEventListener('click', async () => {
      await saveRatesFromPrefix('modal', modalSaveBtn);
      if (modal) modal.classList.remove('active');
    });
  }

  // 4. Save from Settings Tab Form
  const settingsSaveBtn = document.getElementById('btn-save-rate-settings');
  if (settingsSaveBtn) {
    settingsSaveBtn.addEventListener('click', async () => {
      await saveRatesFromPrefix('settings', settingsSaveBtn);
    });
  }

  // 5. Quick Adjustment Bumpers (Modal & Settings)
  setupQuickAdjusters('modal');
  setupQuickAdjusters('settings');
}

function setupQuickAdjusters(prefix) {
  const bumpPlus5 = document.getElementById(`btn-${prefix}-bump-plus-5`);
  const bumpMinus5 = document.getElementById(`btn-${prefix}-bump-minus-5`);
  const bumpPlus10 = document.getElementById(`btn-${prefix}-bump-plus-10`);
  const resetBtn = document.getElementById(`btn-${prefix}-reset-rates`);

  const applyDelta = (delta) => {
    const inputs = document.querySelectorAll(`[id^="${prefix}-rate-input-"]`);
    inputs.forEach(input => {
      const current = parseFloat(input.value) || 0;
      input.value = Math.max(10, current + delta);
      input.dispatchEvent(new Event('input'));
    });
  };

  if (bumpPlus5) bumpPlus5.addEventListener('click', () => applyDelta(5));
  if (bumpMinus5) bumpMinus5.addEventListener('click', () => applyDelta(-5));
  if (bumpPlus10) bumpPlus10.addEventListener('click', () => applyDelta(10));
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      const state = store.getState();
      renderRateTable(`${prefix}-rate-table-body`, state.spotPrices || [], prefix);
      window.showToast('Values reset to current active benchmarks', 'info');
    });
  }
}

async function saveRatesFromPrefix(prefix, buttonEl) {
  const inputs = document.querySelectorAll(`[id^="${prefix}-rate-input-"]`);
  const updates = [];

  for (const input of inputs) {
    const brand = input.dataset.brand;
    const grade = input.dataset.grade;
    const price = parseFloat(input.value);
    const currentPrice = parseFloat(input.dataset.current);

    if (isNaN(price) || price <= 0) {
      window.showToast(`Invalid price entered for ${brand} ${grade}`, 'danger');
      input.focus();
      return;
    }

    updates.push({
      brand,
      grade,
      price,
      prevPrice: currentPrice
    });
  }

  if (buttonEl) {
    buttonEl.disabled = true;
    buttonEl.innerHTML = '💾 Saving to SQLite...';
  }

  try {
    await store.updateSpotPrices(updates);
    window.showToast('✅ Morning circular rates saved to SQLite & broadcasted across all modules!', 'success');
  } catch (err) {
    console.error('Error updating spot prices:', err);
    window.showToast('Failed to save rates: ' + err.message, 'danger');
  } finally {
    if (buttonEl) {
      buttonEl.disabled = false;
      buttonEl.innerHTML = '💾 Save & Broadcast Spot Rates';
    }
  }
}
