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

// Ed25519 Private Key in PKCS#8 format (Matching the public key embedded in server/licenseGuard.js)
const PRIVATE_KEY_DER_BASE64 = 'MC4CAQAwBQYDK2VwBCIEIPAqBKhjRyilqCqRrMVzngqsJOujN2uMizf2uKSAudKw';
const PUBLIC_KEY_DER_BASE64 = 'MCowBQYDK2VwAyEAJ8zUe1K1E16QksTkR3hEJ2XBMUTHkOKyyUfuNsW6Yw0=';

const privateKey = crypto.createPrivateKey({
  key: Buffer.from(PRIVATE_KEY_DER_BASE64, 'base64'),
  format: 'der',
  type: 'pkcs8'
});

const publicKey = crypto.createPublicKey({
  key: Buffer.from(PUBLIC_KEY_DER_BASE64, 'base64'),
  format: 'der',
  type: 'spki'
});

function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    name: 'Valued Customer',
    hwid: null,
    days: 365,
    plan: 'Normal Plan',
    email: null,
    verify: null,
    trial: false,
    help: false
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--trial' || arg === '-t') {
      options.trial = true;
      options.days = 14;
      options.plan = 'TRIAL';
    }
    else if (arg === '--normal') {
      options.plan = 'Normal Plan (Core Operations)';
    }
    else if (arg === '--pro' || arg === '--ai') {
      options.plan = 'AI + Online Backup Pro';
    }
    else if (arg === '--name' || arg === '-n') options.name = args[++i];
    else if (arg === '--hwid' || arg === '-h') options.hwid = args[++i];
    else if (arg === '--days' || arg === '-d') options.days = parseInt(args[++i], 10);
    else if (arg === '--plan' || arg === '-p') options.plan = args[++i];
    else if (arg === '--email' || arg === '-e') options.email = args[++i];
    else if (arg === '--verify' || arg === '-v') options.verify = args[++i];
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
  --verify, -v   Verify and decode an existing token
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
  if (!options.hwid) {
    console.error('❌ Error: Machine Hardware ID (--hwid) is required.');
    console.error('Run: node scripts/issueLicense.js --help for usage instructions.');
    process.exit(1);
  }

  const isTrial = Boolean(options.trial || (options.plan && options.plan.toLowerCase().includes('trial')));
  const now = Date.now();
  const expiresAt = now + (options.days * 24 * 60 * 60 * 1000);
  const cleanHwid = options.hwid.trim();
  const licenseKey = `${isTrial ? 'TRIAL' : 'CSX'}-${cleanHwid.slice(0, 4).toUpperCase()}-${now.toString(36).toUpperCase()}`;

  const payload = {
    customerName: options.name,
    email: options.email,
    plan: options.plan,
    licenseKey,
    hwid: cleanHwid,
    issuedAt: now,
    expiresAt: expiresAt,
    isTrial,
    maxDevices: 1
  };

  const payloadStr = JSON.stringify(payload);
  const signature = crypto.sign(null, Buffer.from(payloadStr, 'utf8'), privateKey).toString('base64');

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
} else if (options.verify) {
  verifyToken(options.verify);
} else {
  issueLicense(options);
}
