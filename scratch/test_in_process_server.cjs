// Test in-process ESM server import from CommonJS
const path = require('path');
const { pathToFileURL } = require('url');

async function testImport() {
  const serverPath = path.join(__dirname, '..', 'server', 'server.js');
  const serverUrl = pathToFileURL(serverPath).href;
  console.log('Testing dynamic import of:', serverUrl);

  process.env.PORT = '8099';
  const mod = await import(serverUrl);
  console.log('Import successful! Exported keys:', Object.keys(mod));
  process.exit(0);
}

testImport().catch(err => {
  console.error('Import failed:', err);
  process.exit(1);
});
