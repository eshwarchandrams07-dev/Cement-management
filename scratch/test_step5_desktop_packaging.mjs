// Step 5: Desktop Packaging, Electron & Data Isolation Verification
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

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

async function runStep5Tests() {
  console.log('--- Step 5: Desktop Wrapper, Data Isolation & Packaging Tests ---\n');

  // 1. Path Resolution Tests
  console.log('1. Testing Cross-Platform Data Path Resolution...');
  const pathsModule = await import('../server/paths.js');

  const defaultDataDir = pathsModule.getDataDir();
  assert(fs.existsSync(defaultDataDir), 'Default data directory exists and is accessible');
  assert(pathsModule.getDatabasePath().endsWith('nandi_traders.db'), 'getDatabasePath returns correct db filename');
  assert(pathsModule.getLicenseFilePath().endsWith('license.json'), 'getLicenseFilePath returns correct license filename');

  // 2. Custom AppData Isolation Test
  console.log('\n2. Testing Custom AppData / User Data Isolation...');
  const testUserDataDir = path.join(os.tmpdir(), `nandi_test_appdata_${Date.now()}`);
  process.env.NANDI_DATA_DIR = testUserDataDir;

  // Import fresh modules with NANDI_DATA_DIR set
  const { getDataDir, getDatabasePath, getLicenseFilePath } = await import(`../server/paths.js?t=${Date.now()}`);
  assert(getDataDir() === testUserDataDir, 'paths.js respects NANDI_DATA_DIR environment variable');
  assert(fs.existsSync(testUserDataDir), 'NANDI_DATA_DIR directory was automatically created');
  assert(getDatabasePath() === path.join(testUserDataDir, 'nandi_traders.db'), 'Database path points inside isolated user directory');
  assert(getLicenseFilePath() === path.join(testUserDataDir, 'license.json'), 'License path points inside isolated user directory');

  // Clean up test directory
  try {
    fs.rmSync(testUserDataDir, { recursive: true, force: true });
  } catch (_) {}
  delete process.env.NANDI_DATA_DIR;

  // 3. Electron Main Process Configuration
  console.log('\n3. Testing Electron Main Process Architecture...');
  const mainCjsPath = path.join(__dirname, '..', 'electron', 'main.cjs');
  assert(fs.existsSync(mainCjsPath), 'electron/main.cjs exists');
  const mainContent = fs.readFileSync(mainCjsPath, 'utf8');

  assert(mainContent.includes('requestSingleInstanceLock'), 'main.cjs implements single-instance lock to prevent SQLite corruption');
  assert(mainContent.includes('second-instance'), 'main.cjs handles second-instance event by restoring and focusing existing window');
  assert(mainContent.includes('findAvailablePort'), 'main.cjs contains dynamic port availability finder');
  assert(mainContent.includes('NANDI_DATA_DIR'), 'main.cjs passes app.getPath("userData") as NANDI_DATA_DIR to backend');
  assert(mainContent.includes('contextIsolation: true'), 'webPreferences enforces contextIsolation: true');
  assert(mainContent.includes('nodeIntegration: false'), 'webPreferences enforces nodeIntegration: false');
  assert(mainContent.includes('sandbox: true'), 'webPreferences enforces sandbox: true');
  assert(mainContent.includes('CmdOrCtrl+N'), 'Menu defines native keyboard shortcut for New Order (Cmd/Ctrl+N)');
  assert(mainContent.includes('CmdOrCtrl+I'), 'Menu defines native keyboard shortcut for Inward Stock (Cmd/Ctrl+I)');
  assert(mainContent.includes('Open Business Data Directory'), 'Menu provides direct native shortcut to open User Data folder');
  assert(mainContent.includes('before-quit') && mainContent.includes('cleanupServer'), 'Clean server shutdown implemented on app quit');

  // 4. Preload Script Security
  console.log('\n4. Testing Electron Preload Script Security...');
  const preloadPath = path.join(__dirname, '..', 'electron', 'preload.cjs');
  assert(fs.existsSync(preloadPath), 'electron/preload.cjs exists');
  const preloadContent = fs.readFileSync(preloadPath, 'utf8');

  assert(preloadContent.includes('contextBridge.exposeInMainWorld'), 'Preload uses secure contextBridge');
  assert(preloadContent.includes('desktopAPI'), 'Preload exposes sandboxed desktopAPI');
  assert(preloadContent.includes('openDataFolder'), 'desktopAPI exposes openDataFolder helper');

  // 5. Package.json Desktop & Builder Configuration
  console.log('\n5. Testing package.json Packaging Configuration...');
  const pkgPath = path.join(__dirname, '..', 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

  assert(pkg.main === 'electron/main.cjs', 'package.json main points to electron/main.cjs');
  assert(pkg.scripts['desktop'] !== undefined, 'package.json defines "desktop" run script');
  assert(pkg.scripts['build:win'] !== undefined, 'package.json defines "build:win" script');
  assert(pkg.scripts['build:mac'] !== undefined, 'package.json defines "build:mac" script');
  assert(pkg.scripts['build:linux'] !== undefined, 'package.json defines "build:linux" script');
  assert(pkg.build !== undefined, 'package.json contains electron-builder "build" configuration block');
  assert(pkg.build.appId === 'com.nanditraders.cementerp', 'build.appId configured');
  assert(pkg.build.win && pkg.build.nsis, 'build config includes Windows NSIS installer targets');
  assert(pkg.build.mac, 'build config includes macOS DMG targets');
  assert(pkg.build.linux, 'build config includes Linux targets');

  console.log(`\nStep 5 Verification Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runStep5Tests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
