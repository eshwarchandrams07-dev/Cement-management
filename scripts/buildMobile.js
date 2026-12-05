import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'www');

console.log('📦 Bundling CemSteax for Android (www/)...');

// 1. Clean output directory
if (fs.existsSync(outDir)) {
  fs.rmSync(outDir, { recursive: true, force: true });
}
fs.mkdirSync(outDir, { recursive: true });

// Helper to recursively copy directories
function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stats = fs.statSync(src);
  if (stats.isDirectory()) {
    if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
    for (const child of fs.readdirSync(src)) {
      if (child.startsWith('.')) continue;
      copyRecursive(path.join(src, child), path.join(dest, child));
    }
  } else {
    fs.copyFileSync(src, dest);
  }
}

// 2. Copy static web assets
copyRecursive(path.join(rootDir, 'index.html'), path.join(outDir, 'index.html'));
copyRecursive(path.join(rootDir, 'css'), path.join(outDir, 'css'));
copyRecursive(path.join(rootDir, 'js'), path.join(outDir, 'js'));
copyRecursive(path.join(rootDir, 'assets'), path.join(outDir, 'assets'));

console.log('✅ Android web bundle created cleanly in www/');

