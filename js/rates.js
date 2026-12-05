/**
 * Nandi Traders - Admin Daily Rate Manager (Depot Circular Prices)
 * Enables live input of morning factory & depot circular prices, calculates real-time
 * ₹ / % deltas on keystroke, and persists directly to SQLite database.
 */

import { store, escapeHTML } from './state.js';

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

  const modal = document.getElementById('rate-manager-modal');
  const modalBody = document.getElementById('modal-rate-table-body');
  const isEditingModal = modal && modal.classList.contains('active') && modalBody && modalBody.contains(document.activeElement);
  if (!isEditingModal) {
    renderRateTable('modal-rate-table-body', spotPrices, 'modal');
  }

  const settingsBody = document.getElementById('settings-rate-table-body');
  const isEditingSettings = settingsBody && settingsBody.contains(document.activeElement);
  if (!isEditingSettings) {
    renderRateTable('settings-rate-table-body', spotPrices, 'settings');
  }
}

function renderRateTable(containerId, spotPrices, prefix) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = spotPrices.map((item, index) => {
    const isUp = item.change && item.change.startsWith('+');
    const isDown = item.change && item.change.startsWith('-');
    const safeBrand = escapeHTML(item.brand);
    const safeGrade = escapeHTML(item.grade);
    const safeChange = escapeHTML(item.change || '0.00%');

    return `
      <tr data-index="${index}" data-brand="${safeBrand}" data-grade="${safeGrade}">
        <td>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="badge" style="font-weight: 800; font-size: 11px; padding: 3px 8px; border-radius: 4px; background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); color: var(--text-primary);">
              ${safeBrand}
            </span>
            <span style="font-weight: 600; color: var(--text-primary); font-size: 13px;">${safeGrade}</span>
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
              data-brand="${safeBrand}"
              data-grade="${safeGrade}"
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
            ${isUp ? '▲ ' : isDown ? '▼ ' : '● '}${safeChange}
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

    // Update target location badge in modal
    const state = store.getState();
    const s = state.settings || {};
    const city = s.city || 'Bangalore';
    const st = s.state || 'Karnataka';

    const targetBadge = document.getElementById('rate-fetch-target-badge');
    if (targetBadge) {
      targetBadge.textContent = `📍 ${city.toUpperCase()}, ${st.toUpperCase()}`;
    }
    const statusText = document.getElementById('rate-fetch-status-text');
    if (statusText) {
      statusText.textContent = `Queries prevailing wholesale depot circulars & freight benchmarks for ${city}, ${st}`;
    }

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
      const saved = await saveRatesFromPrefix('modal', modalSaveBtn);
      if (saved && modal) modal.classList.remove('active');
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

  // 6. Live AI Market Rate Intelligence Fetch
  const fetchLiveBtn = document.getElementById('btn-fetch-live-rates');
  if (fetchLiveBtn) {
    fetchLiveBtn.addEventListener('click', () => handleLivePriceFetch(fetchLiveBtn));
  }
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
      return false;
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
    return true;
  } catch (err) {
    console.error('Error updating spot prices:', err);
    window.showToast('Failed to save rates: ' + err.message, 'danger');
    return false;
  } finally {
    if (buttonEl) {
      buttonEl.disabled = false;
      buttonEl.innerHTML = '💾 Save & Broadcast Spot Rates';
    }
  }
}

/**
 * Handles fetching live market rates from the AI & Karnataka wholesale depot index
 */
async function handleLivePriceFetch(btn) {
  const iconEl = document.getElementById('fetch-rates-icon');
  const labelEl = document.getElementById('fetch-rates-label');
  const statusTextEl = document.getElementById('rate-fetch-status-text');
  const alertBanner = document.getElementById('market-rate-alert-banner');
  const alertMsg = document.getElementById('market-rate-alert-message');
  const alertTime = document.getElementById('market-rate-alert-time');

  if (btn) {
    btn.disabled = true;
    if (iconEl) iconEl.textContent = '⏳';
    if (labelEl) labelEl.textContent = 'Fetching Live Rates...';
  }
  if (statusTextEl) {
    statusTextEl.textContent = '📡 Contacting Karnataka wholesale depot market feed & AI intelligence...';
  }

  try {
    const state = store.getState();
    const s = state.settings || {};
    const targetCity = s.city || 'Bangalore';
    const targetState = s.state || 'Karnataka';

    if (statusTextEl) {
      statusTextEl.textContent = `📡 Contacting wholesale depot market feed for ${targetCity}, ${targetState}...`;
    }

    const res = await fetch('/api/rates/fetch-live', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        spotPrices: state.spotPrices || [],
        state: targetState,
        city: targetCity
      })
    });

    if (!res.ok) {
      throw new Error(`Server returned HTTP ${res.status}`);
    }

    const data = await res.json();
    if (!data || !data.success || !Array.isArray(data.rates)) {
      throw new Error(data.error || 'Invalid rate response format');
    }

    // Update inputs in the modal table
    let updatedCount = 0;
    data.rates.forEach(r => {
      const inputs = document.querySelectorAll(`[id^="modal-rate-input-"][data-brand="${r.brand}"]`);
      inputs.forEach(input => {
        if (!input.dataset.grade || input.dataset.grade === r.grade) {
          input.value = r.marketRate;
          input.dispatchEvent(new Event('input')); // Recalculate live delta badge
          input.classList.remove('rate-highlight-pulse');
          void input.offsetWidth; // Force reflow
          input.classList.add('rate-highlight-pulse');
          updatedCount++;
        }
      });
    });

    // Update banner
    if (alertBanner) {
      alertBanner.style.display = 'flex';
      if (alertMsg) {
        alertMsg.innerHTML = `<strong>${data.region}:</strong> Updated ${updatedCount} cement variety rates via <em>${data.source}</em>. Review deltas below and click <strong>'Save & Broadcast Spot Rates'</strong> to apply.`;
      }
      if (alertTime) {
        alertTime.textContent = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
    }

    if (statusTextEl) {
      statusTextEl.textContent = `✅ Live rates for ${data.city || targetCity}, ${data.state || targetState} synchronized • Source: ${data.source}`;
    }

    window.showToast(`⚡ Live market prices fetched for ${data.city || targetCity}, ${data.state || targetState} (${updatedCount} varieties)!`, 'success');

  } catch (err) {
    console.error('Failed to fetch live rates:', err);
    window.showToast('Could not fetch live rates: ' + err.message, 'danger');
    if (statusTextEl) {
      statusTextEl.textContent = '⚠️ Live fetch failed. You can adjust rates manually using the inputs below.';
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      if (iconEl) iconEl.textContent = '⚡';
      if (labelEl) labelEl.textContent = 'Refresh Live Market Rates';
    }
  }
}
