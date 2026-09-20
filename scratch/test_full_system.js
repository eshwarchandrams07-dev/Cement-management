/**
 * Comprehensive System Verification Script for Nandi Traders Platform
 */

const API_BASE = 'http://localhost:8080/api';

async function runTests() {
  console.log('🚀 Starting Comprehensive System Quality Audit...\n');
  let passed = 0;
  let failed = 0;

  function assert(condition, testName) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      failed++;
    }
  }

  // 1. Health Check
  try {
    const res = await fetch(`${API_BASE}/health`);
    const data = await res.json();
    assert(res.status === 200 && data.status === 'ok', '1. Server Health Check Endpoint');
  } catch (e) {
    assert(false, `1. Server Health Check Endpoint: ${e.message}`);
  }

  // 2. Fetch Full State
  let initialState = null;
  try {
    const res = await fetch(`${API_BASE}/state`);
    initialState = await res.json();
    assert(res.status === 200 && Array.isArray(initialState.orders) && Array.isArray(initialState.dealers), '2. Full State Hydration');
  } catch (e) {
    assert(false, `2. Full State Hydration: ${e.message}`);
  }

  // 3. Password Security on Reset Data (Must require 5743)
  try {
    // 3a. Wrong password should be rejected with 403
    const badRes = await fetch(`${API_BASE}/reset-demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong_password' })
    });
    assert(badRes.status === 403, '3a. Reset Demo rejects incorrect password (403)');

    const badClearRes = await fetch(`${API_BASE}/clear-data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: '9999' })
    });
    assert(badClearRes.status === 403, '3b. Clear Data rejects incorrect password (403)');
  } catch (e) {
    assert(false, `3. Password Security: ${e.message}`);
  }

  // 4. Create New Customer / Dealer
  let testDealerId = null;
  try {
    const newDealerPayload = {
      name: 'Test Infrastructure Ltd',
      contactPerson: 'Ramesh Gowda',
      phone: '+91 99000 88776',
      city: 'Tumkur Road, Bangalore',
      gstin: '29TESTD9999P1Z1',
      creditLimit: 3000000,
      creditDays: 15,
      type: 'Infrastructure Contractor',
      rating: 'AA'
    };
    const res = await fetch(`${API_BASE}/dealers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newDealerPayload)
    });
    const data = await res.json();
    testDealerId = data.dealerId;
    assert(res.status === 201 && testDealerId, `4. Register New Dealer (ID: ${testDealerId})`);
  } catch (e) {
    assert(false, `4. Register New Dealer: ${e.message}`);
  }

  // 5. Create Order with Real-Life Business Numbers (Decimal MT, Credit 15 Days)
  let testOrderId = null;
  try {
    const orderPayload = {
      dealerId: testDealerId,
      dealerName: 'Test Infrastructure Ltd',
      brand: 'ACC',
      grade: 'Concrete+ OPC 53',
      quantityBags: 42,
      quantityMT: 2.1, // Fractional MT
      ratePerBag: 395,
      freightAmount: 850,
      baseAmount: 42 * 395, // 16590
      taxAmount: Math.round((16590 + 850) * 0.18), // 3139
      totalAmount: (16590 + 850) + Math.round((16590 + 850) * 0.18), // 20579
      status: 'Confirmed',
      godownId: 'DIRECT_PLANT',
      truckNo: 'KA-04-E-1122',
      eWayBill: '281099887766',
      orderDate: '2026-09-23', // Future date test
      paymentStatus: 'Credit - 15 Days'
    };

    const res = await fetch(`${API_BASE}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(orderPayload)
    });
    const data = await res.json();
    testOrderId = data.order.id;
    assert(res.status === 201 && testOrderId && data.order.quantityMT === 2.1, `5. Create Order with 2.1 MT and Future Date (ID: ${testOrderId})`);

    // Verify dealer balance increased by 20579 and creditDays updated to 15
    const dealerInState = data.state.dealers.find(d => d.id === testDealerId);
    assert(dealerInState && dealerInState.outstandingBalance === 20579 && dealerInState.creditDays === 15, `5b. Dealer balance updated to ₹20,579 and credit days = 15`);
  } catch (e) {
    assert(false, `5. Create Order: ${e.message}`);
  }

  // 6. Record Custom Payment Amount (e.g. odd amount ₹323)
  try {
    const res = await fetch(`${API_BASE}/dealers/${testDealerId}/payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 323, paymentMode: 'UPI / Immediate', referenceNo: 'UPI-987654321' })
    });
    const data = await res.json();
    const updatedDealer = data.state.dealers.find(d => d.id === testDealerId);
    assert(res.status === 200 && updatedDealer && updatedDealer.outstandingBalance === 20256, '6. Record Payment of ₹323 updates balance to ₹20,256');
  } catch (e) {
    assert(false, `6. Record Payment: ${e.message}`);
  }

  // 7. Inward Stock Receipt
  try {
    const inwardPayload = {
      godownId: 'GDN-001',
      brandKey: 'Ramco Super Grade OPC 53',
      quantityBags: 300,
      source: 'Factory Direct Trailer',
      challanNo: 'CHL-TEST-8800'
    };
    const res = await fetch(`${API_BASE}/inventory/inward`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inwardPayload)
    });
    const data = await res.json();
    const gdn = data.state.godowns.find(g => g.id === 'GDN-001');
    assert(res.status === 201 && gdn, '7. Inward Stock of 300 Bags (15 MT) added to inventory');
  } catch (e) {
    assert(false, `7. Inward Stock: ${e.message}`);
  }

  // 8. Update Order Status
  try {
    const res = await fetch(`${API_BASE}/orders/${testOrderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Delivered' })
    });
    const data = await res.json();
    const updatedOrder = data.state.orders.find(o => o.id === testOrderId);
    assert(res.status === 200 && updatedOrder && updatedOrder.status === 'Delivered', '8. Update Order Status to Delivered');
  } catch (e) {
    assert(false, `8. Update Order Status: ${e.message}`);
  }

  // 9. Update Settings
  try {
    const settingsPayload = {
      companyName: 'Nandi Traders Enterprise',
      phone: '+91 80 2839 4410'
    };
    const res = await fetch(`${API_BASE}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settingsPayload)
    });
    const data = await res.json();
    assert(res.status === 200 && data.state.settings.companyName === 'Nandi Traders Enterprise', '9. Update Firm Profile Settings');
  } catch (e) {
    assert(false, `9. Update Settings: ${e.message}`);
  }

  // 10. Clean up test dealer
  try {
    const res = await fetch(`${API_BASE}/dealers/${testDealerId}`, { method: 'DELETE' });
    assert(res.status === 200, `10. Clean up test dealer`);
  } catch (e) {
    assert(false, `10. Clean up test dealer: ${e.message}`);
  }

  // Restore company name
  await fetch(`${API_BASE}/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ companyName: 'Nandi Traders' })
  });

  console.log(`\n================================`);
  console.log(`Audit Summary: ${passed} PASSED, ${failed} FAILED`);
  console.log(`================================\n`);
  return failed === 0;
}

runTests().then(ok => process.exit(ok ? 0 : 1));
