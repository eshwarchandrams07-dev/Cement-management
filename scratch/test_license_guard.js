/**
 * Automated Test Suite for License Guard & Anti-Tamper Engine
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getMachineHWID,
  getLicenseStatus,
  saveLicenseToken,
  removeLicense,
  assertCanWrite,
  isClockTampered,
  GRACE_PERIOD_DAYS
} from '../server/licenseGuard.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
const LICENSE_FILE = path.join(DATA_DIR, 'license.json');

// Test Private Key (Corresponding to the public key in licenseGuard.js)
const TEST_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----
MC4CAQAwBQYDK2VwBCIEIPAqBKhjRyilqCqRrMVzngqsJOujN2uMizf2uKSAudKw
-----END PRIVATE KEY-----`;

function generateSignedToken(payloadObject) {
  const payloadStr = JSON.stringify(payloadObject);
  const signature = crypto.sign(null, Buffer.from(payloadStr, 'utf8'), TEST_PRIVATE_KEY).toString('base64');
  return {
    payload: payloadObject,
    signature: signature
  };
}

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failed++;
  }
}

async function runLicenseTests() {
  console.log('🧪 Starting License Guard Unit Tests...\n');

  // Backup existing license if any
  let backupLicense = null;
  if (fs.existsSync(LICENSE_FILE)) {
    backupLicense = fs.readFileSync(LICENSE_FILE, 'utf8');
  }

  try {
    // Test 1: Hardware ID
    const hwid = getMachineHWID();
    assert(typeof hwid === 'string' && hwid.length === 64, `Generated 64-char SHA256 Hardware ID: ${hwid.slice(0, 16)}...`);

    // Clean slate: remove existing license file
    removeLicense();

    // Test 2: 0-Day Initial Trial State (Out of the box without license key)
    const initialStatus = getLicenseStatus();
    assert(initialStatus.state === 'EXPIRED_READONLY', `Initial status is unlicensed/read-only: state=${initialStatus.state}`);
    assert(initialStatus.canRead === true, 'Initial status allows reading data');
    assert(initialStatus.canWrite === false, 'Initial status blocks creating orders (0-day initial trial)');
    assert(initialStatus.daysRemaining === 0, 'Initial status has 0 days remaining');

    // Test 2b: Activate an Admin-Issued 14-Day Trial License
    const trialExpiry = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
    const trialToken = generateSignedToken({
      licenseKey: 'NT-TRIAL-14D',
      customerName: 'Trial Contractor',
      plan: '14-Day Trial License',
      expiresAt: trialExpiry,
      hwid: hwid,
      isTrial: true,
      maxDevices: 1
    });

    const trialStatus = saveLicenseToken(trialToken);
    assert(trialStatus.state === 'TRIAL', 'Valid 14-day trial token successfully activated (state=TRIAL)');
    assert(trialStatus.canWrite === true, '14-day trial permits write operations');
    assert(trialStatus.daysRemaining >= 13, `Calculated correct trial remaining days: ${trialStatus.daysRemaining}`);
    removeLicense(); // Reset back to clean state

    // Test 3: Activate a Valid Paid Annual License
    const validExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const validToken = generateSignedToken({
      licenseKey: 'NT-PRO-2026-X8912',
      customerName: 'Shri Balaji Cement Traders',
      plan: 'Enterprise Pro (Annual)',
      expiresAt: validExpiry,
      hwid: hwid,
      maxDevices: 2
    });

    const activeStatus = saveLicenseToken(validToken);
    assert(activeStatus.state === 'ACTIVE', 'Valid signed token successfully activated (state=ACTIVE)');
    assert(activeStatus.canWrite === true, 'Active subscription permits write operations');
    assert(activeStatus.daysRemaining >= 364, `Calculated correct remaining days: ${activeStatus.daysRemaining}`);
    assert(activeStatus.customerName === 'Shri Balaji Cement Traders', 'Loaded licensee name correctly');

    // Test 4: Tampered License Token (Altering expiration date)
    const tamperedToken = {
      payload: {
        ...validToken.payload,
        expiresAt: new Date(Date.now() + 5000 * 24 * 60 * 60 * 1000).toISOString() // Forged 15 years in future!
      },
      signature: validToken.signature // Signature does not match new forged payload
    };

    let caughtTamper = false;
    try {
      saveLicenseToken(tamperedToken);
    } catch (err) {
      caughtTamper = true;
    }
    assert(caughtTamper, 'Tampered payload rejected during activation (crypto verification failed)');

    // Test 5: Device Mismatch (Bound to another computer)
    const otherDeviceToken = generateSignedToken({
      licenseKey: 'NT-PRO-2026-OTHER',
      customerName: 'Different Shop',
      plan: 'Single Device',
      expiresAt: validExpiry,
      hwid: 'deadbeef00000000000000000000000000000000000000000000000000000000'
    });
    saveLicenseToken(otherDeviceToken);
    const mismatchStatus = getLicenseStatus();
    assert(mismatchStatus.state === 'DEVICE_MISMATCH', 'License bound to different hardware ID is flagged as DEVICE_MISMATCH');
    assert(mismatchStatus.canWrite === false, 'Device mismatch blocks write operations');
    assert(mismatchStatus.canRead === true, 'Device mismatch still allows data reading (read-only protection)');

    // Test 6: Expired Subscription within 7-Day Grace Period
    const justExpired = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(); // Expired 2 days ago
    const graceToken = generateSignedToken({
      licenseKey: 'NT-PRO-2026-GRACE',
      customerName: 'Apex Infra',
      plan: 'Monthly Plan',
      expiresAt: justExpired,
      hwid: hwid
    });
    saveLicenseToken(graceToken);
    const graceStatus = getLicenseStatus();
    assert(graceStatus.state === 'GRACE_PERIOD', 'Expired within 7 days enters GRACE_PERIOD');
    assert(graceStatus.isGracePeriod === true, 'isGracePeriod flag set to true');
    assert(graceStatus.canWrite === true, 'Grace period permits billing with warning reminder');

    // Test 7: Expired Subscription Past 7-Day Grace Period (Read-Only Mode)
    const longExpired = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString(); // Expired 15 days ago
    const expiredToken = generateSignedToken({
      licenseKey: 'NT-PRO-2026-EXPIRED',
      customerName: 'Apex Infra',
      plan: 'Monthly Plan',
      expiresAt: longExpired,
      hwid: hwid
    });
    saveLicenseToken(expiredToken);
    const expiredStatus = getLicenseStatus();
    assert(expiredStatus.state === 'EXPIRED_READONLY', 'Subscription past grace period transitions to EXPIRED_READONLY');
    assert(expiredStatus.canRead === true, 'Expired mode preserves 100% READ access (records never deleted)');
    assert(expiredStatus.canWrite === false, 'Expired mode cleanly blocks new write operations');

    // Test 8: assertCanWrite throws clean error in Expired State
    let writeBlocked = false;
    try {
      assertCanWrite();
    } catch (err) {
      writeBlocked = err.code === 'WRITE_RESTRICTED' && err.readOnly === true;
    }
    assert(writeBlocked, 'assertCanWrite() throws WRITE_RESTRICTED error with readOnly: true');

    // Test 9: Re-activation (Instant Full Unlock without data loss)
    const renewedToken = generateSignedToken({
      licenseKey: 'NT-PRO-2026-RENEWED',
      customerName: 'Apex Infra',
      plan: 'Monthly Renewed',
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      hwid: hwid
    });
    const renewedStatus = saveLicenseToken(renewedToken);
    assert(renewedStatus.state === 'ACTIVE', 'Re-activation with renewed token instantly restores ACTIVE state');
    assert(renewedStatus.canWrite === true, 'Re-activation instantly restores write access');

  } finally {
    // Restore backup license if needed
    if (backupLicense) {
      fs.writeFileSync(LICENSE_FILE, backupLicense, 'utf8');
    } else {
      removeLicense();
    }
  }

  console.log('\n================================');
  console.log(`License Guard Tests: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================\n');

  if (failed > 0) process.exit(1);
}

runLicenseTests();
