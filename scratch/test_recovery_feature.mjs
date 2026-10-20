import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  initDatabase,
  getFullAppState,
  updateSettingsTransaction,
  insertDealerTransaction,
  createOrderTransaction,
  addInwardStockTransaction,
  inspectBackupMetadata,
  extractStateFromDatabaseFile,
  restoreFromDatabaseFile,
  restoreFullAppState,
  checkpointDatabase
} from '../server/db.js';
import { getDatabasePath } from '../server/paths.js';

console.log('🧪 Starting System Transfer & Cloud Recovery Test Suite...\n');

const RECOVERY_TEST_DIR = path.join(process.cwd(), 'scratch', 'test_recovery_cloud_drive');
if (fs.existsSync(RECOVERY_TEST_DIR)) {
  fs.rmSync(RECOVERY_TEST_DIR, { recursive: true, force: true });
}
fs.mkdirSync(RECOVERY_TEST_DIR, { recursive: true });

// Preserve current state for teardown
initDatabase();
const originalState = getFullAppState();

try {
  // 1. Simulate "Old PC" data creation
  console.log('--- Step 1: Simulate Old PC Data Creation & Backup ---');
  updateSettingsTransaction({
    companyName: 'Kavitha Cement Agencies',
    tradeTagline: 'Wholesale Depot Stockist',
    gstin: '29ABCDE5678F1Z2',
    phone: '+91 98450 11223'
  });

  const dealerId1 = insertDealerTransaction({
    name: 'Balaji Infrastructure Pvt Ltd',
    contactPerson: 'Ramesh Kumar',
    phone: '+91 99001 22334',
    city: 'Tumkur',
    creditLimit: 1500000
  });

  const dealerId2 = insertDealerTransaction({
    name: 'Sri Vinayaka Builders',
    contactPerson: 'Suresh Gowda',
    phone: '+91 98440 33445',
    city: 'Nelamangala',
    creditLimit: 1200000
  });

  // Inward stock first to ensure inventory
  addInwardStockTransaction({
    godownId: 'GDN-001',
    brand: 'ACC Concrete Plus OPC 53',
    quantityBags: 500,
    source: 'Wadi Railhead Depot',
    challanNo: 'CH-901'
  });

  // Create an order on Old PC
  createOrderTransaction({
    dealerId: dealerId1,
    dealerName: 'Balaji Infrastructure Pvt Ltd',
    brand: 'ACC Concrete Plus',
    grade: 'OPC 53',
    quantityMT: 20,
    quantityBags: 400,
    ratePerBag: 410,
    freightAmount: 3000,
    godownId: 'GDN-001',
    truckNo: 'KA-04-E-4567',
    eWayBill: 'EWB-892102910'
  });

  const oldPcState = getFullAppState();
  assert.strictEqual(oldPcState.settings.companyName, 'Kavitha Cement Agencies');
  assert(oldPcState.dealers.some(d => d.name === 'Balaji Infrastructure Pvt Ltd'));
  console.log(`   Old PC State Created: Firm="${oldPcState.settings.companyName}", Dealers=${oldPcState.dealers.length}, Orders=${oldPcState.orders.length}`);

  // Create a backup snapshot in mock Google Drive
  checkpointDatabase();
  const liveDbPath = getDatabasePath();
  const backupFileName = 'Kavitha_Cement_Agencies_Backup_2026-10-20_231500.db';
  const backupFilePath = path.join(RECOVERY_TEST_DIR, backupFileName);
  fs.copyFileSync(liveDbPath, backupFilePath);
  assert(fs.existsSync(backupFilePath), 'Backup file must exist in mock Google Drive');
  console.log(`✅ PASS: Old PC database backed up to Google Drive: ${backupFileName}`);

  // 2. Test inspectBackupMetadata
  console.log('\n--- Step 2: Test Backup Metadata Inspection ---');
  const metadata = inspectBackupMetadata(backupFilePath);
  assert.strictEqual(metadata.type, 'sqlite');
  assert.strictEqual(metadata.companyName, 'Kavitha Cement Agencies');
  assert(metadata.dealersCount >= 2, `Expected >= 2 dealers, got ${metadata.dealersCount}`);
  assert(metadata.ordersCount >= 1, `Expected >= 1 orders, got ${metadata.ordersCount}`);
  assert(metadata.sizeKB > 0);
  console.log(`✅ PASS: Inspected backup metadata:`);
  console.log(`   - Business: "${metadata.companyName}"`);
  console.log(`   - Dealers: ${metadata.dealersCount}`);
  console.log(`   - Orders: ${metadata.ordersCount}`);
  console.log(`   - File Size: ${metadata.sizeKB} KB`);

  // 3. Simulate "New PC" (Wipe / Reset live database to a fresh blank install)
  console.log('\n--- Step 3: Simulate Fresh Install on New Computer ---');
  updateSettingsTransaction({
    companyName: 'Default New PC Business',
    tradeTagline: 'Brand New Setup'
  });
  // Clear dealers & orders to simulate clean state
  const resetState = {
    settings: { companyName: 'Blank New Computer', tradeTagline: 'Fresh Setup' },
    spotPrices: [],
    godowns: [{ id: 'GDN-001', name: 'Main Shop', location: 'Yard', maxCapacityMT: 1000, currentStockMT: 0, brands: {} }],
    dealers: [],
    orders: [],
    fleet: [],
    stockLogs: [],
    payments: []
  };
  restoreFullAppState(resetState);

  const newPcState = getFullAppState();
  assert.strictEqual(newPcState.settings.companyName, 'Blank New Computer');
  assert.strictEqual(newPcState.dealers.length, 0);
  assert.strictEqual(newPcState.orders.length, 0);
  console.log(`✅ PASS: New PC initialized with blank slate (0 dealers, 0 orders)`);

  // 4. Execute Cloud Recovery from the Google Drive backup file
  console.log('\n--- Step 4: Execute System Transfer & Recovery ---');
  const restoredState = restoreFromDatabaseFile(backupFilePath);
  assert.strictEqual(restoredState.settings.companyName, 'Kavitha Cement Agencies');
  assert(restoredState.dealers.length >= 2);
  assert(restoredState.orders.length >= 1);

  // Verify Live Database now matches recovered records
  const liveAfterRecovery = getFullAppState();
  assert.strictEqual(liveAfterRecovery.settings.companyName, 'Kavitha Cement Agencies');
  assert.strictEqual(liveAfterRecovery.settings.gstin, '29ABCDE5678F1Z2');
  assert(liveAfterRecovery.dealers.some(d => d.name === 'Balaji Infrastructure Pvt Ltd'));
  assert(liveAfterRecovery.orders.some(o => o.truckNo === 'KA-04-E-4567'));
  console.log(`✅ PASS: System Recovery 100% SUCCESSFUL!`);
  console.log(`   - Live Business Restored to: "${liveAfterRecovery.settings.companyName}"`);
  console.log(`   - Restored Dealers: ${liveAfterRecovery.dealers.length}`);
  console.log(`   - Restored Orders: ${liveAfterRecovery.orders.length}`);

  // 5. Test JSON Backup Inspection & Recovery
  console.log('\n--- Step 5: Test JSON Backup Recovery ---');
  const jsonBackupPath = path.join(RECOVERY_TEST_DIR, 'test_export.json');
  fs.writeFileSync(jsonBackupPath, JSON.stringify(liveAfterRecovery, null, 2));

  const jsonMeta = inspectBackupMetadata(jsonBackupPath);
  assert.strictEqual(jsonMeta.type, 'json');
  assert.strictEqual(jsonMeta.companyName, 'Kavitha Cement Agencies');
  assert.strictEqual(jsonMeta.dealersCount, liveAfterRecovery.dealers.length);
  console.log(`✅ PASS: JSON backup inspection confirmed: ${jsonMeta.dealersCount} dealers, ${jsonMeta.ordersCount} orders`);

} finally {
  // Teardown & cleanup
  console.log('\n--- Cleaning up test artifacts ---');
  if (fs.existsSync(RECOVERY_TEST_DIR)) {
    fs.rmSync(RECOVERY_TEST_DIR, { recursive: true, force: true });
  }
  // Restore original state
  restoreFullAppState(originalState);
  console.log('✅ PASS: Cleaned up test database and temporary directories');
}

console.log('\n=============================================================');
console.log('🎉 SYSTEM TRANSFER & CLOUD RECOVERY: ALL TESTS PASSED (100%)!');
console.log('=============================================================\n');
