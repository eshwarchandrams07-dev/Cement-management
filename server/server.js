/**
 * Nandi Traders - Unified Backend Server & REST API
 * Hosts the REST API on /api/* and serves the frontend on port 8080.
 * Powered by Node.js built-in HTTP server (zero external dependencies).
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  initDatabase,
  seedDefaultData,
  getFullAppState,
  createOrderTransaction,
  updateOrderStatusTransaction,
  addInwardStockTransaction,
  recordPaymentTransaction,
  updateSettingsTransaction,
  updateFleetStatusTransaction,
  updateSpotPricesTransaction,
  clearAllBusinessData,
  insertDealerTransaction,
  deleteDealerTransaction,
  getAiQueryLogs,
  restoreFullAppState,
  getPaymentsForDealer
} from './db.js';
import {
  askBusinessAssistant,
  getGeminiApiKey,
  saveGeminiApiKey
} from './aiQueryEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..');
const PORT = process.env.PORT || 8080;
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || '5743';

// Initialize SQLite Database
initDatabase();
console.log('✅ SQLite Database initialized at data/nandi_traders.db');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function sendJSON(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(data));
}

function parseJSONBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname = parsedUrl.pathname;
  const method = req.method.toUpperCase();

  // CORS Preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  // --- REST API ROUTES ---
  if (pathname.startsWith('/api/')) {
    try {
      // 1. Health check
      if (pathname === '/api/health' && method === 'GET') {
        return sendJSON(res, 200, {
          status: 'ok',
          service: 'Nandi Traders Enterprise Server',
          database: 'SQLite WAL active',
          timestamp: new Date().toISOString()
        });
      }

      // 2. Full State Hydration
      if (pathname === '/api/state' && method === 'GET') {
        const state = getFullAppState();
        return sendJSON(res, 200, state);
      }

      // 3. Create Order
      if (pathname === '/api/orders' && method === 'POST') {
        const payload = await parseJSONBody(req);
        try {
          const order = createOrderTransaction(payload);
          const state = getFullAppState();
          return sendJSON(res, 201, { success: true, order, state });
        } catch (err) {
          console.warn('Order creation rejected:', err.message);
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 4. Update Order Status
      const orderStatusMatch = pathname.match(/^\/api\/orders\/([^\/]+)\/status$/);
      if (orderStatusMatch && (method === 'PATCH' || method === 'PUT')) {
        const orderId = orderStatusMatch[1];
        const payload = await parseJSONBody(req);
        updateOrderStatusTransaction(orderId, payload.status);
        const state = getFullAppState();
        return sendJSON(res, 200, { success: true, state });
      }

      // 5. Inward Stock Receipt
      if (pathname === '/api/inventory/inward' && method === 'POST') {
        const payload = await parseJSONBody(req);
        try {
          addInwardStockTransaction(payload);
          const state = getFullAppState();
          return sendJSON(res, 201, { success: true, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 6. Record Dealer Payment
      const dealerPayMatch = pathname.match(/^\/api\/dealers\/([^\/]+)\/payment$/);
      if (dealerPayMatch && method === 'POST') {
        const dealerId = dealerPayMatch[1];
        const payload = await parseJSONBody(req);
        try {
          recordPaymentTransaction(dealerId, payload.amount, payload.paymentMode, payload.referenceNo);
          const state = getFullAppState();
          return sendJSON(res, 200, { success: true, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 6b. Retrieve Dealer Payment History
      const dealerPaymentsMatch = pathname.match(/^\/api\/dealers\/([^\/]+)\/payments$/);
      if (dealerPaymentsMatch && method === 'GET') {
        const dealerId = dealerPaymentsMatch[1];
        const payments = getPaymentsForDealer(dealerId);
        return sendJSON(res, 200, { payments });
      }

      // 7. Update Firm Settings
      if (pathname === '/api/settings' && (method === 'PUT' || method === 'POST')) {
        const payload = await parseJSONBody(req);
        updateSettingsTransaction(payload);
        const state = getFullAppState();
        return sendJSON(res, 200, { success: true, state });
      }

      // 8. Update Fleet Transit Status
      const fleetMatch = pathname.match(/^\/api\/fleet\/([^\/]+)\/status$/);
      if (fleetMatch && (method === 'PATCH' || method === 'PUT')) {
        const truckId = fleetMatch[1];
        const p = await parseJSONBody(req);
        updateFleetStatusTransaction(truckId, p.status, p.progress, p.currentOrder, p.destination, p.eWayBill);
        const state = getFullAppState();
        return sendJSON(res, 200, { success: true, state });
      }

      // 9. Update Spot Prices (Depot Circular Rates)
      if (pathname === '/api/spot-prices' && (method === 'PUT' || method === 'POST')) {
        const payload = await parseJSONBody(req);
        const rates = Array.isArray(payload.rates) ? payload.rates : [payload];
        updateSpotPricesTransaction(rates);
        const state = getFullAppState();
        return sendJSON(res, 200, { success: true, spotPrices: state.spotPrices, state });
      }

      // 10. Reset Demo Data (Passcode Protected)
      if (pathname === '/api/reset-demo' && method === 'POST') {
        const payload = await parseJSONBody(req).catch(() => ({}));
        if (payload.password !== ADMIN_PASSCODE) {
          return sendJSON(res, 403, { success: false, error: 'Unauthorized: Incorrect security passcode. Reset denied.' });
        }
        seedDefaultData();
        const state = getFullAppState();
        return sendJSON(res, 200, { success: true, message: 'Database reset to factory demo data', state });
      }

      // 11. Clear All Business Data (Passcode Protected Fresh Slate)
      if (pathname === '/api/clear-data' && method === 'POST') {
        const payload = await parseJSONBody(req).catch(() => ({}));
        if (payload.password !== ADMIN_PASSCODE) {
          return sendJSON(res, 403, { success: false, error: 'Unauthorized: Incorrect security passcode. Reset denied.' });
        }
        const removeDealers = payload.removeDealers !== false;
        clearAllBusinessData(removeDealers);
        const state = getFullAppState();
        return sendJSON(res, 200, { success: true, message: 'All transaction and business data cleared', state });
      }

      // 12. Register New Dealer
      if (pathname === '/api/dealers' && method === 'POST') {
        const dealerData = await parseJSONBody(req);
        const id = insertDealerTransaction(dealerData);
        const state = getFullAppState();
        return sendJSON(res, 201, { success: true, dealerId: id, state });
      }

      // 13. Delete Dealer
      if (pathname.startsWith('/api/dealers/') && method === 'DELETE') {
        const dealerId = pathname.replace('/api/dealers/', '');
        deleteDealerTransaction(dealerId);
        const state = getFullAppState();
        return sendJSON(res, 200, { success: true, dealerId, state });
      }

      // 14. AI Business Assistant - Ask Question
      if (pathname === '/api/ai/ask' && method === 'POST') {
        const payload = await parseJSONBody(req);
        const result = await askBusinessAssistant(payload.question || '', payload.history || []);
        const statusCode = result.success ? 200 : (result.error === 'API_KEY_MISSING' ? 401 : 500);
        return sendJSON(res, statusCode, result);
      }

      // 15. AI Business Assistant - Status
      if (pathname === '/api/ai/status' && method === 'GET') {
        const key = getGeminiApiKey();
        return sendJSON(res, 200, {
          configured: Boolean(key),
          localEngineAvailable: true,
          activeMode: key ? 'gemini' : 'local',
          maskedKey: key ? (key.slice(0, 6) + '...' + key.slice(-4)) : null,
          provider: key ? 'Google Gemini' : 'SQLite Local Engine',
          model: key ? 'gemini-3.7-flash' : 'Local Offline Engine'
        });
      }

      // 16. AI Business Assistant - Configure Key
      if (pathname === '/api/ai/key' && method === 'POST') {
        const payload = await parseJSONBody(req);
        if (!payload.apiKey || typeof payload.apiKey !== 'string' || !payload.apiKey.trim()) {
          return sendJSON(res, 400, { success: false, error: 'Valid Gemini API key is required' });
        }
        const saved = saveGeminiApiKey(payload.apiKey);
        return sendJSON(res, saved ? 200 : 500, {
          success: saved,
          message: saved ? 'Gemini API key successfully saved.' : 'Failed to persist API key to .env'
        });
      }

      // 17. AI Business Assistant - Audit Logs
      if (pathname === '/api/ai/logs' && method === 'GET') {
        const logs = getAiQueryLogs(50);
        return sendJSON(res, 200, { logs });
      }

      // 18. Database Backup - Download SQLite DB File (.db)
      if (pathname === '/api/backup/db' && method === 'GET') {
        const dbFilePath = path.resolve(__dirname, '../data/nandi_traders.db');
        if (!fs.existsSync(dbFilePath)) {
          return sendJSON(res, 404, { error: 'Database file not found' });
        }
        const stats = fs.statSync(dbFilePath);
        const dateStr = new Date().toISOString().split('T')[0];
        res.writeHead(200, {
          'Content-Type': 'application/x-sqlite3',
          'Content-Length': stats.size,
          'Content-Disposition': `attachment; filename="nandi_traders_backup_${dateStr}.db"`
        });
        const stream = fs.createReadStream(dbFilePath);
        return stream.pipe(res);
      }

      // 19. Database Backup - Export JSON State (.json)
      if (pathname === '/api/backup/json' && method === 'GET') {
        const state = getFullAppState();
        const dateStr = new Date().toISOString().split('T')[0];
        const jsonContent = JSON.stringify(state, null, 2);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(jsonContent),
          'Content-Disposition': `attachment; filename="nandi_traders_data_${dateStr}.json"`
        });
        return res.end(jsonContent);
      }

      // 20. Database Restore - Restore from JSON Backup (Passcode Protected)
      if (pathname === '/api/backup/restore' && method === 'POST') {
        const payload = await parseJSONBody(req).catch(() => ({}));
        if (payload.password !== ADMIN_PASSCODE) {
          return sendJSON(res, 403, { success: false, error: 'Unauthorized: Incorrect security passcode. Restore denied.' });
        }
        if (!payload.backup || typeof payload.backup !== 'object') {
          return sendJSON(res, 400, { success: false, error: 'Invalid backup data payload.' });
        }
        restoreFullAppState(payload.backup);
        const state = getFullAppState();
        return sendJSON(res, 200, { success: true, message: 'Database successfully restored from backup!', state });
      }

      return sendJSON(res, 404, { error: 'API endpoint not found' });
    } catch (err) {
      console.error('API Error:', err);
      return sendJSON(res, 500, { error: err.message || 'Internal Server Error' });
    }
  }

  // --- STATIC FILE SERVING ---
  let safePath = path.normalize(pathname);
  if (safePath === '/' || safePath === '\\') {
    safePath = '/index.html';
  }

  const filePath = path.join(PUBLIC_DIR, safePath);

  // Security check: ensure path is within PUBLIC_DIR and not sensitive
  const normalizedLower = safePath.toLowerCase().replace(/\\/g, '/');
  if (
    !filePath.startsWith(PUBLIC_DIR) ||
    normalizedLower.includes('.env') ||
    normalizedLower.startsWith('/data') ||
    normalizedLower.startsWith('/server') ||
    normalizedLower.includes('package.json') ||
    normalizedLower.includes('package-lock.json') ||
    normalizedLower.startsWith('/.')
  ) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Access Forbidden: Sensitive system resource.');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>404 Not Found</h1><p>The requested file does not exist on Nandi Traders server.</p>');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    });

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`🚀 Nandi Traders Full-Stack Server running at: http://localhost:${PORT}`);
  console.log(`📡 REST API Endpoints active at: http://localhost:${PORT}/api/*`);
});
