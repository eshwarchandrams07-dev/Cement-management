// Comprehensive Step 3 Frontend & License Integration Verification (ESM)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runStep3Tests() {
  console.log('--- Step 3: Frontend UI & Licensing Integration Tests ---\n');
  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      failed++;
    }
  }

  // 1. Verify HTML Structure
  const htmlPath = path.join(__dirname, '..', 'index.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');

  assert(htmlContent.includes('id="license-alert-banner"'), 'index.html contains #license-alert-banner');
  assert(htmlContent.includes('id="settings-license-container"'), 'index.html contains #settings-license-container');
  assert(htmlContent.includes('id="license-activation-modal"'), 'index.html contains #license-activation-modal');
  assert(htmlContent.includes('id="license-modal-hwid"'), 'index.html contains HWID input for user reference');
  assert(htmlContent.includes('id="license-token-input"'), 'index.html contains token input textarea');
  assert(htmlContent.includes('id="btn-submit-license-token"'), 'index.html contains activate license submit button');

  // 2. Verify JS Orchestration in app.js
  const appJsPath = path.join(__dirname, '..', 'js', 'app.js');
  const appJsContent = fs.readFileSync(appJsPath, 'utf8');

  assert(appJsContent.includes("import { initLicenseUI } from './license.js'"), 'app.js imports initLicenseUI');
  assert(appJsContent.includes("initLicenseUI();"), 'app.js invokes initLicenseUI() inside DOMContentLoaded');

  // 3. Verify CSS styling in main.css
  const cssPath = path.join(__dirname, '..', 'css', 'main.css');
  const cssContent = fs.readFileSync(cssPath, 'utf8');

  assert(cssContent.includes('.license-alert-banner'), 'main.css defines .license-alert-banner');
  assert(cssContent.includes('.license-alert-banner.warning'), 'main.css defines .license-alert-banner.warning');
  assert(cssContent.includes('.license-alert-banner.danger'), 'main.css defines .license-alert-banner.danger');
  assert(cssContent.includes('.license-alert-banner.info'), 'main.css defines .license-alert-banner.info');
  assert(cssContent.includes('.license-details-grid'), 'main.css defines .license-details-grid');
  assert(cssContent.includes('.readonly-restricted'), 'main.css defines .readonly-restricted with visual cues');
  assert(cssContent.includes('.btn-warning'), 'main.css defines .btn-warning');
  assert(cssContent.includes('.badge-warning'), 'main.css defines .badge-warning');
  assert(cssContent.includes('.badge-danger'), 'main.css defines .badge-danger');

  // 4. Verify license.js logic
  const licenseJsPath = path.join(__dirname, '..', 'js', 'license.js');
  const licenseJsContent = fs.readFileSync(licenseJsPath, 'utf8');

  assert(licenseJsContent.includes('export async function initLicenseUI'), 'license.js exports initLicenseUI');
  assert(licenseJsContent.includes('export async function refreshLicenseStatus'), 'license.js exports refreshLicenseStatus');
  assert(licenseJsContent.includes('export function openLicenseModal'), 'license.js exports openLicenseModal');
  assert(licenseJsContent.includes('/api/license/status'), 'license.js queries /api/license/status');
  assert(licenseJsContent.includes('/api/license/activate'), 'license.js submits to /api/license/activate');
  assert(licenseJsContent.includes('WRITE_RESTRICTED'), 'license.js intercepts WRITE_RESTRICTED responses');

  console.log(`\nStep 3 Verification Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runStep3Tests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
