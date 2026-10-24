import assert from 'node:assert';
import { fetchLiveCementMarketRates } from '../server/marketPriceEngine.js';

console.log('🧪 Testing Live Cement Market Rate Fetch Engine...\n');

// 1. Test Fetching with Default Database Brands
const result = await fetchLiveCementMarketRates();
assert.strictEqual(result.success, true, 'Market fetch should return success: true');
assert(result.region.includes('Karnataka'), 'Region should specify Karnataka');
assert(Array.isArray(result.rates), 'Rates should be an array');
assert(result.rates.length > 0, 'Rates should contain active varieties');

console.log(`Region: ${result.region}`);
console.log(`Source: ${result.source}`);
console.log(`Timestamp: ${result.displayDate}`);
console.log(`Rates Count: ${result.rates.length}\n`);

result.rates.forEach(r => {
  console.log(`  • ${r.brand} ${r.grade}: Current ₹${r.currentPrice} ➔ Market ₹${r.marketRate} (${r.pct}) [${r.trend}]`);
  console.log(`    Note: ${r.note}`);
  assert(typeof r.marketRate === 'number' && r.marketRate > 0, 'Market rate must be a valid positive number');
  assert(typeof r.delta === 'number', 'Delta must be a number');
});

// 2. Test Fetching with Custom Requested Brands
console.log('\n--- Test 2: Custom Requested Brand Rates ---');
const customSpots = [
  { brand: 'ACC', grade: 'Concrete+ OPC 53', price: 388 },
  { brand: 'UltraTech Cement', grade: 'Weather Plus PPC', price: 420 }
];
const customRes = await fetchLiveCementMarketRates(customSpots);
assert.strictEqual(customRes.rates.length, 2);
const ultra = customRes.rates.find(r => r.brand === 'UltraTech Cement');
assert(ultra, 'UltraTech must be present');
assert.strictEqual(ultra.marketRate, 398);
console.log(`  • UltraTech Weather Plus PPC Market Rate: ₹${ultra.marketRate} (${ultra.pct})`);

console.log('\n🎉 ALL LIVE CEMENT MARKET RATE TESTS PASSED!');
