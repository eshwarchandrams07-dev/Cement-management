/**
 * Integration Test for Step 2: Backend API Protection & Read-Only Gating
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
const LICENSE_FILE = path.join(DATA_DIR, 'license.json');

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

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(`http://localhost:8080${path}`, options, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: data ? JSON.parse(data) : {} });
        } catch (_) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (options.body) {
      req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
    }
    req.end();
  });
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

async function runStep2Tests() {
  console.log('🧪 Starting Step 2 API Protection Integration Tests...\n');

  // Backup existing license file
  let backup = null;
  if (fs.existsSync(LICENSE_FILE)) {
    backup = fs.readFileSync(LICENSE_FILE, 'utf8');
  }

  try {
    // 1. Check Health & State
    const health = await request('/api/health');
    assert(health.status === 200 && health.body.status === 'ok', 'Health check responds 200 OK');

    const stateRes = await request('/api/state');
    assert(stateRes.status === 200 && stateRes.body.license, 'State hydration includes license object');

    // 2. Check HWID endpoint
    const hwidRes = await request('/api/license/hwid');
    assert(hwidRes.status === 200 && typeof hwidRes.body.hwid === 'string', `License HWID endpoint returned HWID: ${hwidRes.body.hwid?.slice(0, 16)}...`);
    const myHwid = hwidRes.body.hwid;

    // 3. Activate an EXPIRED license (past grace period) to simulate expired subscriber
    const longExpired = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const expiredToken = generateSignedToken({
      licenseKey: 'NT-PRO-TEST-EXPIRED',
      customerName: 'Shree Cement Stores',
      plan: 'Monthly Plan',
      expiresAt: longExpired,
      hwid: myHwid
    });

    const actRes = await request('/api/license/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { token: expiredToken }
    });
    assert(actRes.status === 200 && actRes.body.status.state === 'EXPIRED_READONLY', 'Activated expired token -> entered EXPIRED_READONLY state');

    // 4. Verify READS STILL WORK 100% in EXPIRED state!
    const readStateRes = await request('/api/state');
    assert(readStateRes.status === 200 && Array.isArray(readStateRes.body.orders), 'READ ACCESS: getFullAppState (/api/state) remains 100% open in expired state');

    const readDealerPayments = await request('/api/dealers/DLR-101/payments');
    assert(readDealerPayments.status === 200, 'READ ACCESS: Historical dealer payments audit remains 100% accessible');

    const readBackupJson = await request('/api/backup/json');
    assert(readBackupJson.status === 200, 'READ ACCESS: Full database JSON backup export remains 100% accessible');

    // 5. Verify WRITES ARE SAFELY GATED in EXPIRED state!
    const orderAttempt = await request('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        dealerId: 'DLR-101',
        brand: 'ACC',
        grade: 'Suraksha Power',
        quantityMT: 5,
        ratePerBag: 390
      }
    });
    assert(orderAttempt.status === 403, 'WRITE PROTECTION: POST /api/orders returns HTTP 403');
    assert(orderAttempt.body.error === 'WRITE_RESTRICTED', 'Error code is WRITE_RESTRICTED');
    assert(orderAttempt.body.readOnly === true, 'Response confirms readOnly: true');

    const inwardAttempt = await request('/api/inventory/inward', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { brand: 'ACC', grade: 'Suraksha Power', quantityBags: 100 }
    });
    assert(inwardAttempt.status === 403, 'WRITE PROTECTION: POST /api/inventory/inward returns HTTP 403');

    const paymentAttempt = await request('/api/dealers/DLR-101/payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { amount: 5000, paymentMode: 'NEFT' }
    });
    assert(paymentAttempt.status === 403, 'WRITE PROTECTION: POST /api/dealers/:id/payment returns HTTP 403');

    // 6. Test Instant Re-activation with Renewed Paid License
    const renewedExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const renewedToken = generateSignedToken({
      licenseKey: 'NT-PRO-TEST-RENEWED',
      customerName: 'Shree Cement Stores',
      plan: 'Enterprise Annual',
      expiresAt: renewedExpiry,
      hwid: myHwid
    });

    const renewRes = await request('/api/license/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { token: renewedToken }
    });
    assert(renewRes.status === 200 && renewRes.body.status.state === 'ACTIVE', 'Re-activated with renewed token -> state restored to ACTIVE');
    assert(renewRes.body.status.canWrite === true, 'canWrite restored to true');

    // 7. Verify Write Operations are Restored!
    const orderSuccess = await request('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        dealerId: 'DLR-101',
        brand: 'ACC',
        grade: 'Suraksha Power',
        quantityBags: 20,
        quantityMT: 1,
        ratePerBag: 390,
        freightAmount: 0
      }
    });
    assert(orderSuccess.status === 201 && orderSuccess.body.success === true, 'WRITE RESTORATION: POST /api/orders succeeds immediately upon renewal');

  } finally {
    // Restore original license state or clean up
    if (backup) {
      fs.writeFileSync(LICENSE_FILE, backup, 'utf8');
    } else if (fs.existsSync(LICENSE_FILE)) {
      fs.unlinkSync(LICENSE_FILE);
    }
  }

  console.log('\n================================');
  console.log(`Step 2 Tests: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================\n');

  if (failed > 0) process.exit(1);
}

runStep2Tests().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
