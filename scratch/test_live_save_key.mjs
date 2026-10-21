import { startServer, stopServer } from '../server/server.js';
import { getGeminiApiKey } from '../server/aiQueryEngine.js';
import { getSetting } from '../server/db.js';

async function testLiveKeySave() {
  const server = await startServer(8085);
  console.log('Server started on 8085');

  try {
    // 1. Send normal key
    console.log('\n--- Test 1: Saving valid key ---');
    const res1 = await fetch('http://127.0.0.1:8085/api/ai/key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: 'AIzaSyLiveTestKey_123456789' })
    });
    const data1 = await res1.json();
    console.log('Status 1:', res1.status, data1);
    console.log('In-memory key:', getGeminiApiKey());
    console.log('SQLite key:', getSetting('geminiApiKey'));

    // 2. Send key with whitespace & quotes
    console.log('\n--- Test 2: Saving key with quotes & spaces ---');
    const res2 = await fetch('http://127.0.0.1:8085/api/ai/key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: '  "AIzaSyCleanedKey_987654321"  ' })
    });
    const data2 = await res2.json();
    console.log('Status 2:', res2.status, data2);
    console.log('In-memory key:', getGeminiApiKey());
    console.log('SQLite key:', getSetting('geminiApiKey'));

    // 3. Send key via key property instead of apiKey
    console.log('\n--- Test 3: Saving with { key: ... } property ---');
    const res3 = await fetch('http://127.0.0.1:8085/api/ai/key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'AIzaSyKeyProperty_11111' })
    });
    const data3 = await res3.json();
    console.log('Status 3:', res3.status, data3);

    // 4. Check status endpoint
    console.log('\n--- Test 4: Checking /api/ai/status ---');
    const statusRes = await fetch('http://127.0.0.1:8085/api/ai/status');
    const statusData = await statusRes.json();
    console.log('Status endpoint:', statusRes.status, statusData);

  } finally {
    await stopServer();
    console.log('\nServer stopped');
  }
}

testLiveKeySave().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
