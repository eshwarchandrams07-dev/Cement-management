/**
 * Nandi Traders - Main Application Orchestrator & View Switcher
 */

import { store } from './state.js';
import { initDashboard } from './dashboard.js';
import { initOrders } from './orders.js';
import { initInventory } from './inventory.js';
import { initDealers } from './dealers.js';
import { initCalculator } from './calculator.js';
import { initSettings } from './settings.js';
import { initWhatsApp } from './whatsapp.js';
import { setupInvoiceListeners } from './invoicing.js';
import { initSalesCalendar, renderSalesCalendar } from './salesCalendar.js';
import { initAssistant } from './assistant.js';
import { initMonthlyReport } from './monthlyReport.js';
import { initLicenseUI } from './license.js';
import { initRateManager } from './rates.js';
import { MobileSync } from './mobileSync.js';

// Global Toast System
window.showToast = function(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  let icon = 'ℹ️';
  if (type === 'success') icon = '✅';
  if (type === 'warning') icon = '⚠️';
  if (type === 'danger') icon = '🛑';

  toast.innerHTML = `
    <span>${icon}</span>
    <span style="flex: 1;">${message}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(50px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
};

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  setupNavigation();
  setupGlobalSearch();
  setupInvoiceListeners();

  // Initialize all sub-modules
  initDashboard();
  initOrders();
  initInventory();
  initDealers();
  initCalculator();
  initSettings();
  initWhatsApp();
  initSalesCalendar();
  initAssistant();
  initMonthlyReport();
  initLicenseUI();
  initRateManager();
  MobileSync.init();

  setupGlobalShortcuts();
  setupResetDataSecurity();
});

function initTheme() {
  const savedTheme = localStorage.getItem('nandi_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);
  updateThemeIcon(savedTheme);

  const themeToggleBtn = document.getElementById('btn-toggle-theme');
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('nandi_theme', next);
      updateThemeIcon(next);
      if (typeof window.renderBrandVelocityHub === 'function') {
        window.renderBrandVelocityHub();
      }
      window.showToast(`Switched to ${next.toUpperCase()} theme mode`, 'info');
    });
  }
}

function updateThemeIcon(theme) {
  const themeToggleBtn = document.getElementById('btn-toggle-theme');
  if (themeToggleBtn) {
    themeToggleBtn.innerHTML = theme === 'dark' ? '☀️' : '🌙';
    themeToggleBtn.title = `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`;
  }
}

function setupNavigation() {
  const navItems = document.querySelectorAll('.nav-item[data-tab]');
  const tabContents = document.querySelectorAll('.tab-content');

  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const targetTab = item.getAttribute('data-tab');

      navItems.forEach(nav => nav.classList.remove('active'));
      item.classList.add('active');

      tabContents.forEach(tab => {
        if (tab.id === `view-${targetTab}`) {
          tab.classList.add('active');
        } else {
          tab.classList.remove('active');
        }
      });

      if (targetTab === 'daily-sales') {
        renderSalesCalendar();
      }

      // Close mobile sidebar if open
      const sidebar = document.getElementById('sidebar');
      if (sidebar) sidebar.classList.remove('mobile-open');

      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  // Mobile drawer toggle
  const mobileToggle = document.getElementById('btn-mobile-toggle');
  const sidebar = document.getElementById('sidebar');
  if (mobileToggle && sidebar) {
    mobileToggle.addEventListener('click', () => {
      sidebar.classList.toggle('mobile-open');
    });
  }

}

function setupGlobalSearch() {
  const searchInput = document.getElementById('global-search-input');
  if (!searchInput) return;

  let globalSearchTimer = null;
  searchInput.addEventListener('input', (e) => {
    const val = e.target.value;
    clearTimeout(globalSearchTimer);
    globalSearchTimer = setTimeout(() => {
      const q = (val || '').trim().toLowerCase();
      if (!q) return;

      // Match dynamically against active cement brands, order IDs, vehicle plates, or dealer names
      const state = store.getState();
      const dynamicBrands = [...new Set((state.spotPrices || []).map(sp => (sp.brand || '').toLowerCase()).filter(Boolean))];
      const matchesBrand = dynamicBrands.some(b => q.includes(b) || b.includes(q));
      const matchesOrderRecord = (state.orders || []).some(o =>
        (o.id || '').toLowerCase().includes(q) ||
        (o.dealerName || '').toLowerCase().includes(q) ||
        (o.brand || '').toLowerCase().includes(q) ||
        (o.truckNo || '').toLowerCase().includes(q)
      );
      const matchesDealerRecord = (state.dealers || []).some(d =>
        (d.name || '').toLowerCase().includes(q) ||
        (d.city || '').toLowerCase().includes(q)
      );

      if (q.startsWith('ord') || q.startsWith('inv') || /^[a-z]{2}[-\s]?\d{1,2}/i.test(q) || matchesBrand || matchesOrderRecord) {
        const orderTab = document.querySelector('[data-tab="orders"]');
        if (orderTab && !orderTab.classList.contains('active')) {
          orderTab.click();
        }
        const orderSearch = document.getElementById('order-search-input');
        if (orderSearch) {
          orderSearch.value = q;
          orderSearch.dispatchEvent(new Event('input'));
        }
      } else if (matchesDealerRecord) {
        const dealerTab = document.querySelector('[data-tab="dealers"]');
        if (dealerTab && !dealerTab.classList.contains('active')) {
          dealerTab.click();
        }
        const dealerSearch = document.getElementById('dealers-search-input');
        if (dealerSearch) {
          dealerSearch.value = q;
          dealerSearch.dispatchEvent(new Event('input'));
        }
      }
    }, 150);
  });
}

function setupGlobalShortcuts() {
  document.addEventListener('keydown', (e) => {
    // ESC to close any modal
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
    }

    // '/' to focus search if not in an input
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      e.preventDefault();
      const search = document.getElementById('global-search-input');
      if (search) search.focus();
    }
  });
}

function setupResetDataSecurity() {
  const modal = document.getElementById('reset-password-modal');
  const form = document.getElementById('reset-password-form');
  const input = document.getElementById('reset-passcode-input');
  const errorMsg = document.getElementById('reset-passcode-error');
  const closeBtn = document.getElementById('btn-close-reset-modal');
  const cancelBtn = document.getElementById('btn-cancel-reset-modal');
  const sidebarResetBtn = document.getElementById('btn-clear-business-data');
  const settingsResetBtn = document.getElementById('btn-settings-reset-data');

  if (!modal) return;

  const openModal = () => {
    modal.classList.add('active');
    if (input) {
      input.value = '';
      input.classList.remove('shake');
      setTimeout(() => input.focus(), 50);
    }
    if (errorMsg) errorMsg.style.display = 'none';
  };

  const closeModal = () => {
    modal.classList.remove('active');
    if (input) input.value = '';
    if (errorMsg) errorMsg.style.display = 'none';
  };

  if (sidebarResetBtn) sidebarResetBtn.addEventListener('click', openModal);
  if (settingsResetBtn) settingsResetBtn.addEventListener('click', openModal);
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const enteredCode = (input?.value || '').trim();

      if (!enteredCode) {
        if (errorMsg) {
          errorMsg.textContent = 'Passcode is required to authorize data reset.';
          errorMsg.style.display = 'block';
        }
        if (input) {
          input.classList.remove('shake');
          void input.offsetWidth;
          input.classList.add('shake');
          input.focus();
        }
        return;
      }

      try {
        const result = await store.clearAllData(true, enteredCode);
        if (result && result.error) {
          if (errorMsg) {
            errorMsg.textContent = result.error;
            errorMsg.style.display = 'block';
          }
          if (input) {
            input.classList.remove('shake');
            void input.offsetWidth;
            input.classList.add('shake');
            input.select();
          }
          window.showToast(`Reset Denied: ${result.error}`, 'danger');
          return;
        }
        closeModal();
        window.showToast('All transaction & stock data cleared successfully!', 'success');
      } catch (err) {
        console.error('Error during data reset:', err);
        window.showToast('Failed to reset data. Please check server logs.', 'danger');
      }
    });
  }
}
