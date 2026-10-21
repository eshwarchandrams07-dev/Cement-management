// Verification of Gemini API Key Persistence, Security, and API Endpoints
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { server } from '../server/server.js';
import { getGeminiApiKey, saveGeminiApiKey, removeGeminiApiKey } from '../server/aiQueryEngine.js';
import { getSetting } from '../server/db.js';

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

function dispatchRequest(url, method = 'GET', body = null) {
  return new Promise((resolve) => {
    const postData = body ? JSON.stringify(body) : null;
    const req = new Readable({
      read() {
        if (postData) {
          this.push(postData);
        }
        this.push(null);
      }
    });
    req.url = url;
    req.method = method;
    req.headers = {
      host: '127.0.0.1:8080',
      'content-type': 'application/json'
    };

    let statusCode = 200;
    let headers = {};
    let responseBody = '';

    const res = new EventEmitter();
    res.writeHead = (status, hdrs) => {
      statusCode = status;
      if (hdrs) Object.assign(headers, hdrs);
    };
    res.setHeader = (k, v) => {
      headers[k.toLowerCase()] = v;
    };
    res.write = (chunk) => {
      responseBody += chunk;
    };
    res.end = (chunk) => {
      if (chunk) responseBody += chunk;
      let parsed = responseBody;
      try {
        parsed = JSON.parse(responseBody);
      } catch (_) {}
      resolve({ status: statusCode, headers, data: parsed });
    };

    server.emit('request', req, res);
  });
}

async function runGeminiKeyAudit() {
  console.log('--- Testing Gemini API Key Management & Endpoints ---\n');

  // Test 1: Unit Level Tests
  console.log('1. Testing Engine & SQLite Persistence Layer...');
  removeGeminiApiKey();
  assert(getGeminiApiKey() === null, 'Initial state: getGeminiApiKey returns null after remove');
  assert(getSetting('geminiApiKey') === null, 'Initial state: SQLite settings table has no geminiApiKey');

  // Test with quotes and spaces
  const rawKeyWithQuotes = '  "AIzaSyTestKey_Quoted_12345"  ';
  const saveResult = saveGeminiApiKey(rawKeyWithQuotes);
  assert(saveResult === true, 'saveGeminiApiKey returns true for valid key');
  assert(getGeminiApiKey() === 'AIzaSyTestKey_Quoted_12345', 'Quotes and whitespace automatically stripped');
  assert(getSetting('geminiApiKey') === 'AIzaSyTestKey_Quoted_12345', 'Key persistently saved in SQLite settings table');

  // Test with special characters (including $)
  const specialKey = 'AIzaSy$Dollar$Key$789';
  saveGeminiApiKey(specialKey);
  assert(getGeminiApiKey() === specialKey, 'Key with $ characters preserved safely without regex corruption');
  assert(getSetting('geminiApiKey') === specialKey, 'Special character key stored intact in SQLite');

  // Test 2: HTTP Server Endpoints via In-Memory Dispatch
  console.log('\n2. Testing HTTP Endpoints (/api/ai/*)...');

  // 2a. Status with configured key
  const status1 = await dispatchRequest('/api/ai/status');
  assert(status1.status === 200, 'GET /api/ai/status returns 200');
  assert(status1.data.configured === true, 'Status reports configured: true');
  assert(status1.data.activeMode === 'gemini', 'Status reports activeMode: gemini');
  assert(status1.data.maskedKey && status1.data.maskedKey.includes('...'), 'Status returns securely masked key');

  // 2b. Re-save via POST /api/ai/key
  const newKey = 'AIzaSyFreshlySavedKey_ViaHttp_5555';
  const postRes = await dispatchRequest('/api/ai/key', 'POST', { apiKey: newKey });
  assert(postRes.status === 200 && postRes.data.success === true, 'POST /api/ai/key returns 200 success: true');
  assert(getGeminiApiKey() === newKey, 'Engine reflects newly posted key');
  assert(getSetting('geminiApiKey') === newKey, 'SQLite database updated with new key');

  // 2c. Invalid key rejection
  const badRes1 = await dispatchRequest('/api/ai/key', 'POST', { apiKey: '   ' });
  assert(badRes1.status === 400 && badRes1.data.success === false, 'Whitespace-only key rejected with 400');

  // 2d. Test key endpoint
  const testRes = await dispatchRequest('/api/ai/key/test', 'POST', { apiKey: 'AIzaSyFakeKeyToTest' });
  assert(testRes.status === 400 || testRes.status === 200, 'POST /api/ai/key/test endpoint handles validation request');
  assert(testRes.data.error !== undefined || testRes.data.message !== undefined, 'Returns descriptive test result');

  // 2e. Remove key via DELETE /api/ai/key
  const delRes = await dispatchRequest('/api/ai/key', 'DELETE');
  assert(delRes.status === 200 && delRes.data.success === true, 'DELETE /api/ai/key returns 200 success: true');
  assert(getGeminiApiKey() === null, 'Engine reflects removed key');
  assert(getSetting('geminiApiKey') === null, 'SQLite settings table no longer has geminiApiKey');

  // 2f. Status after deletion
  const statusAfter = await dispatchRequest('/api/ai/status');
  assert(statusAfter.status === 200 && statusAfter.data.configured === false, 'Status reports configured: false after delete');
  assert(statusAfter.data.activeMode === 'local', 'Status reports activeMode: local fallback');

  console.log(`\nGemini Key Verification Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runGeminiKeyAudit().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
