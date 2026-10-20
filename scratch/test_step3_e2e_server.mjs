// E2E Verification of Server + Licensing Endpoints + Static Assets
import http from 'http';
import { spawn } from 'child_process';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEST_PORT = 8080;

// Private key matching the public key in licenseGuard.js
const PRIVATE_KEY_DER_BASE64 = 'MC4CAQAwBQYDK2VwBCIEIPAqBKhjRyilqCqRrMVzngqsJOujN2uMizf2uKSAudKw';
const privKey = crypto.createPrivateKey({
  key: Buffer.from(PRIVATE_KEY_DER_BASE64, 'base64'),
  format: 'der',
  type: 'pkcs8'
});

function signPayload(obj) {
  const payloadStr = JSON.stringify(obj);
  const sig = crypto.sign(null, Buffer.from(payloadStr, 'utf8'), privKey);
  return {
    payload: obj,
    signature: sig.toString('base64')
  };
}

function request(method, path, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path,
      method,
      headers: {
        'Content-Type': 'application/json'
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, body: data ? JSON.parse(data) : null, raw: data });
        } catch (_) {
          resolve({ status: res.statusCode, headers: res.headers, body: null, raw: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

async function run() {
  console.log('--- Step 3: End-to-End Server & UI Assets Verification ---\n');

  // Launch server on TEST_PORT
  const env = { ...process.env, PORT: String(TEST_PORT), NODE_ENV: 'test' };
  const serverProcess = spawn('node', ['server/server.js'], {
    cwd: path.join(__dirname, '..'),
    env
  });

  serverProcess.stdout.on('data', (d) => {
    console.log(`[Server stdout] ${d}`);
  });
  serverProcess.stderr.on('data', (d) => {
    console.error(`[Server stderr] ${d}`);
  });

  // Wait for server to come up
  let ready = false;
  for (let i = 0; i < 20; i++) {
    try {
      await new Promise(r => setTimeout(r, 250));
      const res = await request('GET', '/api/license/status');
      if (res.status === 200) {
        ready = true;
        break;
      }
    } catch (_) {}
  }

  if (!ready) {
    serverProcess.kill();
    throw new Error('Server failed to start on port ' + TEST_PORT);
  }

  try {
    // 1. Check static asset serving
    const htmlRes = await request('GET', '/');
    console.log('  Testing GET / (index.html)...');
    if (!htmlRes.raw.includes('id="license-alert-banner"') || !htmlRes.raw.includes('id="license-activation-modal"')) {
      throw new Error('index.html served by server does not contain license UI');
    }
    console.log('  ✅ PASS: index.html served with license banner and modal elements.');

    const jsRes = await request('GET', '/js/license.js');
    console.log('  Testing GET /js/license.js...');
    if (!jsRes.raw.includes('export async function initLicenseUI')) {
      throw new Error('license.js not served correctly');
    }
    console.log('  ✅ PASS: /js/license.js served correctly with module exports.');

    const cssRes = await request('GET', '/css/main.css');
    console.log('  Testing GET /css/main.css...');
    if (!cssRes.raw.includes('.license-alert-banner') || !cssRes.raw.includes('.readonly-restricted')) {
      throw new Error('main.css not served with licensing styles');
    }
    console.log('  ✅ PASS: /css/main.css served correctly with licensing styles.');

    // 2. Check license status endpoint
    const statusRes = await request('GET', '/api/license/status');
    console.log('  Initial License Status:', statusRes.body.state, '| HWID:', statusRes.body.hwid.slice(0, 16) + '...');
    if (!statusRes.body.hwid || typeof statusRes.body.canWrite !== 'boolean') {
      throw new Error('Invalid status response shape');
    }
    console.log('  ✅ PASS: /api/license/status returns complete state schema.');

    // 3. Test activation with signed token
    const hwid = statusRes.body.hwid;
    const token = signPayload({
      hwid,
      customerName: 'Nandi Enterprise Test User',
      plan: 'Commercial Desktop',
      expiresAt: Date.now() + (365 * 24 * 60 * 60 * 1000), // 1 year
      issuedAt: Date.now(),
      maxDevices: 1
    });

    console.log('  Testing POST /api/license/activate...');
    const actRes = await request('POST', '/api/license/activate', { token });
    if (!actRes.body?.success) {
      throw new Error('Activation failed: ' + JSON.stringify(actRes.body));
    }
    console.log('  ✅ PASS: Activation succeeded with signed Ed25519 token.');

    // 4. Verify status after activation
    const postActStatus = await request('GET', '/api/license/status');
    if (postActStatus.body.state !== 'ACTIVE' || !postActStatus.body.canWrite) {
      throw new Error('Expected ACTIVE state, got: ' + postActStatus.body.state);
    }
    console.log('  ✅ PASS: License state transitioned to ACTIVE, canWrite=true.');

    // 5. Deactivate to restore clean state
    console.log('  Testing POST /api/license/deactivate...');
    const deactRes = await request('POST', '/api/license/deactivate');
    if (!deactRes.body?.success) {
      throw new Error('Deactivation failed');
    }
    console.log('  ✅ PASS: Deactivation succeeded.');

    console.log('\n🎉 ALL STEP 3 END-TO-END VERIFICATION CHECKS PASSED!');
  } finally {
    serverProcess.kill('SIGTERM');
  }
}

run().catch(err => {
  console.error('E2E Test Failed:', err);
  process.exit(1);
});
