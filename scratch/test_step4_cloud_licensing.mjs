// Comprehensive Verification Suite for Step 4: Cloud Serverless Licensing API & CLI
import worker from '../licensing-server/worker.js';
import { verifySignature, saveLicenseToken, removeLicense, getLicenseStatus, syncWithCloudServer } from '../server/licenseGuard.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

// In-Memory mock for Cloudflare KV
class MockKV {
  constructor() {
    this.store = new Map();
  }
  async get(key) {
    return this.store.get(key) || null;
  }
  async put(key, val) {
    this.store.set(key, String(val));
  }
  async delete(key) {
    this.store.delete(key);
  }
}

async function runStep4Tests() {
  console.log('--- Step 4: Cloud Licensing API, Webhooks & CLI Tests ---\n');

  const mockEnv = {
    ADMIN_API_KEY: 'test_admin_secret',
    TRANSFER_SECRET: 'test_transfer_secret',
    RAZORPAY_WEBHOOK_SECRET: 'test_razorpay_secret_123',
    KV_LICENSES: new MockKV()
  };

  // Helper to dispatch fetch request to worker
  async function dispatch(method, path, body = null, headers = {}) {
    const reqHeaders = { 'Content-Type': 'application/json', ...headers };
    const reqOptions = {
      method,
      headers: reqHeaders
    };
    if (body) {
      reqOptions.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const request = new Request(`https://licensing.nanditraders.internal${path}`, reqOptions);
    const response = await worker.fetch(request, mockEnv, {});
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}
    return { status: response.status, headers: response.headers, body: json, text };
  }

  // 1. Health check
  console.log('1. Testing Cloud Worker Health Check...');
  const healthRes = await dispatch('GET', '/health');
  assert(healthRes.status === 200 && healthRes.body.status === 'ok', 'GET /health returns 200 and status ok');

  // 2. Authentication Enforcement on /api/license/issue
  console.log('\n2. Testing Admin Security on Issue Endpoint...');
  const unauthRes = await dispatch('POST', '/api/license/issue', {
    customerName: 'Hacker',
    hwid: '123'
  });
  assert(unauthRes.status === 401, 'POST /api/license/issue rejected with 401 when unauthenticated');

  // 3. License Generation & Signature Check
  console.log('\n3. Testing License Generation via Worker...');
  const testHWID = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
  const issueRes = await dispatch('POST', '/api/license/issue', {
    customerName: 'Sri Raghavendra Cement Trading',
    email: 'raghavendra@example.com',
    plan: 'Commercial Pro',
    hwid: testHWID,
    durationDays: 365,
    maxDevices: 1
  }, { 'Authorization': 'Bearer test_admin_secret' });

  assert(issueRes.status === 200 && issueRes.body.success, 'POST /api/license/issue succeeded with admin credentials');
  assert(issueRes.body.token && issueRes.body.token.payload && issueRes.body.token.signature, 'Response contains signed token');

  // Cryptographic compatibility test: Desktop Public Key must verify Worker's signature!
  const generatedToken = issueRes.body.token;
  const isCompatible = verifySignature(JSON.stringify(generatedToken.payload), generatedToken.signature);
  assert(isCompatible, 'CRYPTOGRAPHIC COMPATIBILITY: Desktop licenseGuard verifies Cloudflare Worker signature');

  // 4. Online Verification / Sync Endpoint
  console.log('\n4. Testing Online Verification & Sync...');
  const verifyRes = await dispatch('POST', '/api/license/verify', {
    hwid: testHWID,
    token: generatedToken
  });
  assert(verifyRes.status === 200 && verifyRes.body.valid === true, 'POST /api/license/verify validates authentic token');

  // Verify HWID mismatch detection
  const mismatchRes = await dispatch('POST', '/api/license/verify', {
    hwid: 'different_machine_hwid_999999999999999999999999999999999999999999999999',
    token: generatedToken
  });
  assert(mismatchRes.status === 403, 'POST /api/license/verify detects HWID mismatch');

  // 5. Machine Transfer Endpoint
  console.log('\n5. Testing Machine Transfer / Deactivation...');
  const newHWID = 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff';
  const transferRes = await dispatch('POST', '/api/license/transfer', {
    oldHwid: testHWID,
    newHwid: newHWID,
    transferSecret: 'test_transfer_secret'
  });
  assert(transferRes.status === 200 && transferRes.body.success, 'POST /api/license/transfer succeeds with transfer secret');
  assert(transferRes.body.token.payload.hwid === newHWID, 'Transferred token is bound to new HWID');

  // Verify old HWID is revoked in KV
  const oldHwidCheck = await dispatch('POST', '/api/license/verify', { hwid: testHWID });
  assert(oldHwidCheck.status === 403 && oldHwidCheck.body.error.includes('revoked'), 'Old HWID is invalidated upon transfer');

  // 6. Razorpay Webhook Verification
  console.log('\n6. Testing Razorpay Payment Webhook...');
  const rzpCustomerHWID = 'rzp_hwid_888888888888888888888888888888888888888888888888888888888888';
  const rzpPayload = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_ABC123456789',
          email: 'customer@nandicement.in',
          notes: {
            customer_name: 'Cauvery Buildmart',
            hwid: rzpCustomerHWID,
            plan: 'Annual Pro',
            duration_days: 365
          }
        }
      }
    }
  });

  // Calculate HMAC-SHA256 signature with test secret
  const rzpSignature = crypto.createHmac('sha256', 'test_razorpay_secret_123')
    .update(rzpPayload)
    .digest('hex');

  const rzpRes = await dispatch('POST', '/api/webhook/razorpay', rzpPayload, {
    'X-Razorpay-Signature': rzpSignature
  });
  assert(rzpRes.status === 200 && rzpRes.body.success === true, 'Razorpay webhook validated signature and issued license');
  assert(rzpRes.body.hwid === rzpCustomerHWID, 'License issued for the paid customer HWID');

  // Verify that customer can now sync and receive this token
  const rzpSyncCheck = await dispatch('POST', '/api/license/verify', { hwid: rzpCustomerHWID });
  assert(rzpSyncCheck.status === 200 && rzpSyncCheck.body.valid === true, 'Customer can retrieve auto-issued license via online sync');

  // 7. Stripe Webhook Verification
  console.log('\n7. Testing Stripe Payment Webhook...');
  const stripeCustomerHWID = 'stripe_hwid_777777777777777777777777777777777777777777777777777777777';
  const stripePayload = {
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_test_9999',
        customer_details: { email: 'stripe@cement.com', name: 'Krishna Traders' },
        metadata: {
          hwid: stripeCustomerHWID,
          customer_name: 'Krishna Traders',
          plan: 'Enterprise Desktop',
          duration_days: 730 // 2 years
        }
      }
    }
  };
  const stripeRes = await dispatch('POST', '/api/webhook/stripe', stripePayload);
  assert(stripeRes.status === 200 && stripeRes.body.success === true, 'Stripe webhook auto-issues multi-year subscription token');

  // 8. Admin Revocation Endpoint
  console.log('\n8. Testing License Revocation Endpoint...');
  const revokeRes = await dispatch('POST', '/api/admin/revoke', {
    hwid: stripeCustomerHWID,
    reason: 'Chargeback disputed'
  }, { 'Authorization': 'Bearer test_admin_secret' });
  assert(revokeRes.status === 200 && revokeRes.body.success === true, 'Admin revocation succeeds');

  const revokedCheck = await dispatch('POST', '/api/license/verify', { hwid: stripeCustomerHWID });
  assert(revokedCheck.status === 403, 'Revoked license blocked from online sync');

  // 9. Desktop Client Offline & Fallback Sync Tests
  console.log('\n9. Testing Desktop licenseGuard Cloud Sync...');
  const syncOfflineRes = await syncWithCloudServer('https://non-existent-domain-123456789.xyz');
  assert(syncOfflineRes.offline === true, 'syncWithCloudServer gracefully handles offline state without throwing');
  assert(syncOfflineRes.status && syncOfflineRes.status.hwid, 'Local license state remains accessible during offline sync attempt');

  console.log(`\nStep 4 Verification Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runStep4Tests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
