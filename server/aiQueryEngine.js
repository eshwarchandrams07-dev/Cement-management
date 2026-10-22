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

// ==========================================
// STEP 1: MULTI-PROVIDER AI CONFIGURATION & REGISTRY
// Supports: Google Gemini, Anthropic Claude, xAI Grok, OpenAI (ChatGPT)
// ==========================================

export const PROVIDER_METADATA = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    icon: '🔷',
    defaultModel: 'gemini-2.0-flash',
    candidateModels: ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest'],
    keyPrefix: 'AIzaSy',
    portalUrl: 'https://aistudio.google.com/app/apikey',
    portalLabel: 'Google AI Studio'
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    icon: '🟣',
    defaultModel: 'claude-3-5-sonnet-20241022',
    candidateModels: ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022', 'claude-3-haiku-20240307'],
    keyPrefix: 'sk-ant-',
    portalUrl: 'https://console.anthropic.com/settings/keys',
    portalLabel: 'Anthropic Console'
  },
  xai: {
    id: 'xai',
    name: 'xAI Grok',
    shortName: 'Grok',
    icon: '⚫',
    defaultModel: 'grok-2-latest',
    candidateModels: ['grok-2-latest', 'grok-2', 'grok-beta'],
    keyPrefix: 'xai-',
    portalUrl: 'https://console.x.ai',
    portalLabel: 'xAI Console'
  },
  openai: {
    id: 'openai',
    name: 'OpenAI (ChatGPT)',
    shortName: 'OpenAI',
    icon: '🟢',
    defaultModel: 'gpt-4o-mini',
    candidateModels: ['gpt-4o-mini', 'gpt-4o'],
    keyPrefix: 'sk-',
    portalUrl: 'https://platform.openai.com/api-keys',
    portalLabel: 'OpenAI Platform'
  }
};

/**
 * Automatically detect AI provider from the API key format prefix
 */
export function detectProviderFromKey(key) {
  if (!key || typeof key !== 'string') return 'gemini';
  const k = key.trim();
  if (k.startsWith('sk-ant-')) return 'anthropic';
  if (k.startsWith('xai-')) return 'xai';
  if (k.startsWith('AIzaSy')) return 'gemini';
  if (k.startsWith('sk-')) return 'openai';
  return 'gemini';
}

/**
 * Retrieve current AI configuration (API key, provider, model)
 */
export function getAiConfig() {
  let apiKey = process.env.AI_API_KEY || process.env.ANTHROPIC_API_KEY || process.env.XAI_API_KEY || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY;
  let provider = null;
  let model = null;

  try {
    const pVal = getSetting('aiProvider');
    if (pVal && pVal !== 'auto') provider = pVal;
  } catch (_) {}

  try {
    const mVal = getSetting('aiModel');
    if (mVal) model = mVal;
  } catch (_) {}

  if (!apiKey) {
    try {
      apiKey = getSetting('aiApiKey') || getSetting('geminiApiKey');
    } catch (_) {}
  }

  // Fallback to reading from .env files
  if (!apiKey) {
    const candidateEnvPaths = [ENV_PATH, path.join(getDataDir(), '.env')];
    for (const envFile of candidateEnvPaths) {
      if (fs.existsSync(envFile)) {
        try {
          const content = fs.readFileSync(envFile, 'utf-8');
          for (const line of content.split('\n')) {
            const trimmed = line.trim();
            for (const prefix of ['AI_API_KEY=', 'ANTHROPIC_API_KEY=', 'XAI_API_KEY=', 'OPENAI_API_KEY=', 'GEMINI_API_KEY=']) {
              if (trimmed.startsWith(prefix)) {
                apiKey = trimmed.substring(prefix.length).trim().replace(/^["']|["']$/g, '');
                if (prefix === 'ANTHROPIC_API_KEY=') provider = provider || 'anthropic';
                if (prefix === 'XAI_API_KEY=') provider = provider || 'xai';
                if (prefix === 'OPENAI_API_KEY=') provider = provider || 'openai';
                if (prefix === 'GEMINI_API_KEY=') provider = provider || 'gemini';
                break;
              }
            }
            if (apiKey) break;
          }
        } catch (_) {}
      }
      if (apiKey) break;
    }
  }

  if (apiKey) {
    apiKey = apiKey.trim().replace(/^["']|["']$/g, '');
    if (!provider || provider === 'auto') {
      provider = detectProviderFromKey(apiKey);
    }
  } else {
    provider = provider || 'gemini';
  }

  const meta = PROVIDER_METADATA[provider] || PROVIDER_METADATA.gemini;

  return {
    apiKey: apiKey || null,
    provider: meta.id,
    model: model || meta.defaultModel,
    isConfigured: !!apiKey,
    meta
  };
}

/**
 * Backward-compatible helper for retrieving API key
 */
export function getGeminiApiKey() {
  const cfg = getAiConfig();
  return cfg.apiKey;
}

export const getAnthropicApiKey = getGeminiApiKey;

/**
 * Save AI API Key and Provider to SQLite settings and .env
 */
export function saveAiKey(key, provider = 'auto', model = null) {
  if (!key || typeof key !== 'string') return false;
  const cleanKey = key.trim().replace(/^["']|["']$/g, '');
  if (!cleanKey) return false;

  const resolvedProvider = (provider === 'auto' || !provider) ? detectProviderFromKey(cleanKey) : provider;

  process.env.AI_API_KEY = cleanKey;
  if (resolvedProvider === 'gemini') process.env.GEMINI_API_KEY = cleanKey;
  if (resolvedProvider === 'anthropic') process.env.ANTHROPIC_API_KEY = cleanKey;
  if (resolvedProvider === 'xai') process.env.XAI_API_KEY = cleanKey;
  if (resolvedProvider === 'openai') process.env.OPENAI_API_KEY = cleanKey;

  let savedToDb = false;
  try {
    saveSetting('aiApiKey', cleanKey);
    saveSetting('aiProvider', provider || 'auto');
    if (model) saveSetting('aiModel', model);
    saveSetting('geminiApiKey', cleanKey); // Mirror for backwards compatibility
    savedToDb = true;
  } catch (err) {
    console.error('Failed to save AI key to SQLite settings:', err);
  }

  // Update .env files
  const candidateEnvPaths = [ENV_PATH, path.join(getDataDir(), '.env')];
  for (const envFile of candidateEnvPaths) {
    try {
      let envContent = '';
      if (fs.existsSync(envFile)) {
        envContent = fs.readFileSync(envFile, 'utf-8');
      }
      if (envContent.includes('AI_API_KEY=')) {
        envContent = envContent.replace(/AI_API_KEY=.*(\r?\n|$)/g, () => `AI_API_KEY=${cleanKey}\n`);
      } else {
        envContent += (envContent.endsWith('\n') || !envContent ? '' : '\n') + `AI_API_KEY=${cleanKey}\n`;
      }
      if (resolvedProvider === 'gemini') {
        if (envContent.includes('GEMINI_API_KEY=')) {
          envContent = envContent.replace(/GEMINI_API_KEY=.*(\r?\n|$)/g, () => `GEMINI_API_KEY=${cleanKey}\n`);
        } else {
          envContent += `GEMINI_API_KEY=${cleanKey}\n`;
        }
      }
      fs.writeFileSync(envFile, envContent, 'utf-8');
    } catch (_) {}
  }

  return savedToDb || Boolean(process.env.AI_API_KEY);
}

export function saveGeminiApiKey(key) {
  return saveAiKey(key, 'gemini');
}

export const saveAnthropicApiKey = saveGeminiApiKey;

/**
 * Remove AI Key from database and environment
 */
export function removeAiKey() {
  delete process.env.AI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.XAI_API_KEY;
  delete process.env.OPENAI_API_KEY;

  try {
    deleteSetting('aiApiKey');
    deleteSetting('aiProvider');
    deleteSetting('aiModel');
    deleteSetting('geminiApiKey');
  } catch (_) {}

  const candidateEnvPaths = [ENV_PATH, path.join(getDataDir(), '.env')];
  for (const envFile of candidateEnvPaths) {
    try {
      if (fs.existsSync(envFile)) {
        let envContent = fs.readFileSync(envFile, 'utf-8');
        envContent = envContent.replace(/(AI_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY|XAI_API_KEY|OPENAI_API_KEY)=.*(\r?\n|$)/g, '');
        fs.writeFileSync(envFile, envContent, 'utf-8');
      }
    } catch (_) {}
  }

  return true;
}

export const removeGeminiApiKey = removeAiKey;

/**
 * Validate an API key for any supported provider (Gemini, Claude, Grok, OpenAI)
 */
export async function validateAiApiKey(keyToTest, providerToTest = 'auto') {
  const config = getAiConfig();
  const key = (keyToTest && typeof keyToTest === 'string') ? keyToTest.trim().replace(/^["']|["']$/g, '') : config.apiKey;
  if (!key) {
    return { valid: false, error: 'No API key provided or configured' };
  }

  let provider = providerToTest;
  if (!provider || provider === 'auto') {
    provider = detectProviderFromKey(key);
  }

  if (provider === 'anthropic') {
    return await validateAnthropicKey(key);
  } else if (provider === 'xai') {
    return await validateXaiKey(key);
  } else if (provider === 'openai') {
    return await validateOpenAiKey(key);
  } else {
    return await validateGeminiKey(key);
  }
}

export async function validateGeminiApiKey(key) {
  return validateAiApiKey(key, 'gemini');
}

async function validateGeminiKey(key) {
  const models = ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-flash-latest'];
  let lastErr = '';
  for (const model of models) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Ping' }] }] })
      });
      if (res.ok) {
        return { valid: true, provider: 'gemini', providerName: 'Google Gemini', model, message: `Key verified successfully with Google Gemini (${model})` };
      }
      const text = await res.text();
      try {
        const parsed = JSON.parse(text);
        lastErr = parsed.error?.message || text;
      } catch (_) { lastErr = text; }
    } catch (e) { lastErr = e.message; }
  }
  return { valid: false, provider: 'gemini', error: lastErr || 'Failed to authenticate with Google Gemini API' };
}

async function validateAnthropicKey(key) {
  const models = ['claude-3-5-haiku-20241022', 'claude-3-5-sonnet-20241022', 'claude-3-haiku-20240307'];
  let lastErr = '';
  for (const model of models) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          model,
          max_tokens: 5,
          messages: [{ role: 'user', content: 'Ping' }]
        })
      });
      if (res.ok) {
        return { valid: true, provider: 'anthropic', providerName: 'Anthropic Claude', model, message: `Key verified successfully with Anthropic Claude (${model})` };
      }
      const text = await res.text();
      try {
        const parsed = JSON.parse(text);
        lastErr = parsed.error?.message || text;
      } catch (_) { lastErr = text; }
    } catch (e) { lastErr = e.message; }
  }
  return { valid: false, provider: 'anthropic', error: lastErr || 'Failed to authenticate with Anthropic Claude API' };
}

async function validateXaiKey(key) {
  const models = ['grok-2-latest', 'grok-2', 'grok-beta'];
  let lastErr = '';
  for (const model of models) {
    try {
      const res = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          max_tokens: 5,
          messages: [{ role: 'user', content: 'Ping' }]
        })
      });
      if (res.ok) {
        return { valid: true, provider: 'xai', providerName: 'xAI Grok', model, message: `Key verified successfully with xAI Grok (${model})` };
      }
      const text = await res.text();
      try {
        const parsed = JSON.parse(text);
        lastErr = parsed.error?.message || text;
      } catch (_) { lastErr = text; }
    } catch (e) { lastErr = e.message; }
  }
  return { valid: false, provider: 'xai', error: lastErr || 'Failed to authenticate with xAI Grok API' };
}

async function validateOpenAiKey(key) {
  const models = ['gpt-4o-mini', 'gpt-4o'];
  let lastErr = '';
  for (const model of models) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          max_tokens: 5,
          messages: [{ role: 'user', content: 'Ping' }]
        })
      });
      if (res.ok) {
        return { valid: true, provider: 'openai', providerName: 'OpenAI', model, message: `Key verified successfully with OpenAI (${model})` };
      }
      const text = await res.text();
      try {
        const parsed = JSON.parse(text);
        lastErr = parsed.error?.message || text;
      } catch (_) { lastErr = text; }
    } catch (e) { lastErr = e.message; }
  }
  return { valid: false, provider: 'openai', error: lastErr || 'Failed to authenticate with OpenAI API' };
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
            status: { type: 'STRING', description: 'Optional filter: dispatched, available, maintenance, loading' }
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
            status: { type: 'STRING', description: 'Filter by status: pending, confirmed, dispatched' },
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

// Universal Tool Schemas for Anthropic Claude & OpenAI/Grok
export const ANTHROPIC_TOOLS = GEMINI_TOOLS[0].functionDeclarations.map(fn => ({
  name: fn.name,
  description: fn.description,
  input_schema: {
    type: 'object',
    properties: fn.parameters?.properties || {},
    required: fn.parameters?.required || []
  }
}));

export const OPENAI_COMPATIBLE_TOOLS = GEMINI_TOOLS[0].functionDeclarations.map(fn => ({
  type: 'function',
  function: {
    name: fn.name,
    description: fn.description,
    parameters: {
      type: 'object',
      properties: fn.parameters?.properties || {},
      required: fn.parameters?.required || []
    }
  }
}));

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
    /(truck\s+status|fleet\s+status|fleet\s+trucks?|show\s+fleet|fleet|trucks?|where\s+is\s+(truck|flt|trk)|where\s+is\s+[a-z0-9-]+|driver\s+status|trucks?\s+in\s+transit|available\s+trucks?|delivery\s+trucks?|vehicle\s+status|where\s+are\s+the\s+trucks)/i.test(q)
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

    const dispatched = data.trucks.filter(t => t.status.toLowerCase() === 'dispatched' || t.status.toLowerCase() === 'in_transit' || t.status.toLowerCase() === 'transit');
    const available = data.trucks.filter(t => t.status.toLowerCase() === 'available' || t.status.toLowerCase() === 'idle');
    const maintenance = data.trucks.filter(t => t.status.toLowerCase() === 'maintenance');

    const dispatchedDetails = dispatched.map(t => `${t.truckNo || t.id} (${t.driverName}: ${t.origin} → ${t.destination}, ${t.progress}%)`).join('; ');
    const answer = `Fleet Status (${data.trucks.length} trucks): ${dispatched.length} Dispatched, ${available.length} Available, ${maintenance.length} Maintenance.${dispatched.length > 0 ? ` Active routes: ${dispatchedDetails}.` : ''}`;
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
    /(total\s+sales|sales\s+summary|sales\s+overview|sales\s+report|brand\s+sales|sales\s+by\s+brand|acc\s+sales|ramco\s+sales|which\s+brand\s+sold\s+the\s+most|cement\s+sales\s+breakdown)/i.test(q)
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
    const answer = `⚡ **Offline Local Engine Active**\nI can instantly answer standard executive queries directly from your database:\n• **Dues & Debtors**: "Who owes the most?", "Total dues", "Dues for Metro Builders"\n• **Logistics**: "Fleet status", "Where is truck KA-04-E-1234?"\n• **Stock & Pricing**: "Current stock", "Spot prices for ACC", "Low stock alerts"\n• **Sales**: "Best selling company", "Brand sales breakdown", "Pending orders"\n\n*(Optional) Configure an AI API Key (Claude, Gemini, Grok, or OpenAI) in Settings for open-ended conversational intelligence.*`;
    return {
      matched: true,
      answer,
      toolsCalled: []
    };
  }

  // No match
  return {
    matched: false,
    answer: `I could not match your query to a standard local query pattern.\n\n⚡ **Local Engine is currently active.** You can ask:\n• "Who owes the most right now?"\n• "What are our total outstanding dues today?"\n• "Show dues for [Dealer Name]"\n• "What is our fleet and truck status?"\n• "Current cement stock across godowns"\n• "What are today's spot prices?"\n• "Show pending orders"\n\n*(Tip: Add an AI API key—Anthropic Claude, Google Gemini, xAI Grok, or OpenAI—for open-ended conversational questions!)*`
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
 * Uses selected cloud provider (Gemini, Claude, Grok, OpenAI) with SQLite tool use when API key is present;
 * Automatically falls back to SQLite Local Pattern Matcher when API key is absent or cloud API encounters errors.
 */
export async function askBusinessAssistant(question, conversationHistory = []) {
  const config = getAiConfig();

  // ----------------------------------------------------
  // MODE 1: OFFLINE / LOCAL ENGINE (No API Key Configured)
  // ----------------------------------------------------
  if (!config.apiKey) {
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
  // MODE 2: CLOUD AI ENGINE (Gemini, Claude, Grok, OpenAI)
  // ----------------------------------------------------
  const todayStr = new Date().toISOString().split('T')[0];
  const systemPrompt = `You are an intelligent AI assistant embedded within the Nandi Traders Business Management Platform.
Current Date: ${todayStr}.
You have direct read-only access to the company SQLite database via tools, plus full general reasoning and conversational intelligence.

CAPABILITIES & GUIDELINES:
1. Business & Store Operations: For queries about debtors, dues, cement stock, spot prices, fleet tracking, or order history, use the available database tools to fetch live real data. Always cite exact real figures (formatted in ₹ with Indian numbering e.g. ₹52,40,000, MT, or bags).
2. General Knowledge & Non-Business Questions: When asked general questions outside the business (e.g. education, career guidance, technology, science, coding, writing, or everyday questions), answer helpfully, comprehensively, and conversationally. Never refuse or restrict answers to cement only.
3. Tone: Articulate, insightful, friendly, and practical.`;

  let result = null;
  if (config.provider === 'anthropic') {
    result = await askClaude(question, conversationHistory, config, systemPrompt);
  } else if (config.provider === 'xai' || config.provider === 'openai') {
    result = await askOpenAICompatible(question, conversationHistory, config, systemPrompt);
  } else {
    result = await askGemini(question, conversationHistory, config, systemPrompt);
  }

  if (result && result.success) {
    logAiQuery(question, result.answer, result.toolsCalled || []);
    return result;
  }

  // Fallback to Local Engine if Cloud API failed (quota, network, outage)
  console.warn(`[AI Engine] ${config.provider} call failed: ${result?.error}. Falling back to Local SQLite Engine.`);
  const fallbackResult = executeLocalQuery(question);
  logAiQuery(question, fallbackResult.answer, fallbackResult.toolsCalled || []);
  return {
    success: true,
    answer: fallbackResult.answer,
    toolsCalled: fallbackResult.toolsCalled || [],
    engine: 'local_fallback',
    note: `Answered via Local Offline Engine (${config.meta?.name || 'Cloud AI'} temporarily unavailable)`,
    model: 'Local SQLite Engine',
    fallbackReason: result?.error
  };
}

/**
 * Cloud Handler: Google Gemini API
 */
async function askGemini(question, conversationHistory, config, systemPrompt) {
  const meta = PROVIDER_METADATA.gemini;
  const candidateModels = [config.model, ...meta.candidateModels.filter(m => m !== config.model)];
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
  let lastErrorMessage = '';

  for (const model of candidateModels) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.apiKey}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          tools: GEMINI_TOOLS
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        let errorMsg = errText;
        try { errorMsg = JSON.parse(errText).error?.message || errText; } catch (_) {}
        lastErrorMessage = errorMsg;
        if (res.status === 401 || res.status === 403) return { success: false, error: errorMsg };
        continue;
      }

      const responseData = await res.json();
      const candidate = responseData.candidates?.[0];
      const parts = candidate?.content?.parts || [];
      const functionCallParts = parts.filter(p => p.functionCall);

      if (functionCallParts.length > 0) {
        const functionResponseParts = [];
        for (const fcp of functionCallParts) {
          const fnName = fcp.functionCall.name;
          const fnArgs = fcp.functionCall.args || {};
          toolsCalled.push({ tool: fnName, input: fnArgs });
          const result = executeToolCall(fnName, fnArgs);
          const respPart = {
            functionResponse: {
              name: fnName,
              response: { result }
            }
          };
          if (fcp.functionCall.id) respPart.functionResponse.id = fcp.functionCall.id;
          functionResponseParts.push(respPart);
        }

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

        if (followUpRes.ok) {
          const finalData = await followUpRes.json();
          const finalParts = finalData.candidates?.[0]?.content?.parts || [];
          const textPart = finalParts.find(p => p.text);
          return {
            success: true,
            answer: textPart ? textPart.text.trim() : 'Query completed.',
            toolsCalled,
            engine: 'gemini',
            model,
            provider: meta.name,
            providerIcon: meta.icon
          };
        }
      }

      const textPart = parts.find(p => p.text);
      return {
        success: true,
        answer: textPart ? textPart.text.trim() : 'Query completed.',
        toolsCalled,
        engine: 'gemini',
        model,
        provider: meta.name,
        providerIcon: meta.icon
      };
    } catch (err) {
      lastErrorMessage = err.message;
    }
  }

  return { success: false, error: lastErrorMessage || 'Gemini API call failed' };
}

/**
 * Cloud Handler: Anthropic Claude API
 */
async function askClaude(question, conversationHistory, config, systemPrompt) {
  const meta = PROVIDER_METADATA.anthropic;
  const models = [config.model, ...meta.candidateModels.filter(m => m !== config.model)];
  const toolsCalled = [];

  const messages = [];
  for (const msg of conversationHistory) {
    if (msg.role === 'user') {
      messages.push({ role: 'user', content: msg.content });
    } else if (msg.role === 'assistant' || msg.role === 'model') {
      messages.push({ role: 'assistant', content: msg.content });
    }
  }
  messages.push({ role: 'user', content: question });

  let lastErrorMessage = '';

  for (const model of models) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system: systemPrompt,
          messages,
          tools: ANTHROPIC_TOOLS
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        let errMsg = errText;
        try { errMsg = JSON.parse(errText).error?.message || errText; } catch (_) {}
        lastErrorMessage = errMsg;
        if (res.status === 401 || res.status === 403) return { success: false, error: errMsg };
        continue;
      }

      const data = await res.json();
      const contentBlocks = data.content || [];
      const toolUseBlocks = contentBlocks.filter(b => b.type === 'tool_use');

      if (toolUseBlocks.length > 0) {
        const toolResults = [];
        for (const tb of toolUseBlocks) {
          toolsCalled.push({ tool: tb.name, input: tb.input || {} });
          const resObj = executeToolCall(tb.name, tb.input || {});
          toolResults.push({
            type: 'tool_result',
            tool_use_id: tb.id,
            content: JSON.stringify(resObj)
          });
        }

        const followUpMessages = [
          ...messages,
          { role: 'assistant', content: contentBlocks },
          { role: 'user', content: toolResults }
        ];

        const followUpRes = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': config.apiKey,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json'
          },
          body: JSON.stringify({
            model,
            max_tokens: 2048,
            system: systemPrompt,
            messages: followUpMessages,
            tools: ANTHROPIC_TOOLS
          })
        });

        if (followUpRes.ok) {
          const followUpData = await followUpRes.json();
          const textBlock = (followUpData.content || []).find(b => b.type === 'text');
          return {
            success: true,
            answer: textBlock ? textBlock.text : 'Query completed.',
            toolsCalled,
            engine: 'anthropic',
            model,
            provider: meta.name,
            providerIcon: meta.icon
          };
        }
      }

      const textBlock = contentBlocks.find(b => b.type === 'text');
      return {
        success: true,
        answer: textBlock ? textBlock.text : 'Query completed.',
        toolsCalled,
        engine: 'anthropic',
        model,
        provider: meta.name,
        providerIcon: meta.icon
      };
    } catch (e) {
      lastErrorMessage = e.message;
    }
  }

  return { success: false, error: lastErrorMessage || 'Anthropic Claude API call failed' };
}

/**
 * Cloud Handler: OpenAI-Compatible APIs (xAI Grok & OpenAI ChatGPT)
 */
async function askOpenAICompatible(question, conversationHistory, config, systemPrompt) {
  const isXai = config.provider === 'xai';
  const meta = isXai ? PROVIDER_METADATA.xai : PROVIDER_METADATA.openai;
  const endpoint = isXai ? 'https://api.x.ai/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
  const models = [config.model, ...meta.candidateModels.filter(m => m !== config.model)];
  const toolsCalled = [];

  const messages = [
    { role: 'system', content: systemPrompt }
  ];
  for (const msg of conversationHistory) {
    if (msg.role === 'user') {
      messages.push({ role: 'user', content: msg.content });
    } else if (msg.role === 'assistant' || msg.role === 'model') {
      messages.push({ role: 'assistant', content: msg.content });
    }
  }
  messages.push({ role: 'user', content: question });

  let lastErrorMessage = '';

  for (const model of models) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          messages,
          tools: OPENAI_COMPATIBLE_TOOLS,
          tool_choice: 'auto'
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        let errMsg = errText;
        try { errMsg = JSON.parse(errText).error?.message || errText; } catch (_) {}
        lastErrorMessage = errMsg;
        if (res.status === 401 || res.status === 403) return { success: false, error: errMsg };
        continue;
      }

      const data = await res.json();
      const choice = data.choices?.[0];
      const msg = choice?.message;

      if (msg?.tool_calls && msg.tool_calls.length > 0) {
        const followUpMessages = [...messages, msg];

        for (const tc of msg.tool_calls) {
          let toolArgs = {};
          try { toolArgs = JSON.parse(tc.function.arguments || '{}'); } catch (_) {}
          toolsCalled.push({ tool: tc.function.name, input: toolArgs });
          const toolResult = executeToolCall(tc.function.name, toolArgs);
          followUpMessages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(toolResult)
          });
        }

        const followUpRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${config.apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model,
            messages: followUpMessages,
            tools: OPENAI_COMPATIBLE_TOOLS
          })
        });

        if (followUpRes.ok) {
          const followUpData = await followUpRes.json();
          const followUpMsg = followUpData.choices?.[0]?.message;
          return {
            success: true,
            answer: followUpMsg?.content || 'Query completed.',
            toolsCalled,
            engine: config.provider,
            model,
            provider: meta.name,
            providerIcon: meta.icon
          };
        }
      }

      return {
        success: true,
        answer: msg?.content || 'Query completed.',
        toolsCalled,
        engine: config.provider,
        model,
        provider: meta.name,
        providerIcon: meta.icon
      };
    } catch (e) {
      lastErrorMessage = e.message;
    }
  }

  return { success: false, error: lastErrorMessage || `${meta.name} API call failed` };
}

