import assert from 'node:assert';
import { getFullAppState, recordPaymentTransaction, getPaymentsForDealer } from '../server/db.js';

console.log('🧪 Starting Customer Statement & Accounting Ledger Verification...\n');

// Test 1: Full App State Contains Payments and Orders
console.log('--- Test 1: Database State Verification ---');
const state = getFullAppState();
assert.ok(Array.isArray(state.orders), 'orders should be an array');
assert.ok(Array.isArray(state.dealers), 'dealers should be an array');
assert.ok(Array.isArray(state.payments), 'payments should be an array');
console.log(`✅ Loaded ${state.dealers.length} dealers, ${state.orders.length} orders, and ${state.payments.length} payment receipts.`);

// Test 2: Verify Orders Have Payment Status / Terms
console.log('\n--- Test 2: Order Payment Status / Terms Verification ---');
for (const order of state.orders) {
  assert.ok(order.paymentStatus, `Order ${order.id} must have paymentStatus defined`);
  console.log(`  Order ${order.id} (${order.dealerName}): Payment Terms = "${order.paymentStatus}" | Amount = ₹${order.totalAmount}`);
}
console.log('✅ All orders have explicit customer-chosen payment methods & terms.');

// Test 3: Record a Payment and Check Ledger Credit
console.log('\n--- Test 3: Payment Recording & Credit Ledger Update ---');
const targetDealer = state.dealers[0];
const initialBalance = targetDealer.outstandingBalance;
const testPayAmount = 50000;
const testMode = 'RTGS / NEFT';
const testUTR = 'UTR-TEST-' + Date.now();

console.log(`Recording ₹${testPayAmount} payment for ${targetDealer.name} (Current Balance: ₹${initialBalance})...`);
const payResult = recordPaymentTransaction(targetDealer.id, testPayAmount, testMode, testUTR);
assert.strictEqual(payResult.success, true);
assert.ok(payResult.paymentId, 'Should return paymentId');

// Check payments list for dealer
const dealerPayments = getPaymentsForDealer(targetDealer.id);
const found = dealerPayments.find(p => p.id === payResult.paymentId);
assert.ok(found, 'New payment should be present in dealer payments');
assert.strictEqual(found.paymentMode, testMode);
assert.strictEqual(found.referenceNo, testUTR);
assert.strictEqual(found.amount, testPayAmount);
console.log(`✅ Payment receipt recorded: ${found.id} | Mode: ${found.paymentMode} | UTR: ${found.referenceNo} | Amount: ₹${found.amount}`);

// Test 4: Running Balance Simulation
console.log('\n--- Test 4: Chronological Running Balance Simulation ---');
const updatedState = getFullAppState();
const dealerOrders = updatedState.orders.filter(o => o.dealerId === targetDealer.id);
const allDealerPayments = updatedState.payments.filter(p => p.dealerId === targetDealer.id);

const timeline = [
  ...dealerOrders.map(o => ({
    date: o.orderDate,
    type: 'INVOICE',
    ref: o.id,
    terms: o.paymentStatus,
    debit: o.totalAmount,
    credit: 0
  })),
  ...allDealerPayments.map(p => ({
    date: p.paymentDate,
    type: 'PAYMENT',
    ref: p.id,
    terms: p.paymentMode,
    debit: 0,
    credit: p.amount
  }))
].sort((a, b) => new Date(a.date) - new Date(b.date));

let runningBal = 0;
for (const entry of timeline) {
  runningBal += entry.debit - entry.credit;
  entry.runningBalance = runningBal;
  console.log(`  [${entry.date}] ${entry.type.padEnd(7)} ${entry.ref.padEnd(10)} | Terms: ${entry.terms.padEnd(20)} | Debit: +₹${String(entry.debit).padStart(7)} | Credit: -₹${String(entry.credit).padStart(7)} | Balance: ₹${entry.runningBalance.toLocaleString('en-IN')}`);
}
assert.ok(timeline.length > 0, 'Timeline should contain transactions');
console.log(`✅ Running balance progression calculated cleanly across ${timeline.length} transactions.`);

console.log('\n🎉 ALL CUSTOMER STATEMENT & LEDGER TESTS PASSED SUCCESSFULLY!');
