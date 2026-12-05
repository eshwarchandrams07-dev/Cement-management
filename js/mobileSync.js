/**
 * CemSteax - Mobile Read-Only Status & Online Drive Sync Engine
 * Loads JSON snapshots from Google Drive, OneDrive, Dropbox, or device files
 * for read-only business status inspection on mobile.
 */

import { store, isMobileReadOnly, escapeHTML as escapeHtml } from './state.js';

const LAST_SYNC_KEY = 'cemsteax_mobile_last_sync';
const LAST_FILE_KEY = 'cemsteax_mobile_snapshot_file';
const LAST_META_KEY = 'cemsteax_mobile_snapshot_meta';

export const MobileSync = {
  isMobile() {
    return isMobileReadOnly();
  },

  init() {
    if (!this.isMobile()) return;
    console.log('📱 CemSteax Mobile Read-Only Status Viewer Initialized');
    document.documentElement.classList.add('mobile-readonly-mode');
    document.body.classList.add('mobile-readonly-mode');

    // Clean up legacy top sync bar if present from an older session
    const legacyBar = document.getElementById('mobile-sync-bar');
    if (legacyBar) legacyBar.remove();

    this.renderTopbarBrand();
    this.simplifyMobileHeaders();
    this.renderDriveSettingsCard();
    this.renderMobileSettingsSummary();
    this.renderSnapshotBanner();
    this.renderBottomNav();
    this.applyReadOnlyGuards();

    store.subscribe(() => {
      this.renderDriveSettingsCard();
      this.renderMobileSettingsSummary();
      this.renderSnapshotBanner();
    });
  },

  /**
   * Uses short, clear titles on mobile instead of verbose desktop ERP headings
   */
  simplifyMobileHeaders() {
    const mobileTitles = {
      'view-dashboard': 'Business Status',
      'view-orders': 'Orders',
      'view-daily-sales': 'Daily Sales',
      'view-inventory': 'Cement Stock',
      'view-dealers': 'Customer Dues',
      'view-settings': 'Settings'
    };
    Object.entries(mobileTitles).forEach(([viewId, label]) => {
      const h1 = document.querySelector(`#${viewId} .page-title`);
      if (h1) h1.textContent = label;
    });
  },

  /**
   * Renders plain white "Cemstex" text on the top-left of the mobile topbar (no logo, no menu bar)
   */
  renderTopbarBrand() {
    const topbar = document.querySelector('header.topbar');
    if (!topbar) return;

    let brandEl = document.getElementById('mobile-topbar-brand');
    if (!brandEl) {
      brandEl = document.createElement('div');
      brandEl.id = 'mobile-topbar-brand';
      brandEl.className = 'mobile-topbar-brand';
      brandEl.textContent = 'Cemstex';
      topbar.prepend(brandEl);
    }
  },

  /**
   * Renders the Google Drive / Online Drive connector inside the Settings view
   */
  renderDriveSettingsCard() {
    const settingsView = document.getElementById('view-settings');
    if (!settingsView) return;

    let card = document.getElementById('mobile-drive-settings-card');
    if (!card) {
      card = document.createElement('div');
      card.id = 'mobile-drive-settings-card';
      card.className = 'glass-card mobile-drive-settings-card';
      const header = settingsView.querySelector('.page-header');
      if (header && header.nextSibling) {
        settingsView.insertBefore(card, header.nextSibling);
      } else {
        settingsView.prepend(card);
      }
    }

    const lastSyncTime = localStorage.getItem(LAST_SYNC_KEY);
    const lastFile = localStorage.getItem(LAST_FILE_KEY);
    let meta = null;
    try {
      meta = JSON.parse(localStorage.getItem(LAST_META_KEY) || 'null');
    } catch (_) {
      meta = null;
    }

    const state = store.getState();
    const totalBags = (state.godowns || []).reduce((sum, g) => {
      const brandBags = Object.values(g.brands || {}).reduce((s, b) => s + (Number(b) || 0), 0);
      return sum + brandBags;
    }, 0);

    const statusBoxHtml = lastSyncTime
      ? `
        <div class="mobile-drive-status-box connected">
          <div class="mobile-snapshot-loaded-meta">
            <span class="mobile-snapshot-status-dot"></span>
            <div>
              <div class="mobile-snapshot-loaded-title">
                ${escapeHtml(state.settings?.companyName || 'CemSteax')} • Connected
              </div>
              <div class="mobile-snapshot-loaded-sub">
                ${escapeHtml(lastFile || 'Drive Backup')} • ${escapeHtml(lastSyncTime)} • ${(meta?.orders ?? state.orders?.length ?? 0)} orders • ${totalBags.toLocaleString()} bags
              </div>
            </div>
          </div>
        </div>
      `
      : `
        <div class="mobile-drive-status-box empty">
          <div class="mobile-drive-empty-title">No Drive file connected yet</div>
          <div class="mobile-drive-empty-desc">
            Tap below and pick your CemSteax backup (.json) file from Google Drive or phone storage to view your shop status.
          </div>
        </div>
      `;

    card.innerHTML = `
      <div class="card-header-bar" style="margin-bottom: 12px;">
        <div>
          <h2 class="card-title" style="margin: 0;">☁️ Google Drive Sync</h2>
          <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
            Open your latest shop backup file
          </div>
        </div>
        <span class="mobile-readonly-pill">🔒 Read-Only</span>
      </div>
      ${statusBoxHtml}
      <button type="button" class="btn btn-primary mobile-snapshot-load-btn" id="btn-settings-open-drive" style="margin-top: 12px;">
        ${lastSyncTime ? '🔄 Refresh from Google Drive' : '📂 Connect Google Drive File'}
      </button>
    `;

    const driveBtn = document.getElementById('btn-settings-open-drive');
    if (driveBtn) {
      driveBtn.addEventListener('click', () => this.promptImportFromDrive());
    }
  },

  /**
   * Renders clean, non-cluttered read-only Shop Details & Brand Rates in Settings
   */
  renderMobileSettingsSummary() {
    const settingsView = document.getElementById('view-settings');
    if (!settingsView) return;

    let wrap = document.getElementById('mobile-settings-summary');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'mobile-settings-summary';
      const driveCard = document.getElementById('mobile-drive-settings-card');
      if (driveCard && driveCard.nextSibling) {
        settingsView.insertBefore(wrap, driveCard.nextSibling);
      } else {
        settingsView.appendChild(wrap);
      }
    }

    const lastSyncTime = localStorage.getItem(LAST_SYNC_KEY);
    if (!lastSyncTime) {
      wrap.innerHTML = '';
      return;
    }

    const state = store.getState();
    const s = state.settings || {};
    const stockMap = (state.godowns && state.godowns[0] && state.godowns[0].brands) || {};
    const rates = state.spotPrices || [];

    const profileRows = [
      { label: 'Shop Name', value: s.companyName || 'CemSteax' },
      { label: 'GSTIN', value: s.gstin || '—' },
      { label: 'Phone', value: s.phone || '—' },
      { label: 'Location', value: [s.city, s.state].filter(Boolean).join(', ') || '—' },
      { label: 'Bank', value: s.bankName ? `${s.bankName}${s.accountNumber ? ' • ' + s.accountNumber : ''}` : '—' }
    ];

    const ratesHtml = rates.length > 0
      ? rates.map((sp) => {
          const key = `${sp.brand} ${sp.grade}`;
          const bags = Number(stockMap[key] || 0);
          return `
            <div class="mobile-rate-row">
              <div>
                <div class="mobile-rate-brand">${escapeHtml(sp.brand)}</div>
                <div class="mobile-rate-grade">${escapeHtml(sp.grade)}</div>
              </div>
              <div style="text-align: right;">
                <div class="mobile-rate-price">₹${Number(sp.price || 0).toLocaleString('en-IN')}<span class="mobile-rate-unit">/bag</span></div>
                <div class="mobile-rate-stock">${bags.toLocaleString()} bags</div>
              </div>
            </div>
          `;
        }).join('')
      : `<div style="font-size: 12.5px; color: var(--text-muted); padding: 8px 0;">No brand rates in this backup.</div>`;

    wrap.innerHTML = `
      <div class="glass-card" style="margin-bottom: 14px;">
        <h2 class="card-title" style="margin-bottom: 10px;">🏢 Shop Details</h2>
        <div class="mobile-settings-kv-list">
          ${profileRows.map((r) => `
            <div class="mobile-settings-kv">
              <span class="mobile-settings-k">${escapeHtml(r.label)}</span>
              <span class="mobile-settings-v">${escapeHtml(r.value)}</span>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="glass-card" style="margin-bottom: 14px;">
        <h2 class="card-title" style="margin-bottom: 10px;">🏷️ Today's Cement Rates</h2>
        <div class="mobile-rates-list">
          ${ratesHtml}
        </div>
      </div>
    `;
  },

  /**
   * Renders a lightweight Dashboard snapshot status card pointing to Settings for Drive connection
   */
  renderSnapshotBanner() {
    const dashboard = document.getElementById('view-dashboard');
    if (!dashboard) return;

    let banner = document.getElementById('mobile-snapshot-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'mobile-snapshot-banner';
      dashboard.prepend(banner);
    }

    const lastSyncTime = localStorage.getItem(LAST_SYNC_KEY);
    const lastFile = localStorage.getItem(LAST_FILE_KEY);
    let meta = null;
    try {
      meta = JSON.parse(localStorage.getItem(LAST_META_KEY) || 'null');
    } catch (_) {
      meta = null;
    }

    const state = store.getState();
    const totalBags = (state.godowns || []).reduce((sum, g) => {
      const brandBags = Object.values(g.brands || {}).reduce((s, b) => s + (Number(b) || 0), 0);
      return sum + brandBags;
    }, 0);

    if (!lastSyncTime) {
      banner.className = 'mobile-snapshot-banner empty';
      banner.innerHTML = `
        <div class="mobile-snapshot-main">
          <div class="mobile-snapshot-icon">☁️</div>
          <div>
            <div class="mobile-snapshot-title">Connect Google Drive</div>
            <div class="mobile-snapshot-desc">
              Open <strong>Settings (⚙️)</strong> to load your latest shop backup file.
            </div>
          </div>
        </div>
        <button type="button" class="btn btn-primary mobile-snapshot-load-btn" id="btn-banner-goto-settings">
          ⚙️ Open Settings
        </button>
      `;
    } else {
      banner.className = 'mobile-snapshot-banner loaded';
      banner.innerHTML = `
        <div class="mobile-snapshot-loaded-row">
          <div class="mobile-snapshot-loaded-meta">
            <span class="mobile-snapshot-status-dot"></span>
            <div>
              <div class="mobile-snapshot-loaded-title">
                ${escapeHtml(state.settings?.companyName || 'CemSteax')}
              </div>
              <div class="mobile-snapshot-loaded-sub">
                Updated ${escapeHtml(lastSyncTime)} • ${(meta?.orders ?? state.orders?.length ?? 0)} orders • ${totalBags.toLocaleString()} bags
              </div>
            </div>
          </div>
          <button type="button" class="btn btn-xs btn-secondary" id="btn-banner-goto-settings" style="white-space: nowrap;">
            🔄 Sync
          </button>
        </div>
      `;
    }

    const btn = document.getElementById('btn-banner-goto-settings');
    if (btn) {
      btn.addEventListener('click', () => {
        const settingsNav = document.querySelector('.nav-item[data-tab="settings"]');
        if (settingsNav) settingsNav.click();
        this.syncBottomNavActive('settings');
      });
    }
  },

  /**
   * Renders the bottom navigation menu items on mobile
   */
  renderBottomNav() {
    const existing = document.getElementById('mobile-bottom-nav');
    if (existing) existing.remove();

    const nav = document.createElement('nav');
    nav.id = 'mobile-bottom-nav';
    nav.setAttribute('aria-label', 'Mobile Status Navigation');

    const tabs = [
      { id: 'dashboard', icon: '🏠', label: 'Status' },
      { id: 'orders', icon: '📋', label: 'Orders' },
      { id: 'daily-sales', icon: '📅', label: 'Daily' },
      { id: 'inventory', icon: '📦', label: 'Stock' },
      { id: 'dealers', icon: '👥', label: 'Dues' }
    ];

    nav.innerHTML = tabs
      .map(
        (t, idx) => `
      <button type="button" class="mobile-bottom-nav-item ${idx === 0 ? 'active' : ''}" data-mobile-tab="${t.id}">
        <span class="mobile-bottom-nav-icon">${t.icon}</span>
        <span class="mobile-bottom-nav-label">${t.label}</span>
      </button>
    `
      )
      .join('');

    document.body.appendChild(nav);

    nav.querySelectorAll('.mobile-bottom-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTab = btn.getAttribute('data-mobile-tab');
        const sidebarNavLink = document.querySelector(`.nav-item[data-tab="${targetTab}"]`);
        if (sidebarNavLink) {
          sidebarNavLink.click();
        }
        this.syncBottomNavActive(targetTab);
      });
    });

    // Keep bottom nav synced whenever any sidebar/KPI card/topbar button switches tabs
    document.querySelectorAll('.nav-item[data-tab]').forEach((item) => {
      item.addEventListener('click', () => {
        const targetTab = item.getAttribute('data-tab');
        this.syncBottomNavActive(targetTab);
      });
    });

    const topSettingsBtn = document.getElementById('btn-topbar-settings');
    if (topSettingsBtn) {
      topSettingsBtn.addEventListener('click', () => {
        this.syncBottomNavActive('settings');
      });
    }
  },

  syncBottomNavActive(tabId) {
    document.querySelectorAll('#mobile-bottom-nav .mobile-bottom-nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-mobile-tab') === tabId);
    });
    const topSettingsBtn = document.getElementById('btn-topbar-settings');
    if (topSettingsBtn) {
      topSettingsBtn.classList.toggle('active', tabId === 'settings');
    }
  },

  /**
   * Enforces read-only UI guards against accidental form submissions or write actions
   */
  applyReadOnlyGuards() {
    document.addEventListener(
      'submit',
      (e) => {
        const form = e.target;
        if (!form) return;
        const allowedForms = new Set([]);
        if (!allowedForms.has(form.id)) {
          e.preventDefault();
          e.stopPropagation();
          if (typeof window.showToast === 'function') {
            window.showToast('Mobile view is read-only. Make edits on your Desktop app.', 'info');
          }
        }
      },
      true
    );
  },

  /**
   * Import snapshot file from Google Drive / OneDrive / Dropbox / Android Files
   */
  promptImportFromDrive() {
    const existingInput = document.getElementById('mobile-drive-file-input');
    if (existingInput) existingInput.remove();

    const fileInput = document.createElement('input');
    fileInput.id = 'mobile-drive-file-input';
    fileInput.type = 'file';
    // Include */* fallback because Android Google Drive / OneDrive sometimes assign generic MIME types to .json files
    fileInput.accept = '.json,application/json,application/octet-stream,*/*';
    fileInput.style.display = 'none';

    const cleanup = () => {
      if (fileInput.parentNode) fileInput.remove();
    };

    fileInput.addEventListener('cancel', cleanup);
    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      cleanup();
      if (!file) return;

      try {
        if (typeof window.showToast === 'function') {
          window.showToast(`Reading "${file.name}"...`, 'info');
        }

        if (file.name.toLowerCase().endsWith('.db')) {
          throw new Error(
            'Raw .db SQLite files cannot be opened directly on mobile. Please select the JSON sync file (e.g. CemSteax_Sync_Latest.json or exported .json) from your Drive folder.'
          );
        }

        const text = await file.text();
        let backupData;
        try {
          backupData = JSON.parse(text);
        } catch (_) {
          throw new Error(
            'Selected file is not valid JSON. Please choose your CemSteax_Sync_Latest.json or exported .json backup file from Drive.'
          );
        }

        if (
          backupData &&
          typeof backupData === 'object' &&
          (Array.isArray(backupData.orders) ||
            Array.isArray(backupData.dealers) ||
            Array.isArray(backupData.godowns) ||
            backupData.settings)
        ) {
          store.hydrateReadOnlySnapshot(backupData);

          const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const meta = {
            orders: backupData.orders?.length || 0,
            dealers: backupData.dealers?.length || 0,
            syncedAt: new Date().toISOString()
          };
          localStorage.setItem(LAST_SYNC_KEY, now);
          localStorage.setItem(LAST_FILE_KEY, file.name);
          localStorage.setItem(LAST_META_KEY, JSON.stringify(meta));

          this.renderDriveSettingsCard();
          this.renderSnapshotBanner();

          if (typeof window.showToast === 'function') {
            window.showToast(
              `✅ Loaded "${file.name}" (${meta.orders} orders, ${meta.dealers} dealers) in Read-Only mode.`,
              'success'
            );
          }
        } else {
          throw new Error('This JSON file is not a valid CemSteax backup snapshot.');
        }
      } catch (err) {
        console.error('Mobile Drive load error:', err);
        if (typeof window.showToast === 'function') {
          window.showToast(err.message, 'danger');
        }
      }
    });

    document.body.appendChild(fileInput);
    fileInput.click();
  }
};

if (typeof window !== 'undefined') {
  window.MobileSync = MobileSync;
}
