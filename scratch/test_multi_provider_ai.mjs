import assert from 'node:assert';
import { 
  detectProviderFromKey, 
  getAiConfig, 
  saveAiKey, 
  removeAiKey, 
  ANTHROPIC_TOOLS, 
  OPENAI_COMPATIBLE_TOOLS,
  askBusinessAssistant,
  executeLocalQuery
} from '../server/aiQueryEngine.js';

console.log('🧪 Starting Universal Multi-Provider AI Engine Verification...\n');

// Test 1: Provider Key Detection
console.log('--- Test 1: Key Auto-Detection ---');
assert.strictEqual(detectProviderFromKey('sk-ant-api03-1234567890'), 'anthropic');
assert.strictEqual(detectProviderFromKey('AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz'), 'gemini');
assert.strictEqual(detectProviderFromKey('xai-abc123xyz456'), 'xai');
assert.strictEqual(detectProviderFromKey('sk-proj-1234567890abcdef'), 'openai');
assert.strictEqual(detectProviderFromKey('sk-somekey'), 'openai');
assert.strictEqual(detectProviderFromKey('unknown-key-format'), 'gemini'); // fallback
console.log('✅ Key auto-detection passed for Anthropic, Gemini, xAI, and OpenAI.\n');

// Test 2: Tool Schemas Format
console.log('--- Test 2: Tool Schema Conversions ---');
assert.ok(Array.isArray(ANTHROPIC_TOOLS), 'ANTHROPIC_TOOLS should be an array');
assert.ok(ANTHROPIC_TOOLS.length >= 6, 'Should have at least 6 tools');
for (const tool of ANTHROPIC_TOOLS) {
  assert.ok(tool.name, 'Tool must have name');
  assert.ok(tool.description, 'Tool must have description');
  assert.ok(tool.input_schema, 'Anthropic tool must have input_schema');
  assert.strictEqual(tool.input_schema.type, 'object');
}
console.log(`✅ Anthropic Claude tools formatted correctly (${ANTHROPIC_TOOLS.length} tools).`);

assert.ok(Array.isArray(OPENAI_COMPATIBLE_TOOLS), 'OPENAI_COMPATIBLE_TOOLS should be an array');
assert.ok(OPENAI_COMPATIBLE_TOOLS.length >= 6, 'Should have at least 6 tools');
for (const tool of OPENAI_COMPATIBLE_TOOLS) {
  assert.strictEqual(tool.type, 'function');
  assert.ok(tool.function.name, 'Tool must have function.name');
  assert.ok(tool.function.description, 'Tool must have function.description');
  assert.strictEqual(tool.function.parameters.type, 'object');
}
console.log(`✅ OpenAI / Grok tools formatted correctly (${OPENAI_COMPATIBLE_TOOLS.length} tools).\n`);

// Test 3: Key Persistence in SQLite settings
console.log('--- Test 3: Key Storage in SQLite Settings ---');
// Save test key for Claude
saveAiKey('sk-ant-test-key-sample-12345', 'anthropic');
let config = getAiConfig();
assert.strictEqual(config.provider, 'anthropic');
assert.strictEqual(config.apiKey, 'sk-ant-test-key-sample-12345');
assert.strictEqual(config.model, 'claude-3-5-sonnet-20241022');
assert.strictEqual(config.isConfigured, true);
console.log('✅ Anthropic key saved and retrieved successfully.');

// Save test key for Grok with auto-detect
saveAiKey('xai-grok-test-key-888', 'auto');
config = getAiConfig();
assert.strictEqual(config.provider, 'xai');
assert.strictEqual(config.apiKey, 'xai-grok-test-key-888');
assert.strictEqual(config.model, 'grok-2-latest');
console.log('✅ Grok key saved with auto-detect successfully.');

// Remove key
removeAiKey();
config = getAiConfig();
assert.strictEqual(config.apiKey, null);
assert.strictEqual(config.isConfigured, false);
console.log('✅ Key removed and switched back to offline engine successfully.\n');

// Test 4: Offline Local SQLite Engine Fallback
console.log('--- Test 4: Offline Local SQLite Engine Execution ---');
const queries = [
  'who owes money',
  'what is current cement stock',
  'show fleet trucks',
  'total sales summary'
];

for (const q of queries) {
  const localRes = executeLocalQuery(q);
  assert.ok(localRes, `Local query for "${q}" should produce result`);
  assert.ok(localRes.answer && localRes.answer.length > 0, `Local query answer should not be empty`);
  assert.ok(localRes.matched === true, `Local query should match`);
  console.log(`  [Offline Test] "${q}" -> ${localRes.toolsCalled?.[0]?.tool || 'handled'} (Success)`);
}

// Test askBusinessAssistant without API key (fallback test)
const assistantRes = await askBusinessAssistant('who has highest outstanding balance?');
assert.ok(assistantRes.answer, 'Assistant should return answer');
assert.strictEqual(assistantRes.engine, 'local');
console.log('✅ askBusinessAssistant automatically and cleanly falls back to local SQLite engine.\n');

import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { server } from '../server/server.js';

function dispatchRequest(url, method = 'GET', body = null) {
  return new Promise((resolve) => {
    const postData = body ? JSON.stringify(body) : null;
    const req = new Readable({
      read() {
        if (postData) this.push(postData);
        this.push(null);
      }
    });
    req.url = url;
    req.method = method;
    req.headers = { host: '127.0.0.1:8080', 'content-type': 'application/json' };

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

// Test 5: Live Server Endpoints via dispatchRequest
console.log('--- Test 5: Server API Endpoints ---');
const statusRes = await dispatchRequest('/api/ai/status');
assert.strictEqual(statusRes.status, 200);
const statusData = statusRes.data;
assert.strictEqual(statusData.success, true);
assert.ok(Array.isArray(statusData.supportedProviders), 'supportedProviders should be an array');
console.log(`✅ GET /api/ai/status: ${statusData.provider} (active model: ${statusData.model})`);
console.log(`   Supported providers: ${statusData.supportedProviders.map(p => `${p.icon} ${p.name}`).join(', ')}`);

// Test POST /api/ai/key with Claude key (auto-detect)
const saveRes = await dispatchRequest('/api/ai/key', 'POST', { apiKey: 'sk-ant-test-verification-key', provider: 'auto' });
assert.strictEqual(saveRes.status, 200);
assert.strictEqual(saveRes.data.providerId, 'anthropic');
console.log(`✅ POST /api/ai/key auto-detected provider: ${saveRes.data.provider}`);

// Verify status reflects Anthropic
const statusRes2 = await dispatchRequest('/api/ai/status');
assert.strictEqual(statusRes2.data.providerId, 'anthropic');
assert.strictEqual(statusRes2.data.isConfigured, true);
console.log(`✅ GET /api/ai/status confirmed updated provider: ${statusRes2.data.provider} (${statusRes2.data.maskedKey})`);

// Test POST /api/ai/key with Grok key
const saveGrok = await dispatchRequest('/api/ai/key', 'POST', { apiKey: 'xai-grok-test-key-999', provider: 'xai' });
assert.strictEqual(saveGrok.status, 200);
assert.strictEqual(saveGrok.data.providerId, 'xai');
console.log(`✅ POST /api/ai/key saved Grok provider: ${saveGrok.data.provider}`);

// Test DELETE /api/ai/key
const deleteRes = await dispatchRequest('/api/ai/key', 'DELETE');
assert.strictEqual(deleteRes.status, 200);
assert.strictEqual(deleteRes.data.success, true);
console.log(`✅ DELETE /api/ai/key successfully reverted to local offline mode.`);

// Confirm reversion
const statusRes3 = await dispatchRequest('/api/ai/status');
assert.strictEqual(statusRes3.data.isConfigured, false);
assert.strictEqual(statusRes3.data.localEngineAvailable, true);
console.log(`✅ Confirmed clean fallback to local SQLite offline engine.\n`);

console.log('🎉 ALL MULTI-PROVIDER AI TESTS PASSED COMPLETELY!');

console.log('\n🎉 ALL MULTI-PROVIDER AI TESTS PASSED SUCCESSFULLY!');
