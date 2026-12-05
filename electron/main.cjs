/**
 * Nandi Traders - Commercial Desktop Application
 * Electron Main Process Orchestrator
 */

const { app, BrowserWindow, Menu, shell, dialog, ipcMain } = require('electron');
const path = require('path');
const http = require('http');
const net = require('net');
const fs = require('fs');
const os = require('os');

// Low-CPU & Hardware Acceleration performance switches for Windows & macOS
try {
  app.commandLine.appendSwitch('js-flags', '--max-old-space-size=512');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('renderer-process-limit', '4');
} catch (_) {}

let mainWindow = null;
let splashWindow = null;
let activeServerPort = 8080;
let isShuttingDownAndBackedUp = false;
let isExitBackupInProgress = false;
let isQuitting = false;
let hasCleanedUpServer = false;
let serverModule = null;

// 1. Single Instance Lock (Prevents database corruption from multiple concurrent runs)
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  console.log('[Electron] Another instance is already running. Focusing existing window.');
  hasCleanedUpServer = true;
  isShuttingDownAndBackedUp = true;
  app.exit(0);
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      createSplashWindow();
      activeServerPort = await findAvailablePort(8080);
      await startBackendServer(activeServerPort);
      createMainWindow(activeServerPort);
      setupAppMenu(activeServerPort);
      setupIpcHandlers();
    } catch (err) {
      if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.destroy();
      }
      console.error('[Electron] Failed to start application:', err);
      dialog.showErrorBox('CEMSTEX Startup Error', `Could not start local server:\n${err.message}`);
      app.quit();
    }
  });

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      isShuttingDownAndBackedUp = false;
      isExitBackupInProgress = false;
      if (!serverModule) {
        hasCleanedUpServer = false;
        activeServerPort = await findAvailablePort(activeServerPort || 8080);
        await startBackendServer(activeServerPort);
      }
      createMainWindow(activeServerPort);
    }
  });
}

/**
 * Find an available local TCP port starting from desiredPort
 */
function findAvailablePort(desiredPort) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(desiredPort, '127.0.0.1', () => {
      server.once('close', () => resolve(desiredPort));
      server.close();
    });
    server.on('error', () => {
      // Port in use, find an ephemeral port
      const fallbackServer = net.createServer();
      fallbackServer.listen(0, '127.0.0.1', () => {
        const port = fallbackServer.address().port;
        fallbackServer.once('close', () => resolve(port));
        fallbackServer.close();
      });
    });
  });
}

function isAutoBackupConfigEnabled(cfg) {
  if (!cfg || !cfg.folderPath) return false;
  if (cfg.autoBackup !== undefined) return Boolean(cfg.autoBackup);
  return cfg.enabled !== false;
}

function isAllowedExternalUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch (_) {
    return false;
  }
}

/**
 * Start the local Node.js backend server directly in-process
 */
async function startBackendServer(port) {
  const userDataPath = app.getPath('userData');
  console.log(`[Electron] Initializing server on port ${port} with data dir: ${userDataPath}`);

  process.env.PORT = String(port);
  process.env.NANDI_DATA_DIR = userDataPath;
  process.env.DESKTOP_APP = 'true';

  const serverPath = path.join(__dirname, '..', 'server', 'server.js');
  const serverUrl = require('url').pathToFileURL(serverPath).href;
  serverModule = await import(serverUrl);

  const bindHost = process.env.LAN_MODE === 'true' ? '0.0.0.0' : '127.0.0.1';
  if (serverModule && serverModule.startServer) {
    await serverModule.startServer(port, bindHost);
  }
  console.log(`[Electron] In-process backend server ready on http://${bindHost}:${port}`);
}

/**
 * Create the splash cover window showcasing CEMSTEX
 */
function createSplashWindow() {
  try {
    splashWindow = new BrowserWindow({
      width: 440,
      height: 440,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: false,
      center: true,
      hasShadow: true,
      show: true,
      icon: path.join(__dirname, '..', 'assets', 'cemstex_cover.png'),
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: true
      }
    });

    splashWindow.loadFile(path.join(__dirname, 'splash.html'));
  } catch (err) {
    console.warn('[Electron] Could not launch splash window:', err.message);
  }
}

/**
 * Create the main application window
 */
function createMainWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 850,
    minWidth: 1024,
    minHeight: 700,
    title: 'CEMSTEX - Your Trade, Simplified',
    backgroundColor: '#000000',
    icon: path.join(__dirname, '..', 'assets', 'cemstex_cover.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: true,
      v8CacheOptions: 'code'
    }
  });

  const localOrigin = `http://127.0.0.1:${port}`;
  mainWindow.loadURL(localOrigin);

  const showMainSafely = () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.destroy();
      splashWindow = null;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.maximize();
      mainWindow.show();
    }
  };

  let readyShown = false;
  mainWindow.once('ready-to-show', () => {
    readyShown = true;
    // Graceful transition from CEMSTEX splash cover to maximized ERP cockpit
    setTimeout(showMainSafely, 900);
  });

  mainWindow.webContents.once('did-fail-load', (_, errorCode, errorDesc) => {
    console.error(`[Electron] Failed to load UI (${errorCode}): ${errorDesc}`);
    showMainSafely();
  });

  // Fallback timeout in case ready-to-show is delayed
  setTimeout(() => {
    if (!readyShown) showMainSafely();
  }, 8000);

  // Prevent renderer navigation away from local desktop UI
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(localOrigin)) {
      event.preventDefault();
      if (isAllowedExternalUrl(targetUrl)) {
        shell.openExternal(targetUrl);
      }
    }
  });

  // Open external links in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('close', async (e) => {
    if (isShuttingDownAndBackedUp) {
      return;
    }

    if (isExitBackupInProgress) {
      e.preventDefault();
      return;
    }

    const configPath = path.join(app.getPath('userData'), 'cloud_backup_config.json');
    let config = null;
    try {
      if (fs.existsSync(configPath)) {
        config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      }
    } catch (_) {}

    if (!isAutoBackupConfigEnabled(config)) {
      if (process.platform === 'darwin' && !isQuitting) {
        return;
      }
      e.preventDefault();
      isShuttingDownAndBackedUp = true;
      await cleanupServer();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.destroy();
      }
      app.quit();
      return;
    }

    // Halt close once to let backup finish cleanly
    e.preventDefault();
    isExitBackupInProgress = true;

    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        await mainWindow.webContents.executeJavaScript(`
          (function() {
            let el = document.getElementById('closing-backup-overlay');
            if (!el) {
              el = document.createElement('div');
              el.id = 'closing-backup-overlay';
              el.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;background:rgba(10,12,16,0.92);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);z-index:9999999;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-app-region:no-drag;user-select:none;';
              el.innerHTML = \`
                <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.15);padding:36px 44px;border-radius:20px;text-align:center;box-shadow:0 25px 60px rgba(0,0,0,0.7);max-width:440px;width:90%;">
                  <div style="font-size:52px;margin-bottom:14px;animation:closingCloudPulse 1.8s infinite ease-in-out;">☁️</div>
                  <h2 style="font-size:21px;font-weight:700;margin-bottom:8px;color:#ffffff;letter-spacing:-0.3px;">Backing Up to Drive</h2>
                  <p style="font-size:13px;color:#94a3b8;line-height:1.55;margin-bottom:22px;">Saving transactions, ledgers, and stocks safely before closing. Please do not turn off your computer...</p>
                  <div style="width:100%;height:6px;background:rgba(255,255,255,0.1);border-radius:99px;overflow:hidden;position:relative;">
                    <div style="width:40%;height:100%;background:linear-gradient(90deg,#0ea5e9,#6366f1);border-radius:99px;animation:closingIndeterminate 1.4s infinite ease-in-out;"></div>
                  </div>
                </div>
                <style>
                  @keyframes closingCloudPulse { 0%,100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.08); opacity: 0.85; } }
                  @keyframes closingIndeterminate { 0% { margin-left: -40%; width: 40%; } 50% { margin-left: 35%; width: 55%; } 100% { margin-left: 100%; width: 40%; } }
                </style>
              \`;
              document.body.appendChild(el);
            }
            el.style.display = 'flex';
          })();
        `);
      }
    } catch (_) {}

    try {
      console.log('[Electron] Taking time to backup database to Drive before closing...');
      const backupPromise = postToServer('/api/backup/cloud-now', {
        folderPath: config.folderPath,
        businessName: config.businessName,
        onClose: true
      });
      const timeoutPromise = new Promise(resolve => setTimeout(() => resolve({ success: false, timeout: true }), 10000));
      const res = await Promise.race([backupPromise, timeoutPromise]);
      if (res && res.success) {
        console.log('[Electron] Exit cloud backup successfully completed:', res.filename);
      } else if (res && res.timeout) {
        console.warn('[Electron] Exit backup timed out after 10s, closing safely.');
      } else {
        console.warn('[Electron] Exit backup completed with note:', res?.error || res?.message);
      }
    } catch (err) {
      console.warn('[Electron] Exit backup error:', err.message);
    }

    isShuttingDownAndBackedUp = true;
    isExitBackupInProgress = false;
    if (process.platform === 'darwin' && !isQuitting) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.destroy();
      }
      return;
    }

    await cleanupServer();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.destroy();
    }
    app.quit();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/**
 * Setup Desktop Application Menus
 */
function setupAppMenu(port) {
  const isMac = process.platform === 'darwin';

  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    }] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'New Customer Order',
          accelerator: 'CmdOrCtrl+N',
          click: () => {
            mainWindow?.webContents.executeJavaScript(`
              document.getElementById('btn-open-new-order-modal')?.click();
            `);
          }
        },
        {
          label: 'Inward Stock Entry',
          accelerator: 'CmdOrCtrl+I',
          click: () => {
            mainWindow?.webContents.executeJavaScript(`
              if (window.openInwardStockModal) window.openInwardStockModal();
              else document.getElementById('btn-open-inward-modal')?.click();
            `);
          }
        },
        { type: 'separator' },
        {
          label: 'Open Business Data Directory',
          click: () => {
            shell.openPath(app.getPath('userData'));
          }
        },
        { type: 'separator' },
        {
          label: 'Print Active Invoice / View',
          accelerator: 'CmdOrCtrl+P',
          click: async () => {
            if (!mainWindow) return;
            try {
              const printedViaModal = await mainWindow.webContents.executeJavaScript(`
                Boolean(document.querySelector('#invoice-modal.active, #monthly-sales-modal.active, #dealer-statement-modal.active') && (window.print(), true))
              `);
              if (!printedViaModal) {
                mainWindow.webContents.print();
              }
            } catch (_) {
              mainWindow.webContents.print();
            }
          }
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'License & Subscription',
      submenu: [
        {
          label: 'Activate / Renew License Key...',
          click: () => {
            mainWindow?.webContents.executeJavaScript(`
              if (window.openLicenseModal) window.openLicenseModal();
              else document.getElementById('btn-open-activate-modal')?.click();
            `);
          }
        },
        {
          label: 'Check Online Renewal',
          click: () => {
            mainWindow?.webContents.executeJavaScript(`
              document.getElementById('btn-sync-cloud-license')?.click();
            `);
          }
        },
        { type: 'separator' },
        {
          label: 'Subscription Settings',
          click: () => {
            mainWindow?.webContents.executeJavaScript(`
              document.querySelector('[data-tab="settings"]')?.click();
            `);
          }
        }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About CemSteax',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About CemSteax',
              message: 'CemSteax - Cement Business Management Platform',
              detail: `Version: ${app.getVersion()}\nSecure Local SQLite Database: node:sqlite\nUser Data Directory: ${app.getPath('userData')}\n\n© 2026 CemSteax. All rights reserved.`
            });
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

/**
 * Setup IPC handlers between renderer and main process
 */
function setupIpcHandlers() {
  ipcMain.handle('open-data-folder', () => {
    shell.openPath(app.getPath('userData'));
    return true;
  });

  ipcMain.handle('open-external', (_, url) => {
    if (!isAllowedExternalUrl(url)) {
      return { success: false, error: 'Blocked unsafe external URL protocol' };
    }
    shell.openExternal(url);
    return { success: true };
  });

  ipcMain.handle('get-server-port', () => {
    return activeServerPort;
  });

  ipcMain.handle('save-pdf', async (_, { defaultFilename, landscape }) => {
    try {
      if (!mainWindow) return { success: false, error: 'Main window not available' };

      const rawBase = path.basename(String(defaultFilename || 'report.pdf')).replace(/[\0<>:"/\\|?*]/g, '_');
      const safeFilename = rawBase.toLowerCase().endsWith('.pdf') ? rawBase : `${rawBase}.pdf`;
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Save PDF Report',
        defaultPath: path.join(app.getPath('downloads'), safeFilename),
        filters: [{ name: 'PDF Document (*.pdf)', extensions: ['pdf'] }]
      });

      if (canceled || !filePath) {
        return { success: false, canceled: true };
      }

      // Generate pristine, 100% vector PDF using Chromium's native engine
      const pdfBuffer = await mainWindow.webContents.printToPDF({
        landscape: Boolean(landscape),
        pageSize: 'A4',
        printBackground: true,
        preferCSSPageSize: true
      });

      await fs.promises.writeFile(filePath, pdfBuffer);
      return { success: true, filePath };
    } catch (err) {
      console.error('[Electron] Failed to export PDF:', err);
      return { success: false, error: err.message };
    }
  });

  // --- Cloud Drive Auto-Backup Handlers ---
  ipcMain.handle('select-backup-folder', async () => {
    try {
      if (!mainWindow) return { canceled: true };
      const res = await dialog.showOpenDialog(mainWindow, {
        title: 'Select Google Drive, OneDrive, or Cloud Backup Folder',
        properties: ['openDirectory', 'createDirectory']
      });
      if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
        return { canceled: true };
      }
      let selectedFolder = res.filePaths[0];
      const myDrive = path.join(selectedFolder, 'My Drive');
      if (fs.existsSync(myDrive)) {
        selectedFolder = myDrive;
      }
      return { canceled: false, folderPath: selectedFolder };
    } catch (err) {
      console.error('[Electron] Failed to select folder:', err);
      return { canceled: true, error: err.message };
    }
  });

  ipcMain.handle('detect-cloud-folders', () => {
    const homedir = os.homedir();
    const detected = [];

    try {
      if (process.platform === 'win32') {
        const userProfile = process.env.USERPROFILE || homedir;

        // 1. Google Drive (Google Drive for Desktop standard virtual drive or folder)
        const gDrives = ['G:\\My Drive', 'G:\\', 'H:\\My Drive', path.join(userProfile, 'Google Drive')];
        for (const gd of gDrives) {
          if (fs.existsSync(gd)) {
            detected.push({ name: 'Google Drive', path: gd });
            break;
          }
        }

        // 2. Microsoft OneDrive
        const oneDrive = process.env.OneDrive || path.join(userProfile, 'OneDrive');
        if (fs.existsSync(oneDrive)) detected.push({ name: 'OneDrive', path: oneDrive });

        // 3. Dropbox
        const dropbox = path.join(userProfile, 'Dropbox');
        if (fs.existsSync(dropbox)) detected.push({ name: 'Dropbox', path: dropbox });
      } else if (process.platform === 'darwin') {
        const cloudStorage = path.join(homedir, 'Library', 'CloudStorage');
        if (fs.existsSync(cloudStorage)) {
          try {
            const items = fs.readdirSync(cloudStorage);
            for (const item of items) {
              const fullPath = path.join(cloudStorage, item);
              const lower = item.toLowerCase();
              if (lower.includes('google')) {
                const myDrive = path.join(fullPath, 'My Drive');
                if (fs.existsSync(myDrive)) {
                  detected.push({ name: 'Google Drive', path: myDrive });
                } else {
                  detected.push({ name: 'Google Drive', path: fullPath });
                }
              } else if (lower.includes('onedrive')) {
                detected.push({ name: 'OneDrive', path: fullPath });
              } else if (lower.includes('dropbox')) {
                detected.push({ name: 'Dropbox', path: fullPath });
              }
            }
          } catch (_) {}
        }

        const macGDrive = path.join(homedir, 'Google Drive');
        if (fs.existsSync(macGDrive) && !detected.some(d => d.name === 'Google Drive')) {
          detected.push({ name: 'Google Drive', path: macGDrive });
        }
        const macOneDrive = path.join(homedir, 'OneDrive');
        if (fs.existsSync(macOneDrive) && !detected.some(d => d.name === 'OneDrive')) {
          detected.push({ name: 'OneDrive', path: macOneDrive });
        }
        const macDropbox = path.join(homedir, 'Dropbox');
        if (fs.existsSync(macDropbox) && !detected.some(d => d.name === 'Dropbox')) {
          detected.push({ name: 'Dropbox', path: macDropbox });
        }
      }
    } catch (e) {
      console.warn('[Electron] Cloud folder detection warning:', e.message);
    }

    return detected;
  });

  ipcMain.handle('open-folder', async (_, folderPath) => {
    try {
      if (folderPath && fs.existsSync(folderPath) && fs.statSync(folderPath).isDirectory()) {
        await shell.openPath(folderPath);
        return { success: true };
      }
      return { success: false, error: 'Folder does not exist' };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('backup-to-folder', async (_, { folderPath, businessName }) => {
    try {
      if (!folderPath) throw new Error('No destination backup folder specified');
      let targetFolder = folderPath;
      const myDrive = path.join(targetFolder, 'My Drive');
      if (fs.existsSync(myDrive)) targetFolder = myDrive;

      const res = await postToServer('/api/backup/cloud-now', { folderPath: targetFolder, businessName });
      if (!res || !res.success) {
        return { success: false, error: res?.error || res?.message || 'Server backup rejected' };
      }

      // Save config locally for exit hook
      const configPath = path.join(app.getPath('userData'), 'cloud_backup_config.json');
      try {
        fs.writeFileSync(configPath, JSON.stringify({
          folderPath: targetFolder,
          businessName,
          lastBackupFile: res.filename,
          lastBackupTime: new Date().toISOString(),
          autoBackup: true,
          enabled: true
        }, null, 2));
      } catch (_) {}

      return res;
    } catch (err) {
      console.error('[Electron] Backup to folder failed:', err);
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('save-cloud-backup-config', async (_, config) => {
    try {
      const configPath = path.join(app.getPath('userData'), 'cloud_backup_config.json');
      const cleanConfig = { ...(config || {}) };
      if (cleanConfig.folderPath) {
        const myDrive = path.join(cleanConfig.folderPath, 'My Drive');
        if (fs.existsSync(myDrive)) cleanConfig.folderPath = myDrive;
      }
      fs.writeFileSync(configPath, JSON.stringify(cleanConfig, null, 2));
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // Helper: Post to internal backend server
  function postToServer(endpoint, data) {
    return new Promise((resolve, reject) => {
      const payload = JSON.stringify(data || {});
      const req = http.request({
        hostname: '127.0.0.1',
        port: activeServerPort,
        path: endpoint,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (_) {
            resolve({ success: res.statusCode === 200, body });
          }
        });
      });
      req.on('error', reject);
      req.write(payload);
      req.end();
    });
  }

  // System Transfer & Cloud Recovery Handlers
  ipcMain.handle('select-backup-file', async () => {
    try {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: 'Select Cement ERP Backup File to Recover',
        properties: ['openFile'],
        filters: [
          { name: 'Cement ERP Backups (*.db, *.json)', extensions: ['db', 'json'] },
          { name: 'SQLite Databases (*.db)', extensions: ['db'] },
          { name: 'JSON Backups (*.json)', extensions: ['json'] },
          { name: 'All Files (*.*)', extensions: ['*'] }
        ]
      });
      if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
        return { canceled: true };
      }
      return { canceled: false, filePath: res.filePaths[0] };
    } catch (err) {
      return { canceled: true, error: err.message };
    }
  });

  ipcMain.handle('scan-cloud-backups', async (_, folderPath) => {
    try {
      return await postToServer('/api/backup/scan-cloud-backups', { folderPath });
    } catch (err) {
      return { success: false, error: err.message, backups: [] };
    }
  });

  ipcMain.handle('inspect-backup-file', async (_, filePath) => {
    try {
      return await postToServer('/api/backup/inspect', { filePath });
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('recover-from-file', async (_, options) => {
    try {
      return await postToServer('/api/backup/recover', options);
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('smart-sync-cloud', async (_, options) => {
    try {
      return await postToServer('/api/backup/smart-sync', options || {});
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
}

/**
 * Graceful App Exit - terminate backend server
 */
async function cleanupServer() {
  if (hasCleanedUpServer) return;
  hasCleanedUpServer = true;

  try {
    if (!isShuttingDownAndBackedUp) {
      const configPath = path.join(app.getPath('userData'), 'cloud_backup_config.json');
      if (fs.existsSync(configPath)) {
        const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        if (isAutoBackupConfigEnabled(cfg)) {
          let destFolder = cfg.folderPath;
          const myDrive = path.join(destFolder, 'My Drive');
          if (fs.existsSync(myDrive)) destFolder = myDrive;

          if (fs.existsSync(destFolder)) {
            const sourceDb = path.join(app.getPath('userData'), 'nandi_traders.db');
            if (fs.existsSync(sourceDb)) {
              if (serverModule && typeof serverModule.checkpointDatabase === 'function') {
                serverModule.checkpointDatabase();
              }
              const now = new Date();
              const pad = (n) => String(n).padStart(2, '0');
              const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
              const safeName = (cfg.businessName || 'Cement_Business').replace(/[^a-zA-Z0-9_-]/g, '_');
              const targetFile = path.join(destFolder, `${safeName}_AutoBackup_${datePart}.db`);
              fs.copyFileSync(sourceDb, targetFile);
              console.log('[Electron] Auto-backup successfully saved to cloud folder on exit:', targetFile);
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn('[Electron] Auto-backup on exit warning:', err.message);
  }

  if (serverModule && serverModule.stopServer) {
    console.log('[Electron] Terminating backend server cleanly...');
    try {
      await serverModule.stopServer();
    } catch (err) {
      console.warn('[Electron] Server stop warning:', err.message);
    }
    serverModule = null;
  }
}

app.on('before-quit', () => {
  isQuitting = true;
  cleanupServer();
});
app.on('will-quit', () => {
  isQuitting = true;
  cleanupServer();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
