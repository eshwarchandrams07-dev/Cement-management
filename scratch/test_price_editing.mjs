import assert from 'node:assert';
import {
  initDatabase,
  getFullAppState,
  updateSpotPricesTransaction,
  addBrandTransaction
} from '../server/db.js';

console.log('🧪 Running Cement Brands Price Editing Tests...\n');

// 1. Initialize SQLite Database
initDatabase();
const initialState = getFullAppState();
console.log(`Initial Brands in Portfolio: ${initialState.spotPrices.length}`);
assert(initialState.spotPrices.length > 0, 'Should have at least 1 brand configured');

const targetBrand = initialState.spotPrices[0];
console.log(`Target Brand: ${targetBrand.brand} ${targetBrand.grade}, Current Price: ₹${targetBrand.price}`);

// 2. Test Single Price Update (e.g. Price Increase due to circular)
console.log('\n--- Test 1: Update Cement Price (Increase +₹15) ---');
const oldPrice = targetBrand.price;
const newIncreasedPrice = oldPrice + 15;

updateSpotPricesTransaction([{
  brand: targetBrand.brand,
  grade: targetBrand.grade,
  price: newIncreasedPrice,
  prevPrice: oldPrice
}]);

let state = getFullAppState();
let updatedItem = state.spotPrices.find(sp => sp.brand === targetBrand.brand && sp.grade === targetBrand.grade);

assert.strictEqual(updatedItem.price, newIncreasedPrice, 'Price must match new increased price');
assert.strictEqual(updatedItem.prevPrice, oldPrice, 'prevPrice must match original price');
assert(updatedItem.change.startsWith('+'), `Change percentage must start with '+' for increase, got: ${updatedItem.change}`);
console.log(`✅ PASS: Updated ${targetBrand.brand} ${targetBrand.grade} from ₹${oldPrice} to ₹${newIncreasedPrice} (${updatedItem.change})`);

// 3. Test Price Reduction (e.g. Depot discount -₹10)
console.log('\n--- Test 2: Update Cement Price (Reduction -₹10) ---');
const newReducedPrice = newIncreasedPrice - 10;

updateSpotPricesTransaction([{
  brand: targetBrand.brand,
  grade: targetBrand.grade,
  price: newReducedPrice,
  prevPrice: newIncreasedPrice
}]);

state = getFullAppState();
updatedItem = state.spotPrices.find(sp => sp.brand === targetBrand.brand && sp.grade === targetBrand.grade);

assert.strictEqual(updatedItem.price, newReducedPrice, 'Price must match new reduced price');
assert.strictEqual(updatedItem.prevPrice, newIncreasedPrice, 'prevPrice must match previous price');
assert(updatedItem.change.startsWith('-'), `Change percentage must start with '-' for decrease, got: ${updatedItem.change}`);
console.log(`✅ PASS: Price reduced to ₹${newReducedPrice} (${updatedItem.change})`);

// 4. Test Multi-Brand Batch Morning Circular Update
console.log('\n--- Test 3: Batch Update Morning Circular Rates Across Multiple Brands ---');
const allBrands = state.spotPrices.slice(0, 3);
const batchUpdates = allBrands.map(b => ({
  brand: b.brand,
  grade: b.grade,
  price: b.price + 5,
  prevPrice: b.price
}));

updateSpotPricesTransaction(batchUpdates);

state = getFullAppState();
for (const b of batchUpdates) {
  const item = state.spotPrices.find(sp => sp.brand === b.brand && sp.grade === b.grade);
  assert.strictEqual(item.price, b.price, `Brand ${b.brand} price should be updated to ${b.price}`);
  assert.strictEqual(item.prevPrice, b.prevPrice, `Brand ${b.brand} prevPrice should match`);
}
console.log(`✅ PASS: Batch updated ${batchUpdates.length} cement brands simultaneously`);

// 5. Restore original prices
console.log('\n--- Restoring Initial Prices ---');
updateSpotPricesTransaction([{
  brand: targetBrand.brand,
  grade: targetBrand.grade,
  price: oldPrice,
  prevPrice: oldPrice
}]);
for (const b of allBrands) {
  updateSpotPricesTransaction([{
    brand: b.brand,
    grade: b.grade,
    price: b.price,
    prevPrice: b.price
  }]);
}
console.log('✅ PASS: State restored');

console.log('\n🎉 ALL CEMENT PRICE EDITING TESTS PASSED SUCCESSFULLY!');
