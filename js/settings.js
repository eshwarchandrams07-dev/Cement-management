/**
 * Nandi Traders - Firm Settings & Company Profile Controller
 * Allows editing company trading firm name, GSTIN, registered address, bank details, invoice terms,
 * and managing active cement brand portfolios (Add / Delete Cement Brands).
 */

import { store, computeDistributorTagline, isAutoDistributorTagline, getBrandStockThreshold, isMobileReadOnly, escapeHTML } from './state.js';
import { checkAssistantStatus } from './assistant.js';

export function getGradeClass(grade) {
  if (!grade) return 'opc-53';
  if (grade.includes('53')) return 'opc-53';
  if (grade.includes('43')) return 'opc-43';
  if (grade.includes('PPC') || grade.includes('Champion')) return 'ppc';
  if (grade.includes('PSC') || grade.includes('Slag')) return 'psc';
  return 'white';
}

export function initSettings() {
  renderSettingsForm();
  store.subscribe(renderSettingsForm);
  setupSettingsListeners();
  setupBrandListeners();
  if (!isMobileReadOnly()) {
    setupCloudBackupListeners();
    setupCloudRecoveryListeners();
    setupAiSettingsListeners();
  }
}

/**
 * Updates dynamic branding across the application layout
 */
export function updateGlobalBranding(settings = {}) {
  const state = store.getState();
  const currentSettings = { ...(state.settings || {}), ...settings };
  const companyName = (currentSettings.companyName || 'Nandi Traders').trim();

  // Active selling brands derived directly from state
  const brands = [...new Set((state.spotPrices || []).map(sp => sp && sp.brand).filter(Boolean))];
  const dynamicDistributorTagline = computeDistributorTagline(state.spotPrices || []);

  const rawTagline = currentSettings.tradeTagline !== undefined ? currentSettings.tradeTagline : (state.settings && state.settings.tradeTagline);
  const isCustomTagline = rawTagline && !isAutoDistributorTagline(rawTagline);
  const effectiveTagline = isCustomTagline ? rawTagline.trim() : dynamicDistributorTagline;

  // 1. Sidebar Brand Elements
  const brandNameEl = document.getElementById('sidebar-brand-name');
  if (brandNameEl) brandNameEl.textContent = companyName;

  const brandBadgeEl = document.getElementById('sidebar-brand-badge');
  if (brandBadgeEl) {
    const words = companyName.split(/\s+/).filter(Boolean);
    const initials = words.length > 1
      ? (words[0][0] + words[1][0]).toUpperCase()
      : companyName.slice(0, 2).toUpperCase();
    brandBadgeEl.textContent = initials || 'NT';
  }

  const brandSubEl = document.getElementById('sidebar-brand-sub');
  if (brandSubEl) {
    brandSubEl.textContent = brands.length > 0 ? brands.join(' • ') : effectiveTagline;
  }

  const plantBrandsEl = document.getElementById('sidebar-plant-brands');
  if (plantBrandsEl) {
    plantBrandsEl.textContent = brands.length > 0 ? brands.join(', ') : 'ACC, Zuari';
  }

  const plantSubEl = document.getElementById('sidebar-plant-sub');
  if (plantSubEl) {
    const brandCount = (state.spotPrices || []).length;
    plantSubEl.textContent = brandCount > 0 ? `${brandCount} Active Varieties • Live Stock` : 'Active Cement Portfolio';
  }

  // 2. Document Title
  document.title = `${companyName} | Cement Trading & Logistics ERP`;

  // 3. Modals and Dropdowns
  const orderGodownOption = document.querySelector('#order-dispatch-source option[value="GODOWN_STOCK"]') ||
    document.querySelector('#order-godown-select option[value="GODOWN_STOCK"]');
  if (orderGodownOption) {
    orderGodownOption.textContent = `🏢 Dispatched from Shop Stock (${companyName})`;
  }

  const inwardGodownName = document.getElementById('modal-godown-name');
  if (inwardGodownName) {
    inwardGodownName.textContent = `${companyName} (Main Shop & Godown)`;
  }

  const inwardGodownOption = document.querySelector('#inward-select-godown option[value="GDN-001"]') || document.querySelector('#inward-godown-select option[value="GDN-001"]');
  if (inwardGodownOption) {
    inwardGodownOption.textContent = `${companyName} (Main Shop)`;
  }

  // 4. Real-Time Document Header Preview
  const prevTagline = document.getElementById('prev-company-tagline');
  if (prevTagline) {
    prevTagline.textContent = effectiveTagline;
  }

  const prevName = document.getElementById('prev-company-name');
  if (prevName) {
    prevName.textContent = companyName;
  }

  const prevGstin = document.getElementById('prev-company-gstin');
  if (prevGstin && currentSettings.gstin) {
    prevGstin.textContent = currentSettings.gstin;
  }

  const prevAddress = document.getElementById('prev-company-address');
  if (prevAddress && currentSettings.address) {
    prevAddress.textContent = currentSettings.address;
  }

  const prevBank = document.getElementById('prev-company-bank');
  if (prevBank && (currentSettings.bankName || currentSettings.accountNumber || currentSettings.ifscCode)) {
    prevBank.textContent = `${currentSettings.bankName || ''} • A/C: ${currentSettings.accountNumber || ''} • IFSC: ${currentSettings.ifscCode || ''}`;
  }

  const prevState = document.getElementById('prev-company-state');
  if (prevState) {
    prevState.textContent = currentSettings.stateCode || (currentSettings.state ? `29-${currentSettings.state}` : '29-Karnataka');
  }

  const prevCity = document.getElementById('prev-company-city');
  if (prevCity) {
    prevCity.textContent = currentSettings.city || 'Bangalore';
  }
}

/**
 * Render Brand Portfolio List in Settings View
 */
export function renderBrandPortfolio(spotPrices = [], godowns = []) {
  const container = document.getElementById('settings-brands-list');
  if (!container) return;

  const state = store.getState();
  const shopGodown = (godowns && godowns[0]) || { brands: {} };
  const stockMap = shopGodown.brands || {};
  const defaultGlobalThreshold = parseInt(state.settings?.defaultStockThreshold, 10) || 50;

  if (!spotPrices || spotPrices.length === 0) {
    container.innerHTML = `
      <div style="padding: 18px; background: var(--bg-surface-elevated); border: 1px dashed var(--border-medium); border-radius: var(--radius-sm); text-align: center;">
        <div style="font-size: 24px; margin-bottom: 6px;">🏷️</div>
        <div style="font-weight: 700; color: var(--text-primary); font-size: 13.5px;">No Cement Brands Configured</div>
        <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 3px;">Click "+ Add Cement Brand" above to register your first cement manufacturer brand and pricing.</div>
      </div>
    `;
    return;
  }

  container.innerHTML = spotPrices.map((sp) => {
    const brandKey = `${sp.brand} ${sp.grade}`;
    const safeId = `${sp.brand}_${sp.grade}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeBrand = escapeHTML(sp.brand);
    const safeGrade = escapeHTML(sp.grade);
    const safeChange = escapeHTML(sp.change);
    const bags = stockMap[brandKey] || 0;
    const mt = (bags / 20).toFixed(1);
    const initials = escapeHTML(sp.brand.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'CEM');
    const threshold = getBrandStockThreshold(sp.brand, sp.grade, state.settings);
    const isBelowThreshold = bags < threshold;

    const isUp = sp.change && sp.change.startsWith('+') && sp.change !== '+0.00%';
    const isDown = sp.change && sp.change.startsWith('-');
    const changeBadge = isUp 
      ? `<span class="badge delta-badge up" style="font-size: 10px; padding: 2px 6px;" title="Price increased from ₹${sp.prevPrice}">▲ ${safeChange}</span>`
      : isDown 
      ? `<span class="badge delta-badge down" style="font-size: 10px; padding: 2px 6px;" title="Price reduced from ₹${sp.prevPrice}">▼ ${safeChange}</span>`
      : `<span class="badge delta-badge neutral" style="font-size: 10px; padding: 2px 6px;">● Steady</span>`;

    return `
      <div class="settings-brand-item" id="brand-item-${safeId}" data-brand="${safeBrand}" data-grade="${safeGrade}" data-id="${safeId}">
        <div class="settings-brand-info">
          <div class="settings-brand-badge">${initials}</div>
          <div class="settings-brand-details">
            <div class="settings-brand-name-row">
              <span class="settings-brand-name">${safeBrand}</span>
              <span class="grade-tag ${getGradeClass(sp.grade)}">${safeGrade}</span>
              ${changeBadge}
            </div>
            <div class="settings-brand-stock">
              <span>Shop Stock: <strong style="color: ${bags > 0 ? 'var(--text-primary)' : 'var(--text-muted)'}; font-family: var(--font-mono);">${bags.toLocaleString()} Bags</strong> (${mt} MT)</span>
              <span class="stock-dot">•</span>
              <span class="brand-alert-stock ${isBelowThreshold ? 'is-low' : ''}" title="Low stock reminder threshold: change bags & press Enter or click away to save">
                <span class="alert-bell-icon">🔔</span>
                <span class="alert-lbl">Alert &lt;</span>
                <input 
                  type="number" 
                  class="compact-alert-input" 
                  id="threshold-input-${safeId}" 
                  value="${threshold}" 
                  min="0" 
                  max="50000" 
                  step="10" 
                  data-id="${safeId}" 
                  data-brand="${safeBrand}" 
                  data-grade="${safeGrade}" 
                  title="Alert bags threshold - change number & press Enter to save"
                />
                <span class="alert-unit">bags</span>
              </span>
              ${isBelowThreshold ? `<span class="badge badge-danger brand-low-badge" title="Stock is below set alert threshold of ${threshold} bags">⚠️ LOW</span>` : ''}
            </div>
          </div>
        </div>

        <!-- Normal Rate View -->
        <div class="settings-brand-rate-view" id="rate-view-${safeId}">
          <div class="settings-brand-rate" data-id="${safeId}" title="Click to edit cement price">
            <div class="rate-num-row">
              <span class="rate-num">₹${sp.price}</span>
              <span class="rate-unit">/ 50kg bag</span>
            </div>
            ${sp.prevPrice && sp.prevPrice !== sp.price ? `<div class="rate-prev">prev ₹${sp.prevPrice}</div>` : ''}
          </div>

          <div class="settings-brand-actions">
            <button 
              type="button" 
              class="btn-edit-brand-price" 
              title="Edit price for ${safeBrand} ${safeGrade} (Depot benchmark varies)"
              data-id="${safeId}"
              data-brand="${safeBrand}" 
              data-grade="${safeGrade}"
              data-price="${sp.price}"
            >
              <span>✏️</span> <span>Edit Price</span>
            </button>
            <button 
              type="button" 
              class="btn-delete-brand" 
              title="Remove ${safeBrand} ${safeGrade} from active portfolio"
              data-brand="${safeBrand}"
              data-grade="${safeGrade}"
            >
              🗑️
            </button>
          </div>
        </div>

        <!-- Inline Rate Editor (Activated on Edit Price) -->
        <div class="settings-brand-rate-editor" id="rate-editor-${safeId}" style="display: none;">
          <div class="brand-inline-editor-box">
            <div class="brand-editor-input-group">
              <span class="currency-symbol">₹</span>
              <input 
                type="number" 
                step="0.5" 
                min="10" 
                max="2500" 
                class="form-input inline-price-input" 
                id="inline-price-${safeId}"
                value="${sp.price}" 
                data-original="${sp.price}"
                data-brand="${safeBrand}"
                data-grade="${safeGrade}"
                data-id="${safeId}"
              />
              <div class="brand-quick-bumpers">
                <button type="button" class="btn-bumper neg" data-id="${safeId}" data-delta="-10" title="Decrease ₹10">-10</button>
                <button type="button" class="btn-bumper neg" data-id="${safeId}" data-delta="-5" title="Decrease ₹5">-5</button>
                <button type="button" class="btn-bumper pos" data-id="${safeId}" data-delta="5" title="Increase ₹5">+5</button>
                <button type="button" class="btn-bumper pos" data-id="${safeId}" data-delta="10" title="Increase ₹10">+10</button>
              </div>
            </div>

            <div class="brand-editor-status-bar">
              <span class="badge delta-badge neutral brand-calc-badge" id="delta-badge-${safeId}">● Steady (0.00%)</span>
              <div class="brand-editor-buttons">
                <button type="button" class="btn btn-xs btn-primary btn-save-inline-price" data-id="${safeId}" data-brand="${safeBrand}" data-grade="${safeGrade}">
                  <span>💾 Save</span>
                </button>
                <button type="button" class="btn btn-xs btn-secondary btn-cancel-inline-price" data-id="${safeId}">
                  ✕
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

export function renderSettingsForm() {
  const state = store.getState();
  const s = state.settings || {};

  updateGlobalBranding(s);
  renderBrandPortfolio(state.spotPrices || [], state.godowns || []);
  renderCloudBackupUI(s);

  const firmForm = document.getElementById('firm-settings-form');
  const isEditingFirmForm = firmForm && firmForm.contains(document.activeElement);
  if (isEditingFirmForm) {
    return;
  }

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val || '';
  };

  const dynamicTagline = computeDistributorTagline(state.spotPrices || []);
  const isCustomTagline = s.tradeTagline && !isAutoDistributorTagline(s.tradeTagline);

  setVal('set-company-name', s.companyName);
  const taglineInput = document.getElementById('set-tagline');
  if (taglineInput) {
    taglineInput.value = isCustomTagline ? s.tradeTagline : '';
    taglineInput.placeholder = dynamicTagline;
  }
  setVal('set-gstin', s.gstin);
  setVal('set-state', s.state || 'Karnataka');
  setVal('set-city', s.city || 'Bangalore');
  setVal('set-state-code', s.stateCode);
  setVal('set-pan', s.pan);
  setVal('set-email', s.email);
  setVal('set-phone', s.phone);
  setVal('set-address', s.address);
  setVal('set-bank-name', s.bankName);
  setVal('set-account-no', s.accountNumber);
  setVal('set-ifsc', s.ifscCode);
  setVal('set-branch', s.branchName);
  setVal('set-terms', s.termsAndConditions);

  // Auto-sync state selection with GST state code input
  const stateSelect = document.getElementById('set-state');
  if (stateSelect && !stateSelect.dataset.listenerAttached) {
    stateSelect.dataset.listenerAttached = 'true';
    stateSelect.addEventListener('change', () => {
      const selectedOpt = stateSelect.options[stateSelect.selectedIndex];
      const code = selectedOpt?.dataset?.code || `29-${stateSelect.value}`;
      const codeInput = document.getElementById('set-state-code');
      if (codeInput) codeInput.value = code;

      const prevState = document.getElementById('prev-company-state');
      if (prevState) prevState.textContent = code;
    });
  }

  // Update Live Preview Card
  const effectiveTagline = isCustomTagline ? s.tradeTagline.trim() : dynamicTagline;
  const prevName = document.getElementById('prev-company-name');
  if (prevName) prevName.textContent = s.companyName || 'Your Business Name';

  const prevTagline = document.getElementById('prev-company-tagline');
  if (prevTagline) prevTagline.textContent = effectiveTagline;

  const prevGstin = document.getElementById('prev-company-gstin');
  if (prevGstin) prevGstin.textContent = s.gstin || '';

  const prevAddress = document.getElementById('prev-company-address');
  if (prevAddress) prevAddress.textContent = s.address || '';

  const prevBank = document.getElementById('prev-company-bank');
  if (prevBank) prevBank.textContent = `${s.bankName || ''} • A/C: ${s.accountNumber || ''} • IFSC: ${s.ifscCode || ''}`;

  const prevState = document.getElementById('prev-company-state');
  if (prevState) prevState.textContent = s.stateCode || (s.state ? `29-${s.state}` : '29-Karnataka');

  const prevCity = document.getElementById('prev-company-city');
  if (prevCity) prevCity.textContent = s.city || 'Bangalore';

  if (isMobileReadOnly()) {
    if (firmForm) {
      firmForm.querySelectorAll('input, select, textarea').forEach(el => {
        el.disabled = true;
      });
    }
    document.querySelectorAll('#settings-brands-list .compact-alert-input').forEach(el => {
      el.disabled = true;
    });
  }
}

function updateInlineDeltaBadge(id, newPrice, origPrice) {
  const badge = document.getElementById(`delta-badge-${id}`);
  if (!badge) return;

  if (isNaN(newPrice) || newPrice <= 0) {
    badge.textContent = '--';
    badge.className = 'badge delta-badge neutral brand-calc-badge';
    return;
  }

  const diff = newPrice - origPrice;
  const pct = origPrice > 0 ? ((diff / origPrice) * 100).toFixed(2) : '0.00';

  if (diff > 0) {
    badge.textContent = `▲ +₹${diff.toFixed(1)} (+${pct}%)`;
    badge.className = 'badge delta-badge up brand-calc-badge';
  } else if (diff < 0) {
    badge.textContent = `▼ -₹${Math.abs(diff).toFixed(1)} (${pct}%)`;
    badge.className = 'badge delta-badge down brand-calc-badge';
  } else {
    badge.textContent = `● Steady (0.00%)`;
    badge.className = 'badge delta-badge neutral brand-calc-badge';
  }
}

async function saveInlinePrice(id, brand, grade, saveBtn) {
  const input = document.getElementById(`inline-price-${id}`);
  if (!input) return;

  const newPrice = parseFloat(input.value);
  if (isNaN(newPrice) || newPrice <= 0) {
    window.showToast('Please enter a valid positive depot price (> 0).', 'danger');
    input.focus();
    return;
  }

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<span>💾</span> Saving...';
  }

  try {
    await store.updateBrandPrice(brand, grade, newPrice);
    window.showToast(`✅ "${brand} ${grade}" depot rate updated to ₹${newPrice}/bag!`, 'success');
  } catch (err) {
    console.error('Update price error:', err);
    window.showToast(`Failed to update price: ${err.message}`, 'danger');
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<span>💾 Save</span>';
    }
  }
}

function setupBrandListeners() {
  const modal = document.getElementById('add-brand-modal');
  const openBtn = document.getElementById('btn-open-add-brand-modal');
  const closeBtn = document.getElementById('btn-close-brand-modal');
  const cancelBtn = document.getElementById('btn-cancel-add-brand');
  const form = document.getElementById('add-brand-form');

  const closeModal = () => {
    if (modal) modal.classList.remove('active');
  };

  if (openBtn && modal) {
    openBtn.addEventListener('click', () => {
      if (form) form.reset();
      modal.classList.add('active');
      document.getElementById('brand-input-name')?.focus();
    });
  }

  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('btn-submit-add-brand');
      const brand = (document.getElementById('brand-input-name')?.value || '').trim();
      const grade = (document.getElementById('brand-input-grade')?.value || '').trim();
      const price = parseFloat(document.getElementById('brand-input-price')?.value);
      const initialStock = parseInt(document.getElementById('brand-input-stock')?.value, 10) || 0;
      const parsedThreshold = parseInt(document.getElementById('brand-input-threshold')?.value, 10);
      const threshold = isNaN(parsedThreshold) ? 50 : Math.max(0, parsedThreshold);

      if (!brand || !grade || isNaN(price) || price <= 0) {
        window.showToast('Please provide valid brand name, grade, and depot price (> 0).', 'danger');
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '💾 Saving Brand...';
      }

      try {
        await store.addBrand({ brand, grade, price, initialStock, threshold });
        window.showToast(`✅ "${brand} ${grade}" added with ${threshold} bags alert limit!`, 'success');
        closeModal();
        form.reset();
      } catch (err) {
        console.error('Add brand error:', err);
        window.showToast(`Failed to add brand: ${err.message}`, 'danger');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<span>💾 Save Brand to Portfolio</span>';
        }
      }
    });
  }

  // 2. Delegated event listeners for Cement Brands & Portfolio price editing & reminders
  const brandsListContainer = document.getElementById('settings-brands-list');
  if (brandsListContainer) {
    // Auto-save on change / blur for compact alert threshold input
    brandsListContainer.addEventListener('change', async (e) => {
      if (e.target.classList.contains('compact-alert-input')) {
        const input = e.target;
        const brand = input.dataset.brand;
        const grade = input.dataset.grade;
        const val = Math.max(0, parseInt(input.value, 10) || 0);
        try {
          await store.updateBrandStockThreshold(brand, grade, val);
          window.showToast(`🔔 ${brand} ${grade} alert limit set to ${val} bags!`, 'success');
        } catch (err) {
          window.showToast(`Failed to update threshold: ${err.message}`, 'danger');
        }
      }
    });

    brandsListContainer.addEventListener('click', (e) => {
      if (isMobileReadOnly()) return;

      const deleteBtn = e.target.closest('.btn-delete-brand');
      if (deleteBtn) {
        const brand = deleteBtn.dataset.brand;
        const grade = deleteBtn.dataset.grade;
        if (brand && grade && typeof window.deleteCementBrand === 'function') {
          window.deleteCementBrand(brand, grade);
        }
        return;
      }

      // Open Inline Price Editor
      const editBtn = e.target.closest('.btn-edit-brand-price');
      const rateBox = e.target.closest('.settings-brand-rate');
      const target = editBtn || rateBox;

      if (target) {
        const id = target.dataset.id;
        if (!id) return;

        const item = document.getElementById(`brand-item-${id}`);
        const view = document.getElementById(`rate-view-${id}`);
        const editor = document.getElementById(`rate-editor-${id}`);
        const input = document.getElementById(`inline-price-${id}`);

        if (view && editor && item && input) {
          view.style.display = 'none';
          editor.style.display = 'flex';
          item.classList.add('is-editing');
          input.focus();
          input.select();
        }
        return;
      }

      // Cancel Inline Editor
      const cancelBtn = e.target.closest('.btn-cancel-inline-price');
      if (cancelBtn) {
        const id = cancelBtn.dataset.id;
        const item = document.getElementById(`brand-item-${id}`);
        const view = document.getElementById(`rate-view-${id}`);
        const editor = document.getElementById(`rate-editor-${id}`);
        const input = document.getElementById(`inline-price-${id}`);

        if (view && editor && item && input) {
          input.value = input.dataset.original;
          updateInlineDeltaBadge(id, parseFloat(input.dataset.original), parseFloat(input.dataset.original));
          editor.style.display = 'none';
          view.style.display = 'flex';
          item.classList.remove('is-editing');
        }
        return;
      }

      // Save Inline Editor
      const saveBtn = e.target.closest('.btn-save-inline-price');
      if (saveBtn) {
        const id = saveBtn.dataset.id;
        const brand = saveBtn.dataset.brand;
        const grade = saveBtn.dataset.grade;
        saveInlinePrice(id, brand, grade, saveBtn);
        return;
      }

      // Quick Bumper Clicks (-10, -5, +5, +10)
      const bumperBtn = e.target.closest('.btn-bumper');
      if (bumperBtn) {
        const id = bumperBtn.dataset.id;
        const delta = parseFloat(bumperBtn.dataset.delta) || 0;
        const input = document.getElementById(`inline-price-${id}`);
        if (input) {
          const current = parseFloat(input.value) || 0;
          input.value = Math.max(10, current + delta);
          input.dispatchEvent(new Event('input'));
        }
        return;
      }
    });

    // Real-time calculation on typing in inline editor
    brandsListContainer.addEventListener('input', (e) => {
      if (e.target.classList.contains('inline-price-input')) {
        const input = e.target;
        const id = input.dataset.id;
        const newPrice = parseFloat(input.value);
        const origPrice = parseFloat(input.dataset.original);
        updateInlineDeltaBadge(id, newPrice, origPrice);
      }
    });

    // Keyboard support: Enter to Save, Esc to Cancel
    brandsListContainer.addEventListener('keydown', (e) => {
      if (e.target.classList.contains('compact-alert-input') && e.key === 'Enter') {
        e.preventDefault();
        e.target.blur(); // Blur triggers change event which saves and toasts
        return;
      }

      if (e.target.classList.contains('inline-price-input')) {
        const input = e.target;
        const id = input.dataset.id;
        const brand = input.dataset.brand;
        const grade = input.dataset.grade;

        if (e.key === 'Enter') {
          e.preventDefault();
          const saveBtn = document.querySelector(`.btn-save-inline-price[data-id="${id}"]`);
          saveInlinePrice(id, brand, grade, saveBtn);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          const cancelBtn = document.querySelector(`.btn-cancel-inline-price[data-id="${id}"]`);
          cancelBtn?.click();
        }
      }
    });
  }

  // 3. Single Brand Price Modal setup
  const editPriceModal = document.getElementById('edit-brand-price-modal');
  const closeEditPriceBtn = document.getElementById('btn-close-edit-price-modal');
  const cancelEditPriceBtn = document.getElementById('btn-cancel-edit-price');
  const editPriceForm = document.getElementById('edit-brand-price-form');

  const closeEditModal = () => {
    if (editPriceModal) editPriceModal.classList.remove('active');
  };

  if (closeEditPriceBtn) closeEditPriceBtn.addEventListener('click', closeEditModal);
  if (cancelEditPriceBtn) cancelEditPriceBtn.addEventListener('click', closeEditModal);

  window.openEditBrandPriceModal = function(brand, grade) {
    const state = store.getState();
    const item = (state.spotPrices || []).find(sp => sp.brand === brand && sp.grade === grade);
    if (!item || !editPriceModal) return;

    document.getElementById('modal-edit-price-brand-val').value = brand;
    document.getElementById('modal-edit-price-grade-val').value = grade;
    document.getElementById('modal-edit-price-prev-val').value = item.price;

    const brandEl = document.getElementById('modal-edit-price-brand');
    if (brandEl) brandEl.textContent = brand;

    const gradeEl = document.getElementById('modal-edit-price-grade');
    if (gradeEl) {
      gradeEl.textContent = grade;
      gradeEl.className = `grade-tag ${getGradeClass(grade)}`;
    }

    const badgeEl = document.getElementById('modal-edit-price-badge');
    if (badgeEl) {
      badgeEl.textContent = brand.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'CEM';
    }

    const currentDisp = document.getElementById('modal-edit-price-current-display');
    if (currentDisp) currentDisp.textContent = Number(item.price).toFixed(2);

    const priceInput = document.getElementById('modal-edit-price-input');
    if (priceInput) {
      priceInput.value = item.price;
      priceInput.dispatchEvent(new Event('input'));
    }

    editPriceModal.classList.add('active');
    setTimeout(() => {
      priceInput?.focus();
      priceInput?.select();
    }, 100);
  };

  // Live calculation for single brand price modal
  const modalPriceInput = document.getElementById('modal-edit-price-input');
  const modalDeltaBadge = document.getElementById('modal-edit-price-delta-badge');
  if (modalPriceInput && modalDeltaBadge) {
    modalPriceInput.addEventListener('input', () => {
      const current = parseFloat(document.getElementById('modal-edit-price-prev-val')?.value) || 0;
      const newP = parseFloat(modalPriceInput.value);

      if (isNaN(newP) || newP <= 0 || current <= 0) {
        modalDeltaBadge.textContent = '● Steady (0.00%)';
        modalDeltaBadge.className = 'badge delta-badge neutral';
        return;
      }

      const diff = newP - current;
      const pct = ((diff / current) * 100).toFixed(2);

      if (diff > 0) {
        modalDeltaBadge.textContent = `▲ +₹${diff.toFixed(2)} (+${pct}%)`;
        modalDeltaBadge.className = 'badge delta-badge up';
      } else if (diff < 0) {
        modalDeltaBadge.textContent = `▼ -₹${Math.abs(diff).toFixed(2)} (${pct}%)`;
        modalDeltaBadge.className = 'badge delta-badge down';
      } else {
        modalDeltaBadge.textContent = '● No Change (0.00%)';
        modalDeltaBadge.className = 'badge delta-badge neutral';
      }
    });
  }

  // Bumper chips in single brand modal
  document.querySelectorAll('.btn-modal-price-bumper').forEach(btn => {
    btn.addEventListener('click', () => {
      const delta = parseFloat(btn.dataset.delta) || 0;
      if (modalPriceInput) {
        const val = parseFloat(modalPriceInput.value) || 0;
        modalPriceInput.value = Math.max(10, val + delta);
        modalPriceInput.dispatchEvent(new Event('input'));
      }
    });
  });

  // Submit single brand modal
  if (editPriceForm) {
    editPriceForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const brand = document.getElementById('modal-edit-price-brand-val')?.value;
      const grade = document.getElementById('modal-edit-price-grade-val')?.value;
      const price = parseFloat(modalPriceInput?.value);
      const submitBtn = document.getElementById('btn-submit-edit-price');

      if (!brand || !grade || isNaN(price) || price <= 0) {
        window.showToast('Please enter a valid positive price (> 0).', 'danger');
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '💾 Saving Price...';
      }

      try {
        await store.updateBrandPrice(brand, grade, price);
        window.showToast(`✅ "${brand} ${grade}" depot rate updated to ₹${price}/bag!`, 'success');
        closeEditModal();
      } catch (err) {
        console.error('Modal update price error:', err);
        window.showToast(`Failed to update price: ${err.message}`, 'danger');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<span>💾 Save & Update Price</span>';
        }
      }
    });
  }

  window.deleteCementBrand = async function(brand, grade) {
    const confirmDelete = confirm(`Are you sure you want to remove "${brand} ${grade}" from your active cement portfolio?\n\nPast dispatches and invoices will remain intact for audit compliance.`);
    if (!confirmDelete) return;

    try {
      await store.deleteBrand(brand, grade);
      window.showToast(`🗑️ "${brand} ${grade}" removed from active portfolio.`, 'info');
    } catch (err) {
      console.error('Delete brand error:', err);
      window.showToast(`Failed to delete brand: ${err.message}`, 'danger');
    }
  };
}

function setupSettingsListeners() {
  const form = document.getElementById('firm-settings-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const rawTagline = (document.getElementById('set-tagline')?.value || '').trim();
      const state = store.getState();
      const dynamicTagline = computeDistributorTagline(state.spotPrices || []);
      const tradeTagline = rawTagline || dynamicTagline;

      const newSettings = {
        companyName: (document.getElementById('set-company-name')?.value || '').trim() || 'Nandi Traders',
        tradeTagline: tradeTagline,
        gstin: (document.getElementById('set-gstin')?.value || '').trim().toUpperCase() || '29AAACV9821L1Z4',
        state: (document.getElementById('set-state')?.value || '').trim() || 'Karnataka',
        city: (document.getElementById('set-city')?.value || '').trim() || 'Bangalore',
        stateCode: (document.getElementById('set-state-code')?.value || '').trim() || '29-Karnataka',
        pan: (document.getElementById('set-pan')?.value || '').trim().toUpperCase() || 'AAACV9821L',
        email: (document.getElementById('set-email')?.value || '').trim() || 'billing@nanditraders.com',
        phone: (document.getElementById('set-phone')?.value || '').trim() || '+91 80 2839 4410',
        address: (document.getElementById('set-address')?.value || '').trim() || 'Plot 14-B, Logistic Freight Corridor, Industrial Suburb, Bangalore - 560058',
        bankName: (document.getElementById('set-bank-name')?.value || '').trim() || 'HDFC Bank',
        accountNumber: (document.getElementById('set-account-no')?.value || '').trim() || '50200084920199',
        ifscCode: (document.getElementById('set-ifsc')?.value || '').trim().toUpperCase() || 'HDFC0000240',
        branchName: (document.getElementById('set-branch')?.value || '').trim() || 'Indiranagar Branch, Bangalore',
        termsAndConditions: (document.getElementById('set-terms')?.value || '').trim() || ''
      };

      try {
        await store.updateSettings(newSettings);
        updateGlobalBranding(newSettings);
        window.showToast(`Trading firm name "${newSettings.companyName}" & GST details updated successfully!`, 'success');
      } catch (err) {
        console.error('Settings update error:', err);
        window.showToast(err.message || 'Failed to save firm settings.', 'danger');
      }
    });
  }

  // Live typing preview
  const liveInputs = ['set-company-name', 'set-tagline', 'set-gstin', 'set-state', 'set-city', 'set-state-code', 'set-address', 'set-bank-name', 'set-account-no', 'set-ifsc'];
  liveInputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        const companyName = document.getElementById('set-company-name')?.value || '';
        const rawTagline = document.getElementById('set-tagline')?.value || '';
        const gstin = document.getElementById('set-gstin')?.value || '';
        const stateVal = document.getElementById('set-state')?.value || 'Karnataka';
        const cityVal = document.getElementById('set-city')?.value || 'Bangalore';
        const stateCodeVal = document.getElementById('set-state-code')?.value || '29-Karnataka';
        const address = document.getElementById('set-address')?.value || '';
        const bank = document.getElementById('set-bank-name')?.value || '';
        const acct = document.getElementById('set-account-no')?.value || '';
        const ifsc = document.getElementById('set-ifsc')?.value || '';

        const state = store.getState();
        const dynamicTagline = computeDistributorTagline(state.spotPrices || []);
        const effectiveTagline = rawTagline.trim() ? rawTagline.trim() : dynamicTagline;

        // Live update branding in header while typing
        updateGlobalBranding({
          ...state.settings,
          companyName: companyName || 'Your Business Name',
          tradeTagline: effectiveTagline,
          gstin,
          state: stateVal,
          city: cityVal,
          stateCode: stateCodeVal,
          address,
          bankName: bank,
          accountNumber: acct,
          ifscCode: ifsc
        });

        const prevName = document.getElementById('prev-company-name');
        if (prevName) prevName.textContent = companyName || 'Your Business Name';

        const prevTagline = document.getElementById('prev-company-tagline');
        if (prevTagline) prevTagline.textContent = effectiveTagline;

        const prevGstin = document.getElementById('prev-company-gstin');
        if (prevGstin) prevGstin.textContent = gstin;

        const prevState = document.getElementById('prev-company-state');
        if (prevState) prevState.textContent = stateCodeVal;

        const prevCity = document.getElementById('prev-company-city');
        if (prevCity) prevCity.textContent = cityVal;

        const prevAddress = document.getElementById('prev-company-address');
        if (prevAddress) prevAddress.textContent = address;

        const prevBank = document.getElementById('prev-company-bank');
        if (prevBank) prevBank.textContent = `${bank} • A/C: ${acct} • IFSC: ${ifsc}`;
      });
    }
  });

  // Database Restore File Upload
  const restoreBtn = document.getElementById('btn-trigger-backup-restore');
  const fileInput = document.getElementById('backup-file-input');

  if (restoreBtn && fileInput) {
    restoreBtn.addEventListener('click', () => {
      fileInput.click();
    });

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const confirmRestore = confirm(
        `Are you sure you want to restore data from "${file.name}"?\n\nWARNING: This will replace the current business state in SQLite with the backup content.`
      );
      if (!confirmRestore) {
        fileInput.value = '';
        return;
      }

      const password = prompt('Please enter the security passcode to authorize database restoration:');
      if (!password) {
        window.showToast('Restoration cancelled: Passcode is required.', 'warning');
        fileInput.value = '';
        return;
      }

      try {
        const text = await file.text();
        const backupData = JSON.parse(text);

        const res = await fetch('/api/backup/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password, backup: backupData })
        });

        const result = await res.json();
        if (res.ok && result.success) {
          if (result.state) {
            store.data = result.state;
            store.saveState();
          }
          window.showToast('🎉 Database successfully restored from backup!', 'success');
        } else {
          window.showToast(`Restoration failed: ${result.error || 'Server rejected request'}`, 'danger');
        }
      } catch (err) {
        console.error('Failed to parse or restore backup:', err);
        window.showToast(`Invalid backup file: ${err.message}`, 'danger');
      } finally {
        fileInput.value = '';
      }
    });
  }
}

/**
 * Persists cloud drive configuration to server and desktop environment
 */
async function saveCloudConfig(folderPath, autoBackup, startupSync = true) {
  try {
    const currentSettings = store.getState().settings || {};
    const updated = {
      ...currentSettings,
      cloudBackupFolder: folderPath || '',
      cloudAutoBackupEnabled: autoBackup ? 'true' : 'false',
      cloudStartupSyncEnabled: startupSync ? 'true' : 'false'
    };
    await store.updateSettings(updated);

    if (window.desktopAPI?.saveCloudBackupConfig) {
      await window.desktopAPI.saveCloudBackupConfig({
        folderPath: folderPath || '',
        enabled: !!autoBackup,
        autoBackup: !!autoBackup,
        startupSync: !!startupSync,
        businessName: updated.companyName || 'Cement_Business'
      });
    }
  } catch (err) {
    console.warn('Failed to save cloud config:', err);
  }
}

/**
 * Updates Cloud Backup UI elements according to settings
 */
export function renderCloudBackupUI(settings = {}) {
  const s = settings || {};
  const license = (typeof store !== 'undefined' && store.getState) ? (store.getState().license || {}) : {};
  const hasCloud = license.hasCloudBackup !== false;

  const statusBadge = document.getElementById('cloud-backup-status-badge');
  const folderInput = document.getElementById('cloud-backup-folder-input');
  const autoCheckbox = document.getElementById('cloud-auto-backup-checkbox');
  const startupSyncCheckbox = document.getElementById('cloud-startup-sync-checkbox');
  const openBtn = document.getElementById('btn-open-cloud-folder');
  const lastTimeEl = document.getElementById('cloud-backup-last-time');
  const lastSyncEl = document.getElementById('cloud-sync-last-time');

  if (folderInput && document.activeElement !== folderInput) {
    folderInput.value = s.cloudBackupFolder || '';
  }

  if (autoCheckbox) {
    autoCheckbox.checked = s.cloudAutoBackupEnabled !== 'false';
  }

  if (startupSyncCheckbox) {
    startupSyncCheckbox.checked = s.cloudStartupSyncEnabled !== 'false';
  }

  if (statusBadge) {
    if (!hasCloud) {
      statusBadge.textContent = '🔒 Pro Feature (Normal Plan)';
      statusBadge.style.background = 'rgba(239, 68, 68, 0.15)';
      statusBadge.style.color = '#ef4444';
      statusBadge.title = 'Automated Online Cloud Backup is exclusive to the AI + Online Backup Plan. Upgrade license to unlock.';
    } else if (s.cloudBackupFolder) {
      statusBadge.textContent = '🟢 Active & Synced';
      statusBadge.style.background = 'rgba(16, 185, 129, 0.15)';
      statusBadge.style.color = 'var(--accent-emerald, #10b981)';
    } else {
      statusBadge.textContent = 'Not Configured';
      statusBadge.style.background = 'rgba(148, 163, 184, 0.15)';
      statusBadge.style.color = 'var(--text-muted)';
    }
  }

  if (openBtn) {
    openBtn.style.display = s.cloudBackupFolder ? 'inline-flex' : 'none';
  }

  if (lastTimeEl) {
    if (s.lastCloudBackupTime) {
      const d = new Date(s.lastCloudBackupTime);
      const timeStr = isNaN(d.getTime()) ? s.lastCloudBackupTime : d.toLocaleString();
      const fileStr = s.lastCloudBackupFile ? ` (${s.lastCloudBackupFile})` : '';
      lastTimeEl.textContent = `Last Cloud Backup: ${timeStr}${fileStr}`;
    } else {
      lastTimeEl.textContent = 'Last Cloud Backup: None';
    }
  }

  if (lastSyncEl) {
    if (s.lastCloudSyncTime) {
      const d = new Date(s.lastCloudSyncTime);
      const timeStr = isNaN(d.getTime()) ? s.lastCloudSyncTime : d.toLocaleString();
      const fileStr = s.lastCloudSyncFile ? ` (${s.lastCloudSyncFile})` : '';
      lastSyncEl.textContent = `Last Cloud Sync: ${timeStr}${fileStr}`;
    } else {
      lastSyncEl.textContent = 'Last Cloud Sync: None';
    }
  }
}

/**
 * Initializes listeners for Cloud Drive Auto-Backup (Option 1)
 */
export function setupCloudBackupListeners() {
  const folderInput = document.getElementById('cloud-backup-folder-input');
  const selectBtn = document.getElementById('btn-select-cloud-folder');
  const openBtn = document.getElementById('btn-open-cloud-folder');
  const backupNowBtn = document.getElementById('btn-cloud-backup-now');
  const autoCheckbox = document.getElementById('cloud-auto-backup-checkbox');
  const pillsRow = document.getElementById('cloud-detected-pills-row');
  const pillsContainer = document.getElementById('cloud-detected-pills');

  // Helper to ensure macOS Google Drive virtual root redirects into writable 'My Drive'
  function normalizeCloudPath(rawPath) {
    if (!rawPath) return '';
    let clean = rawPath.trim();
    if (clean.includes('GoogleDrive-') && !clean.endsWith('My Drive') && !clean.includes('My Drive/')) {
      clean = clean.replace(/\/+$/, '') + '/My Drive';
    }
    return clean;
  }

  // Detect Cloud Folders (Google Drive, OneDrive, Dropbox) on Desktop
  if (window.desktopAPI?.detectCloudFolders) {
    window.desktopAPI.detectCloudFolders().then((detected) => {
      if (Array.isArray(detected) && detected.length > 0 && pillsRow && pillsContainer) {
        pillsRow.style.display = 'flex';
        pillsContainer.innerHTML = detected.map((d) => {
          let icon = '📁';
          if (d.name.includes('Google')) icon = '☁️ Google Drive';
          else if (d.name.includes('OneDrive')) icon = '☁️ OneDrive';
          else if (d.name.includes('Dropbox')) icon = '📦 Dropbox';
          else icon = `☁️ ${escapeHTML(d.name)}`;

          return `<button type="button" class="cloud-pill-btn" data-path="${encodeURIComponent(d.path)}" style="padding: 3px 10px; font-size: 11px; border: 1px solid var(--border-medium); border-radius: 12px; background: var(--bg-surface); cursor: pointer; display: inline-flex; align-items: center; gap: 4px; color: var(--text-primary); transition: all 0.15s ease;">
            <span>${icon}</span>
          </button>`;
        }).join('');

        pillsContainer.querySelectorAll('.cloud-pill-btn').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const rawPath = decodeURIComponent(btn.getAttribute('data-path') || '');
            const targetPath = normalizeCloudPath(rawPath);
            if (targetPath && folderInput) {
              folderInput.value = targetPath;
              const isChecked = autoCheckbox ? autoCheckbox.checked : true;
              const isStartupSync = document.getElementById('cloud-startup-sync-checkbox')?.checked ?? true;
              await saveCloudConfig(targetPath, isChecked, isStartupSync);
              renderCloudBackupUI(store.getState().settings);
              window.showToast(`Selected cloud folder: ${targetPath}`, 'success');
            }
          });
        });
      }
    }).catch(err => console.warn('Could not detect cloud folders:', err));
  }

  // Browse Directory Button
  if (selectBtn) {
    selectBtn.addEventListener('click', async () => {
      if (window.desktopAPI?.selectBackupFolder) {
        try {
          const res = await window.desktopAPI.selectBackupFolder();
          if (res && !res.canceled && res.folderPath) {
            const targetPath = normalizeCloudPath(res.folderPath);
            if (folderInput) folderInput.value = targetPath;
            const isChecked = autoCheckbox ? autoCheckbox.checked : true;
            const isStartupSync = document.getElementById('cloud-startup-sync-checkbox')?.checked ?? true;
            await saveCloudConfig(targetPath, isChecked, isStartupSync);
            renderCloudBackupUI(store.getState().settings);
            window.showToast(`Cloud backup directory set to: ${targetPath}`, 'success');
          }
        } catch (err) {
          console.error('Error selecting backup folder:', err);
          window.showToast(`Error choosing folder: ${err.message}`, 'danger');
        }
      } else {
        const cur = folderInput?.value || '';
        const path = prompt('Enter your Cloud Sync Directory path (e.g. G:\\My Drive\\CementERP_Backups or C:\\Users\\Name\\OneDrive\\Backups):', cur);
        if (path !== null && path.trim()) {
          const targetPath = normalizeCloudPath(path.trim());
          if (folderInput) folderInput.value = targetPath;
          const isChecked = autoCheckbox ? autoCheckbox.checked : true;
          const isStartupSync = document.getElementById('cloud-startup-sync-checkbox')?.checked ?? true;
          await saveCloudConfig(targetPath, isChecked, isStartupSync);
          renderCloudBackupUI(store.getState().settings);
          window.showToast(`Cloud backup directory updated: ${targetPath}`, 'success');
        }
      }
    });
  }

  // Open Folder in Explorer / Finder
  if (openBtn) {
    openBtn.addEventListener('click', async () => {
      const folder = folderInput?.value?.trim();
      if (!folder) {
        window.showToast('Please select a folder first.', 'warning');
        return;
      }
      if (window.desktopAPI?.openFolder) {
        const res = await window.desktopAPI.openFolder(folder);
        if (!res.success) {
          window.showToast(`Could not open folder: ${res.error || 'Folder not found'}`, 'danger');
        }
      } else {
        window.showToast(`Configured cloud folder: ${folder}`, 'info');
      }
    });
  }

  // Auto-backup toggle checkbox
  if (autoCheckbox) {
    autoCheckbox.addEventListener('change', async () => {
      const folder = folderInput?.value?.trim() || '';
      const isStartupSync = document.getElementById('cloud-startup-sync-checkbox')?.checked ?? true;
      await saveCloudConfig(folder, autoCheckbox.checked, isStartupSync);
      window.showToast(autoCheckbox.checked ? 'Automatic cloud backup on exit is ENABLED.' : 'Automatic cloud backup on exit is DISABLED.', 'info');
    });
  }

  // Startup sync toggle checkbox
  const startupSyncCheckbox = document.getElementById('cloud-startup-sync-checkbox');
  if (startupSyncCheckbox) {
    startupSyncCheckbox.addEventListener('change', async () => {
      const folder = folderInput?.value?.trim() || '';
      const isAutoBackup = autoCheckbox ? autoCheckbox.checked : true;
      await saveCloudConfig(folder, isAutoBackup, startupSyncCheckbox.checked);
      window.showToast(startupSyncCheckbox.checked ? 'Automatic cloud catch-up sync on startup is ENABLED.' : 'Automatic cloud catch-up sync on startup is DISABLED.', 'info');
    });
  }

  // Folder input manual change
  if (folderInput) {
    folderInput.addEventListener('change', async () => {
      const folder = normalizeCloudPath(folderInput.value.trim());
      folderInput.value = folder;
      const isChecked = autoCheckbox ? autoCheckbox.checked : true;
      const isStartupSync = startupSyncCheckbox ? startupSyncCheckbox.checked : true;
      await saveCloudConfig(folder, isChecked, isStartupSync);
      renderCloudBackupUI(store.getState().settings);
    });
  }

  // On-Demand Sync Now Button
  const syncNowBtn = document.getElementById('btn-cloud-sync-now');
  if (syncNowBtn) {
    syncNowBtn.addEventListener('click', async () => {
      const license = (typeof store !== 'undefined' && store.getState) ? (store.getState().license || {}) : {};
      if (license.hasCloudBackup === false) {
        window.showToast('🔒 Online Drive Sync is exclusive to the AI + Online Backup Plan.', 'warning');
        return;
      }

      let folder = normalizeCloudPath(folderInput?.value?.trim() || '');
      syncNowBtn.disabled = true;
      syncNowBtn.innerHTML = '<span>⏳</span> <span>Syncing...</span>';

      try {
        let res;
        if (window.desktopAPI?.smartSyncCloud) {
          res = await window.desktopAPI.smartSyncCloud({ folderPath: folder });
        } else {
          const apiRes = await fetch('/api/backup/smart-sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ folderPath: folder })
          });
          res = await apiRes.json();
        }

        if (res && res.success) {
          if (res.synced && res.totalSynced > 0) {
            window.showToast(`🎉 Synced ${res.totalSynced} new records from Drive (${res.sourceFile})!`, 'success');
            // Refresh state
            const freshRes = await fetch('/api/state');
            if (freshRes.ok) {
              const freshState = await freshRes.json();
              store.data = freshState;
              store.saveState(false);
              store.notify();
              renderCloudBackupUI(freshState.settings);
            }
          } else {
            window.showToast('✅ Database is already up to date with cloud drive.', 'info');
          }
        } else {
          window.showToast(`Sync notice: ${res?.message || res?.error || 'Could not sync'}`, 'warning');
        }
      } catch (err) {
        console.error('Sync error:', err);
        window.showToast(`Drive sync error: ${err.message}`, 'danger');
      } finally {
        syncNowBtn.disabled = false;
        syncNowBtn.innerHTML = '<span>🔄</span> <span>Sync from Drive Now</span>';
      }
    });
  }

  // Manual Backup Now Button
  if (backupNowBtn) {
    backupNowBtn.addEventListener('click', async () => {
      const license = (typeof store !== 'undefined' && store.getState) ? (store.getState().license || {}) : {};
      if (license.hasCloudBackup === false) {
        window.showToast('🔒 Automated Online Cloud Backup is exclusive to the AI + Online Backup Plan. Upgrade your license or use the Free Manual Backup (.db file) below!', 'warning');
        return;
      }

      let folder = normalizeCloudPath(folderInput?.value?.trim() || '');
      if (folderInput && folder !== folderInput.value) {
        folderInput.value = folder;
      }
      if (!folder) {
        window.showToast('Please choose or enter your Google Drive or OneDrive folder first.', 'warning');
        folderInput?.focus();
        return;
      }

      backupNowBtn.disabled = true;
      backupNowBtn.innerHTML = '<span>⏳</span> <span>Backing up...</span>';

      try {
        const s = store.getState().settings || {};
        const businessName = s.companyName || 'Cement_Business';

        let res;
        if (window.desktopAPI?.backupToFolder) {
          res = await window.desktopAPI.backupToFolder({ folderPath: folder, businessName });
        } else {
          const apiRes = await fetch('/api/backup/cloud-now', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ folderPath: folder, businessName })
          });
          res = await apiRes.json();
        }

        if (res && res.success) {
          window.showToast(`☁️ Backup saved to cloud! (${res.filename}, ${res.sizeKB || 0} KB)`, 'success');
          const cloudUpdate = {
            cloudBackupFolder: folder,
            lastCloudBackupTime: new Date().toISOString(),
            lastCloudBackupFile: res.filename
          };
          await store.updateSettings(cloudUpdate);
          renderCloudBackupUI(store.getState().settings || { ...s, ...cloudUpdate });
        } else {
          window.showToast(`Cloud backup failed: ${res?.error || 'Unknown error'}`, 'danger');
        }
      } catch (err) {
        console.error('Backup error:', err);
        window.showToast(`Cloud backup error: ${err.message}`, 'danger');
      } finally {
        backupNowBtn.disabled = false;
        backupNowBtn.innerHTML = '<span>☁️</span> <span>Backup to Cloud Now</span>';
      }
    });
  }
}

/**
 * System Transfer & Cloud Recovery Controller
 */
export function setupCloudRecoveryListeners() {
  const modal = document.getElementById('modal-cloud-recovery');
  const openBtnSettings = document.getElementById('btn-trigger-recovery-wizard');
  const openBtnSidebar = document.getElementById('btn-sidebar-cloud-recovery');
  const closeBtn = document.getElementById('btn-close-recovery-modal');
  const cancelBtn = document.getElementById('btn-cancel-recovery');
  const rescanBtn = document.getElementById('btn-rescan-cloud-backups');
  const browseFileBtn = document.getElementById('btn-browse-recovery-file');
  const fileInput = document.getElementById('recovery-file-input');
  const executeBtn = document.getElementById('btn-execute-recovery');
  const passcodeEl = document.getElementById('recovery-passcode-input');

  const countBadge = document.getElementById('recovery-cloud-count-badge');
  const listContainer = document.getElementById('recovery-discovered-list');

  const previewCard = document.getElementById('recovery-preview-card');
  const previewFirmName = document.getElementById('recovery-preview-firm-name');
  const previewSize = document.getElementById('recovery-preview-size');
  const previewDealers = document.getElementById('recovery-preview-dealers');
  const previewOrders = document.getElementById('recovery-preview-orders');
  const previewGodowns = document.getElementById('recovery-preview-godowns');
  const previewDate = document.getElementById('recovery-preview-date');
  const previewPath = document.getElementById('recovery-preview-path');

  let selectedBackup = null;

  const closeModal = () => {
    if (modal) modal.classList.remove('active');
  };

  const openModal = () => {
    if (modal) {
      modal.classList.add('active');
      if (passcodeEl) passcodeEl.value = '';
      scanCloudBackups();
    }
  };

  if (openBtnSettings) openBtnSettings.addEventListener('click', openModal);
  if (openBtnSidebar) openBtnSidebar.addEventListener('click', openModal);
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
  }

  function displayPreview(meta) {
    if (!meta) {
      if (previewCard) previewCard.style.display = 'none';
      if (executeBtn) executeBtn.disabled = true;
      return;
    }
    if (previewCard) previewCard.style.display = 'block';
    if (previewFirmName) previewFirmName.textContent = meta.companyName || 'Cement Trading Business';
    if (previewSize) previewSize.textContent = `${meta.sizeKB || 0} KB`;
    if (previewDealers) previewDealers.textContent = meta.dealersCount != null ? String(meta.dealersCount) : '0';
    if (previewOrders) previewOrders.textContent = meta.ordersCount != null ? String(meta.ordersCount) : '0';
    if (previewGodowns) previewGodowns.textContent = meta.godownsCount != null ? String(meta.godownsCount) : '0';
    if (previewDate) {
      const d = new Date(meta.modifiedTime);
      previewDate.textContent = isNaN(d.getTime()) ? (meta.modifiedTime || '-') : d.toLocaleString();
    }
    if (previewPath) previewPath.textContent = `Source: ${meta.filePath || meta.filename || 'Uploaded File'}`;
    if (executeBtn) executeBtn.disabled = false;
  }

  async function scanCloudBackups() {
    if (countBadge) {
      countBadge.textContent = 'Scanning...';
      countBadge.style.background = 'rgba(14, 165, 233, 0.15)';
      countBadge.style.color = '#0284c7';
    }
    if (listContainer) {
      listContainer.innerHTML = `
        <div style="text-align: center; padding: 20px; color: var(--text-muted); font-size: 12px;">
          <span>⏳ Scanning Google Drive, OneDrive, and Dropbox for backups...</span>
        </div>
      `;
    }

    try {
      let backups = [];
      if (window.desktopAPI?.scanCloudBackups) {
        const res = await window.desktopAPI.scanCloudBackups();
        if (res && res.success && Array.isArray(res.backups)) {
          backups = res.backups;
        }
      } else {
        const res = await fetch('/api/backup/scan-cloud-backups', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        const data = await res.json();
        if (data && data.success && Array.isArray(data.backups)) {
          backups = data.backups;
        }
      }

      if (countBadge) {
        countBadge.textContent = `${backups.length} Found`;
        countBadge.style.background = backups.length > 0 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(148, 163, 184, 0.15)';
        countBadge.style.color = backups.length > 0 ? 'var(--accent-emerald, #10b981)' : 'var(--text-muted)';
      }

      if (!listContainer) return;

      if (backups.length === 0) {
        listContainer.innerHTML = `
          <div style="text-align: center; padding: 18px; color: var(--text-muted); font-size: 12px; border: 1px dashed var(--border-subtle); border-radius: var(--radius-xs);">
            No backups detected yet in standard cloud sync folders.<br>
            <span style="font-size: 11px; opacity: 0.85;">Click <strong>"📁 Browse File"</strong> below to select a .db or .json backup directly.</span>
          </div>
        `;
        selectedBackup = null;
        displayPreview(null);
        return;
      }

      listContainer.innerHTML = backups.map((b, idx) => {
        const d = new Date(b.modifiedTime);
        const timeStr = isNaN(d.getTime()) ? b.modifiedTime : d.toLocaleString();
        const icon = b.type === 'sqlite' ? '🗄️' : '📄';
        const isAuto = b.filename.includes('AutoBackup') ? '🤖 Exit Auto-Backup' : '☁️ Cloud Backup';

        return `
          <div class="recovery-backup-item ${idx === 0 ? 'selected' : ''}" data-idx="${idx}">
            <div style="flex: 1; min-width: 0;">
              <div class="recovery-backup-title">
                <span>${icon}</span>
                <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHTML(b.companyName || 'Cement Business')}</span>
                <span class="badge" style="font-size: 9.5px; padding: 1px 6px; background: rgba(59, 130, 246, 0.12); color: var(--primary);">${isAuto}</span>
              </div>
              <div class="recovery-backup-meta">
                <span>📅 ${escapeHTML(timeStr)}</span>
                <span>👥 ${b.dealersCount || 0} Dealers</span>
                <span>📦 ${b.ordersCount || 0} Orders</span>
                <span>💾 ${b.sizeKB || 0} KB</span>
              </div>
            </div>
            <button type="button" class="btn btn-xs btn-outline-primary" style="font-size: 11px; padding: 4px 10px; white-space: nowrap;">
              Select
            </button>
          </div>
        `;
      }).join('');

      // Auto-select the first one
      selectedBackup = { filePath: backups[0].filePath, metadata: backups[0] };
      displayPreview(backups[0]);

      // Click listener for items
      listContainer.querySelectorAll('.recovery-backup-item').forEach(item => {
        item.addEventListener('click', () => {
          listContainer.querySelectorAll('.recovery-backup-item').forEach(el => el.classList.remove('selected'));
          item.classList.add('selected');
          const idx = parseInt(item.getAttribute('data-idx'), 10);
          const b = backups[idx];
          selectedBackup = { filePath: b.filePath, metadata: b };
          displayPreview(b);
        });
      });

    } catch (err) {
      console.error('Scan backups error:', err);
      if (listContainer) {
        listContainer.innerHTML = `
          <div style="text-align: center; padding: 16px; color: #ef4444; font-size: 12px;">
            Failed to scan cloud folders: ${escapeHTML(err.message)}
          </div>
        `;
      }
    }
  }

  if (rescanBtn) {
    rescanBtn.addEventListener('click', scanCloudBackups);
  }

  // Browse file button
  if (browseFileBtn) {
    browseFileBtn.addEventListener('click', async () => {
      if (window.desktopAPI?.selectBackupFile) {
        try {
          const res = await window.desktopAPI.selectBackupFile();
          if (res && !res.canceled && res.filePath) {
            const insp = await window.desktopAPI.inspectBackupFile(res.filePath);
            if (insp && insp.success && insp.metadata) {
              selectedBackup = { filePath: res.filePath, metadata: insp.metadata };
              displayPreview(insp.metadata);
              window.showToast(`Selected backup: ${insp.metadata.filename}`, 'info');
            } else {
              window.showToast(`Could not read backup file: ${insp?.error || 'Invalid file'}`, 'danger');
            }
          }
        } catch (err) {
          console.error('File select error:', err);
          window.showToast(`Error opening file: ${err.message}`, 'danger');
        }
      } else if (fileInput) {
        fileInput.click();
      }
    });
  }

  // Fallback web file input change handler
  if (fileInput) {
    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      try {
        const isJson = file.name.endsWith('.json');
        if (isJson) {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const meta = {
            filename: file.name,
            sizeKB: Math.round(file.size / 1024),
            modifiedTime: new Date(file.lastModified).toISOString(),
            companyName: parsed.settings?.companyName || 'Cement Business',
            dealersCount: parsed.dealers?.length || 0,
            ordersCount: parsed.orders?.length || 0,
            godownsCount: parsed.godowns?.length || 0
          };
          selectedBackup = { backupData: parsed, metadata: meta };
          displayPreview(meta);
        } else {
          window.showToast('In browser mode, please choose a .json backup or use the Desktop App to restore raw .db SQLite backups directly from Google Drive.', 'warning');
        }
      } catch (err) {
        window.showToast(`Invalid file: ${err.message}`, 'danger');
      } finally {
        fileInput.value = '';
      }
    });
  }

  // Execute recovery button
  if (executeBtn) {
    executeBtn.addEventListener('click', async () => {
      if (!selectedBackup) {
        window.showToast('Please select a backup file first.', 'warning');
        return;
      }

      const password = (passcodeEl?.value || '').trim();
      if (!password) {
        window.showToast('Please enter the Admin Security Passcode to authorize system recovery.', 'warning');
        if (passcodeEl) passcodeEl.focus();
        return;
      }

      const firmName = selectedBackup.metadata?.companyName || 'this business';
      const confirmRestore = confirm(
        `Are you sure you want to recover records for "${firmName}"?\n\n` +
        `This will restore all customer ledger accounts, cement stocks, and booked orders onto this computer.\n` +
        `A safety safeguard backup of your current database will be automatically created first.`
      );
      if (!confirmRestore) return;

      executeBtn.disabled = true;
      executeBtn.innerHTML = '<span>⏳</span> <span>Restoring Records...</span>';

      try {
        let result;
        if (window.desktopAPI?.recoverFromFile && selectedBackup.filePath) {
          result = await window.desktopAPI.recoverFromFile({
            filePath: selectedBackup.filePath,
            password
          });
        } else {
          const res = await fetch('/api/backup/recover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              filePath: selectedBackup.filePath,
              backupData: selectedBackup.backupData,
              password
            })
          });
          result = await res.json();
        }

        if (result && result.success) {
          if (result.state) {
            store.data = result.state;
            store.saveState();
            updateGlobalBranding(result.state.settings);
          }
          closeModal();
          window.showToast(
            `🎉 System Recovery Successful! Welcome back, ${result.summary?.companyName || 'Trader'}! All records restored.`,
            'success'
          );
        } else {
          window.showToast(`Recovery failed: ${result?.error || 'Server rejected request'}`, 'danger');
        }
      } catch (err) {
        console.error('Execute recovery error:', err);
        window.showToast(`Recovery error: ${err.message}`, 'danger');
      } finally {
        executeBtn.disabled = false;
        executeBtn.innerHTML = '<span>🚀 Restore Business Data</span>';
      }
    });
  }
}

/**
 * AI Assistant & Gemini Key Management in Settings View
 */
function setupAiSettingsListeners() {
  const keyInput = document.getElementById('settings-gemini-key-input');
  const saveBtn = document.getElementById('btn-settings-save-gemini-key');
  const testBtn = document.getElementById('btn-settings-test-gemini-key');
  const removeBtn = document.getElementById('btn-settings-remove-gemini-key');
  const toggleVisibilityBtn = document.getElementById('btn-toggle-settings-key-visibility');
  const providerSelect = document.getElementById('settings-ai-provider-select');
  const detectedInfo = document.getElementById('settings-detected-provider-info');
  const detectedName = document.getElementById('settings-detected-provider-name');
  const detectedIcon = document.getElementById('settings-detected-provider-icon');

  if (toggleVisibilityBtn && keyInput) {
    toggleVisibilityBtn.addEventListener('click', () => {
      const isPass = keyInput.type === 'password';
      keyInput.type = isPass ? 'text' : 'password';
      toggleVisibilityBtn.textContent = isPass ? '🙈' : '👁️';
    });
  }

  // Update placeholder and hints on provider dropdown change
  const updateSettingsPlaceholder = () => {
    if (!keyInput || !providerSelect) return;
    const p = providerSelect.value;
    if (p === 'anthropic') keyInput.placeholder = 'sk-ant-api03-... (Anthropic Claude)';
    else if (p === 'gemini') keyInput.placeholder = 'AIzaSy... (Google Gemini)';
    else if (p === 'xai') keyInput.placeholder = 'xai-... (xAI Grok)';
    else if (p === 'openai') keyInput.placeholder = 'sk-proj-... (OpenAI / ChatGPT)';
    else keyInput.placeholder = 'Paste any API key (sk-ant-..., AIzaSy..., xai-..., sk-...)';
  };

  if (providerSelect) {
    providerSelect.addEventListener('change', () => {
      updateSettingsPlaceholder();
      if (detectedInfo && providerSelect.value !== 'auto') {
        detectedInfo.style.display = 'none';
      }
    });
  }

  // Auto-detect provider prefix when typing or pasting in keyInput
  if (keyInput) {
    keyInput.addEventListener('input', () => {
      const val = keyInput.value.trim();
      let detected = null;
      let name = '';
      let icon = '🤖';

      if (val.startsWith('sk-ant-')) {
        detected = 'anthropic';
        name = 'Anthropic Claude';
        icon = '🟣';
      } else if (val.startsWith('xai-')) {
        detected = 'xai';
        name = 'xAI Grok';
        icon = '⚫';
      } else if (val.startsWith('AIzaSy')) {
        detected = 'gemini';
        name = 'Google Gemini';
        icon = '🔷';
      } else if (val.startsWith('sk-')) {
        detected = 'openai';
        name = 'OpenAI (ChatGPT)';
        icon = '🟢';
      }

      if (detected) {
        if (providerSelect && providerSelect.value === 'auto') {
          providerSelect.value = detected;
        }
        if (detectedInfo && detectedName && detectedIcon) {
          detectedIcon.textContent = icon;
          detectedName.textContent = name;
          detectedInfo.style.display = 'inline-flex';
        }
      } else if (detectedInfo && val.length < 5) {
        detectedInfo.style.display = 'none';
      }
    });
  }

  const handleSave = async () => {
    if (!keyInput) return;
    const key = keyInput.value.trim();
    const provider = providerSelect ? providerSelect.value : 'auto';

    if (!key) {
      window.showToast('Please enter an AI API key (Anthropic, Gemini, Grok, or OpenAI)', 'warning');
      return;
    }

    try {
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<span>Saving...</span>';
      }

      const res = await fetch('/api/ai/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: key, provider })
      });
      const data = await res.json();

      if (res.ok && data.success) {
        const provName = data.provider || 'AI';
        window.showToast(`✅ ${provName} API key saved and verified successfully!`, 'success');
        keyInput.value = '';
        if (detectedInfo) detectedInfo.style.display = 'none';
        if (typeof checkAssistantStatus === 'function') {
          await checkAssistantStatus();
        }
      } else {
        window.showToast(data.error || data.message || 'Failed to save API key', 'danger');
      }
    } catch (err) {
      window.showToast(`Error saving API key: ${err.message}`, 'danger');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<span>💾</span> <span>Save API Key</span>';
      }
    }
  };

  if (saveBtn) {
    saveBtn.addEventListener('click', handleSave);
  }

  if (keyInput) {
    keyInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSave();
      }
    });
  }

  if (testBtn) {
    testBtn.addEventListener('click', async () => {
      const enteredKey = keyInput ? keyInput.value.trim() : '';
      const provider = providerSelect ? providerSelect.value : 'auto';
      try {
        testBtn.disabled = true;
        testBtn.innerHTML = '<span>Testing...</span>';

        const res = await fetch('/api/ai/key/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: enteredKey || undefined, provider })
        });
        const data = await res.json();

        if (res.ok && data.success) {
          window.showToast(`✅ ${data.message || 'API key is verified and operational!'}`, 'success');
        } else {
          window.showToast(`❌ Verification failed: ${data.error || 'Invalid API key or network error'}`, 'danger');
        }
      } catch (err) {
        window.showToast(`Error testing key: ${err.message}`, 'danger');
      } finally {
        testBtn.disabled = false;
        testBtn.innerHTML = '<span>🧪</span> <span>Test Key</span>';
      }
    });
  }

  if (removeBtn) {
    removeBtn.addEventListener('click', async () => {
      if (!confirm('Remove AI API key and switch back to 100% offline local SQLite mode?')) {
        return;
      }

      try {
        removeBtn.disabled = true;
        removeBtn.innerHTML = '<span>Removing...</span>';

        const res = await fetch('/api/ai/key', { method: 'DELETE' });
        const data = await res.json();

        if (res.ok && data.success) {
          window.showToast('AI API key removed. Switched to offline local engine.', 'info');
          if (keyInput) keyInput.value = '';
          if (detectedInfo) detectedInfo.style.display = 'none';
          if (typeof checkAssistantStatus === 'function') {
            await checkAssistantStatus();
          }
        } else {
          window.showToast(data.error || 'Failed to remove API key', 'danger');
        }
      } catch (err) {
        window.showToast(`Error removing API key: ${err.message}`, 'danger');
      } finally {
        removeBtn.disabled = false;
        removeBtn.innerHTML = '<span>🗑️</span> <span>Remove Key</span>';
      }
    });
  }
}


