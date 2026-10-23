import assert from 'node:assert';
import {
  detectProviderFromKey,
  getAiConfig,
  saveAiKey,
  removeAiKey,
  PROVIDER_METADATA,
  validateAiApiKey,
  askBusinessAssistant,
  getLiveBusinessSnapshotText,
  ANTHROPIC_TOOLS,
  OPENAI_COMPATIBLE_TOOLS
} from '../server/aiQueryEngine.js';
import { getSetting, saveSetting, deleteSetting } from '../server/db.js';

console.log('🧪 Running Multi-Provider AI Robustness & Persistence Test Suite...\n');

// ----------------------------------------------------
// TEST 1: Provider Detection from Key Prefixes
// ----------------------------------------------------
console.log('Test 1: Provider Prefix Detection');
assert.strictEqual(detectProviderFromKey('AIzaSyDxyz123'), 'gemini', 'Should detect Gemini');
assert.strictEqual(detectProviderFromKey('sk-ant-api03-abcdef12345'), 'anthropic', 'Should detect Anthropic Claude');
assert.strictEqual(detectProviderFromKey('xai-9876543210fedcba'), 'xai', 'Should detect xAI Grok');
assert.strictEqual(detectProviderFromKey('sk-proj-xyz1234567890'), 'openai', 'Should detect OpenAI Project Key');
assert.strictEqual(detectProviderFromKey('sk-abcdef1234567890'), 'openai', 'Should detect OpenAI Standard Key');
assert.strictEqual(detectProviderFromKey('"sk-ant-api03-trimmed"'), 'anthropic', 'Should detect Anthropic even with quotes');
console.log('  ✅ Provider prefix detection passed.\n');

// ----------------------------------------------------
// TEST 2: Provider Tool Schemas (JSON Schema compliance)
// ----------------------------------------------------
console.log('Test 2: Universal Tool Schema Validation');
assert.ok(Array.isArray(ANTHROPIC_TOOLS) && ANTHROPIC_TOOLS.length > 5, 'Anthropic tools should be registered');
assert.ok(Array.isArray(OPENAI_COMPATIBLE_TOOLS) && OPENAI_COMPATIBLE_TOOLS.length > 5, 'OpenAI compatible tools should be registered');

for (const t of ANTHROPIC_TOOLS) {
  assert.ok(t.name, 'Tool must have name');
  assert.ok(t.description, 'Tool must have description');
  assert.strictEqual(t.input_schema.type, 'object', 'input_schema must be object');
  assert.strictEqual(typeof t.input_schema.properties, 'object', 'properties must be object');
  for (const [pName, pDef] of Object.entries(t.input_schema.properties)) {
    assert.ok(['string', 'integer', 'number', 'boolean', 'array', 'object'].includes(pDef.type), `Anthropic property type must be standard lowercase JSON schema: ${pDef.type}`);
  }
}

for (const t of OPENAI_COMPATIBLE_TOOLS) {
  assert.strictEqual(t.type, 'function', 'OpenAI tool must have type: function');
  assert.ok(t.function.name, 'Function must have name');
  assert.strictEqual(t.function.parameters.type, 'object', 'parameters must be object');
  assert.strictEqual(typeof t.function.parameters.properties, 'object', 'properties must be object');
  for (const [pName, pDef] of Object.entries(t.function.parameters.properties)) {
    assert.ok(['string', 'integer', 'number', 'boolean', 'array', 'object'].includes(pDef.type), `OpenAI property type must be standard lowercase JSON schema: ${pDef.type}`);
  }
}
console.log('  ✅ Anthropic and OpenAI JSON Schema strict conformance verified.\n');

// ----------------------------------------------------
// TEST 3: Live Business Snapshot
// ----------------------------------------------------
console.log('Test 3: Live Business Snapshot Generation');
const snapshot = getLiveBusinessSnapshotText();
assert.ok(typeof snapshot === 'string' && snapshot.length > 50, 'Snapshot must return informative business text');
assert.ok(snapshot.includes('Total Dues'), 'Snapshot must contain Total Dues');
assert.ok(snapshot.includes('Cement Spot Prices'), 'Snapshot must contain Cement Spot Prices');
console.log('  ✅ Live Business Snapshot generated successfully:\n  ', snapshot.split('\n')[0]);
console.log('');

// ----------------------------------------------------
// TEST 4: SQLite-First Persistence and Provider Isolation
// ----------------------------------------------------
console.log('Test 4: SQLite-First Key Persistence & Cross-Provider Cleanliness');

// 4a. Save Anthropic Key
const claudeKey = 'sk-ant-api03-test-token-anthropic-12345';
saveAiKey(claudeKey, 'auto');
let cfg = getAiConfig();
assert.strictEqual(cfg.isConfigured, true, 'Config should be configured');
assert.strictEqual(cfg.provider, 'anthropic', 'Provider should resolve to anthropic');
assert.strictEqual(cfg.apiKey, claudeKey, 'API key should match Claude key');
assert.strictEqual(getSetting('aiProvider'), 'anthropic', 'SQLite aiProvider should be anthropic');
assert.strictEqual(getSetting('geminiApiKey'), null, 'geminiApiKey should NOT be set for Anthropic');
assert.strictEqual(process.env.GEMINI_API_KEY, undefined, 'GEMINI_API_KEY should be purged from env');
console.log('  ✅ Anthropic key saved and isolated cleanly.');

// 4b. Save OpenAI Key
const openAiKey = 'sk-proj-test-token-openai-67890';
saveAiKey(openAiKey, 'auto');
cfg = getAiConfig();
assert.strictEqual(cfg.isConfigured, true, 'Config should be configured');
assert.strictEqual(cfg.provider, 'openai', 'Provider should resolve to openai');
assert.strictEqual(cfg.apiKey, openAiKey, 'API key should match OpenAI key');
assert.strictEqual(getSetting('aiProvider'), 'openai', 'SQLite aiProvider should be openai');
assert.strictEqual(getSetting('geminiApiKey'), null, 'geminiApiKey should NOT be set for OpenAI');
assert.strictEqual(process.env.ANTHROPIC_API_KEY, undefined, 'ANTHROPIC_API_KEY should be purged from env');
console.log('  ✅ OpenAI key saved and isolated cleanly.');

// 4c. Save xAI Grok Key
const grokKey = 'xai-test-token-grok-112233';
saveAiKey(grokKey, 'auto');
cfg = getAiConfig();
assert.strictEqual(cfg.isConfigured, true, 'Config should be configured');
assert.strictEqual(cfg.provider, 'xai', 'Provider should resolve to xai');
assert.strictEqual(cfg.apiKey, grokKey, 'API key should match Grok key');
assert.strictEqual(getSetting('aiProvider'), 'xai', 'SQLite aiProvider should be xai');
console.log('  ✅ xAI Grok key saved and isolated cleanly.');

// 4d. Save Gemini Key
const geminiKey = 'AIzaSyTestGoogleGeminiKey998877';
saveAiKey(geminiKey, 'auto');
cfg = getAiConfig();
assert.strictEqual(cfg.isConfigured, true, 'Config should be configured');
assert.strictEqual(cfg.provider, 'gemini', 'Provider should resolve to gemini');
assert.strictEqual(cfg.apiKey, geminiKey, 'API key should match Gemini key');
assert.strictEqual(getSetting('geminiApiKey'), geminiKey, 'geminiApiKey should be mirrored for Gemini only');
console.log('  ✅ Gemini key saved and isolated cleanly.');

// 4e. Remove Key and Verify Local Offline Fallback
removeAiKey();
cfg = getAiConfig();
assert.strictEqual(cfg.isConfigured, false, 'Config should not be configured after removal');
assert.strictEqual(cfg.apiKey, null, 'apiKey should be null');
console.log('  ✅ Key removal works and resets state.\n');

// ----------------------------------------------------
// TEST 5: Validation Handlers on Invalid Keys
// ----------------------------------------------------
console.log('Test 5: Validation Error Handling on Invalid Keys');
const fakeAnthropic = await validateAiApiKey('sk-ant-api03-invalid-key-xyz', 'anthropic');
assert.strictEqual(fakeAnthropic.valid, false, 'Invalid Anthropic key should fail validation');
assert.ok(fakeAnthropic.error, 'Error message should be present');
console.log('  ✅ Anthropic invalid key rejected correctly:', fakeAnthropic.error);

const fakeOpenAi = await validateAiApiKey('sk-proj-invalid-key-xyz', 'openai');
assert.strictEqual(fakeOpenAi.valid, false, 'Invalid OpenAI key should fail validation');
assert.ok(fakeOpenAi.error, 'Error message should be present');
console.log('  ✅ OpenAI invalid key rejected correctly:', fakeOpenAi.error);

const fakeXai = await validateAiApiKey('xai-invalid-key-xyz', 'xai');
assert.strictEqual(fakeXai.valid, false, 'Invalid xAI key should fail validation');
assert.ok(fakeXai.error, 'Error message should be present');
console.log('  ✅ xAI invalid key rejected correctly:', fakeXai.error);

// ----------------------------------------------------
// TEST 6: Local Offline Query Execution
// ----------------------------------------------------
console.log('\nTest 6: Offline SQLite Query Execution');
const offlineRes1 = await askBusinessAssistant('Who owes the most money right now?');
assert.strictEqual(offlineRes1.success, true, 'Offline query should succeed');
assert.ok(offlineRes1.answer.includes('Top debtor is') || offlineRes1.answer.includes('outstanding'), 'Must answer top debtor');
assert.strictEqual(offlineRes1.engine, 'local', 'Engine should be local');
console.log('  ✅ Question 1 answered:', offlineRes1.answer);

const offlineRes2 = await askBusinessAssistant('What are today cement spot prices?');
assert.strictEqual(offlineRes2.success, true, 'Spot prices query should succeed');
assert.ok(offlineRes2.answer.includes('Spot Prices') || offlineRes2.answer.includes('₹'), 'Must answer spot prices');
console.log('  ✅ Question 2 answered:', offlineRes2.answer);

console.log('\n🎉 ALL MULTI-PROVIDER AI TESTS PASSED WITH 100% SUCCESS!');
