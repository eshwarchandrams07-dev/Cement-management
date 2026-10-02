/**
 * Nandi Traders - Firm Settings & Company Profile Controller
 * Allows editing company trading firm name, GSTIN, registered address, bank details, and invoice terms.
 */

import { store } from './state.js';

export function initSettings() {
  renderSettingsForm();
  store.subscribe(renderSettingsForm);
  setupSettingsListeners();
}

export function renderSettingsForm() {
  const state = store.getState();
  const s = state.settings;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val || '';
  };

  setVal('set-company-name', s.companyName);
  setVal('set-tagline', s.tradeTagline);
  setVal('set-gstin', s.gstin);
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

  // Update Live Preview Card
  const prevName = document.getElementById('prev-company-name');
  if (prevName) prevName.textContent = s.companyName;

  const prevTagline = document.getElementById('prev-company-tagline');
  if (prevTagline) prevTagline.textContent = s.tradeTagline;

  const prevGstin = document.getElementById('prev-company-gstin');
  if (prevGstin) prevGstin.textContent = s.gstin;

  const prevAddress = document.getElementById('prev-company-address');
  if (prevAddress) prevAddress.textContent = s.address;

  const prevBank = document.getElementById('prev-company-bank');
  if (prevBank) prevBank.textContent = `${s.bankName} • A/C: ${s.accountNumber} • IFSC: ${s.ifscCode}`;
}

function setupSettingsListeners() {
  const form = document.getElementById('firm-settings-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();

      const newSettings = {
        companyName: document.getElementById('set-company-name')?.value.trim() || 'Nandi Traders',
        tradeTagline: document.getElementById('set-tagline')?.value.trim() || 'Authorised Distributors for ACC, Ramco, Priya & Zuari Cement',
        gstin: document.getElementById('set-gstin')?.value.trim().toUpperCase() || '29AAACV9821L1Z4',
        stateCode: document.getElementById('set-state-code')?.value.trim() || '29-Karnataka',
        pan: document.getElementById('set-pan')?.value.trim().toUpperCase() || 'AAACV9821L',
        email: document.getElementById('set-email')?.value.trim() || 'billing@nanditraders.com',
        phone: document.getElementById('set-phone')?.value.trim() || '+91 80 2839 4410',
        address: document.getElementById('set-address')?.value.trim() || 'Plot 14-B, Logistic Freight Corridor, Industrial Suburb, Bangalore - 560058',
        bankName: document.getElementById('set-bank-name')?.value.trim() || 'HDFC Bank',
        accountNumber: document.getElementById('set-account-no')?.value.trim() || '50200084920199',
        ifscCode: document.getElementById('set-ifsc')?.value.trim().toUpperCase() || 'HDFC0000240',
        branchName: document.getElementById('set-branch')?.value.trim() || 'Indiranagar Branch, Bangalore',
        termsAndConditions: document.getElementById('set-terms')?.value.trim() || ''
      };

      store.updateSettings(newSettings);
      window.showToast('Trading firm profile & GST details updated successfully!', 'success');
    });
  }

  // Live typing preview
  const liveInputs = ['set-company-name', 'set-tagline', 'set-gstin', 'set-address', 'set-bank-name', 'set-account-no', 'set-ifsc'];
  liveInputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        const companyName = document.getElementById('set-company-name')?.value || '';
        const tagline = document.getElementById('set-tagline')?.value || '';
        const gstin = document.getElementById('set-gstin')?.value || '';
        const address = document.getElementById('set-address')?.value || '';
        const bank = document.getElementById('set-bank-name')?.value || '';
        const acct = document.getElementById('set-account-no')?.value || '';
        const ifsc = document.getElementById('set-ifsc')?.value || '';

        const prevName = document.getElementById('prev-company-name');
        if (prevName) prevName.textContent = companyName;

        const prevTagline = document.getElementById('prev-company-tagline');
        if (prevTagline) prevTagline.textContent = tagline;

        const prevGstin = document.getElementById('prev-company-gstin');
        if (prevGstin) prevGstin.textContent = gstin;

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

