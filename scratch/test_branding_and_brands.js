import assert from 'node:assert';
import {
  initDatabase,
  getFullAppState,
  updateSettingsTransaction,
  addBrandTransaction,
  deleteBrandTransaction
} from '../server/db.js';

console.log('🧪 Running Multi-Trader White-Label & Brand Management Tests...\n');

// 1. Initialize SQLite Database
initDatabase();
const initialState = getFullAppState();
console.log(`Initial Company: ${initialState.settings.companyName || 'N/A'}`);
console.log(`Initial Brands Count: ${initialState.spotPrices.length}`);

// 2. Test Custom Business Name Change
console.log('\n--- Test 1: Change Business Name ---');
updateSettingsTransaction({
  companyName: 'Sri Raghavendra Cement Traders',
  tradeTagline: 'Authorized Wholesale Cement Dealers',
  gstin: '29ABCDE1234F1Z5'
});

const stateAfterName = getFullAppState();
assert.strictEqual(stateAfterName.settings.companyName, 'Sri Raghavendra Cement Traders', 'Settings companyName should be updated');
assert.strictEqual(stateAfterName.settings.tradeTagline, 'Authorized Wholesale Cement Dealers', 'Settings tagline should be updated');
assert(stateAfterName.godowns[0].name.includes('Sri Raghavendra Cement Traders'), 'Godown name should reflect new business name');
console.log('✅ PASS: Business name successfully customized to "Sri Raghavendra Cement Traders" and reflected in godown');

// 3. Test Adding a New Cement Brand & Grade
console.log('\n--- Test 2: Add New Cement Brand ---');
const newBrandData = {
  brand: 'UltraTech Cement',
  grade: 'Weather Plus PPC',
  price: 425,
  initialStock: 1200
};

const brandRes = addBrandTransaction(newBrandData);
assert.strictEqual(brandRes.brand, 'UltraTech Cement');
assert.strictEqual(brandRes.grade, 'Weather Plus PPC');
assert.strictEqual(brandRes.price, 425);

const stateAfterAdd = getFullAppState();
const ultraSpot = stateAfterAdd.spotPrices.find(sp => sp.brand === 'UltraTech Cement' && sp.grade === 'Weather Plus PPC');
assert(ultraSpot, 'UltraTech Cement must be present in spotPrices');
assert.strictEqual(ultraSpot.price, 425, 'Depot benchmark rate should match');

const ultraStockBags = stateAfterAdd.godowns[0].brands['UltraTech Cement Weather Plus PPC'];
assert.strictEqual(ultraStockBags, 1200, 'Godown stock should have 1200 bags of UltraTech Cement');
console.log('✅ PASS: New cement brand "UltraTech Cement Weather Plus PPC" added with price ₹425 and 1,200 bags stock');

// 4. Test Updating Spot Rate on an Existing Brand
console.log('\n--- Test 3: Update Existing Brand Rate ---');
addBrandTransaction({
  brand: 'UltraTech Cement',
  grade: 'Weather Plus PPC',
  price: 435,
  initialStock: 0
});

const stateAfterPriceUpdate = getFullAppState();
const updatedSpot = stateAfterPriceUpdate.spotPrices.find(sp => sp.brand === 'UltraTech Cement');
assert.strictEqual(updatedSpot.price, 435, 'Price should update to 435');
console.log('✅ PASS: Brand depot price updated to ₹435/bag');

// 5. Test Deleting Cement Brand
// 5. Test Deleting Cement Brand & Tagline Sync
console.log('\n--- Test 4: Delete Cement Brand ---');
const initialBrandCount = stateAfterPriceUpdate.spotPrices.length;
deleteBrandTransaction({ brand: 'UltraTech Cement', grade: 'Weather Plus PPC' });

const stateAfterDelete = getFullAppState();
const deletedSpot = stateAfterDelete.spotPrices.find(sp => sp.brand === 'UltraTech Cement' && sp.grade === 'Weather Plus PPC');
assert.strictEqual(deletedSpot, undefined, 'UltraTech Cement should no longer be in spotPrices');
assert.strictEqual(stateAfterDelete.godowns[0].brands['UltraTech Cement Weather Plus PPC'], undefined, 'Godown stock for deleted brand should be removed');
assert.strictEqual(stateAfterDelete.spotPrices.length, initialBrandCount - 1, 'Total brands count should decrease by 1');
assert(!stateAfterDelete.settings.tradeTagline.includes('UltraTech Cement'), 'Tagline must not include deleted brand');
console.log('✅ PASS: Cement brand successfully removed from active portfolio and tagline synchronized');

// 6. Reset Company Name Back to Nandi Traders for standard default demo
updateSettingsTransaction({
  companyName: 'Nandi Traders',
  tradeTagline: '',
  gstin: '29AAACV9821L1Z4'
});
const resetState = getFullAppState();
assert.strictEqual(resetState.settings.companyName, 'Nandi Traders');
assert(resetState.settings.tradeTagline.startsWith('Authorised Distributors:'), 'Tagline should auto-sync with active brands');
console.log(`✅ PASS: Reset completed. Dynamic Tagline is "${resetState.settings.tradeTagline}"`);
console.log('\n🎉 ALL WHITE-LABEL BRANDING & BRAND MANAGEMENT TESTS PASSED!');
