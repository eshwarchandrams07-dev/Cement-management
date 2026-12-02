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

import { getDataDir, getLicenseFilePath, getTrialStampPath, getInstallInitPath } from './paths.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = getDataDir();
const LICENSE_FILE = getLicenseFilePath();
const TRIAL_FILE = getTrialStampPath();

// 🔐 Embed the Ed25519 Public Key (Matches your cloud licensing server)
const LICENSE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAJ8zUe1K1E16QksTkR3hEJ2XBMUTHkOKyyUfuNsW6Yw0=
-----END PUBLIC KEY-----`;

// Grace period configuration
export const GRACE_PERIOD_DAYS = 7;
export const TRIAL_PERIOD_DAYS = 0; // 0-Day Initial Trial out of the box (requires admin-issued 14-day trial or commercial license)

/**
 * Evaluate plan features (2-Tier Commercial Model):
 * 1. Normal Plan: Core billing, ledger, stock, WhatsApp reminders (AI & Online Cloud Backup locked)
 * 2. AI + Online Backup Plan: Everything in Normal + AI Assistant + Auto Google Drive/OneDrive Backup
 * 3. Trial: All features fully unlocked for evaluation
 */
export function getPlanFeatures(planName = '', isTrial = false) {
  if (isTrial) {
    return {
      hasAI: true,
      hasCloudBackup: true,
      tier: 'TRIAL',
      tierLabel: 'TRIAL (All Features Unlocked)'
    };
  }

  const p = (planName || '').toLowerCase().trim();
  const isPro = p.includes('ai') || 
                p.includes('backup') || 
                p.includes('cloud') || 
                p.includes('pro') || 
                p.includes('smart') || 
                p.includes('plus') || 
                p.includes('enterprise');

  if (isPro) {
    return {
      hasAI: true,
      hasCloudBackup: true,
      tier: 'PRO',
      tierLabel: 'AI + Online Backup Plan'
    };
  }

  return {
    hasAI: false,
    hasCloudBackup: false,
    tier: 'NORMAL',
    tierLabel: 'Normal Plan'
  };
}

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
 * Parse a SQLite UTC timestamp ('YYYY-MM-DD HH:MM:SS') or ISO string safely to epoch ms.
 */
function parseDbTimestampMs(raw) {
  if (!raw || typeof raw !== 'string') return NaN;
  const s = raw.trim();
  if (!s) return NaN;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)) {
    return Date.parse(s.replace(' ', 'T') + 'Z');
  }
  return Date.parse(s);
}

/**
 * Detect time tampering by comparing current system clock with database records.
 * Returns true if system clock appears rolled back.
 * Note: Pre-orders (is_preorder = 1) intentionally carry future delivery dates and are excluded from order_date checks.
 */
export function isClockTampered() {
  try {
    const now = Date.now();

    // 1. High-water mark from non-preorder Orders and actual creation timestamps
    const orderRow = db.prepare('SELECT MAX(order_date) as maxDate FROM orders WHERE COALESCE(is_preorder, 0) = 0').get();
    if (orderRow && orderRow.maxDate) {
      const latestOrderTime = new Date(orderRow.maxDate).getTime();
      // Allow 24h timezone flexibility; if system clock is >24h earlier than a dispatched order, it is tampered
      if (!isNaN(latestOrderTime) && now < latestOrderTime - (24 * 60 * 60 * 1000)) {
        return true;
      }
    }

    const orderCreatedRow = db.prepare('SELECT MAX(created_at) as maxCreated FROM orders').get();
    if (orderCreatedRow && orderCreatedRow.maxCreated) {
      const latestCreatedMs = parseDbTimestampMs(orderCreatedRow.maxCreated);
      if (!isNaN(latestCreatedMs) && now < latestCreatedMs - (24 * 60 * 60 * 1000)) {
        return true;
      }
    }

    // 2. High-water mark from Payments ledger
    const payRow = db.prepare('SELECT MAX(payment_date) as maxDate, MAX(created_at) as maxCreated FROM payments').get();
    if (payRow && payRow.maxDate) {
      const latestPayTime = new Date(payRow.maxDate).getTime();
      if (!isNaN(latestPayTime) && now < latestPayTime - (24 * 60 * 60 * 1000)) {
        return true;
      }
    }
    if (payRow && payRow.maxCreated) {
      const latestPayCreatedMs = parseDbTimestampMs(payRow.maxCreated);
      if (!isNaN(latestPayCreatedMs) && now < latestPayCreatedMs - (24 * 60 * 60 * 1000)) {
        return true;
      }
    }

    // 3. Hidden monotonic trial/license file stamp
    if (fs.existsSync(TRIAL_FILE)) {
      const stamp = parseInt(fs.readFileSync(TRIAL_FILE, 'utf8'), 10);
      if (!isNaN(stamp) && now < stamp - (12 * 60 * 60 * 1000)) {
        return true;
      }
    }

    // Update monotonic stamp
    fs.writeFileSync(TRIAL_FILE, String(now), 'utf8');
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
  const trialRecordPath = getInstallInitPath();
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
      daysRemaining: 0,
      hasAI: false,
      hasCloudBackup: false,
      tier: 'LOCKED',
      tierLabel: 'Locked (Clock Tampered)'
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
          daysRemaining: 0,
          hasAI: false,
          hasCloudBackup: false,
          tier: 'LOCKED',
          tierLabel: 'Locked (Invalid License)'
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
          daysRemaining: 0,
          hasAI: false,
          hasCloudBackup: false,
          tier: 'LOCKED',
          tierLabel: 'Locked (Device Mismatch)'
        };
      }

      const isTrial = Boolean(data.isTrial || (data.plan && data.plan.toLowerCase().includes('trial')));
      const planFeatures = getPlanFeatures(data.plan, isTrial);
      const resolvedLicenseKey = data.licenseKey || (isTrial ? 'TRIAL-KEY' : (data.issuedAt ? `LIC-${String(data.issuedAt).slice(-6)}` : 'ACTIVE-KEY'));
      const expiryDate = new Date(data.expiresAt);
      if (isNaN(expiryDate.getTime())) {
        return {
          state: 'CORRUPTED',
          canRead: true,
          canWrite: false,
          message: 'License certificate has an invalid expiration timestamp. Please reactivate with a valid key.',
          hwid,
          daysRemaining: 0,
          hasAI: false,
          hasCloudBackup: false,
          tier: 'LOCKED',
          tierLabel: 'Locked (Invalid License)'
        };
      }
      const now = new Date();
      const diffMs = expiryDate.getTime() - now.getTime();
      const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));

      // Active state (Commercial Subscription or Admin-Issued Trial License)
      if (diffMs > 0) {
        return {
          state: isTrial ? 'TRIAL' : 'ACTIVE',
          canRead: true,
          canWrite: true,
          plan: isTrial ? 'TRIAL' : (data.plan || 'Standard Commercial'),
          customerName: data.customerName || (isTrial ? 'Trial Licensee' : 'Registered Licensee'),
          licenseKey: resolvedLicenseKey,
          expiresAt: data.expiresAt,
          daysRemaining,
          hwid,
          isGracePeriod: false,
          isTrial,
          hasAI: planFeatures.hasAI,
          hasCloudBackup: planFeatures.hasCloudBackup,
          tier: planFeatures.tier,
          tierLabel: planFeatures.tierLabel,
          message: isTrial
            ? `TRIAL Active (${daysRemaining} day(s) left)`
            : `Active subscription (${daysRemaining} days remaining)`
        };
      }

      // Grace period (only for full commercial subscriptions, not trial licenses)
      if (!isTrial) {
        const graceEndMs = expiryDate.getTime() + (GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000);
        if (now.getTime() < graceEndMs) {
          const graceDaysLeft = Math.ceil((graceEndMs - now.getTime()) / (1000 * 60 * 60 * 24));
          return {
            state: 'GRACE_PERIOD',
            canRead: true,
            canWrite: true, // Still allows billing during grace window
            plan: data.plan,
            customerName: data.customerName,
            licenseKey: resolvedLicenseKey,
            expiresAt: data.expiresAt,
            daysRemaining: 0,
            graceDaysRemaining: graceDaysLeft,
            hwid,
            isGracePeriod: true,
            isTrial: false,
            hasAI: planFeatures.hasAI,
            hasCloudBackup: planFeatures.hasCloudBackup,
            tier: planFeatures.tier,
            tierLabel: planFeatures.tierLabel,
            message: `Subscription expired! Grace period active: ${graceDaysLeft} day(s) left to renew before read-only mode.`
          };
        }
      }

      // Past grace period or expired trial -> Read-Only Mode (Data is NEVER deleted or locked)
      return {
        state: 'EXPIRED_READONLY',
        canRead: true,
        canWrite: false,
        plan: isTrial ? 'TRIAL Expired' : data.plan,
        customerName: data.customerName,
        licenseKey: resolvedLicenseKey,
        expiresAt: data.expiresAt,
        daysRemaining: 0,
        hwid,
        isGracePeriod: false,
        isTrial,
        hasAI: false,
        hasCloudBackup: false,
        tier: planFeatures.tier,
        tierLabel: planFeatures.tierLabel,
        message: isTrial
          ? 'TRIAL license has expired. Enter a commercial license key to continue billing.'
          : 'Subscription expired. Read-only mode active: you can view, print, and export all records. Renew to create new orders.'
      };
    } catch (err) {
      console.warn('[LicenseGuard] Error reading license file:', err.message);
    }
  }

  // 3. Fallback: 0-Day Initial Trial (Out of the box without license key)
  const installTime = getOrCreateTrialStartDate();
  const trialEndMs = installTime + (TRIAL_PERIOD_DAYS * 24 * 60 * 60 * 1000);
  const trialDiffMs = trialEndMs - Date.now();
  const trialDaysLeft = Math.max(0, Math.ceil(trialDiffMs / (1000 * 60 * 60 * 24)));

  if (TRIAL_PERIOD_DAYS > 0 && trialDiffMs > 0) {
    return {
      state: 'TRIAL',
      canRead: true,
      canWrite: true,
      plan: `${TRIAL_PERIOD_DAYS}-Day Free Trial`,
      customerName: 'Trial User',
      licenseKey: null,
      expiresAt: new Date(trialEndMs).toISOString(),
      daysRemaining: trialDaysLeft,
      hwid,
      isGracePeriod: false,
      isTrial: true,
      hasAI: true,
      hasCloudBackup: true,
      tier: 'TRIAL',
      tierLabel: 'Free Trial',
      message: `Free Trial Active (${trialDaysLeft} day(s) left)`
    };
  }

  return {
    state: 'EXPIRED_READONLY',
    canRead: true,
    canWrite: false,
    plan: '0-Day Trial (Activation Required)',
    customerName: 'Unlicensed User',
    licenseKey: null,
    expiresAt: null,
    daysRemaining: 0,
    hwid,
    isGracePeriod: false,
    isTrial: true,
    hasAI: false,
    hasCloudBackup: false,
    tier: 'UNLICENSED',
    tierLabel: 'Unlicensed',
    message: 'Initial trial period is 0 days. Enter your trial or commercial license key to unlock billing.'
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
 * Gatekeeper for AI operations (exclusive to AI + Online Backup Plan & Trials)
 */
export function assertCanUseAI() {
  const status = getLicenseStatus();
  if (!status.canWrite) {
    const err = new Error(status.message || 'License write access required.');
    err.code = 'WRITE_RESTRICTED';
    throw err;
  }
  if (!status.hasAI) {
    const err = new Error('AI Business Assistant is exclusive to the AI + Online Backup Plan. Upgrade your license key to unlock.');
    err.code = 'PLAN_UPGRADE_REQUIRED';
    err.feature = 'AI';
    throw err;
  }
  return true;
}

/**
 * Gatekeeper for automated cloud drive backup operations
 */
export function assertCanUseCloudBackup() {
  const status = getLicenseStatus();
  if (!status.hasCloudBackup) {
    const err = new Error('Automated Online Cloud Backup is exclusive to the AI + Online Backup Plan. Upgrade your license key to unlock.');
    err.code = 'PLAN_UPGRADE_REQUIRED';
    err.feature = 'CLOUD_BACKUP';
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

/**
 * Get installed raw license token structure
 */
export function getInstalledLicenseToken() {
  if (fs.existsSync(LICENSE_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(LICENSE_FILE, 'utf8'));
    } catch (_) {
      return null;
    }
  }
  return null;
}

/**
 * Synchronize license with remote serverless Cloudflare licensing worker
 * (Falls back smoothly if offline or server is unreachable)
 */
export async function syncWithCloudServer(cloudUrl) {
  if (!cloudUrl) {
    return { success: false, reason: 'NO_CLOUD_URL', message: 'No cloud licensing URL configured' };
  }

  try {
    const hwid = getMachineHWID();
    const token = getInstalledLicenseToken();

    const targetUrl = `${cloudUrl.replace(/\/+$/, '')}/api/license/verify`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hwid, token }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      return { success: false, reason: `HTTP_${res.status}`, message: `Cloud server returned HTTP ${res.status}` };
    }

    const data = await res.json();
    if (data.latestToken && data.valid) {
      const updatedStatus = saveLicenseToken(data.latestToken);
      return { success: true, updated: true, status: updatedStatus, message: 'Subscription renewed from cloud server!' };
    }

    return {
      success: true,
      updated: false,
      valid: data.valid,
      status: getLicenseStatus(),
      message: data.valid ? 'License is up to date.' : (data.error || 'License not active in cloud.')
    };
  } catch (err) {
    return {
      success: false,
      offline: true,
      reason: err.message,
      status: getLicenseStatus(),
      message: 'Cloud sync offline: continuing with local cryptographic verification.'
    };
  }
}

