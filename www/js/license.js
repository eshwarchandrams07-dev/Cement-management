/**
 * Nandi Traders - Commercial Licensing & Subscription Frontend Module
 * Manages license status, read-only alert banners, HWID display, and activation dialogs.
 */

import { generateQRCodeSVG } from './libs/qr.js';
import { isMobileReadOnly, escapeHTML, store } from './state.js';

async function copyTextToClipboard(text, successMsg) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      window.showToast?.(successMsg, 'success');
      return;
    }
  } catch (_) {}

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    if (ok) {
      window.showToast?.(successMsg, 'success');
      return;
    }
  } catch (_) {}
  window.showToast?.('Could not copy automatically. Please copy manually.', 'warning');
}

export const UPI_CONFIG = {
  vpa: 'eshwarchandrams07@okicici',
  name: 'Eshwar Chandram',
  note: 'Software License Activation',
  currency: 'INR'
};

export function getUpiPaymentUri() {
  const params = new URLSearchParams({
    pa: UPI_CONFIG.vpa,
    pn: UPI_CONFIG.name,
    cu: UPI_CONFIG.currency,
    tn: UPI_CONFIG.note
  });
  return `upi://pay?${params.toString()}`;
}

let currentLicenseStatus = null;

export async function initLicenseUI() {
  if (isMobileReadOnly()) {
    const banner = document.getElementById('license-alert-banner');
    if (banner) {
      banner.style.display = 'none';
      banner.innerHTML = '';
    }
    return;
  }
  await refreshLicenseStatus();
  setupLicenseModalListeners();
  store.subscribe(() => {
    if (currentLicenseStatus) {
      applyReadOnlyUIState(currentLicenseStatus);
    }
  });
}

/**
 * Fetch latest license status from backend and update UI elements
 */
export async function refreshLicenseStatus() {
  try {
    const res = await fetch('/api/license/status');
    if (!res.ok) throw new Error('Failed to fetch license status');
    currentLicenseStatus = await res.json();
    renderLicenseBanner(currentLicenseStatus);
    renderLicenseSettingsCard(currentLicenseStatus);
    applyReadOnlyUIState(currentLicenseStatus);
    return currentLicenseStatus;
  } catch (err) {
    console.warn('[LicenseUI] Status check warning:', err.message);
  }
}

/**
 * Render the global top notification banner
 */
function renderLicenseBanner(status) {
  const banner = document.getElementById('license-alert-banner');
  if (!banner) return;

  if (status.state === 'GRACE_PERIOD') {
    banner.className = 'license-alert-banner warning';
    banner.style.display = 'flex';
    banner.innerHTML = `
      <div class="license-banner-content">
        <span class="license-banner-icon">⚠️</span>
        <div class="license-banner-text">
          <strong>Subscription Expired — Grace Period Active</strong>
          <span>You have <strong>${status.graceDaysRemaining || 1} day(s)</strong> left to renew. Your data is safe. Renew now to avoid read-only mode.</span>
        </div>
      </div>
      <button class="btn btn-sm btn-warning btn-open-license-modal">
        🔑 Activate / Renew Key
      </button>
    `;
  } else if (status.state === 'EXPIRED_READONLY') {
    const isInitialUnlicensed = Boolean(status.isTrial && (!status.licenseKey || (status.plan && status.plan.includes('0-Day'))));
    banner.className = 'license-alert-banner danger';
    banner.style.display = 'flex';
    banner.innerHTML = `
      <div class="license-banner-content">
        <span class="license-banner-icon">🔒</span>
        <div class="license-banner-text">
          <strong>${isInitialUnlicensed ? 'License Activation Required (0-Day Initial Trial)' : 'Subscription Expired — Read-Only Mode Active'}</strong>
          <span>${isInitialUnlicensed ? 'Please enter a TRIAL or commercial license key to unlock order creation, stock inwards, and billing.' : 'All historical orders, invoices, and ledger records are safe and fully exportable. New orders and stock entries are paused until renewal.'}</span>
        </div>
      </div>
      <button class="btn btn-sm btn-primary btn-open-license-modal">
        🔑 ${isInitialUnlicensed ? 'Activate License Key' : 'Enter Renewal Key'}
      </button>
    `;
  } else if (status.state === 'DEVICE_MISMATCH') {
    banner.className = 'license-alert-banner danger';
    banner.style.display = 'flex';
    banner.innerHTML = `
      <div class="license-banner-content">
        <span class="license-banner-icon">💻</span>
        <div class="license-banner-text">
          <strong>Device Mismatch Detected</strong>
          <span>This license key is registered to another computer. Deactivate the old computer or enter a valid key for this device.</span>
        </div>
      </div>
      <button class="btn btn-sm btn-primary btn-open-license-modal">
        🔑 Register This PC
      </button>
    `;
  } else if (status.state === 'TAMPERED') {
    banner.className = 'license-alert-banner danger';
    banner.style.display = 'flex';
    banner.innerHTML = `
      <div class="license-banner-content">
        <span class="license-banner-icon">⏱️</span>
        <div class="license-banner-text">
          <strong>System Clock Discrepancy Detected</strong>
          <span>Your computer clock has been set backward. Please correct your system time to resume billing.</span>
        </div>
      </div>
    `;
  } else if (status.state === 'TRIAL' && typeof status.daysRemaining === 'number' && status.daysRemaining <= 3) {
    banner.className = 'license-alert-banner info';
    banner.style.display = 'flex';
    banner.innerHTML = `
      <div class="license-banner-content">
        <span class="license-banner-icon">⏳</span>
        <div class="license-banner-text">
          <strong>TRIAL Ending Soon</strong>
          <span>You have <strong>${status.daysRemaining} day(s)</strong> remaining on your TRIAL license. Activate full license to prevent interruption.</span>
        </div>
      </div>
      <button class="btn btn-sm btn-primary btn-open-license-modal">
        🔑 Activate Full License
      </button>
    `;
  } else {
    // ACTIVE or healthy TRIAL -> Hide banner
    banner.style.display = 'none';
    banner.innerHTML = '';
  }

  // Bind activation modal triggers on the banner
  banner.querySelectorAll('.btn-open-license-modal').forEach(btn => {
    btn.addEventListener('click', () => openLicenseModal());
  });
}

/**
 * Render the License Card inside the Settings view
 */
function renderLicenseSettingsCard(status) {
  const container = document.getElementById('settings-license-container');
  if (!container) return;

  let badgeHtml = '<span class="badge badge-confirmed">✅ Active Subscription</span>';
  if (status.state === 'TRIAL') {
    badgeHtml = `<span class="badge badge-pending">⏳ TRIAL Active (${status.daysRemaining} days left)</span>`;
  } else if (status.state === 'GRACE_PERIOD') {
    badgeHtml = `<span class="badge badge-warning">⚠️ Grace Period (${status.graceDaysRemaining} days left)</span>`;
  } else if (status.state === 'EXPIRED_READONLY') {
    const isInitialUnlicensed = Boolean(status.isTrial && (!status.licenseKey || (status.plan && status.plan.includes('0-Day'))));
    badgeHtml = isInitialUnlicensed
      ? '<span class="badge badge-danger">🔒 0-Day Trial (Activation Required)</span>'
      : '<span class="badge badge-danger">🔒 Expired (Read-Only)</span>';
  } else if (status.state === 'DEVICE_MISMATCH') {
    badgeHtml = '<span class="badge badge-danger">💻 Device Mismatch</span>';
  } else if (status.state === 'TAMPERED') {
    badgeHtml = '<span class="badge badge-danger">⏱️ Clock Error</span>';
  }

  const expDateStr = status.expiresAt ? new Date(status.expiresAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'N/A';
  const shortHWID = status.hwid ? (status.hwid.slice(0, 12) + '...' + status.hwid.slice(-8)) : 'Detecting...';

  container.innerHTML = `
    <div class="glass-card" style="margin-bottom: 20px;">
      <div class="card-header-bar">
        <h2 class="card-title">🛡️ Software License & Subscription</h2>
        ${badgeHtml}
      </div>

      <div style="display: flex; gap: 14px; align-items: center; margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid var(--border-subtle);">
        <img src="assets/cemstex_cover.png" alt="CEMSTEX" style="width: 52px; height: 52px; border-radius: 8px; box-shadow: 0 4px 12px rgba(200, 35, 25, 0.35); object-fit: cover; flex-shrink: 0;" />
        <div>
          <div style="font-size: 15px; font-weight: 800; color: var(--text-primary); display: flex; align-items: center; gap: 6px;">
            CEMSTEX <span class="badge" style="background: #C82319; color: #fff; font-size: 9.5px; padding: 1px 6px;">DESKTOP EDITION</span>
          </div>
          <div style="font-size: 11px; color: var(--text-muted); font-weight: 600; letter-spacing: 0.04em;">YOUR TRADE, SIMPLIFIED • PRODUCTION v2.0.0</div>
        </div>
      </div>

      <div class="license-details-grid">
        <div class="license-detail-item">
          <span class="license-detail-label">Subscription Plan</span>
          <strong class="license-detail-value">${(status.isTrial || status.state === 'TRIAL' || (status.plan && status.plan.toLowerCase().includes('trial'))) ? 'TRIAL' : escapeHTML(status.plan || 'Standard Business')}</strong>
        </div>

        <div class="license-detail-item">
          <span class="license-detail-label">Licensee / Shop</span>
          <strong class="license-detail-value">${escapeHTML(status.customerName || 'Registered Business')}</strong>
        </div>

        <div class="license-detail-item">
          <span class="license-detail-label">Valid Until</span>
          <strong class="license-detail-value">${escapeHTML(expDateStr)}</strong>
        </div>

        <div class="license-detail-item">
          <span class="license-detail-label">Machine Hardware ID (HWID)</span>
          <div style="display: flex; align-items: center; gap: 8px;">
            <code style="font-size: 11px; background: var(--bg-surface-elevated); padding: 2px 6px; border-radius: 4px; font-family: monospace;">${escapeHTML(shortHWID)}</code>
            <button type="button" class="btn btn-xs btn-secondary" id="btn-copy-hwid" title="Copy full Hardware ID to clipboard">📋 Copy</button>
          </div>
        </div>
      </div>

      <div class="license-card-footer" style="margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border-subtle); display: flex; gap: 10px; flex-wrap: wrap; justify-content: space-between; align-items: center;">
        <div style="font-size: 11.5px; color: var(--text-muted); max-width: 480px;">
          ${status.canWrite ? '✅ Full billing, stock entry, and ledger access active.' : '🔒 Read-only protection active. Your data is 100% safe and exportable.'}
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" class="btn btn-sm btn-secondary" id="btn-sync-cloud-license" title="Check online server for renewed subscription after payment">
            🔄 Check Online Renewal
          </button>
          ${status.licenseKey ? `
            <button type="button" class="btn btn-sm btn-secondary" id="btn-deactivate-license" title="Transfer this license to a new PC">
              Transfer / Deactivate
            </button>
          ` : ''}
          <button type="button" class="btn btn-sm btn-primary" id="btn-open-activate-modal">
            🔑 ${status.licenseKey ? 'Renew / Update License' : 'Activate License Key'}
          </button>
        </div>
      </div>
    </div>
  `;

  // Bind buttons
  const syncBtn = document.getElementById('btn-sync-cloud-license');
  if (syncBtn) {
    syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      syncBtn.textContent = '🔄 Checking...';
      try {
        const res = await fetch('/api/license/sync', { method: 'POST' });
        const data = await res.json();
        if (data.revoked) {
          window.showToast(data.message || 'License revoked or transferred on server.', 'warning');
          await refreshLicenseStatus();
        } else if (data.updated) {
          if (data.status && data.status.canWrite === false) {
            window.showToast(data.status.message || 'License synchronized, but subscription requires renewal.', 'warning');
          } else {
            window.showToast('Subscription renewed from cloud server! Full access unlocked.', 'success');
          }
          await refreshLicenseStatus();
        } else if (data.valid) {
          window.showToast('License is up to date and active.', 'info');
        } else if (data.offline) {
          window.showToast('Offline mode: Using local cryptographic license.', 'info');
        } else {
          window.showToast(data.message || 'No online renewal found. Enter key manually.', 'info');
        }
      } catch (err) {
        window.showToast('Sync check: Local offline mode active.', 'info');
      } finally {
        syncBtn.disabled = false;
        syncBtn.textContent = '🔄 Check Online Renewal';
      }
    });
  }

  const copyBtn = document.getElementById('btn-copy-hwid');
  if (copyBtn && status.hwid) {
    copyBtn.addEventListener('click', () => {
      copyTextToClipboard(status.hwid, 'Hardware ID copied to clipboard!');
    });
  }

  const actBtn = document.getElementById('btn-open-activate-modal');
  if (actBtn) {
    actBtn.addEventListener('click', () => openLicenseModal());
  }

  const deactBtn = document.getElementById('btn-deactivate-license');
  if (deactBtn) {
    deactBtn.addEventListener('click', async () => {
      if (confirm('Are you sure you want to deactivate the license on this PC? You will need to re-enter a key to resume creating orders.')) {
        try {
          const res = await fetch('/api/license/deactivate', { method: 'POST' });
          const data = await res.json();
          if (data.success) {
            window.showToast('License deactivated successfully.', 'info');
            await refreshLicenseStatus();
          }
        } catch (err) {
          window.showToast('Failed to deactivate: ' + err.message, 'danger');
        }
      }
    });
  }
}

const WRITE_BUTTON_SELECTORS = [
  '#btn-open-new-order-modal',
  '#btn-qa-new-order',
  '#btn-open-inward-modal',
  '#btn-qa-inward-stock',
  '#btn-open-add-dealer-modal',
  '#btn-empty-register-dealer',
  '#btn-cal-audit-add-order',
  '#btn-cal-toolbar-order',
  '#btn-cal-book-order',
  '.btn-preorder-add',
  '#btn-submit-order',
  '#btn-submit-inward',
  '#btn-submit-dealer',
  '#btn-submit-payment',
  '#btn-open-rate-manager-dash',
  '#btn-open-rate-manager-settings',
  '#btn-save-rate-modal',
  '#btn-save-rate-settings',
  '#btn-open-add-brand-modal',
  '#btn-reconcile-dealer-balances',
  '#firm-settings-form button[type="submit"]',
  '#btn-trigger-backup-restore',
  '#btn-cloud-backup-now',
  '#btn-cloud-sync-now',
  '#btn-execute-recovery',
  '#btn-settings-reset-data',
  '#btn-clear-business-data',
  '#btn-settings-save-gemini-key',
  '#btn-settings-remove-gemini-key',
  '#btn-save-ai-key',
  '#btn-remove-ai-key',
  '.btn-quick-inward',
  '.cancel-order-btn',
  '.delete-dealer-btn',
  '.edit-dealer-btn',
  '.record-payment-btn',
  '.btn-due-record',
  '.collect-payment-btn',
  '.assign-truck-btn',
  '.update-fleet-btn',
  '.btn-edit-brand-price',
  '.btn-delete-brand'
];

/**
 * Handle Read-Only UI restrictions when subscription is expired
 */
function applyReadOnlyUIState(status) {
  const isReadOnly = !status.canWrite;

  WRITE_BUTTON_SELECTORS.forEach(sel => {
    document.querySelectorAll(sel).forEach(btn => {
      if (!btn) return;
      if (isReadOnly) {
        btn.setAttribute('data-readonly-blocked', 'true');
        btn.classList.add('readonly-restricted');
      } else {
        btn.removeAttribute('data-readonly-blocked');
        btn.classList.remove('readonly-restricted');
      }
    });
  });
}

/**
 * Render the UPI QR code inside the License Activation Modal
 */
export function renderLicenseUpiQR() {
  const qrBox = document.getElementById('license-upi-qr-box');
  if (!qrBox) return;

  const upiUri = getUpiPaymentUri();

  try {
    const svgHTML = generateQRCodeSVG(upiUri, { level: 'M', cellSize: 5, margin: 2 });
    qrBox.innerHTML = svgHTML;
  } catch (err) {
    console.warn('[LicenseQR] Offline SVG generation fallback:', err);
    qrBox.innerHTML = `
      <img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=8&data=${encodeURIComponent(upiUri)}" 
           alt="UPI Payment QR Code" 
           style="width: 100%; height: 100%; object-fit: contain; border-radius: 8px;" />
    `;
  }
}

/**
 * Switch between the UPI QR Code view and the License Token input view
 */
export function switchLicenseModalTab(tab = 'upi') {
  const upiPanel = document.getElementById('license-panel-upi');
  const keyForm = document.getElementById('license-activation-form');
  const tabBtnUpi = document.getElementById('tab-btn-license-pay');
  const tabBtnKey = document.getElementById('tab-btn-license-key');

  if (tab === 'upi') {
    if (upiPanel) upiPanel.style.display = 'block';
    if (keyForm) keyForm.style.display = 'none';
    if (tabBtnUpi) tabBtnUpi.classList.add('active');
    if (tabBtnKey) tabBtnKey.classList.remove('active');
  } else {
    if (upiPanel) upiPanel.style.display = 'none';
    if (keyForm) keyForm.style.display = 'block';
    if (tabBtnUpi) tabBtnUpi.classList.remove('active');
    if (tabBtnKey) tabBtnKey.classList.add('active');
    const tokenInput = document.getElementById('license-token-input');
    if (tokenInput) setTimeout(() => tokenInput.focus(), 50);
  }
}

/**
 * Open the License Activation Dialog Modal
 */
export function openLicenseModal(defaultTab = 'upi') {
  const modal = document.getElementById('license-activation-modal');
  if (!modal) return;

  const hwid = currentLicenseStatus?.hwid || '';
  const hwidInput = document.getElementById('license-modal-hwid');
  const upiHwidDisplay = document.getElementById('license-upi-hwid-display');
  if (hwidInput) hwidInput.value = hwid;
  if (upiHwidDisplay) upiHwidDisplay.value = hwid;

  renderLicenseUpiQR();
  switchLicenseModalTab(defaultTab);

  modal.classList.add('active');
}

if (typeof window !== 'undefined') {
  window.openLicenseModal = openLicenseModal;
}

export function closeLicenseModal() {
  const modal = document.getElementById('license-activation-modal');
  if (modal) modal.classList.remove('active');
}

/**
 * Setup modal submit and close listeners
 */
function setupLicenseModalListeners() {
  const modal = document.getElementById('license-activation-modal');
  if (!modal) return;

  const closeBtn = document.getElementById('btn-close-license-modal');
  const cancelBtn = document.getElementById('btn-cancel-license-modal');
  const form = document.getElementById('license-activation-form');
  const copyHwidBtn = document.getElementById('btn-modal-copy-hwid');

  // Tab switching
  const tabBtnUpi = document.getElementById('tab-btn-license-pay');
  const tabBtnKey = document.getElementById('tab-btn-license-key');
  const switchToKeyLink = document.getElementById('btn-switch-to-key-tab');
  const switchToUpiLink = document.getElementById('btn-switch-to-upi-tab');

  if (tabBtnUpi) tabBtnUpi.addEventListener('click', () => switchLicenseModalTab('upi'));
  if (tabBtnKey) tabBtnKey.addEventListener('click', () => switchLicenseModalTab('key'));
  if (switchToKeyLink) switchToKeyLink.addEventListener('click', () => switchLicenseModalTab('key'));
  if (switchToUpiLink) switchToUpiLink.addEventListener('click', () => switchLicenseModalTab('upi'));

  // Copy UPI ID (eshwarchandrams07@okicici)
  const copyUpiIdBtn = document.getElementById('btn-copy-upi-id');
  if (copyUpiIdBtn) {
    copyUpiIdBtn.addEventListener('click', () => {
      copyTextToClipboard(UPI_CONFIG.vpa, `UPI ID copied: ${UPI_CONFIG.vpa}`);
    });
  }

  // Copy HWID from UPI step
  const copyUpiHwidBtn = document.getElementById('btn-copy-upi-hwid');
  if (copyUpiHwidBtn) {
    copyUpiHwidBtn.addEventListener('click', () => {
      const hwid = currentLicenseStatus?.hwid || '';
      if (hwid) {
        copyTextToClipboard(hwid, 'Hardware ID copied to clipboard!');
      }
    });
  }

  // Send HWID via WhatsApp
  const whatsappHwidBtn = document.getElementById('btn-whatsapp-hwid');
  if (whatsappHwidBtn) {
    whatsappHwidBtn.addEventListener('click', () => {
      const hwid = currentLicenseStatus?.hwid || '';
      const text = encodeURIComponent(
        `Hello Eshwar, I have made the payment to ${UPI_CONFIG.vpa} for my CemSteax software license.\n\n` +
        `💻 *PC Hardware ID (HWID):*\n${hwid}\n\n` +
        `Please issue my digital activation key.`
      );
      window.open(`https://wa.me/?text=${text}`, '_blank');
    });
  }

  if (closeBtn) closeBtn.addEventListener('click', closeLicenseModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeLicenseModal);

  if (copyHwidBtn) {
    copyHwidBtn.addEventListener('click', () => {
      const hwid = currentLicenseStatus?.hwid || '';
      if (hwid) {
        copyTextToClipboard(hwid, 'Hardware ID copied to clipboard!');
      }
    });
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('license-token-input');
      const submitBtn = document.getElementById('btn-submit-license-token');
      const rawText = input.value.trim();

      if (!rawText) {
        window.showToast('Please paste your license key or signed token.', 'warning');
        return;
      }

      try {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Verifying...';

        let tokenPayload;
        try {
          tokenPayload = JSON.parse(rawText);
        } catch (_) {
          tokenPayload = rawText;
        }

        const res = await fetch('/api/license/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: tokenPayload })
        });

        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('application/json')) {
          throw new Error('Desktop license service is unreachable in offline mode.');
        }
        const data = await res.json();
        if (data.success) {
          if (data.status && data.status.canWrite === false) {
            window.showToast(
              data.status.message || data.message || 'License token saved, but subscription is expired or restricted.',
              'warning'
            );
          } else {
            window.showToast(data.message || 'License successfully activated! Full access unlocked.', 'success');
          }
          input.value = '';
          closeLicenseModal();
          await refreshLicenseStatus();
        } else {
          window.showToast(data.error || 'Invalid license token', 'danger');
        }
      } catch (err) {
        window.showToast('Activation failed: ' + err.message, 'danger');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Activate License';
      }
    });
  }

  // Intercept write button clicks when in read-only mode (including dynamically rendered table action buttons)
  document.addEventListener('click', (e) => {
    const isReadOnly = Boolean(currentLicenseStatus && currentLicenseStatus.canWrite === false);
    const blockedBtn = e.target.closest('[data-readonly-blocked="true"]') ||
      (isReadOnly ? e.target.closest(WRITE_BUTTON_SELECTORS.join(',')) : null);
    if (blockedBtn) {
      e.preventDefault();
      e.stopPropagation();
      openLicenseModal();
      window.showToast('License activation required. Please enter your TRIAL or commercial key to create or edit records.', 'warning');
    }
  }, true);

  // Intercept API 403 WRITE_RESTRICTED responses globally
  if (!window._licenseFetchIntercepted) {
    window._licenseFetchIntercepted = true;
    const originalFetch = window.fetch;
    window.fetch = async function(...args) {
      const response = await originalFetch.apply(this, args);
      if (response && response.status === 403) {
        try {
          const clone = response.clone();
          const body = await clone.json();
          if (body && (body.error === 'WRITE_RESTRICTED' || body.code === 'WRITE_RESTRICTED')) {
            window.showToast?.(body.message || 'Subscription expired: Action paused. Your existing records are safe.', 'danger');
            openLicenseModal();
          }
        } catch (_) {}
      }
      return response;
    };
  }
}
