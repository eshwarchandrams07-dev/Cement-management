# Nandi Traders - Cloud Licensing & Webhook Server

A serverless, zero-maintenance licensing API designed to run on the **Cloudflare Workers Free Tier ($0.00/month)**.

## Key Features

1. **Cryptographic Ed25519 Signing**: Every license is signed using an elliptic curve private key. The desktop app verifies it offline using the embedded public key.
2. **Hardware ID (HWID) Locking**: Licenses are cryptographically bound to the customer's PC motherboard and network interfaces to prevent unauthorized copying.
3. **Machine Transfer Support**: Allows legitimate customers to migrate their license to a new PC while invalidating the old machine.
4. **Automated Payment Webhooks**:
   - **Razorpay**: Instantly generates and stores a license when a customer pays via UPI, NetBanking, or Card.
   - **Stripe**: Handles `checkout.session.completed` for international cards.
5. **Zero Infrastructure Cost**: Fits completely inside Cloudflare's free quota of 100,000 requests per day.

---

## 1. Quick Deploy to Cloudflare Workers ($0/month)

### Prerequisites
- Install Wrangler (Cloudflare CLI):
  ```bash
  npm install -g wrangler
  ```
- Login to your free Cloudflare account:
  ```bash
  npx wrangler login
  ```

### Deployment Steps
1. Navigate to the `licensing-server` folder:
   ```bash
   cd licensing-server
   ```
2. Set your private key securely in Cloudflare:
   ```bash
   npx wrangler secret put LICENSE_PRIVATE_KEY
   # When prompted, paste your Ed25519 PKCS#8 base64 private key
   ```
3. Set your admin API key:
   ```bash
   npx wrangler secret put ADMIN_API_KEY
   # Enter any strong password, e.g. "nandi_super_secret_2026"
   ```
4. Deploy the worker:
   ```bash
   npx wrangler deploy
   ```
   You will receive your live worker URL, for example:
   `https://nandi-licensing-worker.yourname.workers.dev`

---

## 2. API Endpoints

### `POST /api/license/issue` (Admin Only)
Generate a signed license key for a customer.

**Headers:**
- `Authorization: Bearer <YOUR_ADMIN_API_KEY>`
- `Content-Type: application/json`

**Body:**
```json
{
  "customerName": "Sri Balaji Cement Mart",
  "email": "balaji@example.com",
  "plan": "Commercial Annual",
  "hwid": "bb789ce8bacd6b53bb789ce8bacd6b53bb789ce8bacd6b53bb789ce8bacd6b53",
  "durationDays": 365,
  "maxDevices": 1
}
```

**Response:**
```json
{
  "success": true,
  "token": {
    "payload": { ... },
    "signature": "..."
  }
}
```

---

### `POST /api/license/verify` (Public / Client App)
Verifies the cryptographic validity of an installed license or checks if an online renewal has occurred.

**Body:**
```json
{
  "hwid": "bb789ce8bacd6b53bb789ce8bacd6b53bb789ce8bacd6b53bb789ce8bacd6b53",
  "token": { ... }
}
```

---

### `POST /api/license/transfer`
Moves an active license from an old PC to a new PC.

**Body:**
```json
{
  "oldHwid": "<OLD_HWID>",
  "newHwid": "<NEW_HWID>",
  "transferSecret": "nandi_transfer_secret_2026"
}
```

---

### `POST /api/webhook/razorpay`
Automatic subscription renewal webhook. Point your Razorpay Dashboard webhook URL to:
`https://nandi-licensing-worker.yourname.workers.dev/api/webhook/razorpay`

When creating payment links or buttons in Razorpay, include the customer's `hwid` in the `notes` field:
- `notes[hwid]`: The customer's 64-char Hardware ID
- `notes[customer_name]`: Customer / shop name
- `notes[plan]`: Plan name
- `notes[duration_days]`: 365

---

## 3. Offline CLI Alternative

If you do not want to use Cloudflare right now, you can issue signed keys anytime straight from your local terminal:
```bash
node scripts/issueLicense.js --name "Sri Balaji Cement" --hwid "<CUSTOMER_HWID>" --days 365
```
Send the resulting token JSON string to the customer. They can paste it into **Settings -> Activate License Key** in their desktop app.
