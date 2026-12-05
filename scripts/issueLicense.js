#!/usr/bin/env node
/**
 * Nandi Traders - Commercial License Generator & Admin CLI
 * 
 * Usage:
 *   node scripts/issueLicense.js --name "Sri Balaji Traders" --hwid "<HWID>" --days 365
 *   node scripts/issueLicense.js --verify '<TOKEN_JSON>'
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read signing key strictly from environment (or --key-file), never hardcoded in source control.
const PUBLIC_KEY_DER_BASE64 = process.env.LICENSE_PUBLIC_KEY || 'MCowBQYDK2VwAyEAJ8zUe1K1E16QksTkR3hEJ2XBMUTHkOKyyUfuNsW6Yw0=';

const publicKey = crypto.createPublicKey({
  key: Buffer.from(PUBLIC_KEY_DER_BASE64, 'base64'),
  format: 'der',
  type: 'spki'
});

function loadPrivateKey(keyFileOption) {
  let raw = (process.env.LICENSE_PRIVATE_KEY || '').trim();
  const keyPath = keyFileOption || process.env.LICENSE_PRIVATE_KEY_PATH || '';
  if (!raw && keyPath) {
    if (!fs.existsSync(keyPath)) {
      console.error(`❌ Error: Private key file not found at ${keyPath}`);
      process.exit(1);
    }
    raw = fs.readFileSync(keyPath, 'utf8').trim();
  }
  if (!raw) {
    console.error('❌ Error: LICENSE_PRIVATE_KEY environment variable (or --key-file <path>) is required to sign licenses.');
    console.error('   Generate a new Ed25519 keypair with: node scripts/issueLicense.js --generate-keypair');
    process.exit(1);
  }
  if (raw.includes('-----BEGIN')) {
    return crypto.createPrivateKey(raw);
  }
  return crypto.createPrivateKey({
    key: Buffer.from(raw.replace(/\s+/g, ''), 'base64'),
    format: 'der',
    type: 'pkcs8'
  });
}

function generateNewKeypair() {
  const { publicKey: pub, privateKey: priv } = crypto.generateKeyPairSync('ed25519');
  const privDerBase64 = priv.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const pubDerBase64 = pub.export({ format: 'der', type: 'spki' }).toString('base64');
  console.log('\n🔐 New Ed25519 License Keypair Generated:');
  console.log('------------------------------------------------------');
  console.log('LICENSE_PRIVATE_KEY (keep secret, set via env / wrangler secret):\n' + privDerBase64);
  console.log('\nLICENSE_PUBLIC_KEY (embed in server/licenseGuard.js & env):\n' + pubDerBase64);
  console.log('------------------------------------------------------\n');
}

function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    name: 'Valued Customer',
    hwid: null,
    days: 365,
    daysExplicitlySet: false,
    plan: 'Normal Plan',
    planMode: null,
    email: null,
    verify: null,
    keyFile: null,
    trial: false,
    generateKeypair: false,
    help: false
  };

  const requireArgValue = (flag, idx) => {
    if (idx + 1 >= args.length) {
      console.error(`❌ Error: Missing value for ${flag}`);
      process.exit(1);
    }
    return args[idx + 1];
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--trial' || arg === '-t') {
      if (options.planMode && options.planMode !== 'trial') {
        console.error('❌ Error: --trial cannot be combined with --normal or --pro.');
        process.exit(1);
      }
      options.trial = true;
      options.planMode = 'trial';
      if (!options.daysExplicitlySet) options.days = 14;
      options.plan = 'TRIAL';
    }
    else if (arg === '--normal') {
      if (options.trial) {
        console.error('❌ Error: --normal cannot be combined with --trial.');
        process.exit(1);
      }
      options.planMode = 'normal';
      options.plan = 'Normal Plan (Core Operations)';
    }
    else if (arg === '--pro' || arg === '--ai') {
      if (options.trial) {
        console.error('❌ Error: --pro cannot be combined with --trial.');
        process.exit(1);
      }
      options.planMode = 'pro';
      options.plan = 'AI + Online Backup Pro';
    }
    else if (arg === '--name' || arg === '-n') options.name = requireArgValue(arg, i++);
    else if (arg === '--hwid' || arg === '-h') options.hwid = requireArgValue(arg, i++);
    else if (arg === '--days' || arg === '-d') {
      const rawDays = requireArgValue(arg, i++);
      const parsedDays = Number(rawDays);
      if (!Number.isFinite(parsedDays) || parsedDays <= 0) {
        console.error(`❌ Error: --days must be a positive integer (got "${rawDays}").`);
        process.exit(1);
      }
      options.days = Math.floor(parsedDays);
      options.daysExplicitlySet = true;
    }
    else if (arg === '--plan' || arg === '-p') options.plan = requireArgValue(arg, i++);
    else if (arg === '--email' || arg === '-e') options.email = requireArgValue(arg, i++);
    else if (arg === '--verify' || arg === '-v') options.verify = requireArgValue(arg, i++);
    else if (arg === '--key-file' || arg === '-k') options.keyFile = requireArgValue(arg, i++);
    else if (arg === '--generate-keypair') options.generateKeypair = true;
    else if (arg === '--help') options.help = true;
  }

  return options;
}

function printUsage() {
  console.log(`
🛡️  NANDI TRADERS - COMMERCIAL LICENSE GENERATOR CLI

1. Issue a Normal Plan (Core Operations - Billing, Ledgers, Stock, WhatsApp):
   node scripts/issueLicense.js --name "Sri Balaji Traders" --hwid "<HWID>" --normal
   node scripts/issueLicense.js --name "Sri Balaji Traders" --hwid "<HWID>" --days 365 --plan "Normal Plan"

2. Issue an AI + Online Backup Plan (Full Pro - AI Copilot + Google Drive/OneDrive Sync):
   node scripts/issueLicense.js --name "Sri Balaji Traders" --hwid "<HWID>" --pro
   node scripts/issueLicense.js --name "Sri Balaji Traders" --hwid "<HWID>" --days 365 --plan "AI + Online Backup Pro"

3. Issue a TRIAL License (All features unlocked for customer evaluation):
   node scripts/issueLicense.js --name "Sri Balaji Traders" --hwid "<HWID>" --trial

4. Verify an existing license key token:
   node scripts/issueLicense.js --verify '{"payload": ... , "signature": ...}'

Options:
  --normal       Issue "Normal Plan (Core Operations)" (AI and Cloud Backup locked)
  --pro, --ai    Issue "AI + Online Backup Pro" (All features unlocked)
  --trial, -t    Generate a TRIAL license (Sets days=14 and unlocks all features)
  --name, -n     Customer / Shop Name (Required)
  --hwid, -h     64-character PC Hardware Fingerprint (Required)
  --days, -d     Subscription validity in days (Default: 365, or 14 with --trial)
  --plan, -p     Custom subscription tier name
  --email, -e    Customer email address (Optional)
  --key-file,-k  Path to PKCS#8 private key file (or set LICENSE_PRIVATE_KEY env)
  --verify, -v   Verify and decode an existing token
  --generate-keypair Generate a fresh Ed25519 keypair for key rotation
  --help         Show this help message
`);
}

function verifyToken(tokenString) {
  try {
    let token = typeof tokenString === 'string' ? JSON.parse(tokenString) : tokenString;
    if (!token.payload || !token.signature) {
      console.error('❌ Error: Invalid token structure. Must contain "payload" and "signature".');
      process.exit(1);
    }

    const payloadStr = JSON.stringify(token.payload);
    const signatureBuf = Buffer.from(token.signature, 'base64');
    const isValid = crypto.verify(null, Buffer.from(payloadStr, 'utf8'), publicKey, signatureBuf);

    if (isValid) {
      console.log('✅ SIGNATURE VERIFIED: This license key was authentically issued by CemSteax.');
      console.log('\nDecoded License Details:');
      console.log(`  Licensee:     ${token.payload.customerName}`);
      console.log(`  Plan:         ${token.payload.plan}`);
      console.log(`  Hardware ID:  ${token.payload.hwid}`);
      console.log(`  Type:         ${token.payload.isTrial ? '⏳ TRIAL' : 'Commercial Subscription'}`);
      console.log(`  Issued:       ${new Date(token.payload.issuedAt).toLocaleString()}`);
      console.log(`  Expires:      ${new Date(token.payload.expiresAt).toLocaleString()}`);
      const isExpired = Date.now() > token.payload.expiresAt;
      console.log(`  Status:       ${isExpired ? '❌ EXPIRED' : '✅ ACTIVE'}`);
    } else {
      console.error('❌ SIGNATURE INVALID: Token has been modified, tampered with, or signed by an unknown key.');
      process.exit(1);
    }
  } catch (err) {
    console.error('❌ Error verifying token:', err.message);
    process.exit(1);
  }
}

function issueLicense(options) {
  const cleanHwid = String(options.hwid || '').trim();
  if (!cleanHwid) {
    console.error('❌ Error: Machine Hardware ID (--hwid) is required.');
    console.error('Run: node scripts/issueLicense.js --help for usage instructions.');
    process.exit(1);
  }

  const signingKey = loadPrivateKey(options.keyFile);
  const isTrial = Boolean(options.trial || (options.plan && /\btrial\b/i.test(options.plan)));
  const now = Date.now();
  const expiresAt = now + (options.days * 24 * 60 * 60 * 1000);
  const licenseKey = `${isTrial ? 'TRIAL' : 'CSX'}-${cleanHwid.slice(0, 4).toUpperCase()}-${now.toString(36).toUpperCase()}`;

  const payload = {
    customerName: String(options.name || 'Valued Customer').trim(),
    email: options.email ? String(options.email).trim() : null,
    plan: String(options.plan || 'Normal Plan').trim(),
    licenseKey,
    hwid: cleanHwid,
    issuedAt: now,
    expiresAt: expiresAt,
    isTrial,
    maxDevices: 1
  };

  const payloadStr = JSON.stringify(payload);
  const signature = crypto.sign(null, Buffer.from(payloadStr, 'utf8'), signingKey).toString('base64');

  const tokenObject = {
    payload,
    signature
  };

  console.log('\n======================================================');
  console.log(isTrial ? '       🛡️  TRIAL LICENSE KEY ISSUED' : '       🛡️  COMMERCIAL LICENSE KEY ISSUED');
  console.log('======================================================');
  console.log(`Licensee Shop:   ${payload.customerName}`);
  console.log(`Subscription:    ${payload.plan}`);
  console.log(`Hardware ID:     ${payload.hwid}`);
  console.log(`Valid Duration:  ${options.days} days`);
  console.log(`License Type:    ${isTrial ? 'TRIAL' : 'Commercial Paid'}`);
  console.log(`Issued Date:     ${new Date(now).toLocaleDateString()}`);
  console.log(`Expiration Date: ${new Date(expiresAt).toLocaleDateString()}`);
  console.log('======================================================\n');

  console.log('🔑 LICENSE TOKEN (Send this to customer to paste in Activation Modal):');
  console.log('------------------------------------------------------');
  console.log(JSON.stringify(tokenObject));
  console.log('------------------------------------------------------\n');

  return tokenObject;
}

// Main execution
const options = parseArgs();

if (options.help) {
  printUsage();
} else if (options.generateKeypair) {
  generateNewKeypair();
} else if (options.verify) {
  verifyToken(options.verify);
} else {
  issueLicense(options);
}
