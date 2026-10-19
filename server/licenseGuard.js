/**
 * Nandi Traders - Commercial License Guard & Anti-Tamper Engine
 * Handles cryptographic license verification (Ed25519), machine fingerprinting,
 * subscription state evaluation, and time-tamper defense.
 * Zero external dependencies — powered strictly by Node.js native crypto, os, and fs.
 */

import crypto from 'node:crypto';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
const LICENSE_FILE = path.join(DATA_DIR, 'license.json');
const TRIAL_FILE = path.join(DATA_DIR, '.trial_stamp');

// 🔐 Embed the Ed25519 Public Key (Matches your cloud licensing server)
const LICENSE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAJ8zUe1K1E16QksTkR3hEJ2XBMUTHkOKyyUfuNsW6Yw0=
-----END PUBLIC KEY-----`;

// Grace period configuration
export const GRACE_PERIOD_DAYS = 7;
export const TRIAL_PERIOD_DAYS = 14;

/**
 * Generate unique Hardware Fingerprint (HWID)
 * Bound to CPU architecture, motherboard, hostname, and physical network adapters.
 */
export function getMachineHWID() {
  const networkInterfaces = os.networkInterfaces();
  const macs = [];
  for (const key of Object.keys(networkInterfaces)) {
    for (const net of networkInterfaces[key] || []) {
      if (net.mac && net.mac !== '00:00:00:00:00:00' && !net.internal) {
        macs.push(net.mac);
      }
    }
  }
  macs.sort();

  const rawFingerprint = [
    os.platform(),
    os.arch(),
    os.cpus()[0]?.model || 'generic_cpu',
    os.hostname(),
    macs[0] || 'no_mac'
  ].join('|');

  return crypto.createHash('sha256').update(rawFingerprint).digest('hex');
}

/**
 * Detect time tampering by comparing current system clock with database records.
 * Returns true if system clock appears rolled back.
 */
export function isClockTampered() {
  try {
    // 1. High-water mark from Orders table
    const orderRow = db.prepare('SELECT MAX(order_date) as maxDate FROM orders').get();
    if (orderRow && orderRow.maxDate) {
      const latestOrderTime = new Date(orderRow.maxDate).getTime();
      // Allow 24h timezone flexibility; if system clock is >24h earlier than an existing order, it is tampered
      if (!isNaN(latestOrderTime) && Date.now() < latestOrderTime - (24 * 60 * 60 * 1000)) {
        return true;
      }
    }

    // 2. High-water mark from Payments ledger
    const payRow = db.prepare('SELECT MAX(payment_date) as maxDate FROM payments').get();
    if (payRow && payRow.maxDate) {
      const latestPayTime = new Date(payRow.maxDate).getTime();
      if (!isNaN(latestPayTime) && Date.now() < latestPayTime - (24 * 60 * 60 * 1000)) {
        return true;
      }
    }

    // 3. Hidden monotonic trial/license file stamp
    if (fs.existsSync(TRIAL_FILE)) {
      const stamp = parseInt(fs.readFileSync(TRIAL_FILE, 'utf8'), 10);
      if (!isNaN(stamp) && Date.now() < stamp - (12 * 60 * 60 * 1000)) {
        return true;
      }
    }

    // Update monotonic stamp
    fs.writeFileSync(TRIAL_FILE, String(Date.now()), 'utf8');
    return false;
  } catch (err) {
    console.warn('[LicenseGuard] Clock check warning:', err.message);
    return false;
  }
}

/**
 * Verify a cryptographic Ed25519 signature
 */
export function verifySignature(payloadString, signatureBase64) {
  try {
    const verifier = crypto.createVerify('sha512');
    verifier.update(payloadString);
    verifier.end();
    return crypto.verify(
      null,
      Buffer.from(payloadString, 'utf8'),
      LICENSE_PUBLIC_KEY,
      Buffer.from(signatureBase64, 'base64')
    );
  } catch (err) {
    return false;
  }
}

/**
 * Get First Run / Trial Start Date
 */
function getOrCreateTrialStartDate() {
  const trialRecordPath = path.join(DATA_DIR, '.install_init');
  if (!fs.existsSync(trialRecordPath)) {
    const now = Date.now();
    fs.writeFileSync(trialRecordPath, String(now), 'utf8');
    return now;
  }
  const parsed = parseInt(fs.readFileSync(trialRecordPath, 'utf8'), 10);
  return isNaN(parsed) ? Date.now() : parsed;
}

/**
 * Read and validate the local license file
 */
export function getLicenseStatus() {
  const hwid = getMachineHWID();

  // 1. Check for clock manipulation
  if (isClockTampered()) {
    return {
      state: 'TAMPERED',
      canRead: true,
      canWrite: false,
      message: 'System clock has been set backward. Please correct your system time to resume billing.',
      hwid,
      daysRemaining: 0
    };
  }

  // 2. Check for installed license file
  if (fs.existsSync(LICENSE_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(LICENSE_FILE, 'utf8'));
      const { payload, signature } = raw;

      if (!payload || !signature) {
        throw new Error('Malformed license token structure');
      }

      const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
      const isValidSig = verifySignature(payloadStr, signature);

      if (!isValidSig) {
        return {
          state: 'CORRUPTED',
          canRead: true,
          canWrite: false,
          message: 'License certificate is invalid or has been altered. Please reactivate with a valid key.',
          hwid,
          daysRemaining: 0
        };
      }

      const data = typeof payload === 'string' ? JSON.parse(payload) : payload;

      // Check HWID binding (if bound to a specific hardware ID)
      if (data.hwid && data.hwid !== '*' && data.hwid !== hwid) {
        return {
          state: 'DEVICE_MISMATCH',
          canRead: true,
          canWrite: false,
          message: 'License key is registered to another device. Transfer license or upgrade devices.',
          hwid,
          daysRemaining: 0
        };
      }

      const expiryDate = new Date(data.expiresAt);
      const now = new Date();
      const diffMs = expiryDate.getTime() - now.getTime();
      const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

      // Active state
      if (diffMs > 0) {
        return {
          state: 'ACTIVE',
          canRead: true,
          canWrite: true,
          plan: data.plan || 'Standard Business',
          customerName: data.customerName || 'Registered Licensee',
          licenseKey: data.licenseKey,
          expiresAt: data.expiresAt,
          daysRemaining,
          hwid,
          isGracePeriod: false,
          message: `Active subscription (${daysRemaining} days remaining)`
        };
      }

      // Grace period (within GRACE_PERIOD_DAYS after expiry)
      const graceEndMs = expiryDate.getTime() + (GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000);
      if (now.getTime() < graceEndMs) {
        const graceDaysLeft = Math.ceil((graceEndMs - now.getTime()) / (1000 * 60 * 60 * 24));
        return {
          state: 'GRACE_PERIOD',
          canRead: true,
          canWrite: true, // Still allows billing during grace window
          plan: data.plan,
          customerName: data.customerName,
          licenseKey: data.licenseKey,
          expiresAt: data.expiresAt,
          daysRemaining: 0,
          graceDaysRemaining: graceDaysLeft,
          hwid,
          isGracePeriod: true,
          message: `Subscription expired! Grace period active: ${graceDaysLeft} day(s) left to renew before read-only mode.`
        };
      }

      // Past grace period -> Read-Only Mode (Data is NEVER deleted or locked)
      return {
        state: 'EXPIRED_READONLY',
        canRead: true,
        canWrite: false,
        plan: data.plan,
        customerName: data.customerName,
        licenseKey: data.licenseKey,
        expiresAt: data.expiresAt,
        daysRemaining: 0,
        hwid,
        isGracePeriod: false,
        message: 'Subscription expired. Read-only mode active: you can view, print, and export all records. Renew to create new orders.'
      };
    } catch (err) {
      console.warn('[LicenseGuard] Error reading license file:', err.message);
    }
  }

  // 3. Fallback: Local Free Trial (14 days from install)
  const installTime = getOrCreateTrialStartDate();
  const trialEndMs = installTime + (TRIAL_PERIOD_DAYS * 24 * 60 * 60 * 1000);
  const trialDiffMs = trialEndMs - Date.now();
  const trialDaysLeft = Math.max(0, Math.ceil(trialDiffMs / (1000 * 60 * 60 * 24)));

  if (trialDiffMs > 0) {
    return {
      state: 'TRIAL',
      canRead: true,
      canWrite: true,
      plan: '14-Day Free Trial',
      customerName: 'Trial User',
      licenseKey: null,
      expiresAt: new Date(trialEndMs).toISOString(),
      daysRemaining: trialDaysLeft,
      hwid,
      isGracePeriod: false,
      message: `Free Trial Active (${trialDaysLeft} day(s) left)`
    };
  }

  return {
    state: 'EXPIRED_READONLY',
    canRead: true,
    canWrite: false,
    plan: 'Trial Expired',
    customerName: 'Trial User',
    licenseKey: null,
    expiresAt: new Date(trialEndMs).toISOString(),
    daysRemaining: 0,
    hwid,
    isGracePeriod: false,
    message: 'Free trial has ended. Existing data is safe in read-only mode. Enter a license key to continue billing.'
  };
}

/**
 * Gatekeeper for write operations.
 * Throws or returns an error object if write is restricted.
 */
export function assertCanWrite() {
  const status = getLicenseStatus();
  if (!status.canWrite) {
    const err = new Error(status.message);
    err.code = 'WRITE_RESTRICTED';
    err.licenseState = status.state;
    err.readOnly = true;
    throw err;
  }
  return true;
}

/**
 * Install / Activate a license token payload
 */
export function saveLicenseToken(tokenData) {
  let parsed = tokenData;
  if (typeof tokenData === 'string') {
    parsed = JSON.parse(tokenData);
  }

  const { payload, signature } = parsed;
  if (!payload || !signature) {
    throw new Error('Invalid license token: missing payload or signature');
  }

  const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const isValid = verifySignature(payloadStr, signature);

  if (!isValid) {
    throw new Error('Cryptographic signature verification failed: invalid or tampered license');
  }

  // Ensure data dir exists and save
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  fs.writeFileSync(LICENSE_FILE, JSON.stringify(parsed, null, 2), 'utf8');
  return getLicenseStatus();
}

/**
 * Remove / Deactivate license from this machine
 */
export function removeLicense() {
  if (fs.existsSync(LICENSE_FILE)) {
    fs.unlinkSync(LICENSE_FILE);
  }
  return getLicenseStatus();
}
