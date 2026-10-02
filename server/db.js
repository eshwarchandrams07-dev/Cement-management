/**
 * Nandi Traders - SQLite Database Engine
 * Powered by Node.js built-in node:sqlite (ACID compliant, zero external dependencies)
 */

import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_DIR = path.resolve(__dirname, '../data');
const DB_PATH = path.join(DB_DIR, 'nandi_traders.db');

// Ensure data directory exists
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

// Enable WAL mode for high performance concurrency & foreign keys
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

// Initialize Tables
export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spot_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      brand TEXT NOT NULL,
      grade TEXT NOT NULL,
      price REAL NOT NULL,
      prev_price REAL NOT NULL,
      change TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS godowns (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      max_capacity_mt REAL NOT NULL,
      current_stock_mt REAL NOT NULL,
      manager TEXT NOT NULL,
      phone TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS godown_stocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      godown_id TEXT NOT NULL,
      brand_grade TEXT NOT NULL,
      bags INTEGER NOT NULL,
      UNIQUE(godown_id, brand_grade),
      FOREIGN KEY(godown_id) REFERENCES godowns(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dealers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      type TEXT NOT NULL,
      phone TEXT NOT NULL,
      city TEXT NOT NULL,
      gstin TEXT NOT NULL,
      credit_limit REAL NOT NULL,
      outstanding_balance REAL NOT NULL,
      credit_days INTEGER NOT NULL,
      rating TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      dealer_id TEXT NOT NULL,
      dealer_name TEXT NOT NULL,
      brand TEXT NOT NULL,
      grade TEXT NOT NULL,
      quantity_mt REAL NOT NULL,
      quantity_bags INTEGER NOT NULL,
      rate_per_bag REAL NOT NULL,
      base_amount REAL NOT NULL,
      freight_amount REAL NOT NULL,
      tax_amount REAL NOT NULL,
      total_amount REAL NOT NULL,
      status TEXT NOT NULL,
      godown_id TEXT NOT NULL,
      truck_no TEXT,
      e_way_bill TEXT,
      order_date TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS fleet (
      id TEXT PRIMARY KEY,
      truck_no TEXT NOT NULL UNIQUE,
      transporter TEXT NOT NULL,
      driver_name TEXT NOT NULL,
      driver_phone TEXT NOT NULL,
      capacity_mt REAL NOT NULL,
      current_order_id TEXT,
      status TEXT NOT NULL,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      e_way_bill TEXT,
      progress INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS stock_logs (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      type TEXT NOT NULL,
      godown_id TEXT NOT NULL,
      brand TEXT NOT NULL,
      quantity_bags INTEGER NOT NULL,
      source TEXT NOT NULL,
      challan_no TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS ai_query_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      tools_called TEXT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      dealer_id TEXT NOT NULL,
      dealer_name TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      reference_no TEXT,
      payment_date TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(dealer_id) REFERENCES dealers(id) ON DELETE CASCADE
    );
  `);

  // Check if seeding is required
  const settingsCount = db.prepare('SELECT COUNT(*) as count FROM settings;').get().count;
  if (settingsCount === 0) {
    seedDefaultData();
  }
}

export function seedDefaultData() {
  db.exec('BEGIN TRANSACTION;');

  try {
    // 1. Settings
    const defaultSettings = {
      companyName: 'Nandi Traders',
      tradeTagline: 'Authorised Distributors for ACC, Ramco, Priya & Zuari Cement',
      gstin: '29AAACV9821L1Z4',
      stateCode: '29-Karnataka',
      pan: 'AAACV9821L',
      email: 'billing@nanditraders.com',
      phone: '+91 80 2839 4410',
      address: 'Plot 14-B, Logistic Freight Corridor, Industrial Suburb, Bangalore - 560058',
      hsnCode: '2523',
      gstRate: '18',
      currency: '₹',
      bankName: 'HDFC Bank',
      accountNumber: '50200084920199',
      ifscCode: 'HDFC0000240',
      branchName: 'Indiranagar Branch, Bangalore',
      termsAndConditions: '1. Goods once sold and unloaded at destination site will not be taken back.\n2. Cement bags must be stored in moisture-proof godowns 15cm above ground floor.\n3. Interest @ 18% p.a. will be levied on bills unpaid beyond agreed credit terms.\n4. All disputes subject to Bangalore jurisdiction only.'
    };

    const insertSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);');
    for (const [k, v] of Object.entries(defaultSettings)) {
      insertSetting.run(k, v);
    }

    // 2. Spot Prices - ACC, Ramco, Priya, Zuari
    db.exec('DELETE FROM spot_prices;');
    const insertSpot = db.prepare('INSERT INTO spot_prices (brand, grade, price, prev_price, change) VALUES (?, ?, ?, ?, ?);');
    const spots = [
      ['ACC', 'Concrete+ OPC 53', 388, 383, '+1.31%'],
      ['ACC', 'Suraksha PPC', 362, 359, '+0.84%'],
      ['ACC', 'Gold Water Shield', 410, 408, '+0.49%'],
      ['Ramco', 'Super Grade OPC 53', 392, 390, '+0.51%'],
      ['Ramco', 'Supercrete PPC', 368, 364, '+1.10%'],
      ['Ramco', 'Karthane OPC 43', 374, 375, '-0.27%'],
      ['Priya', 'Super OPC 53', 378, 374, '+1.07%'],
      ['Priya', 'Champion PPC', 352, 350, '+0.57%'],
      ['Zuari', 'Cement OPC 53', 382, 379, '+0.79%'],
      ['Zuari', 'Power PPC', 356, 358, '-0.56%']
    ];
    for (const s of spots) insertSpot.run(...s);

    // 3. Single Shop Location (Nandi Traders)
    db.exec('DELETE FROM godowns;');
    db.exec('DELETE FROM godown_stocks;');
    const insertGodown = db.prepare('INSERT INTO godowns (id, name, location, max_capacity_mt, current_stock_mt, manager, phone) VALUES (?, ?, ?, ?, ?, ?, ?);');
    insertGodown.run('GDN-001', 'Nandi Traders (Main Shop)', 'Plot 14-B, Logistic Freight Corridor, Industrial Suburb, Bangalore - 560058', 1000, 3320, 'Nandi Traders', '+91 80 2839 4410');

    const insertStock = db.prepare('INSERT INTO godown_stocks (godown_id, brand_grade, bags) VALUES (?, ?, ?);');
    const stocks = [
      ['GDN-001', 'ACC Concrete+ OPC 53', 6200],
      ['GDN-001', 'Ramco Super Grade OPC 53', 7400],
      ['GDN-001', 'Priya Super OPC 53', 4800],
      ['GDN-001', 'Zuari Cement OPC 53', 4000],
      ['GDN-001', 'ACC Suraksha PPC', 5400],
      ['GDN-001', 'Ramco Supercrete PPC', 5600],
      ['GDN-001', 'Priya Champion PPC', 4600],
      ['GDN-001', 'Zuari Power PPC', 4800]
    ];
    for (const stk of stocks) insertStock.run(...stk);

    // 4. Dealers
    db.exec('DELETE FROM dealers;');
    const insertDealer = db.prepare('INSERT INTO dealers (id, name, contact_person, type, phone, city, gstin, credit_limit, outstanding_balance, credit_days, rating) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);');
    insertDealer.run('DLR-101', 'Apex Infra & Highrise Projects', 'Vikramaditya Hegde', 'Infrastructure Contractor', '+91 98220 54123', 'Bangalore Metro', '29ABCDE1234F1Z5', 5000000, 3125000, 30, 'AAA');
    insertDealer.run('DLR-102', 'Krishna Builders & Developers', 'M. Krishna Murthy', 'Real Estate Developer', '+91 99011 77334', 'Mysore Urban', '29PQRSM5678G2Z1', 3000000, 1840000, 21, 'AA');
    insertDealer.run('DLR-103', 'Shakti Cement & Steel Traders', 'Suresh Agarwal', 'Sub-Dealer Retail Network', '+91 98450 99441', 'Hubli Central', '29KLMNO9012H3Z8', 2000000, 460000, 15, 'AAA');
    insertDealer.run('DLR-104', 'Metro Ready-Mix Concrete Corp', 'Anand Kulkarni', 'RMC Batching Plant', '+91 94498 33211', 'Peenya Industrial Area', '29UVWXYZ3456I4Z2', 6000000, 5240000, 30, 'A');

    // 5. Orders
    db.exec('DELETE FROM orders;');
    const insertOrder = db.prepare(`
      INSERT INTO orders (id, dealer_id, dealer_name, brand, grade, quantity_mt, quantity_bags, rate_per_bag, base_amount, freight_amount, tax_amount, total_amount, status, godown_id, truck_no, e_way_bill, order_date, payment_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `);
    insertOrder.run('ORD-9041', 'DLR-101', 'Apex Infra & Highrise Projects', 'Ramco', 'Super Grade OPC 53', 50, 1000, 392, 392000, 18000, 114800, 524800, 'Delivered', 'GDN-001', 'KA-04-E-8812', '281099234101', '2026-09-14', 'Credit - 30 Days');
    insertOrder.run('ORD-9042', 'DLR-104', 'Metro Ready-Mix Concrete Corp', 'ACC', 'Concrete+ OPC 53', 80, 1600, 388, 620800, 26000, 181104, 827904, 'In-Transit', 'GDN-001', 'KA-01-AB-4450', '281099451290', '2026-09-16', 'Credit - 30 Days');
    insertOrder.run('ORD-9043', 'DLR-102', 'Krishna Builders & Developers', 'Priya', 'Super OPC 53', 30, 600, 378, 226800, 12000, 66864, 305664, 'Confirmed', 'GDN-001', 'KA-09-C-1980', '281099567812', '2026-09-17', 'Advance Received');
    insertOrder.run('ORD-9044', 'DLR-103', 'Shakti Cement & Steel Traders', 'Zuari', 'Power PPC', 25, 500, 356, 178000, 9500, 52500, 240000, 'Pending', 'GDN-001', 'Unassigned', 'Pending Generation', '2026-09-17', 'Credit - 15 Days');
    insertOrder.run('ORD-9045', 'DLR-101', 'Apex Infra & Highrise Projects', 'ACC', 'Concrete+ OPC 53', 40, 800, 395, 316000, 14000, 92400, 422400, 'Delivered', 'GDN-001', 'KA-04-E-8812', '281099882211', '2026-09-18', 'Credit - 30 Days');

    // 6. Fleet
    db.exec('DELETE FROM fleet;');
    const insertFleet = db.prepare(`
      INSERT INTO fleet (id, truck_no, transporter, driver_name, driver_phone, capacity_mt, current_order_id, status, origin, destination, e_way_bill, progress)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `);
    insertFleet.run('FLT-01', 'KA-01-AB-4450', 'Southern Heavy Haul Logistics', 'Manjunath Gowda', '+91 99880 12345', 40, 'ORD-9042', 'In-Transit', 'Harbor Silo Depot', 'Metro Ready-Mix Plant, Peenya', '281099451290', 65);
    insertFleet.run('FLT-02', 'KA-04-E-8812', 'Balaji Freightlines', 'Ramesh Yadav', '+91 98441 55678', 30, 'ORD-9041', 'Delivered', 'Central Railhead Yard', 'Apex Infra Site, Whitefield', '281099234101', 100);
    insertFleet.run('FLT-03', 'KA-09-C-1980', 'Nandi Express Logistics', 'Sanjay Patil', '+91 97412 33490', 35, 'ORD-9043', 'Loading', 'Central Railhead Yard', 'Krishna Heights, Mysore Rd', '281099567812', 20);
    insertFleet.run('FLT-04', 'KA-19-F-6710', 'Nandi Express Logistics', 'Girish Shetty', '+91 94481 99012', 45, null, 'Idle', 'North Highway Warehouse', 'Standing at Yard', 'N/A', 0);

    // 7. Stock Logs
    db.exec('DELETE FROM stock_logs;');
    const insertLog = db.prepare(`
      INSERT INTO stock_logs (id, date, type, godown_id, brand, quantity_bags, source, challan_no)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?);
    `);
    insertLog.run('STK-01', '2026-09-15', 'INWARD', 'GDN-001', 'Ramco Super Grade OPC 53', 2000, 'Ramco Plant Direct Railhead Rake Allocation', 'RAMCO-RK-8841');
    insertLog.run('STK-02', '2026-09-14', 'OUTWARD', 'GDN-001', 'Ramco Super Grade OPC 53', 1000, 'Dispatch to ORD-9041 (Apex Infra)', 'CHL-9041');
    insertLog.run('STK-03', '2026-09-16', 'INWARD', 'GDN-001', 'ACC Concrete+ OPC 53', 1500, 'ACC Plant Dedicated Bulk Transit', 'ACC-TR-0912');
    insertLog.run('STK-04', '2026-09-16', 'INWARD', 'GDN-001', 'Zuari Power PPC', 1200, 'Zuari Yerraguntla Plant Trailer', 'ZUARI-9921');
    insertLog.run('STK-05', '2026-09-17', 'INWARD', 'GDN-001', 'Priya Super OPC 53', 1400, 'Priya Rain Cements Allocation', 'PRIYA-6623');

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    console.error('Error seeding database:', err);
    throw err;
  }
}

/**
 * Helper: Export complete application state from SQLite
 */
export function getFullAppState() {
  // Settings
  const settingsRows = db.prepare('SELECT key, value FROM settings;').all();
  const settings = {};
  for (const r of settingsRows) {
    settings[r.key] = r.value;
  }

  // Spot prices
  const spotPrices = db.prepare('SELECT brand, grade, price, prev_price as prevPrice, change FROM spot_prices;').all();

  // Godowns with nested brand stocks
  const godownRows = db.prepare('SELECT id, name, location, max_capacity_mt as maxCapacityMT, current_stock_mt as currentStockMT, manager, phone FROM godowns;').all();
  const stocksRows = db.prepare('SELECT godown_id, brand_grade, bags FROM godown_stocks;').all();
  const godowns = godownRows.map(g => {
    const brands = {};
    for (const s of stocksRows) {
      if (s.godown_id === g.id) {
        brands[s.brand_grade] = s.bags;
      }
    }
    return { ...g, brands };
  });

  // Dealers
  const dealers = db.prepare(`
    SELECT id, name, contact_person as contactPerson, type, phone, city, gstin, credit_limit as creditLimit, outstanding_balance as outstandingBalance, credit_days as creditDays, rating
    FROM dealers;
  `).all();

  // Orders
  const orders = db.prepare(`
    SELECT id, dealer_id as dealerId, dealer_name as dealerName, brand, grade, quantity_mt as quantityMT, quantity_bags as quantityBags, rate_per_bag as ratePerBag, base_amount as baseAmount, freight_amount as freightAmount, tax_amount as taxAmount, total_amount as totalAmount, status, godown_id as godownId, truck_no as truckNo, e_way_bill as eWayBill, order_date as orderDate, payment_status as paymentStatus
    FROM orders
    ORDER BY created_at DESC;
  `).all();

  // Fleet
  const fleet = db.prepare(`
    SELECT id, truck_no as truckNo, transporter, driver_name as driverName, driver_phone as driverPhone, capacity_mt as capacityMT, current_order_id as currentOrder, status, origin, destination, e_way_bill as eWayBill, progress
    FROM fleet;
  `).all();

  // Stock logs
  const stockLogs = db.prepare(`
    SELECT id, date, type, godown_id as godownId, brand, quantity_bags as quantityBags, source, challan_no as challanNo
    FROM stock_logs
    ORDER BY created_at DESC;
  `).all();

  // Recent payment receipts
  const payments = db.prepare(`
    SELECT id, dealer_id as dealerId, dealer_name as dealerName, amount, payment_mode as paymentMode, reference_no as referenceNo, payment_date as paymentDate, created_at as createdAt
    FROM payments
    ORDER BY created_at DESC
    LIMIT 50;
  `).all();

  return {
    settings,
    spotPrices,
    godowns,
    dealers,
    orders,
    fleet,
    stockLogs,
    payments
  };
}

/**
 * Transactional: Add New Order
 */
export function createOrderTransaction(orderData) {
  const newId = orderData.id || ('ORD-' + Math.floor(1000 + Math.random() * 9000));
  const orderDate = orderData.orderDate || new Date().toISOString().split('T')[0];
  let dealerId = orderData.dealerId;
  const dealerName = orderData.dealerName || 'Direct Customer';

  // Derive credit days from payment status (dynamically supports any number of days)
  const pStatus = orderData.paymentStatus || 'Cash / Immediate UPI';
  let orderCreditDays = 30;
  const daysMatch = pStatus.match(/(\d+)\s*(?:days?|d)/i);
  if (daysMatch) {
    orderCreditDays = parseInt(daysMatch[1], 10);
  } else if (pStatus.includes('Cash') || pStatus.includes('Advance') || pStatus.includes('UPI')) {
    orderCreditDays = 0;
  }

  // Validate Quantity Bags strictly > 0
  const quantityBags = parseInt(orderData.quantityBags, 10);
  if (isNaN(quantityBags) || quantityBags <= 0) {
    throw new Error('Order quantity must be a positive integer greater than zero.');
  }

  // Validate Rate Per Bag strictly > 0
  const ratePerBag = Number(orderData.ratePerBag);
  if (isNaN(ratePerBag) || ratePerBag <= 0) {
    throw new Error('Rate per bag must be a positive number greater than zero.');
  }

  // Validate Freight Amount >= 0
  const freightAmount = Number(orderData.freightAmount);
  if (isNaN(freightAmount) || freightAmount < 0) {
    throw new Error('Freight amount must be zero or a positive number.');
  }

  if (!dealerId) {
    const existing = db.prepare('SELECT id FROM dealers WHERE LOWER(name) = LOWER(?);').get(dealerName);
    if (existing) {
      dealerId = existing.id;
      if (orderCreditDays > 0) {
        db.prepare('UPDATE dealers SET credit_days = ? WHERE id = ?;').run(orderCreditDays, dealerId);
      }
    } else {
      dealerId = 'DLR-' + Date.now().toString().slice(-4) + Math.floor(10 + Math.random() * 90);
      db.prepare(`
        INSERT INTO dealers (id, name, contact_person, type, phone, city, gstin, credit_limit, outstanding_balance, credit_days, rating)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
      `).run(dealerId, dealerName, dealerName, 'Direct Contractor / Buyer', '+91 98000 00000', 'Local Area', 'Unregistered', 2000000, 0, orderCreditDays || 30, 'A');
    }
  } else if (orderCreditDays > 0) {
    db.prepare('UPDATE dealers SET credit_days = ? WHERE id = ?;').run(orderCreditDays, dealerId);
  }

  const brand = orderData.brand || 'ACC';
  const grade = orderData.grade || 'Concrete+ OPC 53';
  const quantityMT = Number(orderData.quantityMT) || (quantityBags / 20);
  const baseAmount = Number(orderData.baseAmount) || (quantityBags * ratePerBag);
  const taxAmount = Number(orderData.taxAmount) || Math.round((baseAmount + freightAmount) * 0.18);
  const totalAmount = Number(orderData.totalAmount) || (baseAmount + freightAmount + taxAmount);
  const status = orderData.status || 'Confirmed';
  const godownId = orderData.godownId || 'DIRECT_PLANT';
  const truckNo = orderData.truckNo || 'Direct Dispatch Trailer';
  const eWayBill = orderData.eWayBill || ('2810' + Math.floor(10000000 + Math.random() * 90000000));
  const paymentStatus = orderData.paymentStatus || 'Cash / Immediate UPI';

  const order = {
    ...orderData,
    id: newId,
    dealerId,
    dealerName,
    brand,
    grade,
    quantityMT,
    quantityBags,
    ratePerBag,
    baseAmount,
    freightAmount,
    taxAmount,
    totalAmount,
    status,
    godownId,
    truckNo,
    eWayBill,
    orderDate,
    paymentStatus
  };

  db.exec('BEGIN TRANSACTION;');
  try {
    const brandKey = `${order.brand} ${order.grade}`;

    // 1. If dispatched from local warehouse / shop stock, enforce strict stock availability
    if (order.godownId && order.godownId !== 'DIRECT_PLANT') {
      const stockRow = db.prepare(`
        SELECT bags FROM godown_stocks WHERE godown_id = ? AND brand_grade = ?;
      `).get(order.godownId, brandKey);

      const availableBags = stockRow ? stockRow.bags : 0;
      if (order.quantityBags > availableBags) {
        throw new Error(`Insufficient stock in shop! Requested ${order.quantityBags} bags, but only ${availableBags} bags of ${brandKey} are available in stock.`);
      }

      // Adjust Godown stock
      db.prepare(`
        UPDATE godowns
        SET current_stock_mt = MAX(0, current_stock_mt - ?)
        WHERE id = ?;
      `).run(order.quantityMT, order.godownId);

      db.prepare(`
        UPDATE godown_stocks
        SET bags = bags - ?
        WHERE godown_id = ? AND brand_grade = ?;
      `).run(order.quantityBags, order.godownId, brandKey);
    }

    // 2. Insert order
    db.prepare(`
      INSERT INTO orders (id, dealer_id, dealer_name, brand, grade, quantity_mt, quantity_bags, rate_per_bag, base_amount, freight_amount, tax_amount, total_amount, status, godown_id, truck_no, e_way_bill, order_date, payment_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `).run(
      order.id, order.dealerId, order.dealerName, order.brand, order.grade,
      order.quantityMT, order.quantityBags, order.ratePerBag, order.baseAmount,
      order.freightAmount, order.taxAmount, order.totalAmount, order.status,
      order.godownId, order.truckNo, order.eWayBill, order.orderDate, order.paymentStatus
    );

    // 3. Adjust Dealer outstanding balance (Credit terms or pending Cheque)
    const isCreditOrCheque = order.paymentStatus.includes('Credit') || order.paymentStatus.includes('Cheque');
    if (isCreditOrCheque) {
      db.prepare(`
        UPDATE dealers
        SET outstanding_balance = outstanding_balance + ?
        WHERE id = ?;
      `).run(order.totalAmount, order.dealerId);
    }

    // 4. Log outward stock movement
    const logId = 'STK-' + Date.now().toString().slice(-4);
    db.prepare(`
      INSERT INTO stock_logs (id, date, type, godown_id, brand, quantity_bags, source, challan_no)
      VALUES (?, ?, 'OUTWARD', ?, ?, ?, ?, ?);
    `).run(
      logId, order.orderDate, order.godownId, brandKey, order.quantityBags,
      `Dispatched to ${order.dealerName} (${order.id})`,
      'CHL-' + order.id.replace('ORD-', '')
    );

    db.exec('COMMIT;');
    return order;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Transactional: Update Order Status
 */
export function updateOrderStatusTransaction(orderId, nextStatus) {
  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare('UPDATE orders SET status = ? WHERE id = ?;').run(nextStatus, orderId);

    if (nextStatus === 'Delivered') {
      db.prepare(`
        UPDATE fleet
        SET status = 'Delivered', progress = 100
        WHERE current_order_id = ?;
      `).run(orderId);
    } else if (nextStatus === 'In-Transit') {
      db.prepare(`
        UPDATE fleet
        SET status = 'In-Transit', progress = 60
        WHERE current_order_id = ?;
      `).run(orderId);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Transactional: Inward Stock
 */
export function addInwardStockTransaction(payload) {
  const bags = parseInt(payload.quantityBags, 10);
  if (isNaN(bags) || bags <= 0) {
    throw new Error('Inward quantity must be a positive integer greater than zero.');
  }

  const godownExists = db.prepare('SELECT id FROM godowns WHERE id = ?;').get(payload.godownId);
  if (!godownExists) {
    throw new Error(`Godown ${payload.godownId} does not exist.`);
  }

  const mt = bags / 20;
  const date = new Date().toISOString().split('T')[0];
  const logId = 'STK-' + Date.now().toString().slice(-4);

  db.exec('BEGIN TRANSACTION;');
  try {
    // 1. Update godown tonnage
    db.prepare('UPDATE godowns SET current_stock_mt = current_stock_mt + ? WHERE id = ?;').run(mt, payload.godownId);

    // 2. Upsert godown brand stock
    db.prepare(`
      INSERT INTO godown_stocks (godown_id, brand_grade, bags)
      VALUES (?, ?, ?)
      ON CONFLICT(godown_id, brand_grade) DO UPDATE SET bags = bags + excluded.bags;
    `).run(payload.godownId, payload.brandKey, bags);

    // 3. Log movement
    db.prepare(`
      INSERT INTO stock_logs (id, date, type, godown_id, brand, quantity_bags, source, challan_no)
      VALUES (?, ?, 'INWARD', ?, ?, ?, ?, ?);
    `).run(logId, date, payload.godownId, payload.brandKey, bags, payload.source || 'Plant Railhead Arrival', payload.challanNo || ('CHL-' + Date.now().toString().slice(-4)));

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Transactional: Record Dealer Payment & Audit Receipt
 */
export function recordPaymentTransaction(dealerId, amount, paymentMode = 'Cash', referenceNo = '') {
  const amt = parseFloat(amount);
  if (isNaN(amt) || amt <= 0) {
    throw new Error('Payment amount must be a positive number greater than zero.');
  }

  const dealer = db.prepare('SELECT id, name, outstanding_balance FROM dealers WHERE id = ?;').get(dealerId);
  if (!dealer) {
    throw new Error(`Dealer ${dealerId} not found.`);
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(`
      UPDATE dealers
      SET outstanding_balance = MAX(0, outstanding_balance - ?)
      WHERE id = ?;
    `).run(amt, dealerId);

    const payId = 'PAY-' + Date.now().toString().slice(-5) + Math.floor(10 + Math.random() * 90);
    const payDate = new Date().toISOString().split('T')[0];
    db.prepare(`
      INSERT INTO payments (id, dealer_id, dealer_name, amount, payment_mode, reference_no, payment_date)
      VALUES (?, ?, ?, ?, ?, ?, ?);
    `).run(payId, dealerId, dealer.name, amt, paymentMode || 'Cash', referenceNo || 'N/A', payDate);

    db.exec('COMMIT;');
    return { success: true, paymentId: payId, amount: amt, dealerId };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Retrieve Payment Receipts for a specific dealer
 */
export function getPaymentsForDealer(dealerId) {
  return db.prepare(`
    SELECT id, dealer_id as dealerId, dealer_name as dealerName, amount, payment_mode as paymentMode, reference_no as referenceNo, payment_date as paymentDate, created_at as createdAt
    FROM payments
    WHERE dealer_id = ?
    ORDER BY created_at DESC;
  `).all(dealerId);
}

/**
 * Retrieve Recent Payments
 */
export function getRecentPayments(limit = 50) {
  return db.prepare(`
    SELECT id, dealer_id as dealerId, dealer_name as dealerName, amount, payment_mode as paymentMode, reference_no as referenceNo, payment_date as paymentDate, created_at as createdAt
    FROM payments
    ORDER BY created_at DESC
    LIMIT ?;
  `).all(limit);
}

/**
 * Update Firm Settings
 */
export function updateSettingsTransaction(newSettings) {
  db.exec('BEGIN TRANSACTION;');
  try {
    const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);');
    for (const [k, v] of Object.entries(newSettings)) {
      stmt.run(k, String(v));
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Update Fleet Status
 */
export function updateFleetStatusTransaction(truckId, status, progress, currentOrder, destination, eWayBill) {
  db.prepare(`
    UPDATE fleet
    SET status = ?, progress = ?, current_order_id = ?, destination = ?, e_way_bill = ?
    WHERE id = ?;
  `).run(status, progress, currentOrder || null, destination, eWayBill || 'N/A', truckId);
}

/**
 * Update Spot Prices (Depot Circular Benchmark Rates)
 */
export function updateSpotPricesTransaction(rates) {
  db.exec('BEGIN TRANSACTION;');
  try {
    const fetchCurrent = db.prepare('SELECT price FROM spot_prices WHERE brand = ? AND grade = ?;');
    const updateStmt = db.prepare(`
      UPDATE spot_prices
      SET prev_price = ?, price = ?, change = ?
      WHERE brand = ? AND grade = ?;
    `);

    for (const item of rates) {
      const current = fetchCurrent.get(item.brand, item.grade);
      const newPrice = parseFloat(item.price);
      if (isNaN(newPrice) || newPrice <= 0) continue;

      let prevPrice = current ? current.price : newPrice;
      if (item.prevPrice !== undefined && !isNaN(parseFloat(item.prevPrice))) {
        prevPrice = parseFloat(item.prevPrice);
      }

      const diff = newPrice - prevPrice;
      const pct = prevPrice > 0 ? ((diff / prevPrice) * 100).toFixed(2) : '0.00';
      const changeStr = diff >= 0 ? `+${pct}%` : `${pct}%`;

      updateStmt.run(prevPrice, newPrice, changeStr, item.brand, item.grade);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Transactional: Clear All Business Transaction Data
 * Wipes demo orders, stock logs, dealer outstanding balances, and resets godown stocks to 0
 */
export function clearAllBusinessData(removeDealers = true) {
  db.exec('BEGIN TRANSACTION;');
  try {
    // 1. Delete all orders
    db.exec('DELETE FROM orders;');

    // 2. Delete all stock movement logs
    db.exec('DELETE FROM stock_logs;');

    // 3. Reset or delete dealers
    if (removeDealers) {
      db.exec('DELETE FROM dealers;');
    } else {
      db.exec('UPDATE dealers SET outstanding_balance = 0;');
    }

    // 4. Reset godowns stock to 0 MT & 0 bags
    db.exec('UPDATE godowns SET current_stock_mt = 0;');
    db.exec('UPDATE godown_stocks SET bags = 0;');

    // 5. Reset fleet to Available with no assigned order
    db.exec("UPDATE fleet SET current_order_id = NULL, status = 'Available', destination = 'Standing at Yard', progress = 0;");

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    console.error('Error clearing business data in SQLite:', err);
    throw err;
  }
}

/**
 * Transactional: Add New Dealer
 */
export function insertDealerTransaction(dealer) {
  const id = dealer.id || 'DLR-' + Date.now().toString().slice(-4) + Math.floor(10 + Math.random() * 90);
  db.prepare(`
    INSERT INTO dealers (id, name, contact_person, type, phone, city, gstin, credit_limit, outstanding_balance, credit_days, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
  `).run(
    id,
    dealer.name,
    dealer.contactPerson || dealer.name,
    dealer.type || 'Sub-Dealer Retailer',
    dealer.phone || '',
    dealer.city || 'Local',
    dealer.gstin || 'Unregistered',
    parseFloat(dealer.creditLimit) || 1000000,
    0, // 0 initial outstanding balance
    parseInt(dealer.creditDays, 10) || 30,
    dealer.rating || 'A'
  );
  return id;
}

/**
 * Transactional: Delete Dealer
 */
export function deleteDealerTransaction(dealerId) {
  db.prepare('DELETE FROM dealers WHERE id = ?;').run(dealerId);
}

/**
 * Log AI Assistant Question and Answer for Auditing
 */
export function logAiQuery(question, answer, toolsCalled = []) {
  try {
    db.prepare(`
      INSERT INTO ai_query_logs (question, answer, tools_called)
      VALUES (?, ?, ?);
    `).run(question, answer, JSON.stringify(toolsCalled));
  } catch (err) {
    console.error('Failed to log AI query audit:', err);
  }
}

/**
 * Retrieve Recent AI Assistant Audit Logs
 */
export function getAiQueryLogs(limit = 50) {
  return db.prepare(`
    SELECT id, question, answer, tools_called as toolsCalled, timestamp
    FROM ai_query_logs
    ORDER BY timestamp DESC
    LIMIT ?;
  `).all(limit);
}

/**
 * Transactional: Restore Full Application State from JSON Backup
 */
export function restoreFullAppState(backupState) {
  if (!backupState || typeof backupState !== 'object') {
    throw new Error('Invalid backup state payload');
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    // 1. Settings
    if (backupState.settings) {
      db.exec('DELETE FROM settings;');
      const insertSetting = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?);');
      for (const [k, v] of Object.entries(backupState.settings)) {
        insertSetting.run(k, String(v));
      }
    }

    // 2. Spot Prices
    if (Array.isArray(backupState.spotPrices)) {
      db.exec('DELETE FROM spot_prices;');
      const insertSpot = db.prepare('INSERT INTO spot_prices (brand, grade, price, prev_price, change) VALUES (?, ?, ?, ?, ?);');
      for (const p of backupState.spotPrices) {
        insertSpot.run(p.brand, p.grade, parseFloat(p.price) || 0, parseFloat(p.prevPrice) || 0, p.change || '0%');
      }
    }

    // 3. Godowns & Stocks
    if (Array.isArray(backupState.godowns)) {
      db.exec('DELETE FROM godown_stocks;');
      db.exec('DELETE FROM godowns;');
      const insertGodown = db.prepare('INSERT INTO godowns (id, name, location, max_capacity_mt, current_stock_mt, manager, phone) VALUES (?, ?, ?, ?, ?, ?, ?);');
      const insertStock = db.prepare('INSERT INTO godown_stocks (godown_id, brand_grade, bags) VALUES (?, ?, ?);');
      for (const g of backupState.godowns) {
        insertGodown.run(g.id, g.name, g.location, g.maxCapacityMT || 1000, g.currentStockMT || 0, g.manager || '', g.phone || '');
        if (g.brands) {
          for (const [grade, bags] of Object.entries(g.brands)) {
            insertStock.run(g.id, grade, parseInt(bags, 10) || 0);
          }
        }
      }
    }

    // 4. Dealers
    if (Array.isArray(backupState.dealers)) {
      db.exec('DELETE FROM dealers;');
      const insertDealer = db.prepare('INSERT INTO dealers (id, name, contact_person, type, phone, city, gstin, credit_limit, outstanding_balance, credit_days, rating) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);');
      for (const d of backupState.dealers) {
        insertDealer.run(d.id, d.name, d.contactPerson || d.name, d.type || '', d.phone || '', d.city || '', d.gstin || '', parseFloat(d.creditLimit) || 0, parseFloat(d.outstandingBalance) || 0, parseInt(d.creditDays, 10) || 30, d.rating || 'A');
      }
    }

    // 5. Orders
    if (Array.isArray(backupState.orders)) {
      db.exec('DELETE FROM orders;');
      const insertOrder = db.prepare(`
        INSERT INTO orders (id, dealer_id, dealer_name, brand, grade, quantity_mt, quantity_bags, rate_per_bag, base_amount, freight_amount, tax_amount, total_amount, status, godown_id, truck_no, e_way_bill, order_date, payment_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
      `);
      for (const o of backupState.orders) {
        insertOrder.run(o.id, o.dealerId, o.dealerName, o.brand, o.grade, parseFloat(o.quantityMT) || 0, parseInt(o.quantityBags, 10) || 0, parseFloat(o.ratePerBag) || 0, parseFloat(o.baseAmount) || 0, parseFloat(o.freightAmount) || 0, parseFloat(o.taxAmount) || 0, parseFloat(o.totalAmount) || 0, o.status || 'Pending', o.godownId || 'GDN-001', o.truckNo || '', o.eWayBill || '', o.orderDate || '', o.paymentStatus || 'Pending');
      }
    }

    // 6. Fleet
    if (Array.isArray(backupState.fleet)) {
      db.exec('DELETE FROM fleet;');
      const insertFleet = db.prepare(`
        INSERT INTO fleet (id, truck_no, transporter, driver_name, driver_phone, capacity_mt, current_order_id, status, origin, destination, e_way_bill, progress)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
      `);
      for (const f of backupState.fleet) {
        insertFleet.run(f.id, f.truckNo, f.transporter, f.driverName, f.driverPhone, parseFloat(f.capacityMT) || 0, f.currentOrder || null, f.status || 'Available', f.origin || '', f.destination || '', f.eWayBill || '', parseInt(f.progress, 10) || 0);
      }
    }

    // 7. Stock Logs
    if (Array.isArray(backupState.stockLogs)) {
      db.exec('DELETE FROM stock_logs;');
      const insertLog = db.prepare(`
        INSERT INTO stock_logs (id, date, type, godown_id, brand, quantity_bags, source, challan_no)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?);
      `);
      for (const l of backupState.stockLogs) {
        insertLog.run(l.id, l.date, l.type, l.godownId, l.brand, parseInt(l.quantityBags, 10) || 0, l.source || '', l.challanNo || '');
      }
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    console.error('Error restoring full app state in SQLite:', err);
    throw err;
  }
}
