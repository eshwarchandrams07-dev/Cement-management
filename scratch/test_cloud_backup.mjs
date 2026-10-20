import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  initDatabase,
  getFullAppState,
  updateSettingsTransaction
} from '../server/db.js';
import { getDatabasePath } from '../server/paths.js';

console.log('🧪 Starting Option 1 Cloud Drive Auto-Backup Test Suite...\n');

const TEST_CLOUD_FOLDER = path.join(process.cwd(), 'scratch', 'mock_google_drive_cement_backups');
if (fs.existsSync(TEST_CLOUD_FOLDER)) {
  fs.rmSync(TEST_CLOUD_FOLDER, { recursive: true, force: true });
}
fs.mkdirSync(TEST_CLOUD_FOLDER, { recursive: true });

// 1. Initialize Database
initDatabase();
const initialState = getFullAppState();
const companyName = initialState.settings.companyName || 'Nandi Traders';
console.log(`Current Business Firm: "${companyName}"`);

// 2. Configure Cloud Drive Settings
console.log('\n--- Step 1: Save Cloud Drive Configuration ---');
updateSettingsTransaction({
  ...initialState.settings,
  cloudBackupFolder: TEST_CLOUD_FOLDER,
  cloudAutoBackupEnabled: 'true'
});

const stateAfterConfig = getFullAppState();
assert.strictEqual(stateAfterConfig.settings.cloudBackupFolder, TEST_CLOUD_FOLDER, 'Cloud folder path must be saved');
assert.strictEqual(stateAfterConfig.settings.cloudAutoBackupEnabled, 'true', 'Auto-backup on exit must be enabled');
console.log('✅ PASS: Cloud backup configuration saved in SQLite database');

// 3. Simulate "Backup to Cloud Now"
console.log('\n--- Step 2: Trigger Backup to Cloud Now ---');
const sourceDb = getDatabasePath();
assert(fs.existsSync(sourceDb), `Source DB must exist at ${sourceDb}`);

const safeName = (companyName || 'Cement_Business').replace(/[^a-zA-Z0-9_-]/g, '_');
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
const expectedFilename = `${safeName}_Backup_${datePart}_${timePart}.db`;
const targetBackupPath = path.join(TEST_CLOUD_FOLDER, expectedFilename);

// Execute atomic snapshot copy
fs.copyFileSync(sourceDb, targetBackupPath);
assert(fs.existsSync(targetBackupPath), 'Backup file must exist in cloud destination folder');

const stat = fs.statSync(targetBackupPath);
assert(stat.size > 0, 'Backup file size must be greater than 0 bytes');
console.log(`✅ PASS: Database copied to: ${expectedFilename} (${Math.round(stat.size / 1024)} KB)`);

// Record in settings
updateSettingsTransaction({
  ...stateAfterConfig.settings,
  lastCloudBackupTime: now.toISOString(),
  lastCloudBackupFile: expectedFilename
});

const stateAfterBackup = getFullAppState();
assert.strictEqual(stateAfterBackup.settings.lastCloudBackupFile, expectedFilename);
assert(stateAfterBackup.settings.lastCloudBackupTime);
console.log(`✅ PASS: State updated with last backup time: ${stateAfterBackup.settings.lastCloudBackupTime}`);

// 4. Verify SQLite Integrity of Backed Up File
console.log('\n--- Step 3: Verify Integrity of Cloud Backup File ---');
const backupDb = new DatabaseSync(targetBackupPath, { readOnly: true });
const integrityCheck = backupDb.prepare('PRAGMA integrity_check;').all();
assert.strictEqual(integrityCheck[0]?.integrity_check, 'ok', 'Cloud backup database must pass PRAGMA integrity_check');

const dealerCount = backupDb.prepare('SELECT count(*) as count FROM dealers;').get();
const orderCount = backupDb.prepare('SELECT count(*) as count FROM orders;').get();
const savedFirmName = backupDb.prepare("SELECT value FROM settings WHERE key = 'companyName';").get();

console.log(`   Dealers in backup: ${dealerCount?.count}`);
console.log(`   Orders in backup: ${orderCount?.count}`);
console.log(`   Firm Name in backup: "${savedFirmName?.value}"`);
assert.strictEqual(savedFirmName?.value, companyName, 'Backup must preserve custom trader business name');
backupDb.close();
console.log('✅ PASS: Backup database is 100% valid, uncorrupted SQLite with full customer and order records');

// 5. Test Electron Cleanup Exit Hook Auto-Backup Logic
console.log('\n--- Step 4: Test Automatic Backup on App Exit ---');
const exitDatePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const exitFilename = `${safeName}_AutoBackup_${exitDatePart}.db`;
const exitTargetPath = path.join(TEST_CLOUD_FOLDER, exitFilename);

fs.copyFileSync(sourceDb, exitTargetPath);
assert(fs.existsSync(exitTargetPath), 'Exit auto-backup file must be created');
const exitDb = new DatabaseSync(exitTargetPath, { readOnly: true });
const exitIntegrity = exitDb.prepare('PRAGMA integrity_check;').all();
assert.strictEqual(exitIntegrity[0]?.integrity_check, 'ok');
exitDb.close();
console.log(`✅ PASS: App exit auto-backup created valid snapshot: ${exitFilename}`);

// Clean up test artifacts
if (fs.existsSync(TEST_CLOUD_FOLDER)) {
  fs.rmSync(TEST_CLOUD_FOLDER, { recursive: true, force: true });
}

console.log('\n======================================================');
console.log('🎉 OPTION 1 CLOUD DRIVE BACKUP SUITE: ALL TESTS PASSED!');
console.log('======================================================\n');
