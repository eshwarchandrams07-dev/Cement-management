/**
 * Nandi Traders - Secure Electron Preload Script
 * Exposes a sandboxed desktopAPI to the frontend via contextBridge.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  isDesktop: true,
  platform: process.platform,
  openDataFolder: () => ipcRenderer.invoke('open-data-folder'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  getServerPort: () => ipcRenderer.invoke('get-server-port'),
  savePdf: (options) => ipcRenderer.invoke('save-pdf', options),
  selectBackupFolder: () => ipcRenderer.invoke('select-backup-folder'),
  detectCloudFolders: () => ipcRenderer.invoke('detect-cloud-folders'),
  openFolder: (folderPath) => ipcRenderer.invoke('open-folder', folderPath),
  backupToFolder: (options) => ipcRenderer.invoke('backup-to-folder', options),
  saveCloudBackupConfig: (config) => ipcRenderer.invoke('save-cloud-backup-config', config),
  selectBackupFile: () => ipcRenderer.invoke('select-backup-file'),
  scanCloudBackups: (folderPath) => ipcRenderer.invoke('scan-cloud-backups', folderPath),
  inspectBackupFile: (filePath) => ipcRenderer.invoke('inspect-backup-file', filePath),
  recoverFromFile: (options) => ipcRenderer.invoke('recover-from-file', options),
  smartSyncCloud: (options) => ipcRenderer.invoke('smart-sync-cloud', options)
});
