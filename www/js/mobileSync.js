/**
 * CemSteax - Mobile Cloud & Drive Sync Engine
 * Handles Google Drive cloud sync and local Wi-Fi sync for the Android app.
 */

import { store } from './state.js';

export const MobileSync = {
  isMobile() {
    return (
      (typeof window.Capacitor !== 'undefined' && window.Capacitor.isNativePlatform()) ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      window.innerWidth <= 768
    );
  },

  init() {
    if (!this.isMobile()) return;
    console.log('📱 CemSteax Mobile Engine Initialized');
    this.renderMobileSyncBar();
  },

  /**
   * Renders the top mobile sync status bar
   */
  renderMobileSyncBar() {
    const existing = document.getElementById('mobile-sync-bar');
    if (existing) existing.remove();

    const bar = document.createElement('div');
    bar.id = 'mobile-sync-bar';
    bar.style.cssText = `
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: linear-gradient(90deg, #1e293b, #0f172a);
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      padding: 8px 14px;
      font-size: 11.5px;
      color: #94a3b8;
      position: sticky;
      top: 0;
      z-index: 999;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    `;

    const lastSyncTime = localStorage.getItem('cemsteax_mobile_last_sync') || 'Never';

    bar.innerHTML = `
      <div style="display: flex; align-items: center; gap: 8px;">
        <span style="font-size: 15px;">☁️</span>
        <div>
          <strong style="color: #f8fafc; font-size: 12px;">Drive Sync</strong>
          <span id="mobile-sync-time" style="font-size: 10px; color: #64748b; margin-left: 4px;">Last: ${lastSyncTime}</span>
        </div>
      </div>
      <div style="display: flex; align-items: center; gap: 6px;">
        <button type="button" id="btn-mobile-pull-drive" style="background: rgba(14, 165, 233, 0.15); border: 1px solid #0ea5e9; color: #38bdf8; padding: 4px 9px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
          <span>📥</span> <span>Pull</span>
        </button>
        <button type="button" id="btn-mobile-push-drive" style="background: rgba(16, 185, 129, 0.15); border: 1px solid #10b981; color: #34d399; padding: 4px 9px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
          <span>📤</span> <span>Push</span>
        </button>
        <button type="button" id="btn-mobile-wifi-sync" style="background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.15); color: #e2e8f0; padding: 4px 8px; border-radius: 6px; font-size: 11px; cursor: pointer;" title="Wi-Fi Direct Sync with Shop PC">
          <span>⚡</span>
        </button>
      </div>
    `;

    const appHeader = document.querySelector('.app-header') || document.body;
    if (appHeader === document.body) {
      document.body.prepend(bar);
    } else {
      appHeader.after(bar);
    }

    this.setupListeners();
  },

  setupListeners() {
    const pullBtn = document.getElementById('btn-mobile-pull-drive');
    const pushBtn = document.getElementById('btn-mobile-push-drive');
    const wifiBtn = document.getElementById('btn-mobile-wifi-sync');

    // 1. Pull Latest Backup from Google Drive
    if (pullBtn) {
      pullBtn.addEventListener('click', () => {
        this.promptImportFromDrive();
      });
    }

    // 2. Push Updates to Google Drive
    if (pushBtn) {
      pushBtn.addEventListener('click', () => {
        this.exportToDrive();
      });
    }

    // 3. Wi-Fi Direct Sync with Shop PC
    if (wifiBtn) {
      wifiBtn.addEventListener('click', () => {
        this.promptWifiSync();
      });
    }
  },

  /**
   * Import latest backup file from Google Drive via Android's native file picker
   */
  promptImportFromDrive() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.style.display = 'none';

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      try {
        if (typeof window.showToast === 'function') {
          window.showToast(`Loading "${file.name}" from Drive...`, 'info');
        }

        if (file.name.toLowerCase().endsWith('.db')) {
          throw new Error('Mobile sync imports the JSON snapshot file (*_Sync_Latest.json), not raw .db SQLite files.');
        }

        const text = await file.text();
        let backupData;
        try {
          backupData = JSON.parse(text);
        } catch (_) {
          throw new Error('Please select the latest JSON sync file from Google Drive (e.g. CemSteax_Sync_Latest.json).');
        }

        if (backupData && (backupData.orders || backupData.dealers || backupData.settings)) {
          // Merge / Hydrate State
          store.data = backupData;
          store.saveState(false);
          store.notify();

          const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          localStorage.setItem('cemsteax_mobile_last_sync', now);

          const timeEl = document.getElementById('mobile-sync-time');
          if (timeEl) timeEl.textContent = `Last: ${now}`;

          if (typeof window.showToast === 'function') {
            window.showToast(`🎉 Synced with Google Drive! Loaded ${backupData.orders?.length || 0} orders & ${backupData.dealers?.length || 0} dealers.`, 'success');
          }
        } else {
          throw new Error('Invalid backup file format.');
        }
      } catch (err) {
        console.error('Mobile pull error:', err);
        if (typeof window.showToast === 'function') {
          window.showToast(`Sync failed: ${err.message}`, 'danger');
        }
      }
    });

    document.body.appendChild(fileInput);
    fileInput.click();
    setTimeout(() => fileInput.remove(), 1000);
  },

  /**
   * Export current mobile state into Google Drive
   */
  exportToDrive() {
    try {
      const state = store.getState();
      const compName = state.settings?.companyName || 'CemSteax';
      const safeName = compName.replace(/[^a-zA-Z0-9_-]/g, '_');
      const jsonContent = JSON.stringify(state, null, 2);

      const blob = new Blob([jsonContent], { type: 'application/json' });
      const filename = `${safeName}_Sync_Latest.json`;

      // If Web Share API is available (supported on Android), offer direct save to Google Drive app
      if (navigator.canShare && navigator.canShare({ files: [new File([blob], filename, { type: 'application/json' })] })) {
        const file = new File([blob], filename, { type: 'application/json' });
        navigator.share({
          title: 'CemSteax Sync Backup',
          text: `CemSteax Mobile Sync snapshot for ${compName}`,
          files: [file]
        }).then(() => {
          const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          localStorage.setItem('cemsteax_mobile_last_sync', now);
          const timeEl = document.getElementById('mobile-sync-time');
          if (timeEl) timeEl.textContent = `Last: ${now}`;
          if (typeof window.showToast === 'function') {
            window.showToast('✅ Saved update to Google Drive!', 'success');
          }
        }).catch(() => {});
      } else {
        // Fallback: standard file download trigger (which Android prompts to save to Drive or Downloads)
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }, 500);

        const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        localStorage.setItem('cemsteax_mobile_last_sync', now);
        const timeEl = document.getElementById('mobile-sync-time');
        if (timeEl) timeEl.textContent = `Last: ${now}`;

        if (typeof window.showToast === 'function') {
          window.showToast(`📥 Exported "${filename}". Upload this to your Google Drive backup folder.`, 'success');
        }
      }
    } catch (err) {
      console.error('Mobile push error:', err);
      if (typeof window.showToast === 'function') {
        window.showToast(`Export failed: ${err.message}`, 'danger');
      }
    }
  },

  /**
   * Wi-Fi Direct sync with Shop PC (when on the same local Wi-Fi router)
   */
  async promptWifiSync() {
    const defaultHost = localStorage.getItem('cemsteax_shop_pc_ip') || '192.168.1.100:8080';
    const host = prompt('Enter your Shop PC IP address and port (e.g. 192.168.1.15:8080):', defaultHost);
    if (!host || !host.trim()) return;

    const cleanHost = host.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    localStorage.setItem('cemsteax_shop_pc_ip', cleanHost);

    if (typeof window.showToast === 'function') {
      window.showToast(`Connecting to Shop PC at http://${cleanHost}...`, 'info');
    }

    try {
      const res = await fetch(`http://${cleanHost}/api/state`, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const remoteState = await res.json();
      if (remoteState && (remoteState.orders || remoteState.dealers)) {
        store.data = remoteState;
        store.saveState(false);
        store.notify();

        const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        localStorage.setItem('cemsteax_mobile_last_sync', `Wi-Fi (${now})`);
        const timeEl = document.getElementById('mobile-sync-time');
        if (timeEl) timeEl.textContent = `Last: Wi-Fi (${now})`;

        if (typeof window.showToast === 'function') {
          window.showToast('⚡ Instant Wi-Fi Sync Successful! All shop records updated.', 'success');
        }
      }
    } catch (err) {
      console.error('Wi-Fi sync error:', err);
      if (typeof window.showToast === 'function') {
        window.showToast(`Could not connect to Shop PC (${cleanHost}): ${err.message}. Ensure PC CemSteax app is open, both devices share the same Wi-Fi, and port 8080 is allowed by firewall.`, 'warning');
      }
    }
  }
};

