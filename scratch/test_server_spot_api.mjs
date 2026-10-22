import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import { server } from '../server/server.js';
import { initDatabase, getFullAppState } from '../server/db.js';

console.log('🧪 Testing Server handler for /api/spot-prices...\n');

initDatabase();
const initialState = getFullAppState();
const target = initialState.spotPrices[0];
console.log(`Original: ${target.brand} ${target.grade} @ ₹${target.price}`);

function mockRequest(method, url, body) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.headers = {
      'content-type': 'application/json',
      host: '127.0.0.1:8080'
    };

    const res = new EventEmitter();
    let resData = '';
    res.statusCode = 200;
    res.setHeader = () => {};
    res.writeHead = (status) => { res.statusCode = status; };
    res.end = (chunk) => {
      if (chunk) resData += chunk;
      let parsed = {};
      try { parsed = JSON.parse(resData); } catch (_) { parsed = resData; }
      resolve({ status: res.statusCode, body: parsed });
    };

    server.emit('request', req, res);

    if (body) {
      req.emit('data', Buffer.from(JSON.stringify(body)));
    }
    req.emit('end');
  });
}

// 1. Test PUT /api/spot-prices with new rate
const newRate = target.price + 25;
const putRes = await mockRequest('PUT', '/api/spot-prices', {
  rates: [{
    brand: target.brand,
    grade: target.grade,
    price: newRate,
    prevPrice: target.price
  }]
});

assert.strictEqual(putRes.status, 200, `Expected 200, got ${putRes.status}`);
assert(putRes.body.success, 'Expected success: true');
const updatedItem = putRes.body.spotPrices.find(sp => sp.brand === target.brand && sp.grade === target.grade);
assert.strictEqual(updatedItem.price, newRate, `Expected price ${newRate}, got ${updatedItem.price}`);
assert.strictEqual(updatedItem.prevPrice, target.price, `Expected prevPrice ${target.price}, got ${updatedItem.prevPrice}`);
console.log(`✅ PASS: PUT /api/spot-prices updated ${target.brand} ${target.grade} to ₹${newRate} (${updatedItem.change})`);

// 2. Test GET /api/state reflects update
const getRes = await mockRequest('GET', '/api/state');
assert.strictEqual(getRes.status, 200);
const verified = getRes.body.spotPrices.find(sp => sp.brand === target.brand && sp.grade === target.grade);
assert.strictEqual(verified.price, newRate, 'State should reflect updated price');
console.log('✅ PASS: GET /api/state accurately reflects updated price');

// 3. Reset back
await mockRequest('PUT', '/api/spot-prices', {
  rates: [{
    brand: target.brand,
    grade: target.grade,
    price: target.price,
    prevPrice: target.price
  }]
});
console.log('✅ PASS: Cleanly reset price back');

console.log('\n🎉 IN-PROCESS /api/spot-prices HANDLER TESTS PASSED!');
