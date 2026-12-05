/**
 * Nandi Traders - SQLite Database Engine
 * Powered by Node.js built-in node:sqlite (ACID compliant, zero external dependencies)
 */

import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getDatabasePath, getDataDir } from './paths.js';

const AI_SECRET_SETTING_KEYS = new Set([
  'aiApiKey',
  'geminiApiKey',
  'openaiApiKey',
  'anthropicApiKey',
  'xaiApiKey',
  'claudeApiKey',
  'grokApiKey'
]);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = getDatabasePath();

// Ensure data directory exists
getDataDir();

export const db = new DatabaseSync(DB_PATH);

// Enable WAL mode for high performance concurrency & foreign keys
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

// Hardware & low-CPU performance PRAGMAs for Windows & macOS:
// 1. synchronous = NORMAL: safe with WAL mode, slashes fsync disk wait cycles by ~80%
db.exec('PRAGMA synchronous = NORMAL;');
// 2. cache_size = -8000: reserves ~8MB of RAM page cache so frequent reads bypass disk completely
db.exec('PRAGMA cache_size = -8000;');
// 3. temp_store = MEMORY: stores sorting/aggregation temporary tables in fast RAM rather than disk
db.exec('PRAGMA temp_store = MEMORY;');
// 4. mmap_size = 67108864: memory-maps 64MB of database pages for zero-copy OS-level reads
db.exec('PRAGMA mmap_size = 67108864;');

/**
 * Returns local calendar date as YYYY-MM-DD (avoids UTC midnight shift in IST/local timezones)
 */
export function getLocalDateStr(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function roundCurrency(amount) {
  return Math.round((Number(amount) || 0) * 100) / 100;
}

/**
 * Determines whether an order's paymentStatus accrues onto dealer credit receivables.
 */
export function isCreditOrderPaymentStatus(paymentStatus) {
  const ps = String(paymentStatus || '').toLowerCase();
  return ps.includes('credit') || ps.includes('cheque');
}

/**
 * Flush WAL journal pages into primary SQLite database file
 */
export function checkpointDatabase() {
  if (typeof db?.isOpen === 'boolean' && !db.isOpen) return;
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch (err) {
    console.warn('WAL checkpoint warning:', err.message);
  }
}

export function closeDatabase() {
  if (typeof db?.isOpen === 'boolean' && !db.isOpen) return;
  try {
    checkpointDatabase();
    db.close();
  } catch (err) {
    console.warn('Database close warning:', err.message);
  }
}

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
      rating TEXT NOT NULL,
      opening_balance REAL DEFAULT 0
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
      gst_rate REAL DEFAULT NULL,
      is_preorder INTEGER DEFAULT 0,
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

    -- High-performance query indexes for low-power CPU systems
    CREATE INDEX IF NOT EXISTS idx_orders_dealer ON orders(dealer_id);
    CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(order_date);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_payments_dealer ON payments(dealer_id);
    CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date);
    CREATE INDEX IF NOT EXISTS idx_stock_logs_godown ON stock_logs(godown_id);
    CREATE INDEX IF NOT EXISTS idx_stock_logs_date ON stock_logs(date);
    CREATE INDEX IF NOT EXISTS idx_dealers_name ON dealers(name);
  `);

  // 1. Ensure is_preorder & gst_rate columns exist on orders table
  try {
    db.exec('ALTER TABLE orders ADD COLUMN is_preorder INTEGER DEFAULT 0;');
  } catch (e) {
    // Column already exists
  }
  try {
    db.exec('ALTER TABLE orders ADD COLUMN gst_rate REAL DEFAULT NULL;');
  } catch (e) {
    // Column already exists
  }

  // 1b. Ensure opening_balance exists on dealers and preserve pre-existing legacy debt gaps on first migration
  let migratedOpeningCol = false;
  try {
    db.exec('ALTER TABLE dealers ADD COLUMN opening_balance REAL DEFAULT 0;');
    migratedOpeningCol = true;
  } catch (e) {
    // Column already exists
  }
  if (migratedOpeningCol) {
    try {
      const existingDealers = db.prepare('SELECT id, outstanding_balance FROM dealers;').all();
      const updOpening = db.prepare('UPDATE dealers SET opening_balance = ? WHERE id = ?;');
      for (const d of existingDealers) {
        const dOrders = db.prepare('SELECT total_amount, payment_status FROM orders WHERE dealer_id = ?;').all(d.id);
        const dPays = db.prepare('SELECT amount FROM payments WHERE dealer_id = ?;').all(d.id);
        const creditTot = dOrders.filter(o => isCreditOrderPaymentStatus(o.payment_status)).reduce((s, o) => s + (parseFloat(o.total_amount) || 0), 0);
        const payTot = dPays.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
        const gap = roundCurrency((Number(d.outstanding_balance) || 0) - (creditTot - payTot));
        if (gap > 0.01) {
          updOpening.run(gap, d.id);
        }
      }
    } catch (_) {}
  }

  // 2. Auto-migration for v1.1.0: Ensure GDN-001 godown name reflects customized companyName
  try {
    const compRow = db.prepare("SELECT value FROM settings WHERE key = 'companyName';").get();
    if (compRow && compRow.value && compRow.value !== 'Nandi Traders') {
      db.prepare("UPDATE godowns SET name = ?, manager = ? WHERE id = 'GDN-001' AND name = 'Nandi Traders (Main Shop)';").run(
        `${compRow.value} (Main Shop)`,
        compRow.value
      );
    }
  } catch (_) { }

  // Check if seeding is required BEFORE startup reconciliation
  const settingsCount = db.prepare('SELECT COUNT(*) as count FROM settings;').get().count;
  if (settingsCount === 0) {
    seedDefaultData();
  }

  // Auto-reconcile dealer balances on startup to prevent calculation drift
  try {
    reconcileDealerBalances();
  } catch (_) { }
}

export function seedDefaultData() {
  db.exec('BEGIN TRANSACTION;');

  try {
    // 1. Settings
    const defaultSettings = {
      companyName: 'CemSteax',
      tradeTagline: 'Authorised Distributors for ACC, Ramco, Priya & Zuari Cement',
      gstin: '29AAACV9821L1Z4',
      state: 'Karnataka',
      city: 'Bangalore',
      stateCode: '29-Karnataka',
      pan: 'AAACV9821L',
      email: 'billing@cemsteax.com',
      phone: '+91 80 2839 4410',
      address: 'Plot 14-B, Logistic Freight Corridor, Industrial Suburb, Bangalore - 560058',
      hsnCode: '2523',
      gstRate: '18',
      currency: '₹',
      bankName: 'HDFC Bank',
      accountNumber: '50200084920199',
      ifscCode: 'HDFC0000240',
      branchName: 'Indiranagar Branch, Bangalore',
      termsAndConditions: '1. Goods once sold and unloaded at destination site will not be taken back.\n2. Cement bags must be stored in moisture-proof godowns 15cm above ground floor.\n3. Interest @ 18% p.a. will be levied on bills unpaid beyond agreed credit terms.\n4. All disputes subject to Bangalore jurisdiction only.',
      defaultStockThreshold: '50',
      brandStockThresholds: JSON.stringify({
        'ACC Concrete+ OPC 53': 50,
        'Ramco Supercrete PPC': 50,
        'Priya Super OPC 53': 50,
        'Zuari Power OPC 53': 50
      })
    };

    const insertSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);');
    for (const [k, v] of Object.entries(defaultSettings)) {
      const valStr = (typeof v === 'object' && v !== null) ? JSON.stringify(v) : String(v);
      insertSetting.run(k, valStr);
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

    // 3. Single Shop Location (CemSteax)
    db.exec('DELETE FROM godowns;');
    db.exec('DELETE FROM godown_stocks;');
    const insertGodown = db.prepare('INSERT INTO godowns (id, name, location, max_capacity_mt, current_stock_mt, manager, phone) VALUES (?, ?, ?, ?, ?, ?, ?);');
    insertGodown.run('GDN-001', 'CemSteax (Main Shop)', 'Plot 14-B, Logistic Freight Corridor, Industrial Suburb, Bangalore - 560058', 3000, 2140, 'CemSteax', '+91 80 2839 4410');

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
    insertDealer.run('DLR-101', 'Apex Infra & Highrise Projects', 'Vikramaditya Hegde', 'Infrastructure Contractor', '+91 98220 54123', 'Bangalore Metro', '29ABCDE1234F1Z5', 5000000, 936740, 30, 'AAA');
    insertDealer.run('DLR-102', 'Krishna Builders & Developers', 'M. Krishna Murthy', 'Real Estate Developer', '+91 99011 77334', 'Mysore Urban', '29PQRSM5678G2Z1', 3000000, -150000, 21, 'AA');
    insertDealer.run('DLR-103', 'Shakti Cement & Steel Traders', 'Suresh Agarwal', 'Sub-Dealer Retail Network', '+91 98450 99441', 'Hubli Central', '29KLMNO9012H3Z8', 2000000, 140000, 15, 'AAA');
    insertDealer.run('DLR-104', 'Metro Ready-Mix Concrete Corp', 'Anand Kulkarni', 'RMC Batching Plant', '+91 94498 33211', 'Peenya Industrial Area', '29UVWXYZ3456I4Z2', 6000000, 427904, 30, 'A');

    // 5. Orders
    db.exec('DELETE FROM orders;');
    const insertOrder = db.prepare(`
      INSERT INTO orders (id, dealer_id, dealer_name, brand, grade, quantity_mt, quantity_bags, rate_per_bag, base_amount, freight_amount, tax_amount, total_amount, status, godown_id, truck_no, e_way_bill, order_date, payment_status, is_preorder)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `);
    insertOrder.run('ORD-9041', 'DLR-101', 'Apex Infra & Highrise Projects', 'Ramco', 'Super Grade OPC 53', 50, 1000, 392, 392000, 18000, 114800, 524800, 'Confirmed', 'GDN-001', 'KA-04-E-8812', '281099234101', '2026-09-14', 'Credit - 16+ Days', 0);
    insertOrder.run('ORD-9042', 'DLR-104', 'Metro Ready-Mix Concrete Corp', 'ACC', 'Concrete+ OPC 53', 80, 1600, 388, 620800, 26000, 181104, 827904, 'Confirmed', 'GDN-001', 'KA-01-AB-4450', '281099451290', '2026-09-16', 'Credit - 16+ Days', 0);
    insertOrder.run('ORD-9043', 'DLR-102', 'Krishna Builders & Developers', 'Priya', 'Super OPC 53', 30, 600, 378, 226800, 12000, 66864, 305664, 'Confirmed', 'GDN-001', 'KA-09-C-1980', '281099567812', '2026-09-17', 'Advance Received', 0);
    insertOrder.run('ORD-9044', 'DLR-103', 'Shakti Cement & Steel Traders', 'Zuari', 'Power PPC', 25, 500, 356, 178000, 9500, 52500, 240000, 'Pending', 'GDN-001', 'Unassigned', 'Pending Generation', '2026-09-17', 'Credit - 15 Days', 0);
    insertOrder.run('ORD-9045', 'DLR-101', 'Apex Infra & Highrise Projects', 'ACC', 'Concrete+ OPC 53', 40, 800, 395, 316000, 14000, 92400, 422400, 'Confirmed', 'GDN-001', 'KA-04-E-8812', '281099882211', '2026-09-18', 'Credit - 7 Days', 0);

    // Dynamic Sample Pre-Orders for Today and Tomorrow so dealer reminders work out of the box
    const todayObj = new Date();
    const todayDateStr = getLocalDateStr(todayObj);
    const tmrObj = new Date(todayObj);
    tmrObj.setDate(tmrObj.getDate() + 1);
    const tmrDateStr = getLocalDateStr(tmrObj);
    insertOrder.run('ORD-9046', 'DLR-101', 'Apex Infra & Highrise Projects', 'ACC', 'Concrete+ OPC 53', 25, 500, 388, 194000, 9000, 36540, 239540, 'Confirmed', 'GDN-001', 'KA-04-E-8812', '281099882299', todayDateStr, 'Credit - 15 Days', 1);
    insertOrder.run('ORD-9047', 'DLR-102', 'Krishna Builders & Developers', 'Ramco', 'Super Grade OPC 53', 40, 800, 392, 313600, 14000, 58968, 386568, 'Confirmed', 'GDN-001', 'KA-09-C-1980', '281099882300', tmrDateStr, 'Advance Received', 1);

    // 6. Fleet
    db.exec('DELETE FROM fleet;');
    const insertFleet = db.prepare(`
      INSERT INTO fleet (id, truck_no, transporter, driver_name, driver_phone, capacity_mt, current_order_id, status, origin, destination, e_way_bill, progress)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `);
    insertFleet.run('FLT-01', 'KA-01-AB-4450', 'Southern Heavy Haul Logistics', 'Manjunath Gowda', '+91 99880 12345', 40, 'ORD-9042', 'Available', 'Harbor Silo Depot', 'Metro Ready-Mix Plant, Peenya', '281099451290', 100);
    insertFleet.run('FLT-02', 'KA-04-E-8812', 'Balaji Freightlines', 'Ramesh Yadav', '+91 98441 55678', 30, 'ORD-9041', 'Available', 'Central Railhead Yard', 'Apex Infra Site, Whitefield', '281099234101', 100);
    insertFleet.run('FLT-03', 'KA-09-C-1980', 'Nandi Express Logistics', 'Sanjay Patil', '+91 97412 33490', 35, 'ORD-9043', 'Available', 'Central Railhead Yard', 'Krishna Heights, Mysore Rd', '281099567812', 100);
    insertFleet.run('FLT-04', 'KA-19-F-6710', 'Nandi Express Logistics', 'Girish Shetty', '+91 94481 99012', 45, null, 'Available', 'North Highway Warehouse', 'Standing at Yard', 'N/A', 0);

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

    // 8. Sample Payment Receipts for Initial Double-Entry Ledgers
    db.exec('DELETE FROM payments;');
    const insertPayment = db.prepare(`
      INSERT INTO payments (id, dealer_id, dealer_name, amount, payment_mode, reference_no, payment_date)
      VALUES (?, ?, ?, ?, ?, ?, ?);
    `);
    insertPayment.run('PAY-8801', 'DLR-101', 'Apex Infra & Highrise Projects', 250000, 'RTGS / NEFT', 'HDFCR5202609200012', '2026-09-20');
    insertPayment.run('PAY-8802', 'DLR-104', 'Metro Ready-Mix Concrete Corp', 400000, 'RTGS / NEFT', 'ICICR5202609220045', '2026-09-22');
    insertPayment.run('PAY-8803', 'DLR-102', 'Krishna Builders & Developers', 150000, 'UPI / IMPS', 'UPI-99482103488', '2026-09-25');
    insertPayment.run('PAY-8804', 'DLR-103', 'Shakti Cement & Steel Traders', 100000, 'Cheque Clearance', 'CHQ-778210-SBI', '2026-09-28');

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
  // Settings (strip sensitive AI API keys from exported client/backup state)
  const settingsRows = db.prepare('SELECT key, value FROM settings;').all();
  const settings = {};
  for (const r of settingsRows) {
    if (AI_SECRET_SETTING_KEYS.has(r.key)) continue;
    settings[r.key] = r.value;
  }
  if (!settings.state) {
    settings.state = settings.stateCode ? settings.stateCode.replace(/^\d+[-–]\s*/, '').trim() : 'Karnataka';
  }
  if (!settings.city) {
    settings.city = 'Bangalore';
  }

  // Spot prices
  const spotPrices = db.prepare('SELECT brand, grade, price, prev_price as prevPrice, change FROM spot_prices;').all();

  // Ensure tradeTagline is synchronized with active selling brands if not a custom motto
  const curTagline = (settings.tradeTagline || '').trim();
  const isAutoTagline = !curTagline || /^Authori[sz]ed\s+(Distributors?|Stockists?)/i.test(curTagline);
  if (isAutoTagline) {
    const activeBrands = [...new Set(spotPrices.map(sp => sp.brand).filter(Boolean))];
    settings.tradeTagline = activeBrands.length > 0
      ? `Authorised Distributors: ${activeBrands.join(' • ')}`
      : 'Authorised Cement Distributor';
  }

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
    SELECT id, name, contact_person as contactPerson, type, phone, city, gstin, credit_limit as creditLimit, outstanding_balance as outstandingBalance, COALESCE(opening_balance, 0) as openingBalance, credit_days as creditDays, rating
    FROM dealers;
  `).all();

  // Orders
  const orders = db.prepare(`
    SELECT id, dealer_id as dealerId, dealer_name as dealerName, brand, grade, quantity_mt as quantityMT, quantity_bags as quantityBags, rate_per_bag as ratePerBag, base_amount as baseAmount, freight_amount as freightAmount, tax_amount as taxAmount, total_amount as totalAmount, status, godown_id as godownId, truck_no as truckNo, e_way_bill as eWayBill, order_date as orderDate, payment_status as paymentStatus, gst_rate as gstRate, COALESCE(is_preorder, 0) as isPreorder, created_at as createdAt
    FROM orders
    ORDER BY created_at DESC, rowid DESC;
  `).all();

  // Fleet
  const fleet = db.prepare(`
    SELECT id, truck_no as truckNo, transporter, driver_name as driverName, driver_phone as driverPhone, capacity_mt as capacityMT, current_order_id as currentOrder, status, origin, destination, e_way_bill as eWayBill, progress
    FROM fleet;
  `).all();

  // Stock logs
  const stockLogs = db.prepare(`
    SELECT id, date, type, godown_id as godownId, brand, quantity_bags as quantityBags, source, challan_no as challanNo, created_at as createdAt
    FROM stock_logs
    ORDER BY created_at DESC, rowid DESC;
  `).all();

  // Payment receipts (full history so JSON backups & ledgers never drop older receipts)
  const payments = db.prepare(`
    SELECT id, dealer_id as dealerId, dealer_name as dealerName, amount, payment_mode as paymentMode, reference_no as referenceNo, payment_date as paymentDate, created_at as createdAt
    FROM payments
    ORDER BY created_at DESC, rowid DESC;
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
  const newId = orderData.id || ('ORD-' + Date.now().toString().slice(-6) + Math.floor(100000 + Math.random() * 900000));
  const orderDate = orderData.orderDate || getLocalDateStr();
  let dealerId = orderData.dealerId;
  const dealerName = orderData.dealerName || 'Direct Customer';

  // Derive credit days from payment status (dynamically supports e.g. "Credit - 16+ Days")
  const pStatus = orderData.paymentStatus || 'Cash / Immediate UPI';
  const parsedParamDays = parseInt(orderData.paymentTermsDays, 10);
  let orderCreditDays = (!isNaN(parsedParamDays) && parsedParamDays > 0) ? parsedParamDays : 30;
  const daysMatch = pStatus.match(/(\d+)\+?\s*(?:days?|d)/i);
  if (daysMatch) {
    orderCreditDays = parseInt(daysMatch[1], 10);
  } else if (pStatus.toLowerCase().includes('cash') || pStatus.toLowerCase().includes('advance') || pStatus.toLowerCase().includes('upi')) {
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
  const rawFreight = orderData.freightAmount !== undefined && orderData.freightAmount !== null && orderData.freightAmount !== '' ? Number(orderData.freightAmount) : 0;
  const freightAmount = rawFreight;
  if (isNaN(freightAmount) || freightAmount < 0) {
    throw new Error('Freight amount must be zero or a positive number.');
  }

  const brand = String(orderData.brand || 'ACC').trim() || 'ACC';
  const grade = String(orderData.grade || 'Concrete+ OPC 53').trim() || 'Concrete+ OPC 53';
  const quantityMT = Number((quantityBags / 20).toFixed(3));
  const baseAmount = roundCurrency(quantityBags * ratePerBag);

  const rawGstSetting = getSetting('gstRate');
  const parsedGstSetting = rawGstSetting !== null && rawGstSetting !== '' ? Number(rawGstSetting) : 18;
  const configuredGstRate = (!isNaN(parsedGstSetting) && parsedGstSetting >= 0 && parsedGstSetting <= 100) ? parsedGstSetting : 18;

  const hasExplicitGst = orderData.gstRate !== undefined && orderData.gstRate !== null && String(orderData.gstRate).trim() !== '';
  const parsedExplicitGst = hasExplicitGst ? Number(orderData.gstRate) : NaN;
  const gstRate = (hasExplicitGst && Number.isFinite(parsedExplicitGst) && parsedExplicitGst >= 0 && parsedExplicitGst <= 100)
    ? parsedExplicitGst
    : configuredGstRate;

  const hasExplicitTax = orderData.taxAmount !== undefined && orderData.taxAmount !== null && String(orderData.taxAmount).trim() !== '';
  let taxAmount;
  if (hasExplicitTax) {
    const parsedTax = Number(orderData.taxAmount);
    if (!Number.isFinite(parsedTax) || parsedTax < 0) {
      throw new Error('Tax amount must be zero or a positive number.');
    }
    taxAmount = roundCurrency(parsedTax);
    if (!hasExplicitGst && (baseAmount + freightAmount) > 0) {
      const inferredRate = roundCurrency((taxAmount / (baseAmount + freightAmount)) * 100);
      if (inferredRate >= 0 && inferredRate <= 100) {
        // Keep stored gst_rate aligned when caller passed explicit taxAmount
      }
    }
  } else {
    taxAmount = Math.round((baseAmount + freightAmount) * (gstRate / 100));
  }

  const effectiveGstRate = (!hasExplicitGst && hasExplicitTax && (baseAmount + freightAmount) > 0)
    ? Math.round(((taxAmount / (baseAmount + freightAmount)) * 100) * 10) / 10
    : gstRate;

  const totalAmount = roundCurrency(baseAmount + freightAmount + taxAmount);
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error('Order total amount must be a positive value.');
  }

  const status = orderData.status || 'Confirmed';
  const godownId = orderData.godownId || 'DIRECT_PLANT';
  const truckNo = orderData.truckNo || 'Direct Dispatch Trailer';
  const eWayBill = orderData.eWayBill || ('2810' + Math.floor(10000000 + Math.random() * 90000000));
  const paymentStatus = orderData.paymentStatus || 'Cash / Immediate UPI';

  const todayDateStr = getLocalDateStr();
  const isPreorder = (orderData.isPreorder || orderData.is_preorder || orderDate > todayDateStr) ? 1 : 0;

  db.exec('BEGIN TRANSACTION;');
  try {
    // 0. Resolve, verify, or auto-create dealer atomically inside the transaction
    let resolvedDealerName = dealerName;
    if (!dealerId) {
      const existing = db.prepare('SELECT id, name FROM dealers WHERE LOWER(name) = LOWER(?);').get(dealerName);
      if (existing) {
        dealerId = existing.id;
        resolvedDealerName = existing.name;
      } else {
        dealerId = 'DLR-' + Date.now().toString().slice(-4) + crypto.randomBytes(2).toString('hex').toUpperCase();
        const dealerPhone = (orderData.dealerPhone || '').trim();
        db.prepare(`
          INSERT INTO dealers (id, name, contact_person, type, phone, city, gstin, credit_limit, outstanding_balance, opening_balance, credit_days, rating)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        `).run(dealerId, dealerName, dealerName, 'Direct Contractor / Buyer', dealerPhone, 'Local Area', 'Unregistered', 2000000, 0, 0, orderCreditDays || 30, 'A');
      }
    } else {
      const existingById = db.prepare('SELECT id, name FROM dealers WHERE id = ?;').get(dealerId);
      if (!existingById) {
        throw new Error(`Dealer ${dealerId} not found.`);
      }
      if (!orderData.dealerName) {
        resolvedDealerName = existingById.name;
      }
    }

    const order = {
      ...orderData,
      id: newId,
      dealerId,
      dealerName: resolvedDealerName,
      brand,
      grade,
      quantityMT,
      quantityBags,
      ratePerBag,
      baseAmount,
      freightAmount,
      taxAmount,
      totalAmount,
      gstRate: effectiveGstRate,
      status,
      godownId,
      truckNo,
      eWayBill,
      orderDate,
      paymentStatus,
      isPreorder
    };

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

      db.prepare(`
        UPDATE godown_stocks
        SET bags = bags - ?
        WHERE godown_id = ? AND brand_grade = ?;
      `).run(order.quantityBags, order.godownId, brandKey);

      const totalBagsRow = db.prepare('SELECT COALESCE(SUM(bags), 0) as totalBags FROM godown_stocks WHERE godown_id = ?;').get(order.godownId);
      const updatedMt = (totalBagsRow ? totalBagsRow.totalBags : 0) / 20;
      db.prepare(`
        UPDATE godowns
        SET current_stock_mt = ?
        WHERE id = ?;
      `).run(updatedMt, order.godownId);
    }

    // 2. Insert order
    db.prepare(`
      INSERT INTO orders (id, dealer_id, dealer_name, brand, grade, quantity_mt, quantity_bags, rate_per_bag, base_amount, freight_amount, tax_amount, total_amount, status, godown_id, truck_no, e_way_bill, order_date, payment_status, gst_rate, is_preorder)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `).run(
      order.id, order.dealerId, order.dealerName, order.brand, order.grade,
      order.quantityMT, order.quantityBags, order.ratePerBag, order.baseAmount,
      order.freightAmount, order.taxAmount, order.totalAmount, order.status,
      order.godownId, order.truckNo, order.eWayBill, order.orderDate, order.paymentStatus,
      order.gstRate, isPreorder
    );

    // 3. Adjust Dealer outstanding balance (Credit terms or pending Cheque)
    const isCreditOrCheque = isCreditOrderPaymentStatus(order.paymentStatus);
    if (isCreditOrCheque) {
      const dealerBalRow = db.prepare('SELECT outstanding_balance FROM dealers WHERE id = ?;').get(order.dealerId);
      const nextBalance = roundCurrency((dealerBalRow ? dealerBalRow.outstanding_balance : 0) + order.totalAmount);
      db.prepare(`
        UPDATE dealers
        SET outstanding_balance = ?
        WHERE id = ?;
      `).run(nextBalance, order.dealerId);
    }

    // 4. Log outward stock movement
    const logId = 'STK-' + Date.now().toString().slice(-8) + '-' + Math.floor(1000 + Math.random() * 9000);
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
  if (!orderId || !nextStatus) {
    throw new Error('Order ID and next status are required.');
  }
  if (String(nextStatus).trim().toLowerCase() === 'cancelled') {
    throw new Error('Use DELETE /api/orders/:id to cancel an order and reverse stock and ledger balances.');
  }
  db.exec('BEGIN TRANSACTION;');
  try {
    const res = db.prepare('UPDATE orders SET status = ? WHERE id = ?;').run(nextStatus, orderId);
    if (res.changes === 0) {
      throw new Error(`Order ${orderId} not found.`);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Transactional: Cancel and Delete Order with complete Stock and Ledger Reversal
 */
export function deleteOrderTransaction(orderId) {
  db.exec('BEGIN TRANSACTION;');
  try {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?;').get(orderId);
    if (!order) {
      throw new Error(`Order ${orderId} not found.`);
    }

    const brandKey = `${order.brand} ${order.grade}`;
    const bags = parseInt(order.quantity_bags, 10) || 0;
    const mt = parseFloat(order.quantity_mt) || 0;
    const totalAmount = parseFloat(order.total_amount) || 0;

    // 1. Restore shop / warehouse stock (if order was fulfilled from godown stock)
    if (order.godown_id && order.godown_id !== 'DIRECT_PLANT') {
      db.prepare(`
        INSERT INTO godown_stocks (godown_id, brand_grade, bags)
        VALUES (?, ?, ?)
        ON CONFLICT(godown_id, brand_grade) DO UPDATE SET bags = bags + excluded.bags;
      `).run(order.godown_id, brandKey, bags);

      const totalBagsRow = db.prepare('SELECT COALESCE(SUM(bags), 0) as totalBags FROM godown_stocks WHERE godown_id = ?;').get(order.godown_id);
      const updatedMt = (totalBagsRow ? totalBagsRow.totalBags : 0) / 20;
      db.prepare(`
        UPDATE godowns
        SET current_stock_mt = ?
        WHERE id = ?;
      `).run(updatedMt, order.godown_id);
    }

    // 2. Reverse Dealer credit ledger balance (if billed on Credit / Cheque terms)
    const isCreditOrCheque = isCreditOrderPaymentStatus(order.payment_status);
    if (isCreditOrCheque && order.dealer_id) {
      const dealerBalRow = db.prepare('SELECT outstanding_balance FROM dealers WHERE id = ?;').get(order.dealer_id);
      if (dealerBalRow) {
        const nextBalance = roundCurrency(dealerBalRow.outstanding_balance - totalAmount);
        db.prepare(`
          UPDATE dealers
          SET outstanding_balance = ?
          WHERE id = ?;
        `).run(nextBalance, order.dealer_id);
      }
    }

    // 3. Remove outward stock movement log
    const challanNo = 'CHL-' + order.id.replace('ORD-', '');
    db.prepare(`DELETE FROM stock_logs WHERE challan_no = ?;`).run(challanNo);

    // 4. Delete the order record
    db.prepare(`DELETE FROM orders WHERE id = ?;`).run(orderId);

    // 5. Release any fleet truck assigned to this order back to 'Available'
    db.prepare(`
      UPDATE fleet
      SET status = 'Available', current_order_id = NULL, destination = 'Standing at Yard', e_way_bill = 'N/A', progress = 0
      WHERE current_order_id = ?;
    `).run(orderId);

    db.exec('COMMIT;');

    // Auto-reconcile dealer balances to guarantee 100% precision
    try {
      reconcileDealerBalances();
    } catch (_) {}

    return {
      success: true,
      orderId,
      restoredBags: bags,
      restoredMT: mt,
      reversedAmount: isCreditOrCheque ? totalAmount : 0,
      dealerName: order.dealer_name
    };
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
  const date = getLocalDateStr();
  const logId = 'STK-' + Date.now().toString().slice(-8) + '-' + Math.floor(1000 + Math.random() * 9000);
  const brandKey = String(payload.brandKey || payload.brand || '').trim();
  if (!brandKey) {
    throw new Error('Cement brand and grade selection is required.');
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    // 1. Upsert godown brand stock
    db.prepare(`
      INSERT INTO godown_stocks (godown_id, brand_grade, bags)
      VALUES (?, ?, ?)
      ON CONFLICT(godown_id, brand_grade) DO UPDATE SET bags = bags + excluded.bags;
    `).run(payload.godownId, brandKey, bags);

    // 2. Recompute godown tonnage from total bags
    const totalBagsRow = db.prepare('SELECT COALESCE(SUM(bags), 0) as totalBags FROM godown_stocks WHERE godown_id = ?;').get(payload.godownId);
    const updatedMt = (totalBagsRow ? totalBagsRow.totalBags : 0) / 20;
    db.prepare('UPDATE godowns SET current_stock_mt = ? WHERE id = ?;').run(updatedMt, payload.godownId);

    // 3. Log movement
    db.prepare(`
      INSERT INTO stock_logs (id, date, type, godown_id, brand, quantity_bags, source, challan_no)
      VALUES (?, ?, 'INWARD', ?, ?, ?, ?, ?);
    `).run(logId, date, payload.godownId, brandKey, bags, payload.source || 'Plant Railhead Arrival', payload.challanNo || ('CHL-' + Date.now().toString().slice(-4)));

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
    const nextBalance = roundCurrency((Number(dealer.outstanding_balance) || 0) - amt);
    db.prepare(`
      UPDATE dealers
      SET outstanding_balance = ?
      WHERE id = ?;
    `).run(nextBalance, dealerId);

    const payId = 'PAY-' + Date.now().toString().slice(-8) + Math.floor(100 + Math.random() * 900);
    const payDate = getLocalDateStr();
    const createdAtIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO payments (id, dealer_id, dealer_name, amount, payment_mode, reference_no, payment_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?);
    `).run(payId, dealerId, dealer.name, amt, paymentMode || 'Cash', referenceNo || 'N/A', payDate, createdAtIso);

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
    ORDER BY created_at DESC, rowid DESC;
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
    // If tradeTagline is blank or matches default distributor pattern, sync with active brands
    if (newSettings.tradeTagline !== undefined) {
      const cur = String(newSettings.tradeTagline).trim();
      if (!cur || /^Authori[sz]ed\s+(Distributors?|Stockists?)/i.test(cur)) {
        const activeBrandRows = db.prepare('SELECT DISTINCT brand FROM spot_prices ORDER BY brand ASC;').all();
        const brandNames = activeBrandRows.map(r => r.brand).filter(Boolean);
        newSettings.tradeTagline = brandNames.length > 0
          ? `Authorised Distributors: ${brandNames.join(' • ')}`
          : 'Authorised Cement Distributor';
      }
    }

    const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);');
    for (const [k, v] of Object.entries(newSettings)) {
      const valStr = (typeof v === 'object' && v !== null) ? JSON.stringify(v) : String(v);
      stmt.run(k, valStr);
    }
    if (newSettings.companyName) {
      db.prepare('UPDATE godowns SET name = ?, manager = ? WHERE id = ?;').run(
        `${newSettings.companyName} (Main Shop)`,
        newSettings.companyName,
        'GDN-001'
      );
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Save single setting key-value pair to database
 */
export function saveSetting(key, value) {
  if (value === null || value === undefined) {
    db.prepare('DELETE FROM settings WHERE key = ?;').run(key);
  } else {
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);').run(key, String(value));
  }
}

/**
 * Retrieve single setting value from database
 */
export function getSetting(key) {
  try {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?;').get(key);
    return row ? row.value : null;
  } catch (err) {
    return null;
  }
}

/**
 * Remove single setting key from database
 */
export function deleteSetting(key) {
  try {
    db.prepare('DELETE FROM settings WHERE key = ?;').run(key);
  } catch (err) {
    console.error(`Failed to delete setting ${key}:`, err);
  }
}

/**
 * Update Fleet Status
 */
export function updateFleetStatusTransaction(truckId, status, progress, currentOrder, destination, eWayBill) {
  const cleanId = String(truckId || '').trim();
  const cleanStatus = String(status || '').trim();
  const cleanDest = String(destination || '').trim();
  if (!cleanId || !cleanStatus || !cleanDest) {
    throw new Error('Truck ID, status, and destination are required.');
  }
  const cleanProgress = Math.max(0, Math.min(100, parseInt(progress, 10) || 0));
  const res = db.prepare(`
    UPDATE fleet
    SET status = ?, progress = ?, current_order_id = ?, destination = ?, e_way_bill = ?
    WHERE id = ?;
  `).run(cleanStatus, cleanProgress, currentOrder || null, cleanDest, eWayBill || 'N/A', cleanId);
  if (res.changes === 0) {
    throw new Error(`Truck ${cleanId} not found.`);
  }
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
      const cleanBrand = String(item?.brand || '').trim();
      const cleanGrade = String(item?.grade || '').trim();
      if (!cleanBrand || !cleanGrade) continue;

      const current = fetchCurrent.get(cleanBrand, cleanGrade);
      const newPrice = parseFloat(item.price);
      if (isNaN(newPrice) || newPrice <= 0) continue;

      let prevPrice = current ? current.price : newPrice;
      if (item.prevPrice !== undefined && !isNaN(parseFloat(item.prevPrice))) {
        prevPrice = parseFloat(item.prevPrice);
      }

      const diff = newPrice - prevPrice;
      const pct = prevPrice > 0 ? ((diff / prevPrice) * 100).toFixed(2) : '0.00';
      const changeStr = diff >= 0 ? `+${pct}%` : `${pct}%`;

      if (!current) {
        db.prepare('INSERT INTO spot_prices (brand, grade, price, prev_price, change) VALUES (?, ?, ?, ?, ?);').run(
          cleanBrand,
          cleanGrade,
          newPrice,
          prevPrice,
          changeStr
        );
      } else {
        updateStmt.run(prevPrice, newPrice, changeStr, cleanBrand, cleanGrade);
      }
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Transactional: Add or Update Cement Brand & Grade
 */
export function addBrandTransaction({ brand, grade, price, initialStock = 0, threshold = 50 }) {
  const cleanBrand = String(brand || '').trim();
  const cleanGrade = String(grade || '').trim();
  const numPrice = parseFloat(price);
  const numStock = Math.max(0, parseInt(initialStock, 10) || 0);
  const parsedThreshold = parseInt(threshold, 10);
  const numThreshold = Math.max(0, isNaN(parsedThreshold) ? 50 : parsedThreshold);

  if (!cleanBrand) {
    throw new Error('Cement brand name is required.');
  }
  if (!cleanGrade) {
    throw new Error('Cement grade / type (e.g. OPC 53, PPC) is required.');
  }
  if (isNaN(numPrice) || numPrice <= 0) {
    throw new Error('Valid depot price per bag is required.');
  }

  const brandKey = `${cleanBrand} ${cleanGrade}`;

  db.exec('BEGIN TRANSACTION;');
  try {
    const existing = db.prepare('SELECT id, price FROM spot_prices WHERE brand = ? AND grade = ?;').get(cleanBrand, cleanGrade);
    if (existing) {
      // Update existing spot price
      const diff = numPrice - existing.price;
      const pct = existing.price > 0 ? ((diff / existing.price) * 100).toFixed(2) : '0.00';
      const changeStr = diff >= 0 ? `+${pct}%` : `${pct}%`;
      db.prepare('UPDATE spot_prices SET prev_price = price, price = ?, change = ? WHERE id = ?;').run(numPrice, changeStr, existing.id);
    } else {
      // Insert new spot price
      db.prepare('INSERT INTO spot_prices (brand, grade, price, prev_price, change) VALUES (?, ?, ?, ?, ?);').run(
        cleanBrand,
        cleanGrade,
        numPrice,
        numPrice,
        '0.00%'
      );
    }

    // Save custom low stock alert threshold into settings
    try {
      const curThresholdsRow = db.prepare('SELECT value FROM settings WHERE key = ?;').get('brandStockThresholds');
      let thresholds = {};
      if (curThresholdsRow && curThresholdsRow.value) {
        try { thresholds = JSON.parse(curThresholdsRow.value); } catch (_) { thresholds = {}; }
      }
      thresholds[brandKey] = numThreshold;
      db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);').run('brandStockThresholds', JSON.stringify(thresholds));
    } catch (_) { }

    // Upsert godown stock entry for GDN-001
    const stockRow = db.prepare('SELECT bags FROM godown_stocks WHERE godown_id = ? AND brand_grade = ?;').get('GDN-001', brandKey);
    if (!stockRow) {
      db.prepare('INSERT INTO godown_stocks (godown_id, brand_grade, bags) VALUES (?, ?, ?);').run('GDN-001', brandKey, numStock);
      if (numStock > 0) {
        db.prepare('UPDATE godowns SET current_stock_mt = current_stock_mt + ? WHERE id = ?;').run(numStock / 20, 'GDN-001');
        const logId = 'STK-' + Date.now().toString().slice(-6) + '-' + Math.floor(100 + Math.random() * 900);
        const dateStr = getLocalDateStr();
        db.prepare(`
          INSERT INTO stock_logs (id, date, type, godown_id, brand, quantity_bags, source, challan_no)
          VALUES (?, ?, 'INWARD', ?, ?, ?, ?, ?);
        `).run(logId, dateStr, 'GDN-001', brandKey, numStock, 'Opening Stock / New Brand Setup', 'INIT-' + cleanBrand.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4));
      }
    } else if (numStock > 0) {
      db.prepare('UPDATE godown_stocks SET bags = bags + ? WHERE godown_id = ? AND brand_grade = ?;').run(numStock, 'GDN-001', brandKey);
      db.prepare('UPDATE godowns SET current_stock_mt = current_stock_mt + ? WHERE id = ?;').run(numStock / 20, 'GDN-001');
      const logId = 'STK-' + Date.now().toString().slice(-6) + '-' + Math.floor(100 + Math.random() * 900);
      const dateStr = getLocalDateStr();
      db.prepare(`
        INSERT INTO stock_logs (id, date, type, godown_id, brand, quantity_bags, source, challan_no)
        VALUES (?, ?, 'INWARD', ?, ?, ?, ?, ?);
      `).run(logId, dateStr, 'GDN-001', brandKey, numStock, 'Manual Stock Adjustment', 'ADJ-' + cleanBrand.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4));
    }

    // Refresh godown total tonnage
    const totalBagsRow = db.prepare('SELECT COALESCE(SUM(bags), 0) as totalBags FROM godown_stocks WHERE godown_id = ?;').get('GDN-001');
    const newMt = (totalBagsRow ? totalBagsRow.totalBags : 0) / 20;
    db.prepare('UPDATE godowns SET current_stock_mt = ? WHERE id = ?;').run(newMt, 'GDN-001');

    // Auto-sync tradeTagline with updated active brands if not customized
    const curTaglineRow = db.prepare('SELECT value FROM settings WHERE key = ?;').get('tradeTagline');
    const curTagline = curTaglineRow ? curTaglineRow.value.trim() : '';
    if (!curTagline || /^Authori[sz]ed\s+(Distributors?|Stockists?)/i.test(curTagline)) {
      const activeBrandRows = db.prepare('SELECT DISTINCT brand FROM spot_prices ORDER BY brand ASC;').all();
      const brandNames = activeBrandRows.map(r => r.brand).filter(Boolean);
      const newTagline = brandNames.length > 0
        ? `Authorised Distributors: ${brandNames.join(' • ')}`
        : 'Authorised Cement Distributor';
      db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);').run('tradeTagline', newTagline);
    }

    db.exec('COMMIT;');
    return { brand: cleanBrand, grade: cleanGrade, price: numPrice, initialStock: numStock };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Transactional: Delete Cement Brand & Grade
 */
export function deleteBrandTransaction({ brand, grade }) {
  const cleanBrand = String(brand || '').trim();
  const cleanGrade = grade ? String(grade).trim() : null;

  if (!cleanBrand) {
    throw new Error('Brand name is required to delete.');
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    let deletedKeys = [];
    if (cleanGrade) {
      const brandKey = `${cleanBrand} ${cleanGrade}`;
      deletedKeys = [brandKey];
      db.prepare('DELETE FROM spot_prices WHERE brand = ? AND grade = ?;').run(cleanBrand, cleanGrade);
      db.prepare('DELETE FROM godown_stocks WHERE brand_grade = ?;').run(brandKey);
    } else {
      const matchingRows = db.prepare('SELECT brand, grade FROM spot_prices WHERE brand = ?;').all(cleanBrand);
      deletedKeys = matchingRows.map(r => `${r.brand} ${r.grade}`);
      db.prepare('DELETE FROM spot_prices WHERE brand = ?;').run(cleanBrand);
      const delStockStmt = db.prepare('DELETE FROM godown_stocks WHERE brand_grade = ?;');
      for (const k of deletedKeys) {
        delStockStmt.run(k);
      }
    }

    // Recalculate current_stock_mt across all godowns based on remaining bags
    const godownRows = db.prepare('SELECT id FROM godowns;').all();
    const sumBagsStmt = db.prepare('SELECT COALESCE(SUM(bags), 0) as totalBags FROM godown_stocks WHERE godown_id = ?;');
    const updMtStmt = db.prepare('UPDATE godowns SET current_stock_mt = ? WHERE id = ?;');
    for (const g of godownRows) {
      const totalBagsRow = sumBagsStmt.get(g.id);
      const newMt = (totalBagsRow ? totalBagsRow.totalBags : 0) / 20;
      updMtStmt.run(newMt, g.id);
    }

    // Auto-sync tradeTagline with remaining active brands if not customized
    const curTaglineRow = db.prepare('SELECT value FROM settings WHERE key = ?;').get('tradeTagline');
    const curTagline = curTaglineRow ? curTaglineRow.value.trim() : '';
    if (!curTagline || /^Authori[sz]ed\s+(Distributors?|Stockists?)/i.test(curTagline)) {
      const activeBrandRows = db.prepare('SELECT DISTINCT brand FROM spot_prices ORDER BY brand ASC;').all();
      const brandNames = activeBrandRows.map(r => r.brand).filter(Boolean);
      const newTagline = brandNames.length > 0
        ? `Authorised Distributors: ${brandNames.join(' • ')}`
        : 'Authorised Cement Distributor';
      db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);').run('tradeTagline', newTagline);
    }

    // Clean up low stock thresholds for deleted brand
    try {
      const curThresholdsRow = db.prepare('SELECT value FROM settings WHERE key = ?;').get('brandStockThresholds');
      if (curThresholdsRow && curThresholdsRow.value) {
        const thresholds = JSON.parse(curThresholdsRow.value);
        for (const k of deletedKeys) {
          delete thresholds[k];
        }
        db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?);').run('brandStockThresholds', JSON.stringify(thresholds));
      }
    } catch (_) { }

    db.exec('COMMIT;');
    return { success: true, brand: cleanBrand, grade: cleanGrade };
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

    // 2b. Delete all payments
    db.exec('DELETE FROM payments;');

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
  const cleanName = (dealer.name || '').trim();
  if (!cleanName) {
    throw new Error('Dealer company or trade name is required.');
  }

  const existing = db.prepare('SELECT id, name FROM dealers WHERE LOWER(name) = LOWER(?);').get(cleanName);
  if (existing) {
    throw new Error(`Dealer "${cleanName}" is already registered (ID: ${existing.id}). Please use a unique name or edit the existing dealer.`);
  }

  const parsedCreditDays = parseInt(dealer.creditDays, 10);
  const creditDays = isNaN(parsedCreditDays) ? 30 : Math.max(0, parsedCreditDays);
  const openingBalance = Math.max(0, roundCurrency(parseFloat(dealer.openingBalance) || 0));
  const id = dealer.id || 'DLR-' + Date.now().toString().slice(-4) + crypto.randomBytes(2).toString('hex').toUpperCase();
  db.prepare(`
    INSERT INTO dealers (id, name, contact_person, type, phone, city, gstin, credit_limit, outstanding_balance, opening_balance, credit_days, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
  `).run(
    id,
    cleanName,
    dealer.contactPerson ? dealer.contactPerson.trim() : cleanName,
    dealer.type || 'Sub-Dealer Retailer',
    dealer.phone ? dealer.phone.trim() : '',
    dealer.city ? dealer.city.trim() : 'Local',
    dealer.gstin ? dealer.gstin.trim().toUpperCase() : 'Unregistered',
    Math.max(0, parseFloat(dealer.creditLimit) || 0),
    openingBalance,
    openingBalance,
    creditDays,
    dealer.rating || 'A'
  );
  return id;
}

/**
 * Transactional: Update Existing Dealer Details
 */
export function updateDealerTransaction(dealerId, updatedData) {
  const existing = db.prepare('SELECT id, name FROM dealers WHERE id = ?;').get(dealerId);
  if (!existing) {
    throw new Error(`Dealer ${dealerId} not found.`);
  }

  const cleanName = updatedData.name ? updatedData.name.trim() : existing.name;
  if (!cleanName) {
    throw new Error('Dealer name cannot be empty.');
  }

  // Check if name is taken by another dealer
  if (cleanName.toLowerCase() !== existing.name.toLowerCase()) {
    const dup = db.prepare('SELECT id FROM dealers WHERE LOWER(name) = LOWER(?) AND id != ?;').get(cleanName, dealerId);
    if (dup) {
      throw new Error(`Another dealer already exists with the name "${cleanName}".`);
    }
  }

  const contactPerson = updatedData.contactPerson ? updatedData.contactPerson.trim() : cleanName;
  const type = updatedData.type || 'Sub-Dealer Retailer';
  const phone = updatedData.phone ? updatedData.phone.trim() : '';
  const city = updatedData.city ? updatedData.city.trim() : 'Local';
  const gstin = updatedData.gstin ? updatedData.gstin.trim().toUpperCase() : 'Unregistered';
  const creditLimit = Math.max(0, parseFloat(updatedData.creditLimit) || 0);
  const parsedCreditDays = parseInt(updatedData.creditDays, 10);
  const creditDays = isNaN(parsedCreditDays) ? 30 : Math.max(0, parsedCreditDays);
  const rating = updatedData.rating || 'A';

  db.prepare(`
    UPDATE dealers
    SET name = ?, contact_person = ?, type = ?, phone = ?, city = ?, gstin = ?, credit_limit = ?, credit_days = ?, rating = ?
    WHERE id = ?;
  `).run(cleanName, contactPerson, type, phone, city, gstin, creditLimit, creditDays, rating, dealerId);

  // Update dealer_name in orders & payments for consistency
  if (cleanName !== existing.name) {
    db.prepare('UPDATE orders SET dealer_name = ? WHERE dealer_id = ?;').run(cleanName, dealerId);
    db.prepare('UPDATE payments SET dealer_name = ? WHERE dealer_id = ?;').run(cleanName, dealerId);
  }

  return dealerId;
}

/**
 * Transactional: Delete Dealer
 */
export function deleteDealerTransaction(dealerId) {
  const dealer = db.prepare('SELECT id, name, outstanding_balance FROM dealers WHERE id = ?;').get(dealerId);
  if (!dealer) throw new Error(`Dealer ${dealerId} not found.`);
  const bal = roundCurrency(dealer.outstanding_balance);
  if (bal > 0) {
    throw new Error(`Cannot delete dealer "${dealer.name}": active outstanding balance of ₹${Number(bal).toLocaleString('en-IN')}. Please settle all dues first.`);
  }
  if (bal < 0) {
    throw new Error(`Cannot delete dealer "${dealer.name}": active advance credit balance of ₹${Number(Math.abs(bal)).toLocaleString('en-IN')}. Please settle or adjust the advance balance first.`);
  }
  db.prepare('DELETE FROM dealers WHERE id = ?;').run(dealerId);
}

/**
 * Reconcile All Dealer Balances based on Underlying Orders and Payment Receipts
 */
export function reconcileDealerBalances() {
  const dealers = db.prepare('SELECT id, name, outstanding_balance, COALESCE(opening_balance, 0) as openingBalance FROM dealers;').all();
  const results = [];

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const dealer of dealers) {
      const orders = db.prepare('SELECT total_amount, payment_status FROM orders WHERE dealer_id = ?;').all(dealer.id);
      const payments = db.prepare('SELECT amount FROM payments WHERE dealer_id = ?;').all(dealer.id);

      const creditOrdersTotal = orders
        .filter(o => isCreditOrderPaymentStatus(o.payment_status))
        .reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0);

      const paymentsTotal = payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
      const openingBalance = Number(dealer.openingBalance) || 0;
      const reconciledBalance = roundCurrency(openingBalance + creditOrdersTotal - paymentsTotal);

      db.prepare('UPDATE dealers SET outstanding_balance = ? WHERE id = ?;').run(reconciledBalance, dealer.id);
      results.push({
        id: dealer.id,
        name: dealer.name,
        previousBalance: dealer.outstanding_balance,
        reconciledBalance
      });
    }
    db.exec('COMMIT;');
    return results;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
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
        const valStr = (typeof v === 'object' && v !== null) ? JSON.stringify(v) : String(v);
        insertSetting.run(k, valStr);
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
        const maxCap = g.maxCapacityMT !== undefined && g.maxCapacityMT !== null ? (parseFloat(g.maxCapacityMT) || 0) : 1000;
        insertGodown.run(g.id, g.name, g.location, maxCap, parseFloat(g.currentStockMT) || 0, g.manager || '', g.phone || '');
        if (g.brands) {
          for (const [grade, bags] of Object.entries(g.brands)) {
            insertStock.run(g.id, grade, parseInt(bags, 10) || 0);
          }
        }
      }
    }

    // 4. Dealers
    const restoredDealerIds = new Set();
    if (Array.isArray(backupState.dealers)) {
      db.exec('DELETE FROM payments;');
      db.exec('DELETE FROM dealers;');
      const insertDealer = db.prepare('INSERT INTO dealers (id, name, contact_person, type, phone, city, gstin, credit_limit, outstanding_balance, opening_balance, credit_days, rating) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);');

      // Compute credit order vs payment net per dealer so legacy backups preserve brought-forward gaps safely
      const netDeltaByDealer = new Map();
      if (Array.isArray(backupState.orders)) {
        for (const o of backupState.orders) {
          const did = o.dealerId || o.dealer_id;
          if (did && isCreditOrderPaymentStatus(o.paymentStatus || o.payment_status)) {
            netDeltaByDealer.set(did, (netDeltaByDealer.get(did) || 0) + (parseFloat(o.totalAmount ?? o.total_amount) || 0));
          }
        }
      }
      if (Array.isArray(backupState.payments)) {
        for (const p of backupState.payments) {
          const did = p.dealerId || p.dealer_id;
          if (did) {
            netDeltaByDealer.set(did, (netDeltaByDealer.get(did) || 0) - (parseFloat(p.amount) || 0));
          }
        }
      }

      for (const d of backupState.dealers) {
        const parsedDays = parseInt(d.creditDays ?? d.credit_days, 10);
        const creditDays = isNaN(parsedDays) ? 30 : Math.max(0, parsedDays);
        const outBal = parseFloat(d.outstandingBalance ?? d.outstanding_balance) || 0;
        let openBal = d.openingBalance !== undefined ? (parseFloat(d.openingBalance) || 0) : (d.opening_balance !== undefined ? (parseFloat(d.opening_balance) || 0) : null);
        if (openBal === null) {
          const gap = roundCurrency(outBal - (netDeltaByDealer.get(d.id) || 0));
          openBal = gap > 0.01 ? gap : 0;
        }
        insertDealer.run(d.id, d.name, d.contactPerson || d.contact_person || d.name, d.type || '', d.phone || '', d.city || '', d.gstin || '', parseFloat(d.creditLimit ?? d.credit_limit) || 0, outBal, openBal, creditDays, d.rating || 'A');
        restoredDealerIds.add(d.id);
      }
    } else {
      db.prepare('SELECT id FROM dealers;').all().forEach(r => restoredDealerIds.add(r.id));
    }

    // 5. Orders
    if (Array.isArray(backupState.orders)) {
      db.exec('DELETE FROM orders;');
      const insertOrder = db.prepare(`
        INSERT INTO orders (id, dealer_id, dealer_name, brand, grade, quantity_mt, quantity_bags, rate_per_bag, base_amount, freight_amount, tax_amount, total_amount, status, godown_id, truck_no, e_way_bill, order_date, payment_status, gst_rate, is_preorder, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
      `);
      for (const o of backupState.orders) {
        const isPreorder = parseInt(o.isPreorder ?? o.is_preorder ?? 0, 10) ? 1 : 0;
        const createdAt = o.createdAt || o.created_at || new Date().toISOString();
        const rawGst = o.gstRate ?? o.gst_rate;
        const gstRate = (rawGst !== undefined && rawGst !== null && rawGst !== '' && !isNaN(Number(rawGst))) ? Number(rawGst) : null;
        insertOrder.run(o.id, o.dealerId || o.dealer_id, o.dealerName || o.dealer_name, o.brand, o.grade, parseFloat(o.quantityMT ?? o.quantity_mt) || 0, parseInt(o.quantityBags ?? o.quantity_bags, 10) || 0, parseFloat(o.ratePerBag ?? o.rate_per_bag) || 0, parseFloat(o.baseAmount ?? o.base_amount) || 0, parseFloat(o.freightAmount ?? o.freight_amount) || 0, parseFloat(o.taxAmount ?? o.tax_amount) || 0, parseFloat(o.totalAmount ?? o.total_amount) || 0, o.status || 'Pending', o.godownId || o.godown_id || 'GDN-001', o.truckNo || o.truck_no || '', o.eWayBill || o.e_way_bill || '', o.orderDate || o.order_date || '', o.paymentStatus || o.payment_status || 'Pending', gstRate, isPreorder, createdAt);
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
        insertFleet.run(f.id, f.truckNo || f.truck_no, f.transporter || '', f.driverName || f.driver_name || '', f.driverPhone || f.driver_phone || '', parseFloat(f.capacityMT ?? f.capacity_mt) || 0, f.currentOrder || f.current_order_id || null, f.status || 'Available', f.origin || '', f.destination || '', f.eWayBill || f.e_way_bill || '', parseInt(f.progress, 10) || 0);
      }
    }

    // 7. Stock Logs
    if (Array.isArray(backupState.stockLogs)) {
      db.exec('DELETE FROM stock_logs;');
      const insertLog = db.prepare(`
        INSERT INTO stock_logs (id, date, type, godown_id, brand, quantity_bags, source, challan_no, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
      `);
      for (const l of backupState.stockLogs) {
        insertLog.run(l.id, l.date, l.type, l.godownId || l.godown_id, l.brand, parseInt(l.quantityBags ?? l.quantity_bags, 10) || 0, l.source || '', l.challanNo || l.challan_no || '', l.createdAt || l.created_at || new Date().toISOString());
      }
    }

    // 8. Payments
    if (Array.isArray(backupState.payments)) {
      db.exec('DELETE FROM payments;');
      const insertPayment = db.prepare(`
        INSERT INTO payments (id, dealer_id, dealer_name, amount, payment_mode, reference_no, payment_date, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?);
      `);
      for (const p of backupState.payments) {
        const payDealerId = p.dealerId || p.dealer_id;
        if (!payDealerId || !restoredDealerIds.has(payDealerId)) continue;
        insertPayment.run(p.id, payDealerId, p.dealerName || p.dealer_name || '', parseFloat(p.amount) || 0, p.paymentMode || p.payment_mode || 'NEFT', p.referenceNo || p.reference_no || '', p.paymentDate || p.payment_date || '', p.createdAt || p.created_at || new Date().toISOString());
      }
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    console.error('Error restoring full app state in SQLite:', err);
    throw err;
  }
}

/**
 * Inspects a backup file (.db SQLite or .json) without restoring,
 * returning summary metadata for user verification before recovery.
 */
export function inspectBackupMetadata(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Backup file does not exist at: ${filePath}`);
  }
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.json') {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const data = JSON.parse(raw);
    return {
      type: 'json',
      filename: path.basename(filePath),
      filePath,
      sizeKB: Math.round(stat.size / 1024),
      modifiedTime: stat.mtime.toISOString(),
      companyName: data.settings?.companyName || 'Cement Business',
      dealersCount: Array.isArray(data.dealers) ? data.dealers.length : 0,
      ordersCount: Array.isArray(data.orders) ? data.orders.length : 0,
      godownsCount: Array.isArray(data.godowns) ? data.godowns.length : 0,
      spotPricesCount: Array.isArray(data.spotPrices) ? data.spotPrices.length : 0
    };
  }

  // SQLite .db file
  const backupDb = new DatabaseSync(filePath, { readOnly: true });
  try {
    const integrity = backupDb.prepare('PRAGMA integrity_check;').all();
    if (!integrity || integrity[0]?.integrity_check !== 'ok') {
      throw new Error('Database integrity check failed: file may be corrupted.');
    }

    let companyName = 'Cement Business';
    try {
      const row = backupDb.prepare("SELECT value FROM settings WHERE key = 'companyName';").get();
      if (row?.value) companyName = row.value;
    } catch (_) { }

    let dealersCount = 0;
    try {
      const row = backupDb.prepare('SELECT count(*) as count FROM dealers;').get();
      if (row?.count) dealersCount = Number(row.count);
    } catch (_) { }

    let ordersCount = 0;
    try {
      const row = backupDb.prepare('SELECT count(*) as count FROM orders;').get();
      if (row?.count) ordersCount = Number(row.count);
    } catch (_) { }

    let godownsCount = 0;
    try {
      const row = backupDb.prepare('SELECT count(*) as count FROM godowns;').get();
      if (row?.count) godownsCount = Number(row.count);
    } catch (_) { }

    let spotPricesCount = 0;
    try {
      const row = backupDb.prepare('SELECT count(*) as count FROM spot_prices;').get();
      if (row?.count) spotPricesCount = Number(row.count);
    } catch (_) { }

    return {
      type: 'sqlite',
      filename: path.basename(filePath),
      filePath,
      sizeKB: Math.round(stat.size / 1024),
      modifiedTime: stat.mtime.toISOString(),
      companyName,
      dealersCount,
      ordersCount,
      godownsCount,
      spotPricesCount
    };
  } finally {
    backupDb.close();
  }
}

/**
 * Reads full application state out of an external SQLite backup database file
 */
export function extractStateFromDatabaseFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Backup file does not exist at: ${filePath}`);
  }
  const backupDb = new DatabaseSync(filePath, { readOnly: true });
  try {
    const integrity = backupDb.prepare('PRAGMA integrity_check;').all();
    if (!integrity || integrity[0]?.integrity_check !== 'ok') {
      throw new Error('Database integrity check failed: file may be corrupted.');
    }

    // Settings
    let settings = {};
    try {
      const rows = backupDb.prepare('SELECT key, value FROM settings;').all();
      for (const r of rows) settings[r.key] = r.value;
    } catch (_) { }

    // Spot prices
    let spotPrices = [];
    try {
      spotPrices = backupDb.prepare('SELECT brand, grade, price, prev_price as prevPrice, change FROM spot_prices;').all();
    } catch (_) { }

    // Godowns & stocks
    let godowns = [];
    try {
      const godownRows = backupDb.prepare('SELECT id, name, location, max_capacity_mt as maxCapacityMT, current_stock_mt as currentStockMT, manager, phone FROM godowns;').all();
      let stocksRows = [];
      try {
        stocksRows = backupDb.prepare('SELECT godown_id, brand_grade, bags FROM godown_stocks;').all();
      } catch (_) { }
      godowns = godownRows.map(g => {
        const brands = {};
        for (const s of stocksRows) {
          if (s.godown_id === g.id) brands[s.brand_grade] = s.bags;
        }
        return { ...g, brands };
      });
    } catch (_) { }

    // Dealers (supports legacy backups without opening_balance)
    let dealers = [];
    try {
      const dealerCols = new Set(backupDb.prepare('PRAGMA table_info(dealers);').all().map(c => c.name));
      const openingSel = dealerCols.has('opening_balance') ? 'COALESCE(opening_balance, 0) as openingBalance,' : '';
      dealers = backupDb.prepare(`
        SELECT id, name, contact_person as contactPerson, type, phone, city, gstin, credit_limit as creditLimit, outstanding_balance as outstandingBalance, ${openingSel} credit_days as creditDays, rating
        FROM dealers;
      `).all();
    } catch (_) { }

    // Orders (supports legacy pre-v1.0.1 backups missing is_preorder / gst_rate / created_at)
    let orders = [];
    try {
      const orderCols = new Set(backupDb.prepare('PRAGMA table_info(orders);').all().map(c => c.name));
      const preorderSel = orderCols.has('is_preorder') ? 'COALESCE(is_preorder, 0) as isPreorder' : '0 as isPreorder';
      const gstSel = orderCols.has('gst_rate') ? 'gst_rate as gstRate,' : '';
      const createdSel = orderCols.has('created_at') ? 'created_at as createdAt,' : '';
      const orderBy = orderCols.has('created_at') ? 'ORDER BY created_at DESC;' : ';';
      orders = backupDb.prepare(`
        SELECT id, dealer_id as dealerId, dealer_name as dealerName, brand, grade, quantity_mt as quantityMT, quantity_bags as quantityBags, rate_per_bag as ratePerBag, base_amount as baseAmount, freight_amount as freightAmount, tax_amount as taxAmount, total_amount as totalAmount, status, godown_id as godownId, truck_no as truckNo, e_way_bill as eWayBill, order_date as orderDate, payment_status as paymentStatus, ${gstSel} ${createdSel} ${preorderSel}
        FROM orders
        ${orderBy}
      `).all();
    } catch (_) { }

    // Fleet
    let fleet = [];
    try {
      fleet = backupDb.prepare(`
        SELECT id, truck_no as truckNo, transporter, driver_name as driverName, driver_phone as driverPhone, capacity_mt as capacityMT, current_order_id as currentOrder, status, origin, destination, e_way_bill as eWayBill, progress
        FROM fleet;
      `).all();
    } catch (_) { }

    // Stock logs (preserve createdAt)
    let stockLogs = [];
    try {
      const logCols = new Set(backupDb.prepare('PRAGMA table_info(stock_logs);').all().map(c => c.name));
      const logCreatedSel = logCols.has('created_at') ? ', created_at as createdAt' : '';
      const logOrderBy = logCols.has('created_at') ? 'ORDER BY created_at DESC;' : ';';
      stockLogs = backupDb.prepare(`
        SELECT id, date, type, godown_id as godownId, brand, quantity_bags as quantityBags, source, challan_no as challanNo${logCreatedSel}
        FROM stock_logs
        ${logOrderBy}
      `).all();
    } catch (_) { }

    // Payments
    let payments = [];
    try {
      payments = backupDb.prepare(`
        SELECT id, dealer_id as dealerId, dealer_name as dealerName, amount, payment_mode as paymentMode, reference_no as referenceNo, payment_date as paymentDate, created_at as createdAt
        FROM payments
        ORDER BY created_at DESC;
      `).all();
    } catch (_) { }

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
  } finally {
    backupDb.close();
  }
}

/**
 * Restores live database directly from an external SQLite database file (e.g. from Google Drive / OneDrive)
 */
export function restoreFromDatabaseFile(filePath) {
  const extracted = extractStateFromDatabaseFile(filePath);
  restoreFullAppState(extracted);
  return extracted;
}

/**
 * Smart Sync: Non-destructive incremental delta sync from external SQLite backup.
 * Updates what was missed (new orders, payments, stock logs, status changes, new dealers)
 * without wiping existing local data.
 */
export function smartSyncFromDatabaseFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Backup file not found at: ${filePath}`);
  }

  const isJson = filePath.endsWith('.json');
  let extracted = null;

  if (isJson) {
    try {
      extracted = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (e) {
      throw new Error(`Failed to parse JSON backup file: ${e.message}`);
    }
  } else {
    const backupDb = new DatabaseSync(filePath, { readOnly: true });
    try {
      const integrity = backupDb.prepare('PRAGMA integrity_check;').all();
      if (!integrity || integrity[0]?.integrity_check !== 'ok') {
        throw new Error('Database integrity check failed on cloud backup file.');
      }
      extracted = extractStateFromDatabaseFile(filePath);
    } finally {
      backupDb.close();
    }
  }

  if (!extracted || typeof extracted !== 'object') {
    throw new Error('Invalid state extracted from backup file.');
  }

  // 1. Check if local database is completely fresh & empty
  const localOrderCount = db.prepare('SELECT COUNT(*) as count FROM orders;').get().count;
  const localDealerCount = db.prepare('SELECT COUNT(*) as count FROM dealers;').get().count;
  if (localOrderCount === 0 && localDealerCount === 0) {
    restoreFullAppState(extracted);
    return {
      isFullRestore: true,
      addedOrders: (extracted.orders || []).length,
      addedPayments: (extracted.payments || []).length,
      addedDealers: (extracted.dealers || []).length,
      addedStockLogs: (extracted.stockLogs || []).length,
      updatedOrders: 0,
      totalSynced: (extracted.orders || []).length + (extracted.payments || []).length
    };
  }

  let addedOrders = 0;
  let updatedOrders = 0;
  let addedPayments = 0;
  let addedStockLogs = 0;
  let addedDealers = 0;

  db.exec('BEGIN TRANSACTION;');
  try {
    // 2. Dealers Sync FIRST (ensures foreign keys on payments & orders resolve cleanly without name duplicates)
    const backupDealers = extracted.dealers || [];
    const localDealers = db.prepare('SELECT id, name FROM dealers;').all();
    const localDealersSet = new Set(localDealers.map(d => d.id));
    const localDealerByName = new Map(localDealers.map(d => [String(d.name || '').trim().toLowerCase(), d.id]));
    const dealerIdRemap = new Map();

    const insertDealer = db.prepare(`
      INSERT INTO dealers (id, name, contact_person, type, phone, city, gstin, credit_limit, outstanding_balance, opening_balance, credit_days, rating)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `);

    for (const bd of backupDealers) {
      const nameKey = String(bd.name || '').trim().toLowerCase();
      if (!localDealersSet.has(bd.id)) {
        if (nameKey && localDealerByName.has(nameKey)) {
          dealerIdRemap.set(bd.id, localDealerByName.get(nameKey));
          continue;
        }
        const parsedDays = parseInt(bd.credit_days ?? bd.creditDays, 10);
        const creditDays = isNaN(parsedDays) ? 30 : Math.max(0, parsedDays);
        const outBal = parseFloat(bd.outstanding_balance ?? bd.outstandingBalance) || 0;
        const openBal = parseFloat(bd.opening_balance ?? bd.openingBalance ?? 0) || 0;
        insertDealer.run(
          bd.id, bd.name, bd.contact_person || bd.contactPerson || '',
          bd.type || 'Wholesaler', bd.phone || '', bd.city || '', bd.gstin || '',
          parseFloat(bd.credit_limit || bd.creditLimit) || 0,
          outBal,
          openBal,
          creditDays, bd.rating || 'A+'
        );
        localDealersSet.add(bd.id);
        if (nameKey) localDealerByName.set(nameKey, bd.id);
        addedDealers++;
      }
    }

    // 3. Ensure any referenced godowns exist before adjusting stocks
    if (Array.isArray(extracted.godowns)) {
      const localGodowns = db.prepare('SELECT id FROM godowns;').all();
      const localGodownsSet = new Set(localGodowns.map(g => g.id));
      const insertGodown = db.prepare(`
        INSERT INTO godowns (id, name, location, max_capacity_mt, current_stock_mt, manager, phone)
        VALUES (?, ?, ?, ?, ?, ?, ?);
      `);
      for (const g of extracted.godowns) {
        if (g.id && !localGodownsSet.has(g.id)) {
          insertGodown.run(
            g.id, g.name || g.id, g.location || '',
            parseFloat(g.maxCapacityMT ?? g.max_capacity_mt) || 1000,
            parseFloat(g.currentStockMT ?? g.current_stock_mt) || 0,
            g.manager || '', g.phone || ''
          );
          localGodownsSet.add(g.id);
        }
      }
    }

    // 4. Orders Sync
    const backupOrders = extracted.orders || [];
    const localOrders = db.prepare('SELECT id, status, payment_status FROM orders;').all();
    const localOrdersMap = new Map();
    for (const o of localOrders) {
      localOrdersMap.set(o.id, o);
    }

    const insertOrder = db.prepare(`
      INSERT INTO orders (id, dealer_id, dealer_name, brand, grade, quantity_mt, quantity_bags,
                          rate_per_bag, base_amount, freight_amount, tax_amount, total_amount,
                          status, godown_id, truck_no, e_way_bill, order_date, payment_status, gst_rate, is_preorder, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    `);

    const updateOrder = db.prepare(`
      UPDATE orders SET status = ?, payment_status = ? WHERE id = ?;
    `);

    const newlyAddedOrderChallans = new Set();
    const stockDeltaStmt = db.prepare(`
      INSERT INTO godown_stocks (godown_id, brand_grade, bags)
      VALUES (?, ?, MAX(0, ?))
      ON CONFLICT(godown_id, brand_grade) DO UPDATE SET bags = MAX(0, bags + ?);
    `);

    for (const bo of backupOrders) {
      const orderId = bo.id;
      const rawDealerId = bo.dealer_id || bo.dealerId;
      const dealerId = dealerIdRemap.get(rawDealerId) || rawDealerId;
      const dealerName = bo.dealer_name || bo.dealerName;
      const brand = bo.brand;
      const grade = bo.grade;
      const quantityMT = parseFloat(bo.quantity_mt || bo.quantityMT) || 0;
      const quantityBags = parseInt(bo.quantity_bags || bo.quantityBags, 10) || 0;
      const ratePerBag = parseFloat(bo.rate_per_bag || bo.ratePerBag) || 0;
      const baseAmount = parseFloat(bo.base_amount || bo.baseAmount) || 0;
      const freightAmount = parseFloat(bo.freight_amount || bo.freightAmount) || 0;
      const taxAmount = parseFloat(bo.tax_amount || bo.taxAmount) || 0;
      const totalAmount = parseFloat(bo.total_amount || bo.totalAmount) || 0;
      const status = bo.status || 'Pending';
      const godownId = bo.godown_id || bo.godownId || 'GDN-001';
      const truckNo = bo.truck_no || bo.truckNo || '';
      const eWayBill = bo.e_way_bill || bo.eWayBill || '';
      const orderDate = bo.order_date || bo.orderDate || '';
      const paymentStatus = bo.payment_status || bo.paymentStatus || 'Pending';
      const rawGst = bo.gst_rate ?? bo.gstRate;
      const gstRate = (rawGst !== undefined && rawGst !== null && rawGst !== '' && !isNaN(Number(rawGst))) ? Number(rawGst) : null;
      const isPreorder = parseInt(bo.is_preorder ?? bo.isPreorder ?? 0, 10);
      const createdAt = bo.created_at || bo.createdAt || new Date().toISOString();

      if (!localOrdersMap.has(orderId)) {
        insertOrder.run(
          orderId, dealerId, dealerName, brand, grade,
          quantityMT, quantityBags, ratePerBag, baseAmount,
          freightAmount, taxAmount, totalAmount, status,
          godownId, truckNo, eWayBill, orderDate, paymentStatus,
          gstRate, isPreorder, createdAt
        );
        addedOrders++;
        newlyAddedOrderChallans.add('CHL-' + String(orderId).replace('ORD-', ''));

        if (godownId && godownId !== 'DIRECT_PLANT' && quantityBags > 0) {
          const brandKey = `${brand} ${grade}`;
          stockDeltaStmt.run(godownId, brandKey, 0, -quantityBags);
        }
      } else {
        const lo = localOrdersMap.get(orderId);
        if (lo.status !== status || lo.payment_status !== paymentStatus) {
          updateOrder.run(status, paymentStatus, orderId);
          updatedOrders++;
        }
      }
    }

    // 5. Payments Sync (safe now because dealers are already synced)
    const backupPayments = extracted.payments || [];
    const localPayments = db.prepare('SELECT id FROM payments;').all();
    const localPaymentsSet = new Set(localPayments.map(p => p.id));

    const insertPayment = db.prepare(`
      INSERT INTO payments (id, dealer_id, dealer_name, amount, payment_mode, reference_no, payment_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?);
    `);

    for (const bp of backupPayments) {
      const payId = bp.id;
      const rawPayDealerId = bp.dealer_id || bp.dealerId;
      const payDealerId = dealerIdRemap.get(rawPayDealerId) || rawPayDealerId;
      if (!localPaymentsSet.has(payId) && (!payDealerId || localDealersSet.has(payDealerId))) {
        insertPayment.run(
          payId, payDealerId, bp.dealer_name || bp.dealerName,
          parseFloat(bp.amount) || 0, bp.payment_mode || bp.paymentMode || 'NEFT',
          bp.reference_no || bp.referenceNo || '', bp.payment_date || bp.paymentDate || '',
          bp.created_at || bp.createdAt || new Date().toISOString()
        );
        addedPayments++;
      }
    }

    // 6. Stock Logs Sync + incremental inward stock delta
    const backupLogs = extracted.stockLogs || extracted.stock_logs || [];
    const localLogs = db.prepare('SELECT id FROM stock_logs;').all();
    const localLogsSet = new Set(localLogs.map(l => l.id));

    const insertLog = db.prepare(`
      INSERT INTO stock_logs (id, date, type, godown_id, brand, quantity_bags, source, challan_no, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
    `);

    for (const bl of backupLogs) {
      if (!localLogsSet.has(bl.id)) {
        const gId = bl.godown_id || bl.godownId;
        const qtyBags = parseInt(bl.quantity_bags || bl.quantityBags, 10) || 0;
        const challan = bl.challan_no || bl.challanNo || '';
        insertLog.run(
          bl.id, bl.date, bl.type, gId, bl.brand,
          qtyBags,
          bl.source || '', challan,
          bl.created_at || bl.createdAt || new Date().toISOString()
        );
        addedStockLogs++;

        if (gId && gId !== 'DIRECT_PLANT' && qtyBags > 0) {
          if (bl.type === 'INWARD') {
            stockDeltaStmt.run(gId, bl.brand, qtyBags, qtyBags);
          } else if (bl.type === 'OUTWARD' && !newlyAddedOrderChallans.has(challan)) {
            stockDeltaStmt.run(gId, bl.brand, 0, -qtyBags);
          }
        }
      }
    }

    // 7. Recompute godown current_stock_mt from godown_stocks whenever inventory logs/orders synced
    if (addedOrders > 0 || addedStockLogs > 0) {
      const godownsList = db.prepare('SELECT id FROM godowns;').all();
      const updateGodownMt = db.prepare('UPDATE godowns SET current_stock_mt = ? WHERE id = ?;');
      const sumBagsStmt = db.prepare('SELECT COALESCE(SUM(bags), 0) as totalBags FROM godown_stocks WHERE godown_id = ?;');
      for (const g of godownsList) {
        const row = sumBagsStmt.get(g.id);
        updateGodownMt.run((row ? row.totalBags : 0) / 20, g.id);
      }
    }

    // 8. Spot Prices Sync (insert missing brands + update existing prices)
    if (Array.isArray(extracted.spotPrices)) {
      const updateSpot = db.prepare(`
        UPDATE spot_prices SET price = ?, prev_price = ?, change = ? WHERE brand = ? AND grade = ?;
      `);
      const insertSpot = db.prepare(`
        INSERT INTO spot_prices (brand, grade, price, prev_price, change) VALUES (?, ?, ?, ?, ?);
      `);
      for (const sp of extracted.spotPrices) {
        const cleanBrand = String(sp.brand || '').trim();
        const cleanGrade = String(sp.grade || '').trim();
        if (!cleanBrand || !cleanGrade) continue;
        const priceVal = parseFloat(sp.price) || 0;
        const prevVal = parseFloat(sp.prevPrice || sp.prev_price) || priceVal;
        const chg = sp.change || '0%';
        const updRes = updateSpot.run(priceVal, prevVal, chg, cleanBrand, cleanGrade);
        if (updRes.changes === 0) {
          insertSpot.run(cleanBrand, cleanGrade, priceVal, prevVal, chg);
        }
      }
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  // 8. Reconcile dealer balances
  if (addedOrders > 0 || updatedOrders > 0 || addedPayments > 0) {
    try {
      reconcileDealerBalances();
    } catch (_) {}
  }

  return {
    isFullRestore: false,
    addedOrders,
    updatedOrders,
    addedPayments,
    addedStockLogs,
    addedDealers,
    totalSynced: addedOrders + updatedOrders + addedPayments + addedStockLogs + addedDealers
  };
}
