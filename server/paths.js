/**
 * Nandi Traders - Centralized Cross-Platform Storage & Paths Manager
 * 
 * Determines the correct local storage directory:
 * - Packaged Desktop: Standard OS User Data (%APPDATA% on Windows, Application Support on macOS)
 * - Environment Override: process.env.NANDI_DATA_DIR
 * - Local / Portable: ./data (fallback for development)
 */

import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let _cachedDataDir = null;

export function getDataDir() {
  // 1. Explicit environment variable override (never stale across env changes)
  if (process.env.NANDI_DATA_DIR) {
    const dir = path.resolve(process.env.NANDI_DATA_DIR);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  if (_cachedDataDir && fs.existsSync(_cachedDataDir)) {
    return _cachedDataDir;
  }

  // 2. Portable mode flag (keeps data strictly in local app folder)
  if (process.env.PORTABLE_DATA === 'true') {
    const portableDir = path.resolve(__dirname, '../data');
    if (!fs.existsSync(portableDir)) fs.mkdirSync(portableDir, { recursive: true });
    _cachedDataDir = portableDir;
    return portableDir;
  }

  // 3. Desktop / Electron environment detection
  if (process.env.ELECTRON_RUN_AS_NODE || process.versions.electron || process.env.DESKTOP_APP === 'true') {
    const appData = process.env.APPDATA || (
      process.platform === 'darwin'
        ? path.join(os.homedir(), 'Library', 'Application Support')
        : path.join(os.homedir(), '.config')
    );
    const nandiDir = path.join(appData, 'NandiTraders');
    if (!fs.existsSync(nandiDir)) fs.mkdirSync(nandiDir, { recursive: true });
    _cachedDataDir = nandiDir;
    return nandiDir;
  }

  // 4. Default development fallback: local data directory
  const localDataDir = path.resolve(__dirname, '../data');
  if (!fs.existsSync(localDataDir)) {
    fs.mkdirSync(localDataDir, { recursive: true });
  }
  _cachedDataDir = localDataDir;
  return localDataDir;
}

export function getDatabasePath() {
  return path.join(getDataDir(), 'nandi_traders.db');
}

export function getLicenseFilePath() {
  return path.join(getDataDir(), 'license.json');
}

export function getTrialStampPath() {
  return path.join(getDataDir(), '.trial_stamp');
}

export function getInstallInitPath() {
  return path.join(getDataDir(), '.install_init');
}
