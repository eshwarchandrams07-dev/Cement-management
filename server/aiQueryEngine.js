/**
 * Nandi Traders - AI Business Assistant Query Engine
 * Powered by Google Gemini API (Function Calling / Tool Use) & Node.js native read-only SQLite
 * 
 * Strict Read-Only Policy:
 * - Read-only SQLite connection (PRAGMA query_only = ON)
 * - Prepared statements only
 * - Audited question/answer logging
 */

import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { logAiQuery, saveSetting, getSetting, deleteSetting } from './db.js';
import { getDatabasePath, getDataDir } from './paths.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = getDatabasePath();
const ENV_PATH = path.resolve(__dirname, '../.env');

// Strict Read-Only SQLite Instance
export const readOnlyDb = new DatabaseSync(DB_PATH, { readOnly: true });
readOnlyDb.exec('PRAGMA query_only = ON;');

/**
 * Retrieve Gemini API Key from environment variable, database settings, or .env file
 */
export function getGeminiApiKey() {
  // 1. Process environment (in-memory)
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    return process.env.GEMINI_API_KEY.trim();
  }

  // 2. Primary: SQLite database settings table (Guaranteed cross-platform persistence)
  try {
    const val = getSetting('geminiApiKey');
    if (val && typeof val === 'string' && val.trim()) {
      process.env.GEMINI_API_KEY = val.trim();
      return val.trim();
    }
  } catch (_) {}

  try {
    const row = readOnlyDb.prepare("SELECT value FROM settings WHERE key = 'geminiApiKey';").get();
    if (row && row.value && typeof row.value === 'string' && row.value.trim()) {
      process.env.GEMINI_API_KEY = row.value.trim();
      return row.value.trim();
    }
  } catch (_) {}

  // 3. Fallback: Check possible .env locations (local project .env or user data .env)
  const candidateEnvPaths = [ENV_PATH, path.join(getDataDir(), '.env')];
  for (const envFile of candidateEnvPaths) {
    if (fs.existsSync(envFile)) {
      try {
        const content = fs.readFileSync(envFile, 'utf-8');
        for (const line of content.split('\n')) {
          const trimmed = line.trim();
          if (trimmed.startsWith('GEMINI_API_KEY=')) {
            const val = trimmed.substring('GEMINI_API_KEY='.length).trim().replace(/^["']|["']$/g, '');
            if (val) {
              process.env.GEMINI_API_KEY = val;
              return val;
            }
          }
        }
      } catch (err) {
        console.warn(`Could not read env file ${envFile}:`, err.message);
      }
    }
  }

  return null;
}

// Backward-compatible alias
export const getAnthropicApiKey = getGeminiApiKey;

/**
 * Save Gemini API Key to SQLite database settings table and optionally to .env file
 */
export function saveGeminiApiKey(key) {
  if (!key || typeof key !== 'string') return false;
  const cleanKey = key.trim().replace(/^["']|["']$/g, '');
  if (!cleanKey) return false;

  // 1. In-memory process update
  process.env.GEMINI_API_KEY = cleanKey;

  // 2. Persist to SQLite settings table (Primary, works reliably across desktop and web)
  let savedToDb = false;
  try {
    saveSetting('geminiApiKey', cleanKey);
    savedToDb = true;
  } catch (err) {
    console.error('Failed to save API key to SQLite settings table:', err);
  }

  // 3. Best-effort write to .env files (safely, won't break if read-only or packaged)
  const candidateEnvPaths = [ENV_PATH, path.join(getDataDir(), '.env')];
  for (const envFile of candidateEnvPaths) {
    try {
      let envContent = '';
      if (fs.existsSync(envFile)) {
        envContent = fs.readFileSync(envFile, 'utf-8');
      }

      if (envContent.includes('GEMINI_API_KEY=')) {
        // Use replacer function so special characters like $ are treated literally
        envContent = envContent.replace(/GEMINI_API_KEY=.*(\r?\n|$)/g, () => `GEMINI_API_KEY=${cleanKey}\n`);
      } else {
        envContent += (envContent.endsWith('\n') || !envContent ? '' : '\n') + `GEMINI_API_KEY=${cleanKey}\n`;
      }

      fs.writeFileSync(envFile, envContent, 'utf-8');
    } catch (_) {
      // Non-fatal if filesystem is read-only or packaged
    }
  }

  return savedToDb || Boolean(process.env.GEMINI_API_KEY);
}

// Backward-compatible alias
export const saveAnthropicApiKey = saveGeminiApiKey;

/**
 * Remove Gemini API Key from database and environment
 */
export function removeGeminiApiKey() {
  delete process.env.GEMINI_API_KEY;

  try {
    deleteSetting('geminiApiKey');
  } catch (err) {
    console.error('Failed to remove API key from SQLite settings table:', err);
  }

  const candidateEnvPaths = [ENV_PATH, path.join(getDataDir(), '.env')];
  for (const envFile of candidateEnvPaths) {
    try {
      if (fs.existsSync(envFile)) {
        let envContent = fs.readFileSync(envFile, 'utf-8');
        envContent = envContent.replace(/GEMINI_API_KEY=.*(\r?\n|$)/g, '');
        fs.writeFileSync(envFile, envContent, 'utf-8');
      }
    } catch (_) {}
  }

  return true;
}

/**
 * Validate a Gemini API key with live Google Gemini API ping
 */
export async function validateGeminiApiKey(keyToTest) {
  const key = keyToTest || getGeminiApiKey();
  if (!key) {
    return { valid: false, error: 'No API key provided or configured' };
  }

  const modelsToTry = [
    'gemini-2.0-flash',
    'gemini-1.5-flash',
    'gemini-flash-latest',
    'gemini-flash-lite-latest',
    'gemini-3.5-flash-lite'
  ];

  let lastErrorMessage = '';
  for (const model of modelsToTry) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Ping' }] }]
        })
      });

      if (res.ok) {
        return {
          valid: true,
          model,
          message: `Key verified successfully with Google Gemini (${model})`
        };
      }

      const errText = await res.text();
      let errorMsg = errText;
      try {
        const parsed = JSON.parse(errText);
        errorMsg = parsed.error?.message || errText;
      } catch (_) {
        errorMsg = errText;
      }
      lastErrorMessage = errorMsg;
    } catch (netErr) {
      lastErrorMessage = netErr.message;
    }
  }

  return {
    valid: false,
    error: lastErrorMessage || 'Failed to authenticate with Google Gemini API'
  };
}

/**
 * Helper to normalize month & year inputs
 */
function normalizeMonthYear(monthInput, yearInput) {
  const now = new Date();
  let year = parseInt(yearInput, 10) || now.getFullYear();
  let month;

  if (typeof monthInput === 'string') {
    const mLower = monthInput.toLowerCase().trim();
    const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const shortMonths = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const fullIdx = months.indexOf(mLower);
    const shortIdx = shortMonths.indexOf(mLower);
    if (fullIdx >= 0) month = fullIdx + 1;
    else if (shortIdx >= 0) month = shortIdx + 1;
    else month = parseInt(monthInput, 10);
  } else if (typeof monthInput === 'number') {
    month = monthInput;
  }

  if (!month || month < 1 || month > 12) {
    month = now.getMonth() + 1;
  }

  return {
    month: String(month).padStart(2, '0'),
    year: String(year)
  };
}

// ==========================================
// STEP 2: READ-ONLY QUERY FUNCTIONS
// ==========================================

/**
 * 1. get_top_debtors: Customers/companies with highest outstanding dues
 */
export function get_top_debtors({ limit = 5 } = {}) {
  const lim = Math.max(1, Math.min(parseInt(limit, 10) || 5, 50));
  const rows = readOnlyDb.prepare(`
    SELECT id, name, contact_person as contactPerson, phone, city, credit_limit as creditLimit, outstanding_balance as outstandingBalance, credit_days as creditDays, rating
    FROM dealers
    WHERE outstanding_balance > 0
    ORDER BY outstanding_balance DESC
    LIMIT ?;
  `).all(lim);

  return {
    count: rows.length,
    debtors: rows.map(r => ({
      id: r.id,
      name: r.name,
      outstanding_balance: r.outstandingBalance,
      credit_limit: r.creditLimit,
      credit_days: r.creditDays,
      phone: r.phone,
      city: r.city
    }))
  };
}

/**
 * 2. get_total_dues: Total outstanding amount owed across all customers
 */
export function get_total_dues() {
  const row = readOnlyDb.prepare(`
    SELECT 
      COALESCE(SUM(outstanding_balance), 0) as total_dues,
      COUNT(CASE WHEN outstanding_balance > 0 THEN 1 END) as debtor_count,
      COUNT(*) as total_dealers
    FROM dealers;
  `).get();

  return {
    total_dues: row.total_dues,
    debtor_count: row.debtor_count,
    total_dealers: row.total_dealers
  };
}

/**
 * 3. get_sales_by_company: Sales volume/revenue per company for a given month & year
 */
export function get_sales_by_company(params = {}) {
  const { month, year } = normalizeMonthYear(params.month, params.year);
  const rows = readOnlyDb.prepare(`
    SELECT 
      dealer_id as dealerId,
      dealer_name as dealerName,
      COUNT(id) as total_orders,
      SUM(quantity_bags) as total_bags,
      ROUND(SUM(quantity_mt), 2) as total_mt,
      ROUND(SUM(total_amount), 2) as total_revenue
    FROM orders
    WHERE strftime('%Y', order_date) = ? AND strftime('%m', order_date) = ?
    GROUP BY dealer_id, dealer_name
    ORDER BY total_revenue DESC;
  `).all(year, month);

  return {
    month,
    year,
    companies: rows
  };
}

/**
 * 4. get_best_selling_company: Top company by sales for a given month & year
 */
export function get_best_selling_company(params = {}) {
  const { month, year } = normalizeMonthYear(params.month, params.year);
  const topRow = readOnlyDb.prepare(`
    SELECT 
      dealer_id as dealerId,
      dealer_name as dealerName,
      COUNT(id) as total_orders,
      SUM(quantity_bags) as total_bags,
      ROUND(SUM(quantity_mt), 2) as total_mt,
      ROUND(SUM(total_amount), 2) as total_revenue
    FROM orders
    WHERE strftime('%Y', order_date) = ? AND strftime('%m', order_date) = ?
    GROUP BY dealer_id, dealer_name
    ORDER BY total_revenue DESC
    LIMIT 1;
  `).get(year, month);

  if (!topRow) {
    return {
      month,
      year,
      found: false,
      message: `No cement sales recorded in ${year}-${month}.`
    };
  }

  return {
    month,
    year,
    found: true,
    top_company: topRow
  };
}

/**
 * 5. get_company_dues: Specific customer dues lookup with ambiguous/unmatched protection
 */
export function get_company_dues({ company_name } = {}) {
  if (!company_name || typeof company_name !== 'string') {
    return { found: false, message: 'Please provide a company name to look up.' };
  }
  const cleanName = company_name.trim();

  // Exact match first
  let rows = readOnlyDb.prepare(`
    SELECT id, name, contact_person as contactPerson, phone, city, credit_limit as creditLimit, outstanding_balance as outstandingBalance, credit_days as creditDays, rating
    FROM dealers
    WHERE LOWER(name) = LOWER(?);
  `).all(cleanName);

  // Partial match fallback
  if (rows.length === 0) {
    rows = readOnlyDb.prepare(`
      SELECT id, name, contact_person as contactPerson, phone, city, credit_limit as creditLimit, outstanding_balance as outstandingBalance, credit_days as creditDays, rating
      FROM dealers
      WHERE LOWER(name) LIKE '%' || LOWER(?) || '%';
    `).all(cleanName);
  }

  // If still no match, return all available dealers so Gemini can ask for clarification
  if (rows.length === 0) {
    const allCompanies = readOnlyDb.prepare('SELECT name FROM dealers ORDER BY name ASC;').all().map(r => r.name);
    return {
      found: false,
      message: `No dealer found matching "${cleanName}".`,
      available_companies: allCompanies
    };
  }

  // If multiple partial matches, prompt for clarification
  if (rows.length > 1) {
    return {
      found: false,
      multiple_matches: true,
      message: `Multiple companies matched "${cleanName}". Please clarify which one:`,
      matches: rows.map(r => ({ id: r.id, name: r.name, balance: r.outstandingBalance }))
    };
  }

  const dealer = rows[0];
  return {
    found: true,
    id: dealer.id,
    name: dealer.name,
    outstanding_balance: dealer.outstandingBalance,
    credit_limit: dealer.creditLimit,
    credit_days: dealer.creditDays,
    rating: dealer.rating,
    phone: dealer.phone,
    city: dealer.city
  };
}

/**
 * 6. get_brand_sales_summary: Brand-wise sales breakdown (ACC, Ramco, Priya, Zuari)
 */
export function get_brand_sales_summary(params = {}) {
  const { month, year } = normalizeMonthYear(params.month, params.year);
  const rows = readOnlyDb.prepare(`
    SELECT 
      brand,
      COUNT(id) as total_orders,
      SUM(quantity_bags) as total_bags,
      ROUND(SUM(quantity_mt), 2) as total_mt,
      ROUND(SUM(total_amount), 2) as total_revenue
    FROM orders
    WHERE strftime('%Y', order_date) = ? AND strftime('%m', order_date) = ?
    GROUP BY brand
    ORDER BY total_revenue DESC;
  `).all(year, month);

  return {
    month,
    year,
    brands: rows
  };
}

/**
 * 7. get_current_inventory: Real-time cement bag stock across godowns and brands
 */
export function get_current_inventory() {
  const stockRows = readOnlyDb.prepare(`
    SELECT brand_grade as brandGrade, SUM(bags) as totalBags, ROUND(SUM(bags) / 20.0, 2) as totalMT
    FROM godown_stocks
    GROUP BY brand_grade
    ORDER BY totalBags DESC;
  `).all();

  const godowns = readOnlyDb.prepare(`
    SELECT id, name, location, current_stock_mt as currentStockMT, max_capacity_mt as maxCapacityMT
    FROM godowns;
  `).all();

  return {
    stock_by_brand: stockRows,
    godowns: godowns
  };
}

/**
 * 8. get_fleet_status: Current status, driver, location, and assignments of trucks
 */
export function get_fleet_status({ truck_id, status } = {}) {
  let query = `
    SELECT id, truck_no as truckNo, transporter, driver_name as driverName, driver_phone as driverPhone, capacity_mt as capacityMT, status, origin, destination, current_order_id as currentOrderId, progress
    FROM fleet
  `;
  const params = [];

  if (truck_id) {
    query += ' WHERE (LOWER(id) LIKE LOWER(?) OR LOWER(truck_no) LIKE LOWER(?))';
    const pattern = `%${truck_id.trim()}%`;
    params.push(pattern, pattern);
  } else if (status) {
    query += ' WHERE LOWER(status) = LOWER(?)';
    params.push(status.trim());
  }

  query += ' ORDER BY id ASC;';
  const trucks = readOnlyDb.prepare(query).all(...params);

  return {
    count: trucks.length,
    trucks
  };
}

/**
 * 9. get_spot_prices: Current live cement prices per 50kg bag
 */
export function get_spot_prices({ brand } = {}) {
  let query = 'SELECT id, brand, grade, price, prev_price as prevPrice, change FROM spot_prices';
  const params = [];

  if (brand) {
    query += ' WHERE LOWER(brand) LIKE LOWER(?)';
    params.push(`%${brand.trim()}%`);
  }

  query += ' ORDER BY brand ASC, grade ASC;';
  const prices = readOnlyDb.prepare(query).all(...params);

  return {
    count: prices.length,
    prices
  };
}

/**
 * 10. get_recent_orders: Recent or pending orders with dealer and delivery details
 */
export function get_recent_orders({ status, limit = 5 } = {}) {
  const lim = Math.max(1, Math.min(parseInt(limit, 10) || 5, 50));
  let query = `
    SELECT id, dealer_name as dealerName, brand, grade, quantity_bags as quantityBags, quantity_mt as quantityMT, total_amount as totalAmount, status, order_date as orderDate, truck_no as truckNo
    FROM orders
  `;
  const params = [];

  if (status) {
    query += ' WHERE LOWER(status) = LOWER(?)';
    params.push(status.trim());
  }

  query += ' ORDER BY order_date DESC, id DESC LIMIT ?;';
  params.push(lim);

  const orders = readOnlyDb.prepare(query).all(...params);

  return {
    count: orders.length,
    orders
  };
}

/**
 * 11. get_low_stock_alerts: Godowns and brands with stock below minimum threshold
 */
export function get_low_stock_alerts({ threshold_bags = 500 } = {}) {
  const threshold = Math.max(10, parseInt(threshold_bags, 10) || 500);
  const lowStocks = readOnlyDb.prepare(`
    SELECT gs.godown_id as godownId, g.name as godownName, gs.brand_grade as brandGrade, gs.bags, ROUND(gs.bags / 20.0, 2) as metricTonnes
    FROM godown_stocks gs
    JOIN godowns g ON gs.godown_id = g.id
    WHERE gs.bags < ?
    ORDER BY gs.bags ASC;
  `).all(threshold);

  return {
    threshold_bags: threshold,
    count: lowStocks.length,
    items: lowStocks
  };
}

// Registry of Tool Implementations
const TOOL_DISPATCHER = {
  get_top_debtors,
  get_total_dues,
  get_sales_by_company,
  get_best_selling_company,
  get_company_dues,
  get_brand_sales_summary,
  get_current_inventory,
  get_fleet_status,
  get_spot_prices,
  get_recent_orders,
  get_low_stock_alerts
};

// ==========================================
// STEP 3: GOOGLE GEMINI TOOL DECLARATIONS
// ==========================================
export const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'get_top_debtors',
        description: 'Retrieve the top customers/companies with the highest outstanding dues/balances currently owed to Nandi Traders.',
        parameters: {
          type: 'OBJECT',
          properties: {
            limit: {
              type: 'INTEGER',
              description: 'Number of top debtors to return (default is 5).'
            }
          }
        }
      },
      {
        name: 'get_total_dues',
        description: 'Get the total outstanding balance owed by all customers combined, along with the total count of indebted customers.',
        parameters: {
          type: 'OBJECT',
          properties: {}
        }
      },
      {
        name: 'get_sales_by_company',
        description: 'Get sales volume (bags, metric tonnes) and total revenue broken down per company for a specified month and year.',
        parameters: {
          type: 'OBJECT',
          properties: {
            month: {
              type: 'STRING',
              description: 'Month as number (1-12), two digits (01-12), or month name (e.g. September). Defaults to current month.'
            },
            year: {
              type: 'STRING',
              description: 'Year as 4-digit string (e.g. 2026). Defaults to current year.'
            }
          }
        }
      },
      {
        name: 'get_best_selling_company',
        description: 'Identify the single company/dealer that bought the most cement (highest total revenue/volume) in a specified month and year.',
        parameters: {
          type: 'OBJECT',
          properties: {
            month: {
              type: 'STRING',
              description: 'Month as number (1-12), two digits (01-12), or month name (e.g. September).'
            },
            year: {
              type: 'STRING',
              description: 'Year as 4-digit string (e.g. 2026).'
            }
          }
        }
      },
      {
        name: 'get_company_dues',
        description: 'Look up the specific outstanding dues, credit limit, and terms for a single customer or company by name.',
        parameters: {
          type: 'OBJECT',
          properties: {
            company_name: {
              type: 'STRING',
              description: 'The name or partial name of the customer, contractor, or builder company.'
            }
          },
          required: ['company_name']
        }
      },
      {
        name: 'get_brand_sales_summary',
        description: 'Get sales breakdown by cement brand (ACC, Ramco, Priya, Zuari) for a given month and year.',
        parameters: {
          type: 'OBJECT',
          properties: {
            month: { type: 'STRING', description: 'Month (e.g. 09 or September)' },
            year: { type: 'STRING', description: 'Year (e.g. 2026)' }
          }
        }
      },
      {
        name: 'get_current_inventory',
        description: 'Get real-time cement bag stock counts across godowns and brands.',
        parameters: {
          type: 'OBJECT',
          properties: {}
        }
      },
      {
        name: 'get_fleet_status',
        description: 'Retrieve real-time status of delivery trucks, current locations, drivers, and assigned orders.',
        parameters: {
          type: 'OBJECT',
          properties: {
            truck_id: { type: 'STRING', description: 'Optional truck registration number (e.g., KA-04-E-1234)' },
            status: { type: 'STRING', description: 'Optional filter: in_transit, available, maintenance, loading' }
          }
        }
      },
      {
        name: 'get_spot_prices',
        description: 'Get live spot prices per 50kg bag and recent price changes for ACC, Ramco, Priya, and Zuari.',
        parameters: {
          type: 'OBJECT',
          properties: {
            brand: { type: 'STRING', description: 'Optional cement brand to filter (e.g. ACC, Ramco)' }
          }
        }
      },
      {
        name: 'get_recent_orders',
        description: 'List recent or pending orders with quantities, amounts, delivery status, and assigned trucks.',
        parameters: {
          type: 'OBJECT',
          properties: {
            status: { type: 'STRING', description: 'Filter by status: pending, confirmed, dispatched, delivered' },
            limit: { type: 'INTEGER', description: 'Number of orders to retrieve (default: 5)' }
          }
        }
      },
      {
        name: 'get_low_stock_alerts',
        description: 'Check for cement brands or godowns running low on bags below threshold.',
        parameters: {
          type: 'OBJECT',
          properties: {
            threshold_bags: { type: 'INTEGER', description: 'Threshold bag limit (default 500)' }
          }
        }
      }
    ]
  }
];

/**
 * Format number to Indian Currency (₹)
 */
function formatINR(amount) {
  if (amount === undefined || amount === null) return '₹0';
  return '₹' + Math.round(amount).toLocaleString('en-IN');
}

/**
 * ==========================================
 * STEP 4: OFFLINE / LOCAL PATTERN MATCHER
 * Answers standard executive queries via prepared SQLite statements
 * without requiring any external API key or network connection.
 * ==========================================
 */
export function executeLocalQuery(question) {
  if (!question || typeof question !== 'string') {
    return { matched: false, answer: 'Please provide a valid query.' };
  }

  const q = question.trim().toLowerCase();

  // 1. Total Outstanding Dues
  if (
    /(total\s+(dues?|outstanding|balance|receivables?)|how\s+much\s+(is\s+)?(owed|due|pending)|all\s+dues|dues\s+today|overall\s+dues|total\s+credit)/i.test(q) &&
    !/(for|of|by)\s+[a-z]+/i.test(q)
  ) {
    const data = get_total_dues();
    const answer = `Total outstanding dues across ${data.debtor_count} indebted dealers is ${formatINR(data.total_dues)} (out of ${data.total_dealers} registered dealers).`;
    return {
      matched: true,
      answer,
      toolsCalled: [{ tool: 'get_total_dues', input: {} }]
    };
  }

  // 2. Who owes the most / Top Debtors
  if (
    /(who\s+owes\s+(the\s+)?most|top\s+debtors?|highest\s+(dues?|outstanding|debtors?|balance)|biggest\s+debtor|top\s+pending\s+payments?|who\s+owes\s+money|top\s+defaulters?)/i.test(q)
  ) {
    const data = get_top_debtors({ limit: 5 });
    if (!data.debtors || data.debtors.length === 0) {
      return {
        matched: true,
        answer: 'There are currently no dealers with outstanding dues.',
        toolsCalled: [{ tool: 'get_top_debtors', input: { limit: 5 } }]
      };
    }
    const top = data.debtors[0];
    const others = data.debtors.slice(1, 4).map(d => `${d.name} (${formatINR(d.outstanding_balance)})`).join(', ');
    const answer = `Top debtor is ${top.name} with ${formatINR(top.outstanding_balance)} outstanding (Credit limit: ${formatINR(top.credit_limit)}). Other top debtors: ${others}.`;
    return {
      matched: true,
      answer,
      toolsCalled: [{ tool: 'get_top_debtors', input: { limit: 5 } }]
    };
  }

  // 3. Specific Dealer / Company Dues
  const dealerDuesMatch =
    q.match(/(?:how\s+much\s+does\s+|what\s+is\s+the\s+balance\s+of\s+|dues?\s+(?:for|of)\s+|balance\s+(?:for|of)\s+|credit\s+(?:for|of)\s+)(.+?)(?:\s+owe|\?|$)/i) ||
    q.match(/^(.+?)\s+(?:dues?|balance|outstanding|credit\s+limit)(?:\?|$)/i);

  if (dealerDuesMatch && !/(fleet|truck|stock|inventory|price|orders?)/i.test(dealerDuesMatch[1])) {
    const companyName = dealerDuesMatch[1].replace(/^(the|company|dealer)\s+/i, '').trim();
    if (companyName.length > 2) {
      const data = get_company_dues({ company_name: companyName });
      if (data.found) {
        const answer = `${data.name} currently owes ${formatINR(data.outstanding_balance)} (Credit limit: ${formatINR(data.credit_limit)}, ${data.credit_days} days terms, Rating: ${data.rating}).`;
        return {
          matched: true,
          answer,
          toolsCalled: [{ tool: 'get_company_dues', input: { company_name: companyName } }]
        };
      } else if (data.multiple_matches) {
        const matchesList = data.matches.map(m => `${m.name} (${formatINR(m.balance)})`).join(', ');
        return {
          matched: true,
          answer: `Multiple dealers matched "${companyName}": ${matchesList}. Please specify which one.`,
          toolsCalled: [{ tool: 'get_company_dues', input: { company_name: companyName } }]
        };
      } else if (data.available_companies) {
        return {
          matched: true,
          answer: `No dealer found matching "${companyName}". Available registered dealers: ${data.available_companies.slice(0, 6).join(', ')}.`,
          toolsCalled: [{ tool: 'get_company_dues', input: { company_name: companyName } }]
        };
      }
    }
  }

  // 4. Fleet & Truck Status
  if (
    /(truck\s+status|fleet\s+status|where\s+is\s+(truck|flt|trk)|where\s+is\s+[a-z0-9-]+|driver\s+status|trucks?\s+in\s+transit|available\s+trucks?|delivery\s+trucks?|vehicle\s+status|where\s+are\s+the\s+trucks)/i.test(q)
  ) {
    // Check if specific truck mentioned (e.g. KA-04-E-8812, FLT-01, TRK-01)
    const truckMatch = q.match(/(ka[-\s]?\d{2}[-\s]?[a-z]{1,2}[-\s]?\d{4}|flt[-\s]?\d+|trk[-\s]?\d+)/i);
    const truckId = truckMatch ? truckMatch[1].toUpperCase().replace(/\s+/g, '-') : null;

    const data = get_fleet_status({ truck_id: truckId });
    if (truckId && data.trucks.length > 0) {
      const t = data.trucks[0];
      const answer = `Truck ${t.truckNo || t.id} (${t.capacityMT} MT): Status is "${t.status.toUpperCase()}" from ${t.origin} to ${t.destination} (${t.progress}% complete). Driver: ${t.driverName} (${t.driverPhone}).${t.currentOrderId ? ` Assigned Order: ${t.currentOrderId}.` : ''}`;
      return {
        matched: true,
        answer,
        toolsCalled: [{ tool: 'get_fleet_status', input: { truck_id: truckId } }]
      };
    } else if (truckId && data.trucks.length === 0) {
      return {
        matched: true,
        answer: `Truck "${truckId}" was not found in the fleet database.`,
        toolsCalled: [{ tool: 'get_fleet_status', input: { truck_id: truckId } }]
      };
    }

    const inTransit = data.trucks.filter(t => t.status.toLowerCase() === 'in_transit' || t.status.toLowerCase() === 'transit');
    const available = data.trucks.filter(t => t.status.toLowerCase() === 'available');
    const maintenance = data.trucks.filter(t => t.status.toLowerCase() === 'maintenance');

    const inTransitDetails = inTransit.map(t => `${t.truckNo || t.id} (${t.driverName}: ${t.origin} → ${t.destination}, ${t.progress}%)`).join('; ');
    const answer = `Fleet Status (${data.trucks.length} trucks): ${inTransit.length} In Transit, ${available.length} Available, ${maintenance.length} Maintenance.${inTransit.length > 0 ? ` Active routes: ${inTransitDetails}.` : ''}`;
    return {
      matched: true,
      answer,
      toolsCalled: [{ tool: 'get_fleet_status', input: {} }]
    };
  }

  // 5. Cement Spot Prices
  if (
    /(spot\s+prices?|cement\s+prices?|rate\s+of\s+|prices?\s+of\s+|prices?\s+today|current\s+rates?|cement\s+rates?|cost\s+of\s+(acc|ramco|priya|zuari)|how\s+much\s+is\s+cement)/i.test(q)
  ) {
    let brandFilter = null;
    if (/acc/i.test(q)) brandFilter = 'ACC';
    else if (/ramco/i.test(q)) brandFilter = 'Ramco';
    else if (/zuari/i.test(q)) brandFilter = 'Zuari';
    else if (/priya/i.test(q)) brandFilter = 'Priya';

    const data = get_spot_prices({ brand: brandFilter });
    if (data.prices.length === 0) {
      return {
        matched: true,
        answer: 'No spot price data found.',
        toolsCalled: [{ tool: 'get_spot_prices', input: { brand: brandFilter } }]
      };
    }

    const priceList = data.prices.map(p => `${p.brand} ${p.grade}: ${formatINR(p.price)}/bag (${p.change})`).join(' | ');
    const answer = `Current Cement Spot Prices: ${priceList}.`;
    return {
      matched: true,
      answer,
      toolsCalled: [{ tool: 'get_spot_prices', input: { brand: brandFilter } }]
    };
  }

  // 6. Current Stock & Inventory
  if (
    /(current\s+stock|cement\s+stock|inventory|stock\s+of\s+|how\s+many\s+bags|godown\s+stock|stock\s+in\s+godowns?|total\s+inventory)/i.test(q)
  ) {
    const data = get_current_inventory();
    const stockSummary = data.stock_by_brand.map(s => `${s.brandGrade}: ${s.totalBags.toLocaleString()} bags (${s.totalMT} MT)`).join(', ');
    const godownSummary = data.godowns.map(g => `${g.name}: ${g.currentStockMT}/${g.maxCapacityMT} MT`).join(', ');
    const totalMT = data.godowns.reduce((sum, g) => sum + g.currentStockMT, 0);

    const answer = `Current Inventory: Total ${totalMT.toFixed(1)} MT across ${data.godowns.length} godowns. Brand Stock: ${stockSummary}. Godown Capacities: ${godownSummary}.`;
    return {
      matched: true,
      answer,
      toolsCalled: [{ tool: 'get_current_inventory', input: {} }]
    };
  }

  // 7. Low Stock Alerts
  if (
    /(low\s+stock|reorder|out\s+of\s+stock|stock\s+alert|running\s+low|critically\s+low)/i.test(q)
  ) {
    const data = get_low_stock_alerts({ threshold_bags: 500 });
    if (data.items.length === 0) {
      return {
        matched: true,
        answer: 'All cement brands and godowns currently have healthy stock above 500 bags.',
        toolsCalled: [{ tool: 'get_low_stock_alerts', input: { threshold_bags: 500 } }]
      };
    }
    const alerts = data.items.map(i => `${i.godownName} (${i.brandGrade}: ${i.bags} bags)`).join(', ');
    const answer = `Low Stock Alert (${data.count} items below 500 bags): ${alerts}. Consider placing replenishment orders.`;
    return {
      matched: true,
      answer,
      toolsCalled: [{ tool: 'get_low_stock_alerts', input: { threshold_bags: 500 } }]
    };
  }

  // 8. Best Selling Company / Top Customer
  if (
    /(best\s+selling\s+company|top\s+customer|top\s+dealer|who\s+bought\s+(the\s+)?most|highest\s+sales\s+dealer|top\s+buyer)/i.test(q)
  ) {
    const data = get_best_selling_company();
    if (!data.found) {
      return {
        matched: true,
        answer: data.message || 'No sales recorded for the current period.',
        toolsCalled: [{ tool: 'get_best_selling_company', input: {} }]
      };
    }
    const tc = data.top_company;
    const answer = `Top buying company this month is ${tc.dealerName} with ${formatINR(tc.total_revenue)} across ${tc.total_orders} orders (${tc.total_bags.toLocaleString()} bags / ${tc.total_mt} MT).`;
    return {
      matched: true,
      answer,
      toolsCalled: [{ tool: 'get_best_selling_company', input: {} }]
    };
  }

  // 9. Brand Sales Breakdown
  if (
    /(brand\s+sales|sales\s+by\s+brand|acc\s+sales|ramco\s+sales|which\s+brand\s+sold\s+the\s+most|cement\s+sales\s+breakdown)/i.test(q)
  ) {
    const data = get_brand_sales_summary();
    if (!data.brands || data.brands.length === 0) {
      return {
        matched: true,
        answer: 'No brand sales recorded for the current month.',
        toolsCalled: [{ tool: 'get_brand_sales_summary', input: {} }]
      };
    }
    const brandList = data.brands.map(b => `${b.brand}: ${formatINR(b.total_revenue)} (${b.total_bags.toLocaleString()} bags)`).join(', ');
    const answer = `Brand sales for this month: ${brandList}.`;
    return {
      matched: true,
      answer,
      toolsCalled: [{ tool: 'get_brand_sales_summary', input: {} }]
    };
  }

  // 10. Pending or Recent Orders
  if (
    /(pending\s+orders?|recent\s+orders?|latest\s+orders?|open\s+orders?|orders?\s+today|track\s+orders?)/i.test(q)
  ) {
    const isPending = /pending/i.test(q);
    const data = get_recent_orders({ status: isPending ? 'pending' : null, limit: 5 });
    if (data.orders.length === 0) {
      return {
        matched: true,
        answer: isPending ? 'There are currently no pending orders.' : 'No recent orders found.',
        toolsCalled: [{ tool: 'get_recent_orders', input: { status: isPending ? 'pending' : null } }]
      };
    }
    const orderList = data.orders.map(o => `${o.id} for ${o.dealerName} (${o.quantityBags} bags ${o.brand}, ${formatINR(o.totalAmount)}, [${(o.status || 'PENDING').toUpperCase()}])`).join('; ');
    const answer = `${isPending ? 'Pending' : 'Recent'} Orders (${data.orders.length}): ${orderList}.`;
    return {
      matched: true,
      answer,
      toolsCalled: [{ tool: 'get_recent_orders', input: { status: isPending ? 'pending' : null } }]
    };
  }

  // 11. Assistant Help & Capabilities
  if (
    /(help|what\s+can\s+you\s+do|capabilities|what\s+queries|examples?|commands?)/i.test(q)
  ) {
    const answer = `⚡ **Offline Local Engine Active**\nI can instantly answer standard executive queries directly from your database:\n• **Dues & Debtors**: "Who owes the most?", "Total dues", "Dues for Metro Builders"\n• **Logistics**: "Fleet status", "Where is truck KA-04-E-1234?"\n• **Stock & Pricing**: "Current stock", "Spot prices for ACC", "Low stock alerts"\n• **Sales**: "Best selling company", "Brand sales breakdown", "Pending orders"\n\n*(Optional) Configure a Google Gemini API Key in the settings banner for open-ended conversational questions.*`;
    return {
      matched: true,
      answer,
      toolsCalled: []
    };
  }

  // No match
  return {
    matched: false,
    answer: `I could not match your query to a standard local query pattern.\n\n⚡ **Local Engine is currently active.** You can ask:\n• "Who owes the most right now?"\n• "What are our total outstanding dues today?"\n• "Show dues for [Dealer Name]"\n• "What is our fleet and truck status?"\n• "Current cement stock across godowns"\n• "What are today's spot prices?"\n• "Show pending orders"\n\n*(Tip: Add a Google Gemini API key in the top banner for open-ended conversational queries!)*`
  };
}

/**
 * Execute a tool call safely
 */
export function executeToolCall(toolName, toolInput) {
  const fn = TOOL_DISPATCHER[toolName];
  if (!fn) {
    return { error: `Tool ${toolName} not found` };
  }
  try {
    return fn(toolInput || {});
  } catch (err) {
    console.error(`Error executing tool ${toolName}:`, err);
    return { error: err.message };
  }
}

/**
 * Ask Business Assistant:
 * Uses Google Gemini Function Calling when API key is present;
 * Automatically falls back to SQLite Local Pattern Matcher when API key is absent or Gemini encounters errors.
 */
export async function askBusinessAssistant(question, conversationHistory = []) {
  const apiKey = getGeminiApiKey();

  // ----------------------------------------------------
  // MODE 1: OFFLINE / LOCAL ENGINE (No API Key Configured)
  // ----------------------------------------------------
  if (!apiKey) {
    const localResult = executeLocalQuery(question);
    logAiQuery(question, localResult.answer, localResult.toolsCalled || []);
    return {
      success: true,
      answer: localResult.answer,
      toolsCalled: localResult.toolsCalled || [],
      engine: 'local',
      unmatched: !localResult.matched,
      model: 'Local SQLite Engine'
    };
  }

  // ----------------------------------------------------
  // MODE 2: GOOGLE GEMINI ENGINE (API Key Configured)
  // ----------------------------------------------------
  const todayStr = new Date().toISOString().split('T')[0];
  const systemPrompt = `You are an intelligent AI assistant powered by Google Gemini, embedded within the Nandi Traders Business Management Platform.
Current Date: ${todayStr}.
You have direct read-only access to the company SQLite database via tools, plus the full general knowledge, reasoning, and conversational intelligence of Google Gemini.

CAPABILITIES & GUIDELINES:
1. Business & Store Operations: For queries about debtors, dues, cement stock, spot prices, fleet tracking, or order history, use the available database tools to fetch live real data. Always cite exact real figures (formatted in ₹ with Indian numbering e.g. ₹52,40,000, MT, or bags).
2. General Knowledge & Non-Business Questions: When asked general questions outside the business (e.g. education and career guidance like "Why study CS B.Tech?", technology, science, coding, writing, or everyday general questions), answer helpfully, comprehensively, and conversationally using your full Google Gemini intelligence. Never refuse or restrict answers to cement only.
3. Tone: Articulate, insightful, friendly, and practical.`;

  // Format conversation history for Gemini
  const contents = [];
  for (const msg of conversationHistory) {
    if (msg.role === 'user') {
      contents.push({ role: 'user', parts: [{ text: msg.content }] });
    } else if (msg.role === 'assistant' || msg.role === 'model') {
      contents.push({ role: 'model', parts: [{ text: msg.content }] });
    }
  }
  contents.push({ role: 'user', parts: [{ text: question }] });

  const toolsCalled = [];
  const candidateModels = [
    'gemini-2.0-flash',         // ✅ Active high-availability quota & tool calling
    'gemini-1.5-flash',         // ✅ Standard stable production model
    'gemini-flash-latest',      // Auto-updating latest flash alias
    'gemini-flash-lite-latest', // High-speed quota model
    'gemini-3.5-flash-lite',    // Quota fallback
    'gemini-3-flash-preview',   // Fast preview
    'gemini-3.8-flash'          // High-tier model
  ];
  let lastErrorMessage = '';

  for (const model of candidateModels) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

      // Step 1: Initial call to Gemini with tools
      let res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: contents,
          tools: GEMINI_TOOLS
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        let errorMsg = errText;
        try {
          const parsed = JSON.parse(errText);
          errorMsg = parsed.error?.message || errText;
        } catch (_) {}

        lastErrorMessage = errorMsg;

        if (res.status === 400 && (errText.includes('API_KEY_INVALID') || errText.includes('INVALID_ARGUMENT') || errText.includes('key not valid'))) {
          // Key is fundamentally invalid, stop trying other models with the same broken key
          break;
        }

        if (res.status === 401 || res.status === 403) {
          // Authentication or authorization failure, do not retry
          break;
        }

        if (res.status === 404 || res.status === 429 || res.status === 503 || errText.includes('models/') || errText.includes('RESOURCE_EXHAUSTED')) {
          // Model deprecated, quota exhausted on this model, or temporarily unavailable -> immediately try next candidate
          continue;
        }
        throw new Error(errorMsg);
      }

      const responseData = await res.json();
      const candidate = responseData.candidates?.[0];
      const parts = candidate?.content?.parts || [];

      // Step 2: Check for function calls
      const functionCallParts = parts.filter(p => p.functionCall);

      if (functionCallParts.length > 0) {
        const functionResponseParts = [];

        for (const fcp of functionCallParts) {
          const fnName = fcp.functionCall.name;
          const fnArgs = fcp.functionCall.args || {};

          toolsCalled.push({
            tool: fnName,
            input: fnArgs
          });

          const result = executeToolCall(fnName, fnArgs);
          const respPart = {
            functionResponse: {
              name: fnName,
              response: { result }
            }
          };
          if (fcp.functionCall.id) {
            respPart.functionResponse.id = fcp.functionCall.id;
          }
          functionResponseParts.push(respPart);
        }

        // Step 3: Send function responses back to Gemini for final answer
        const followUpContents = [
          ...contents,
          candidate.content,
          { role: 'user', parts: functionResponseParts }
        ];

        const followUpRes = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: followUpContents,
            tools: GEMINI_TOOLS
          })
        });

        if (!followUpRes.ok) {
          const errText = await followUpRes.text();
          throw new Error(`Gemini follow-up API error: ${errText}`);
        }

        const finalData = await followUpRes.json();
        const finalParts = finalData.candidates?.[0]?.content?.parts || [];
        const textPart = finalParts.find(p => p.text);
        let answer = textPart ? textPart.text.trim() : '';

        // If Gemini returned empty text or no response, fall back to local engine answer
        if (!answer || answer === 'No response generated.') {
          const localFallback = executeLocalQuery(question);
          if (localFallback.matched) {
            answer = localFallback.answer;
          } else {
            answer = 'Query executed successfully.';
          }
        }

        logAiQuery(question, answer, toolsCalled);

        return {
          success: true,
          answer,
          toolsCalled,
          engine: 'gemini',
          model: model
        };
      } else {
        // Direct text answer without tools
        const textPart = parts.find(p => p.text);
        let answer = textPart ? textPart.text.trim() : '';

        if (!answer || answer === 'No response generated.') {
          const localFallback = executeLocalQuery(question);
          if (localFallback.matched) {
            answer = localFallback.answer;
          } else {
            answer = 'No response generated.';
          }
        }

        logAiQuery(question, answer, []);

        return {
          success: true,
          answer,
          toolsCalled: [],
          engine: 'gemini',
          model: model
        };
      }
    } catch (err) {
      lastErrorMessage = err.message;
      // If this is not the last candidate, loop continues
    }
  }

  // If Gemini failed across all candidate models (e.g. network down, rate limit),
  // seamlessly fall back to the Local Pattern Matcher!
  console.warn('Gemini API call failed, falling back to Local Engine:', lastErrorMessage);
  const fallbackResult = executeLocalQuery(question);
  if (fallbackResult.matched) {
    logAiQuery(question, fallbackResult.answer, fallbackResult.toolsCalled || []);
    return {
      success: true,
      answer: fallbackResult.answer,
      toolsCalled: fallbackResult.toolsCalled || [],
      engine: 'local_fallback',
      note: 'Answered via Local Offline Engine (Gemini service unavailable)',
      model: 'Local SQLite Engine'
    };
  }

  return {
    success: false,
    error: 'GEMINI_API_ERROR',
    message: lastErrorMessage || 'Unable to reach Gemini API models, and query could not be matched by the local engine.'
  };
}

