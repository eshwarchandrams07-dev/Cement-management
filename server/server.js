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
  deleteOrderTransaction,
  addInwardStockTransaction,
  recordPaymentTransaction,
  updateSettingsTransaction,
  updateFleetStatusTransaction,
  updateSpotPricesTransaction,
  clearAllBusinessData,
  insertDealerTransaction,
  updateDealerTransaction,
  deleteDealerTransaction,
  reconcileDealerBalances,
  addBrandTransaction,
  deleteBrandTransaction,
  getAiQueryLogs,
  restoreFullAppState,
  getPaymentsForDealer,
  inspectBackupMetadata,
  restoreFromDatabaseFile,
  smartSyncFromDatabaseFile,
  extractStateFromDatabaseFile,
  checkpointDatabase
} from './db.js';
import {
  askBusinessAssistant,
  getGeminiApiKey,
  saveGeminiApiKey,
  removeGeminiApiKey,
  validateGeminiApiKey,
  getAiConfig,
  saveAiKey,
  removeAiKey,
  validateAiApiKey,
  PROVIDER_METADATA,
  detectProviderFromKey
} from './aiQueryEngine.js';
import {
  getLicenseStatus,
  saveLicenseToken,
  removeLicense,
  getMachineHWID,
  syncWithCloudServer,
  assertCanUseAI,
  assertCanUseCloudBackup
} from './licenseGuard.js';
import { fetchLiveCementMarketRates } from './marketPriceEngine.js';
import { getDatabasePath } from './paths.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..');
const PORT = process.env.PORT || 8080;
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || '5743';

// Initialize SQLite Database
initDatabase();
console.log(`✅ SQLite Database initialized at ${getDatabasePath()}`);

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

function checkWritePermission(res) {
  const license = getLicenseStatus();
  if (!license.canWrite) {
    sendJSON(res, 403, {
      success: false,
      error: 'WRITE_RESTRICTED',
      readOnly: true,
      licenseState: license.state,
      message: license.message,
      daysRemaining: license.daysRemaining || 0,
      isGracePeriod: license.isGracePeriod || false
    });
    return false;
  }
  return true;
}

export const server = http.createServer(async (req, res) => {
  const safeHost = req.headers.host || '127.0.0.1';
  const parsedUrl = new URL(req.url, `http://${safeHost}`);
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
          service: 'CemSteax Enterprise Server',
          database: 'SQLite WAL active',
          timestamp: new Date().toISOString()
        });
      }

      // 2. Full State Hydration
      if (pathname === '/api/state' && method === 'GET') {
        const state = getFullAppState();
        state.license = getLicenseStatus();
        return sendJSON(res, 200, state);
      }

      // 3. Create Order
      if (pathname === '/api/orders' && method === 'POST') {
        if (!checkWritePermission(res)) return;
        const payload = await parseJSONBody(req);
        try {
          const order = createOrderTransaction(payload);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 201, { success: true, order, state });
        } catch (err) {
          console.warn('Order creation rejected:', err.message);
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 4. Update Order Status
      const orderStatusMatch = pathname.match(/^\/api\/orders\/([^\/]+)\/status$/);
      if (orderStatusMatch && (method === 'PATCH' || method === 'PUT')) {
        if (!checkWritePermission(res)) return;
        const orderId = decodeURIComponent(orderStatusMatch[1]);
        try {
          const payload = await parseJSONBody(req);
          updateOrderStatusTransaction(orderId, payload.status);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 200, { success: true, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 4b. Delete / Cancel Order with Stock & Ledger Reversal
      const orderDeleteMatch = pathname.match(/^\/api\/orders\/([^\/]+)$/);
      if (orderDeleteMatch && method === 'DELETE') {
        if (!checkWritePermission(res)) return;
        const orderId = decodeURIComponent(orderDeleteMatch[1]);
        try {
          const result = deleteOrderTransaction(orderId);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 200, { success: true, result, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 5. Inward Stock Receipt
      if (pathname === '/api/inventory/inward' && method === 'POST') {
        if (!checkWritePermission(res)) return;
        const payload = await parseJSONBody(req);
        try {
          addInwardStockTransaction(payload);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 201, { success: true, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 6. Record Dealer Payment
      const dealerPayMatch = pathname.match(/^\/api\/dealers\/([^\/]+)\/payment$/);
      if (dealerPayMatch && method === 'POST') {
        if (!checkWritePermission(res)) return;
        const dealerId = decodeURIComponent(dealerPayMatch[1]);
        const payload = await parseJSONBody(req);
        try {
          recordPaymentTransaction(dealerId, payload.amount, payload.paymentMode, payload.referenceNo);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 200, { success: true, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 6b. Retrieve Dealer Payment History
      const dealerPaymentsMatch = pathname.match(/^\/api\/dealers\/([^\/]+)\/payments$/);
      if (dealerPaymentsMatch && method === 'GET') {
        const dealerId = decodeURIComponent(dealerPaymentsMatch[1]);
        const payments = getPaymentsForDealer(dealerId);
        return sendJSON(res, 200, { payments });
      }

      // 7. Update Firm Settings
      if (pathname === '/api/settings' && (method === 'PUT' || method === 'POST')) {
        if (!checkWritePermission(res)) return;
        try {
          const payload = await parseJSONBody(req);
          updateSettingsTransaction(payload);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 200, { success: true, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 8. Update Fleet Transit Status
      const fleetMatch = pathname.match(/^\/api\/fleet\/([^\/]+)\/status$/);
      if (fleetMatch && (method === 'PATCH' || method === 'PUT')) {
        if (!checkWritePermission(res)) return;
        const truckId = decodeURIComponent(fleetMatch[1]);
        try {
          const p = await parseJSONBody(req);
          updateFleetStatusTransaction(truckId, p.status, p.progress, p.currentOrder, p.destination, p.eWayBill);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 200, { success: true, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 9. Update Spot Prices (Depot Circular Rates)
      if (pathname === '/api/spot-prices' && (method === 'PUT' || method === 'POST')) {
        if (!checkWritePermission(res)) return;
        try {
          const payload = await parseJSONBody(req);
          const rates = Array.isArray(payload.rates) 
            ? payload.rates 
            : (Array.isArray(payload) ? payload : [payload]);
          updateSpotPricesTransaction(rates);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 200, { success: true, spotPrices: state.spotPrices, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 9c. Fetch Live Market Cement Bag Prices
      if (pathname === '/api/rates/fetch-live' && (method === 'POST' || method === 'GET')) {
        try {
          const body = method === 'POST' ? await parseJSONBody(req).catch(() => ({})) : {};
          const result = await fetchLiveCementMarketRates(body.spotPrices, body.state, body.city);
          return sendJSON(res, 200, result);
        } catch (err) {
          console.error('Error in /api/rates/fetch-live:', err);
          return sendJSON(res, 500, { success: false, error: err.message });
        }
      }

      // 9b. Add / Register New Cement Brand
      if (pathname === '/api/brands' && method === 'POST') {
        if (!checkWritePermission(res)) return;
        const payload = await parseJSONBody(req);
        try {
          const brandRes = addBrandTransaction(payload);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 201, { success: true, brand: brandRes, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 9c. Delete Cement Brand / Grade
      if (pathname === '/api/brands' && (method === 'DELETE' || (method === 'POST' && req.headers['x-http-method-override'] === 'DELETE'))) {
        if (!checkWritePermission(res)) return;
        const payload = await parseJSONBody(req);
        try {
          const deleteRes = deleteBrandTransaction(payload);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 200, { success: true, result: deleteRes, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 10. Reset Demo Data (Passcode Protected)
      if (pathname === '/api/reset-demo' && method === 'POST') {
        const payload = await parseJSONBody(req).catch(() => ({}));
        if (payload.password !== ADMIN_PASSCODE) {
          return sendJSON(res, 403, { success: false, error: 'Unauthorized: Incorrect security passcode. Reset denied.' });
        }
        seedDefaultData();
        const state = getFullAppState();
        state.license = getLicenseStatus();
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
        state.license = getLicenseStatus();
        return sendJSON(res, 200, { success: true, message: 'All transaction and business data cleared', state });
      }

      // 12. Register New Dealer
      if (pathname === '/api/dealers' && method === 'POST') {
        if (!checkWritePermission(res)) return;
        const dealerData = await parseJSONBody(req);
        try {
          const id = insertDealerTransaction(dealerData);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 201, { success: true, dealerId: id, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 12b. Update Dealer Details
      const dealerUpdateMatch = pathname.match(/^\/api\/dealers\/(?!reconcile$)([^\/]+)$/);
      if (dealerUpdateMatch && method === 'PUT') {
        if (!checkWritePermission(res)) return;
        const dealerId = decodeURIComponent(dealerUpdateMatch[1]);
        const payload = await parseJSONBody(req);
        try {
          updateDealerTransaction(dealerId, payload);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 200, { success: true, dealerId, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 12c. Reconcile Dealer Balances
      if (pathname === '/api/dealers/reconcile' && method === 'POST') {
        if (!checkWritePermission(res)) return;
        try {
          const results = reconcileDealerBalances();
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 200, { success: true, results, state });
        } catch (err) {
          return sendJSON(res, 500, { success: false, error: err.message });
        }
      }

      // 13. Delete Dealer
      if (pathname.startsWith('/api/dealers/') && pathname !== '/api/dealers/reconcile' && method === 'DELETE') {
        if (!checkWritePermission(res)) return;
        const dealerId = decodeURIComponent(pathname.replace('/api/dealers/', '').trim());
        if (!dealerId) {
          return sendJSON(res, 400, { success: false, error: 'Dealer ID is required' });
        }
        try {
          deleteDealerTransaction(dealerId);
          const state = getFullAppState();
          state.license = getLicenseStatus();
          return sendJSON(res, 200, { success: true, dealerId, state });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 14. AI Business Assistant - Ask Question
      if (pathname === '/api/ai/ask' && method === 'POST') {
        if (!checkWritePermission(res)) return;
        const license = getLicenseStatus();
        if (!license.hasAI) {
          return sendJSON(res, 403, {
            success: false,
            error: 'PLAN_UPGRADE_REQUIRED',
            feature: 'AI_ASSISTANT',
            plan: license.plan,
            message: 'The AI Business Assistant is exclusive to the AI + Online Backup Plan. Please upgrade your license key to unlock.'
          });
        }
        const payload = await parseJSONBody(req);
        const result = await askBusinessAssistant(payload.question || '', payload.history || []);
        const statusCode = result.success ? 200 : (result.error === 'API_KEY_MISSING' ? 401 : 500);
        return sendJSON(res, statusCode, result);
      }

      // 15. AI Business Assistant - Status
      if (pathname === '/api/ai/status' && method === 'GET') {
        const config = getAiConfig();
        const license = getLicenseStatus();
        const meta = PROVIDER_METADATA[config.provider] || PROVIDER_METADATA.gemini;
        let masked = null;
        if (config.apiKey) {
          masked = config.apiKey.length > 10 
            ? `${config.apiKey.slice(0, 6)}...${config.apiKey.slice(-4)}` 
            : '••••••••';
        }
        const supportedProvidersList = Object.values(PROVIDER_METADATA).map(p => ({
          id: p.id,
          name: p.name,
          shortName: p.shortName,
          icon: p.icon,
          defaultModel: p.defaultModel,
          keyPrefix: p.keyPrefix,
          portalUrl: p.portalUrl,
          portalLabel: p.portalLabel
        }));
        return sendJSON(res, 200, {
          success: true,
          configured: Boolean(config.apiKey),
          isConfigured: Boolean(config.apiKey),
          localEngineAvailable: true,
          hasAI: Boolean(license.hasAI),
          planTier: license.tier,
          planLabel: license.tierLabel,
          plan: license.plan,
          activeMode: config.apiKey ? config.provider : 'local',
          maskedKey: masked,
          provider: config.apiKey ? meta.name : 'SQLite Local Engine',
          providerId: config.provider,
          providerIcon: meta.icon,
          model: config.apiKey ? (config.model || meta.defaultModel) : 'Local Offline Engine',
          providers: supportedProvidersList,
          supportedProviders: supportedProvidersList
        });
      }

      // 16. AI Business Assistant - Save Key
      if (pathname === '/api/ai/key' && method === 'POST') {
        const payload = await parseJSONBody(req);
        const incomingKey = payload.apiKey ?? payload.key ?? payload.geminiKey ?? payload.geminiApiKey ?? payload.token;
        const provider = payload.provider || 'auto';
        const model = payload.model || null;

        if (payload.action === 'remove' || incomingKey === '' || incomingKey === null) {
          removeAiKey();
          return sendJSON(res, 200, {
            success: true,
            message: 'AI API key successfully removed. Switched to offline local engine.'
          });
        }
        if (!incomingKey || typeof incomingKey !== 'string' || !incomingKey.trim()) {
          return sendJSON(res, 400, { success: false, error: 'Valid AI API key is required' });
        }
        const cleaned = incomingKey.trim().replace(/^["']|["']$/g, '');
        const saved = saveAiKey(cleaned, provider, model);
        const cfg = getAiConfig();
        const meta = PROVIDER_METADATA[cfg.provider] || PROVIDER_METADATA.gemini;

        return sendJSON(res, saved ? 200 : 500, {
          success: saved,
          provider: meta.name,
          providerId: meta.id,
          model: cfg.model,
          message: saved ? `✅ ${meta.name} API key successfully saved!` : 'Failed to save AI API key',
          error: saved ? null : 'Failed to save API key to SQLite database'
        });
      }

      // 16b. AI Business Assistant - Remove Key (DELETE)
      if (pathname === '/api/ai/key' && method === 'DELETE') {
        removeAiKey();
        return sendJSON(res, 200, {
          success: true,
          message: 'AI API key successfully removed. Switched to offline local engine.'
        });
      }

      // 16c. AI Business Assistant - Test / Validate Key
      if ((pathname === '/api/ai/key/test' || pathname === '/api/ai/test') && method === 'POST') {
        const payload = await parseJSONBody(req).catch(() => ({}));
        const rawKey = payload.apiKey ?? payload.key ?? payload.geminiKey ?? payload.geminiApiKey;
        const provider = payload.provider || 'auto';
        const config = getAiConfig();
        const keyToTest = (rawKey && typeof rawKey === 'string') 
          ? rawKey.trim().replace(/^["']|["']$/g, '') 
          : config.apiKey;
        if (!keyToTest) {
          return sendJSON(res, 400, { success: false, error: 'No AI API key provided or configured' });
        }
        const testResult = await validateAiApiKey(keyToTest, provider);
        return sendJSON(res, testResult.valid ? 200 : 400, {
          success: testResult.valid,
          provider: testResult.providerName,
          providerId: testResult.provider,
          message: testResult.message,
          error: testResult.error
        });
      }

      // 17. AI Business Assistant - Audit Logs
      if (pathname === '/api/ai/logs' && method === 'GET') {
        const logs = getAiQueryLogs(50);
        return sendJSON(res, 200, { logs });
      }

      // 18. Database Backup - Download SQLite DB File (.db)
      if (pathname === '/api/backup/db' && method === 'GET') {
        const dbFilePath = getDatabasePath();
        if (!fs.existsSync(dbFilePath)) {
          return sendJSON(res, 404, { error: 'Database file not found' });
        }
        checkpointDatabase();
        const stats = fs.statSync(dbFilePath);
        const now = new Date();
        const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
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
        const now = new Date();
        const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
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
        state.license = getLicenseStatus();
        return sendJSON(res, 200, { success: true, message: 'Database successfully restored from backup!', state });
      }

      // Helper: Resolve writable cloud backup folder (e.g. macOS FileProvider Google Drive root is read-only dr-x, writable target is 'My Drive')
      function resolveWritableCloudPath(folderPath) {
        if (!folderPath || typeof folderPath !== 'string') return folderPath;
        let resolved = folderPath.trim();
        try {
          if (fs.existsSync(resolved)) {
            const myDrive = path.join(resolved, 'My Drive');
            if (fs.existsSync(myDrive)) {
              return myDrive;
            }
          }
        } catch (_) {}
        return resolved;
      }

      // 20b. Cloud Folder Backup - Trigger Immediate Backup
      if (pathname === '/api/backup/cloud-now' && method === 'POST') {
        const license = getLicenseStatus();
        if (!license.hasCloudBackup) {
          return sendJSON(res, 403, {
            success: false,
            error: 'PLAN_UPGRADE_REQUIRED',
            feature: 'CLOUD_BACKUP',
            plan: license.plan,
            message: 'Automated Online Cloud Backup is exclusive to the AI + Online Backup Plan. Upgrade your license to unlock automatic Google Drive / OneDrive sync.'
          });
        }

        const payload = await parseJSONBody(req).catch(() => ({}));
        const state = getFullAppState();
        const settings = state.settings || {};
        const rawFolder = payload.folderPath || settings.cloudBackupFolder;
        const folderPath = resolveWritableCloudPath(rawFolder);

        if (!folderPath) {
          return sendJSON(res, 400, { success: false, error: 'No cloud backup folder path configured' });
        }

        try {
          if (!fs.existsSync(folderPath)) {
            fs.mkdirSync(folderPath, { recursive: true });
          }

          const sourceDb = getDatabasePath();
          if (!fs.existsSync(sourceDb)) {
            return sendJSON(res, 404, { success: false, error: 'Database file not found' });
          }

          const businessName = payload.businessName || settings.companyName || 'Cement_Business';
          const safeName = businessName.replace(/[^a-zA-Z0-9_-]/g, '_');
          const now = new Date();
          const pad = (n) => String(n).padStart(2, '0');
          const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
          const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
          const filename = `${safeName}_Backup_${datePart}_${timePart}.db`;
          const targetFile = path.join(folderPath, filename);

          checkpointDatabase();
          fs.copyFileSync(sourceDb, targetFile);
          const stat = fs.statSync(targetFile);

          // Also write a cross-platform JSON sync snapshot for Android mobile sync
          try {
            const jsonFilename = `${safeName}_Sync_Latest.json`;
            const jsonTargetFile = path.join(folderPath, jsonFilename);
            fs.writeFileSync(jsonTargetFile, JSON.stringify(state, null, 2), 'utf-8');
          } catch (_) {}

          // Update settings with last backup details
          updateSettingsTransaction({
            ...settings,
            cloudBackupFolder: folderPath,
            lastCloudBackupTime: now.toISOString(),
            lastCloudBackupFile: filename
          });

          return sendJSON(res, 200, {
            success: true,
            filename,
            targetFile,
            sizeKB: Math.round(stat.size / 1024),
            timestamp: now.toLocaleString()
          });
        } catch (err) {
          console.error('Cloud backup error:', err);
          return sendJSON(res, 500, { success: false, error: err.message });
        }
      }

      // 20c. Cloud Folder Backup - Save Configuration
      if (pathname === '/api/backup/cloud-config' && method === 'POST') {
        const license = getLicenseStatus();
        if (!license.hasCloudBackup) {
          return sendJSON(res, 403, {
            success: false,
            error: 'PLAN_UPGRADE_REQUIRED',
            feature: 'CLOUD_BACKUP',
            plan: license.plan,
            message: 'Automated Online Cloud Backup is exclusive to the AI + Online Backup Plan. Upgrade your license to unlock automatic Google Drive / OneDrive sync.'
          });
        }

        const payload = await parseJSONBody(req).catch(() => ({}));
        const state = getFullAppState();
        const settings = state.settings || {};
        const resolvedFolder = resolveWritableCloudPath(payload.folderPath || '');

        updateSettingsTransaction({
          ...settings,
          cloudBackupFolder: resolvedFolder,
          cloudAutoBackupEnabled: payload.autoBackup ? 'true' : 'false'
        });

        return sendJSON(res, 200, { success: true, folderPath: resolvedFolder });
      }

      // 20d. Cloud Recovery - Scan Available Backups
      if (pathname === '/api/backup/scan-cloud-backups' && method === 'POST') {
        const payload = await parseJSONBody(req).catch(() => ({}));
        const state = getFullAppState();
        const settings = state.settings || {};
        
        const candidateDirs = new Set();
        if (payload.folderPath) {
          candidateDirs.add(payload.folderPath);
          candidateDirs.add(resolveWritableCloudPath(payload.folderPath));
        }
        if (settings.cloudBackupFolder) {
          candidateDirs.add(settings.cloudBackupFolder);
          candidateDirs.add(resolveWritableCloudPath(settings.cloudBackupFolder));
        }

        // Standard OS Cloud Paths
        const homedir = process.env.USERPROFILE || process.env.HOME || '';
        if (homedir) {
          candidateDirs.add(path.join(homedir, 'Google Drive'));
          candidateDirs.add(path.join(homedir, 'OneDrive'));
          candidateDirs.add(path.join(homedir, 'Dropbox'));
          if (process.platform === 'win32') {
            candidateDirs.add('G:\\My Drive');
            candidateDirs.add('G:\\');
          } else if (process.platform === 'darwin') {
            const cloudStorage = path.join(homedir, 'Library', 'CloudStorage');
            if (fs.existsSync(cloudStorage)) {
              try {
                const entries = fs.readdirSync(cloudStorage);
                for (const entry of entries) {
                  candidateDirs.add(path.join(cloudStorage, entry));
                }
              } catch (_) {}
            }
          }
        }

        const backups = [];
        const checkedFiles = new Set();

        for (const dir of candidateDirs) {
          if (!fs.existsSync(dir)) continue;

          const inspectDir = (dirToScan, depth = 0) => {
            if (depth > 2) return;
            try {
              const entries = fs.readdirSync(dirToScan, { withFileTypes: true });
              for (const entry of entries) {
                const fullPath = path.join(dirToScan, entry.name);
                if (entry.isDirectory()) {
                  if (depth === 0 || /backup|cement|erp|drive/i.test(entry.name)) {
                    inspectDir(fullPath, depth + 1);
                  }
                } else if (entry.isFile() && (entry.name.endsWith('.db') || entry.name.endsWith('.json'))) {
                  if (checkedFiles.has(fullPath)) continue;
                  checkedFiles.add(fullPath);

                  // Don't list the active database file itself
                  if (path.resolve(fullPath) === path.resolve(getDatabasePath())) continue;

                  try {
                    const meta = inspectBackupMetadata(fullPath);
                    backups.push({
                      ...meta,
                      folder: dirToScan
                    });
                  } catch (_) {
                    // Ignore non-backup files
                  }
                }
              }
            } catch (_) {}
          };

          inspectDir(dir);
        }

        // Sort descending by modified date (newest first)
        backups.sort((a, b) => new Date(b.modifiedTime) - new Date(a.modifiedTime));

        return sendJSON(res, 200, { success: true, backups });
      }

      // 20e. Cloud Recovery - Inspect Specific File
      if (pathname === '/api/backup/inspect' && method === 'POST') {
        const payload = await parseJSONBody(req).catch(() => ({}));
        if (!payload.filePath) {
          return sendJSON(res, 400, { success: false, error: 'No filePath specified' });
        }
        try {
          const metadata = inspectBackupMetadata(payload.filePath);
          return sendJSON(res, 200, { success: true, metadata });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 20f. Cloud Recovery - Execute Full System Recovery
      if (pathname === '/api/backup/recover' && method === 'POST') {
        const payload = await parseJSONBody(req).catch(() => ({}));
        const state = getFullAppState();

        // Passcode protection: Require passcode unless database is completely fresh & empty
        const isFreshSystem = (state.dealers.length === 0 && state.orders.length === 0);
        if (!isFreshSystem && payload.password !== ADMIN_PASSCODE) {
          return sendJSON(res, 403, { success: false, error: 'Unauthorized: Incorrect security passcode. Please enter the valid admin passcode.' });
        }

        try {
          // Safeguard: Create pre-recovery snapshot of current database before overwriting
          checkpointDatabase();
          const sourceDb = getDatabasePath();
          if (fs.existsSync(sourceDb)) {
            const dataDir = path.dirname(sourceDb);
            const safeguardPath = path.join(dataDir, `safeguard_pre_recovery_${Date.now()}.db`);
            try { fs.copyFileSync(sourceDb, safeguardPath); } catch (_) {}
          }

          if (payload.filePath) {
            const ext = path.extname(payload.filePath).toLowerCase();
            if (ext === '.db') {
              restoreFromDatabaseFile(payload.filePath);
            } else if (ext === '.json') {
              const raw = fs.readFileSync(payload.filePath, 'utf-8');
              const parsed = JSON.parse(raw);
              restoreFullAppState(parsed);
            } else {
              return sendJSON(res, 400, { success: false, error: 'Unsupported file extension. Please select a .db or .json file.' });
            }
          } else if (payload.backupData && typeof payload.backupData === 'object') {
            restoreFullAppState(payload.backupData);
          } else {
            return sendJSON(res, 400, { success: false, error: 'No backup file path or data provided.' });
          }

          const newState = getFullAppState();
          newState.license = getLicenseStatus();

          return sendJSON(res, 200, {
            success: true,
            message: `🎉 System Recovery Successful! Restored data for "${newState.settings?.companyName || 'your business'}".`,
            summary: {
              companyName: newState.settings?.companyName || 'CemSteax',
              dealersCount: newState.dealers?.length || 0,
              ordersCount: newState.orders?.length || 0,
              godownsCount: newState.godowns?.length || 0
            },
            state: newState
          });
        } catch (err) {
          console.error('System recovery error:', err);
          return sendJSON(res, 500, { success: false, error: `Recovery failed: ${err.message}` });
        }
      }

      // 20g. Smart Cloud Sync - Startup & On-Demand Catch-Up Sync
      if (pathname === '/api/backup/smart-sync' && method === 'POST') {
        const license = getLicenseStatus();
        if (!license.hasCloudBackup) {
          return sendJSON(res, 403, {
            success: false,
            error: 'PLAN_UPGRADE_REQUIRED',
            message: 'Online Drive Sync is exclusive to the AI + Online Backup Plan.'
          });
        }

        const payload = await parseJSONBody(req).catch(() => ({}));
        const state = getFullAppState();
        const settings = state.settings || {};

        // Find configured or detected cloud backup folder
        let folderPath = resolveWritableCloudPath(payload.folderPath || settings.cloudBackupFolder || '');
        if (!folderPath || !fs.existsSync(folderPath)) {
          // Check standard cloud directories
          const homedir = process.env.USERPROFILE || process.env.HOME || '';
          const candidates = [];
          if (process.platform === 'win32') {
            candidates.push('G:\\My Drive', 'G:\\', path.join(homedir, 'OneDrive'), path.join(homedir, 'Dropbox'));
          } else if (process.platform === 'darwin') {
            const cloudStorage = path.join(homedir, 'Library', 'CloudStorage');
            if (fs.existsSync(cloudStorage)) {
              try {
                for (const entry of fs.readdirSync(cloudStorage)) {
                  candidates.push(path.join(cloudStorage, entry));
                }
              } catch (_) {}
            }
            candidates.push(path.join(homedir, 'Google Drive'), path.join(homedir, 'OneDrive'), path.join(homedir, 'Dropbox'));
          }
          for (const cand of candidates) {
            const resolvedCand = resolveWritableCloudPath(cand);
            if (resolvedCand && fs.existsSync(resolvedCand)) {
              folderPath = resolvedCand;
              break;
            }
          }
        }

        if (!folderPath || !fs.existsSync(folderPath)) {
          return sendJSON(res, 200, {
            success: false,
            reason: 'NO_CLOUD_FOLDER',
            message: 'No cloud drive backup folder configured or found.'
          });
        }

        try {
          // Scan for candidate .db or .json backup files in folderPath
          const files = [];
          const entries = fs.readdirSync(folderPath, { withFileTypes: true });
          const activeDbPath = path.resolve(getDatabasePath());

          for (const entry of entries) {
            if (!entry.isFile()) continue;
            const isDb = entry.name.endsWith('.db');
            const isJson = entry.name.endsWith('.json');
            if (!isDb && !isJson) continue;

            const fullPath = path.join(folderPath, entry.name);
            if (path.resolve(fullPath) === activeDbPath) continue; // Don't sync with active db file
            try {
              const stat = fs.statSync(fullPath);
              const minSize = isDb ? 4096 : 50;
              if (stat.size > minSize) {
                files.push({
                  name: entry.name,
                  filePath: fullPath,
                  mtime: stat.mtimeMs,
                  size: stat.size
                });
              }
            } catch (_) {}
          }

          if (files.length === 0) {
            return sendJSON(res, 200, {
              success: false,
              reason: 'NO_BACKUPS_FOUND',
              message: 'No existing database or JSON backups found in cloud folder.'
            });
          }

          // Pick the newest backup file
          files.sort((a, b) => b.mtime - a.mtime);
          const latestBackup = files[0];

          // Perform Smart Incremental Sync
          const syncResult = smartSyncFromDatabaseFile(latestBackup.filePath);

          // Update settings with last sync details
          const now = new Date();
          updateSettingsTransaction({
            ...settings,
            lastCloudSyncTime: now.toISOString(),
            lastCloudSyncFile: latestBackup.name
          });

          return sendJSON(res, 200, {
            success: true,
            synced: syncResult.totalSynced > 0 || syncResult.isFullRestore,
            totalSynced: syncResult.totalSynced,
            addedOrders: syncResult.addedOrders,
            updatedOrders: syncResult.updatedOrders,
            addedPayments: syncResult.addedPayments,
            addedStockLogs: syncResult.addedStockLogs,
            addedDealers: syncResult.addedDealers,
            isFullRestore: Boolean(syncResult.isFullRestore),
            sourceFile: latestBackup.name,
            timestamp: now.toLocaleString()
          });
        } catch (err) {
          console.error('Smart cloud sync error:', err);
          return sendJSON(res, 500, { success: false, error: err.message });
        }
      }

      // 21. Licensing - Get Status
      if (pathname === '/api/license/status' && method === 'GET') {
        return sendJSON(res, 200, getLicenseStatus());
      }

      // 22. Licensing - Get Machine Hardware ID (HWID)
      if (pathname === '/api/license/hwid' && method === 'GET') {
        return sendJSON(res, 200, { hwid: getMachineHWID() });
      }

      // 23. Licensing - Activate Token
      if (pathname === '/api/license/activate' && method === 'POST') {
        const payload = await parseJSONBody(req);
        try {
          const status = saveLicenseToken(payload.token || payload);
          return sendJSON(res, 200, {
            success: true,
            message: 'License activated successfully!',
            status
          });
        } catch (err) {
          return sendJSON(res, 400, { success: false, error: err.message });
        }
      }

      // 24. Licensing - Deactivate / Transfer License
      if (pathname === '/api/license/deactivate' && method === 'POST') {
        const status = removeLicense();
        return sendJSON(res, 200, {
          success: true,
          message: 'License deactivated on this computer.',
          status
        });
      }

      // 25. Licensing - Synchronize with Cloud Licensing Server
      if (pathname === '/api/license/sync' && method === 'POST') {
        const payload = await parseJSONBody(req).catch(() => ({}));
        const cloudUrl = payload.cloudUrl || process.env.CLOUD_LICENSE_SERVER || '';
        const result = await syncWithCloudServer(cloudUrl);
        return sendJSON(res, 200, result);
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
    normalizedLower.startsWith('/scripts') ||
    normalizedLower.startsWith('/licensing-server') ||
    normalizedLower.startsWith('/scratch') ||
    normalizedLower.startsWith('/electron') ||
    normalizedLower.startsWith('/android') ||
    normalizedLower.startsWith('/dist-electron') ||
    normalizedLower.startsWith('/www') ||
    normalizedLower.startsWith('/node_modules') ||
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
      res.end('<h1>404 Not Found</h1><p>The requested file does not exist on CemSteax server.</p>');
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

export { checkpointDatabase };

export function startServer(port = PORT) {
  const host = process.env.HOST || '0.0.0.0';
  return new Promise((resolve, reject) => {
    server.listen(port, host, () => {
      console.log(`🚀 CemSteax Full-Stack Server running at: http://${host}:${port}`);
      console.log(`📡 REST API Endpoints active at: http://${host}:${port}/api/*`);
      resolve(server);
    });
    server.once('error', (err) => {
      console.error('Server listen error:', err);
      reject(err);
    });
  });
}

export function stopServer() {
  return new Promise((resolve) => {
    if (server.listening) {
      server.close(() => resolve());
    } else {
      resolve();
    }
  });
}

// Auto-start when executed directly from Node CLI (not inside Electron main process)
const isDirectCliRun = process.argv[1] && (
  process.argv[1].endsWith('server.js') ||
  process.argv[1].endsWith('server.mjs')
) && !process.versions.electron;

if (isDirectCliRun) {
  startServer(PORT);
}
