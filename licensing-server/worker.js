/**
 * Nandi Traders - Cloudflare Serverless Licensing Worker
 * 
 * High-performance, $0/month serverless licensing backend.
 * Provides:
 *  - Ed25519 cryptographic token issuance
 *  - Online license verification & machine registration
 *  - Machine transfer / deactivation
 *  - Payment Webhook support (Razorpay & Stripe) for automatic subscription extension
 *  - License revocation / blacklisting
 */

// Embedded Fallback Keys (Replace with wrangler secret put LICENSE_PRIVATE_KEY in production)
const DEFAULT_PRIVATE_KEY_BASE64 = 'MC4CAQAwBQYDK2VwBCIEIPAqBKhjRyilqCqRrMVzngqsJOujN2uMizf2uKSAudKw';
const DEFAULT_PUBLIC_KEY_BASE64 = 'MCowBQYDK2VwAyEAJ8zUe1K1E16QksTkR3hEJ2XBMUTHkOKyyUfuNsW6Yw0=';

// CORS Headers for Desktop Client & Web Requests
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Razorpay-Signature, Stripe-Signature',
  'Content-Type': 'application/json'
};

export default {
  async fetch(request, env = {}, ctx) {
    // 1. Handle CORS Preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;

    try {
      // 2. Health & Status
      if (pathname === '/' || pathname === '/health' || pathname === '/api/health') {
        return jsonResponse({
          status: 'ok',
          service: 'Nandi Traders Cloud Licensing API',
          version: '1.0.0',
          timestamp: new Date().toISOString()
        });
      }

      // 3. Issue License (Admin Only)
      if (pathname === '/api/license/issue' && request.method === 'POST') {
        if (!authenticateAdmin(request, env)) {
          return jsonResponse({ error: 'Unauthorized: Invalid Admin Key' }, 401);
        }

        const body = await request.json();
        const { customerName, email, plan = 'Commercial Desktop', hwid, durationDays = 365, maxDevices = 1 } = body;

        if (!customerName || !hwid) {
          return jsonResponse({ error: 'Missing required parameters: customerName and hwid are required' }, 400);
        }

        const now = Date.now();
        const expiresAt = now + (durationDays * 24 * 60 * 60 * 1000);
        const isTrial = plan.toLowerCase().includes('trial');
        const cleanHwid = hwid.trim();
        const licenseKey = `${isTrial ? 'TRIAL' : 'CSX'}-${cleanHwid.slice(0, 4).toUpperCase()}-${now.toString(36).toUpperCase()}`;

        const payload = {
          hwid: cleanHwid,
          customerName: customerName.trim(),
          email: email ? email.trim() : null,
          plan: plan.trim(),
          licenseKey,
          issuedAt: now,
          expiresAt: expiresAt,
          isTrial,
          maxDevices: Number(maxDevices) || 1
        };

        const privateKeyBase64 = env.LICENSE_PRIVATE_KEY || DEFAULT_PRIVATE_KEY_BASE64;
        const signedToken = await signPayload(payload, privateKeyBase64);

        // Store in KV if available
        if (env.KV_LICENSES) {
          await env.KV_LICENSES.put(`license:${payload.hwid}`, JSON.stringify(signedToken));
          if (payload.email) {
            await env.KV_LICENSES.put(`email:${payload.email}`, JSON.stringify(signedToken));
          }
        }

        return jsonResponse({
          success: true,
          message: 'License key successfully generated and signed',
          token: signedToken,
          details: payload
        });
      }

      // 4. Online Verification / Sync Endpoint (Called by Desktop App)
      if (pathname === '/api/license/verify' && request.method === 'POST') {
        const body = await request.json();
        const { hwid, token } = body;

        if (!hwid && !token) {
          return jsonResponse({ error: 'HWID or token required for verification' }, 400);
        }

        // If KV is bound, check if an updated or renewed token exists for this HWID
        if (env.KV_LICENSES && hwid) {
          const isRevoked = await env.KV_LICENSES.get(`revoked:${hwid}`);
          if (isRevoked) {
            return jsonResponse({ valid: false, error: `License has been revoked: ${isRevoked}` }, 403);
          }

          const stored = await env.KV_LICENSES.get(`license:${hwid}`);
          if (stored) {
            const parsed = JSON.parse(stored);
            return jsonResponse({
              valid: true,
              latestToken: parsed,
              expiresAt: parsed.payload.expiresAt,
              customerName: parsed.payload.customerName,
              plan: parsed.payload.plan
            });
          }
        }

        // If token was provided directly, verify cryptographic signature
        if (token && token.payload && token.signature) {
          const pubKeyBase64 = env.LICENSE_PUBLIC_KEY || DEFAULT_PUBLIC_KEY_BASE64;
          const isValid = await verifyPayload(token.payload, token.signature, pubKeyBase64);

          if (!isValid) {
            return jsonResponse({ valid: false, error: 'Cryptographic signature is invalid' }, 400);
          }

          if (hwid && token.payload.hwid && token.payload.hwid !== hwid) {
            return jsonResponse({ valid: false, error: 'Hardware ID mismatch' }, 403);
          }

          const isExpired = Date.now() > token.payload.expiresAt;
          return jsonResponse({
            valid: !isExpired,
            isExpired,
            expiresAt: token.payload.expiresAt,
            customerName: token.payload.customerName,
            plan: token.payload.plan
          });
        }

        return jsonResponse({ valid: false, error: 'No matching record or token provided' }, 404);
      }

      // 5. Machine Transfer (Deactivate Old HWID & Issue for New HWID)
      if (pathname === '/api/license/transfer' && request.method === 'POST') {
        const body = await request.json();
        const { oldHwid, newHwid, email, transferSecret } = body;

        if (!oldHwid || !newHwid) {
          return jsonResponse({ error: 'oldHwid and newHwid are required' }, 400);
        }

        // Authenticate via Admin Key or configured transferSecret
        const isAdmin = authenticateAdmin(request, env);
        if (!isAdmin && (!env.TRANSFER_SECRET || !transferSecret || transferSecret !== env.TRANSFER_SECRET)) {
          return jsonResponse({ error: 'Unauthorized transfer request' }, 401);
        }

        let existingLicense = null;
        if (env.KV_LICENSES) {
          const stored = await env.KV_LICENSES.get(`license:${oldHwid}`);
          if (stored) existingLicense = JSON.parse(stored);
        }

        if (!existingLicense && body.token) {
          existingLicense = body.token;
        }

        if (!existingLicense) {
          return jsonResponse({ error: 'Original license for old HWID not found' }, 404);
        }

        // Create transferred token with remaining validity
        const newPayload = {
          ...existingLicense.payload,
          hwid: newHwid.trim(),
          transferredFrom: oldHwid,
          transferredAt: Date.now()
        };

        const privateKeyBase64 = env.LICENSE_PRIVATE_KEY || DEFAULT_PRIVATE_KEY_BASE64;
        const newSignedToken = await signPayload(newPayload, privateKeyBase64);

        if (env.KV_LICENSES) {
          // Invalidate old HWID
          await env.KV_LICENSES.put(`revoked:${oldHwid}`, 'transferred');
          await env.KV_LICENSES.delete(`license:${oldHwid}`);
          // Store new HWID
          await env.KV_LICENSES.put(`license:${newHwid}`, JSON.stringify(newSignedToken));
        }

        return jsonResponse({
          success: true,
          message: 'License successfully transferred to new computer',
          token: newSignedToken
        });
      }

      // 6. Payment Webhook: Razorpay
      if (pathname === '/api/webhook/razorpay' && request.method === 'POST') {
        const rawBody = await request.text();
        const signature = request.headers.get('X-Razorpay-Signature');
        const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET;

        if (!webhookSecret) {
          return jsonResponse({ error: 'Razorpay webhook secret not configured on server' }, 503);
        }
        if (!signature) {
          return jsonResponse({ error: 'Missing X-Razorpay-Signature header' }, 400);
        }
        const isValid = await verifyHmacSha256(webhookSecret, rawBody, signature);
        if (!isValid) {
          return jsonResponse({ error: 'Invalid Razorpay webhook signature' }, 400);
        }

        const event = JSON.parse(rawBody);
        console.log(`[Razorpay Webhook] Received event: ${event.event}`);

        if (event.event === 'payment.captured' || event.event === 'order.paid') {
          const payment = event.payload?.payment?.entity || {};
          const notes = payment.notes || {};
          const customerName = notes.customer_name || payment.email || 'Online Subscriber';
          const hwid = notes.hwid;
          const plan = notes.plan || 'Commercial Annual';
          const durationDays = Number(notes.duration_days) || 365;

          if (hwid) {
            const now = Date.now();
            const cleanHwid = hwid.trim();
            const payload = {
              hwid: cleanHwid,
              customerName,
              email: payment.email,
              plan,
              licenseKey: `CSX-${cleanHwid.slice(0, 4).toUpperCase()}-${now.toString(36).toUpperCase()}`,
              issuedAt: now,
              expiresAt: now + (durationDays * 24 * 60 * 60 * 1000),
              maxDevices: 1,
              paymentId: payment.id
            };

            const privateKeyBase64 = env.LICENSE_PRIVATE_KEY || DEFAULT_PRIVATE_KEY_BASE64;
            const signedToken = await signPayload(payload, privateKeyBase64);

            if (env.KV_LICENSES) {
              await env.KV_LICENSES.put(`license:${hwid}`, JSON.stringify(signedToken));
              if (payment.email) {
                await env.KV_LICENSES.put(`email:${payment.email}`, JSON.stringify(signedToken));
              }
            }

            console.log(`[Razorpay Webhook] Auto-issued license for HWID: ${hwid}`);
            return jsonResponse({ success: true, hwid, token: signedToken });
          }
        }

        return jsonResponse({ received: true });
      }

      // 7. Payment Webhook: Stripe
      if (pathname === '/api/webhook/stripe' && request.method === 'POST') {
        const rawBody = await request.text();
        const stripeSigHeader = request.headers.get('Stripe-Signature');
        const stripeSecret = env.STRIPE_WEBHOOK_SECRET;

        if (!stripeSecret) {
          return jsonResponse({ error: 'Stripe webhook secret not configured on server' }, 503);
        }
        if (!stripeSigHeader) {
          return jsonResponse({ error: 'Missing Stripe-Signature header' }, 400);
        }
        const stripeValid = await verifyStripeWebhookSignature(stripeSecret, rawBody, stripeSigHeader);
        if (!stripeValid) {
          return jsonResponse({ error: 'Invalid Stripe webhook signature' }, 400);
        }

        const event = JSON.parse(rawBody);

        if (event.type === 'checkout.session.completed') {
          const session = event.data?.object || {};
          const metadata = session.metadata || {};
          const hwid = metadata.hwid;
          const customerName = metadata.customer_name || session.customer_details?.name || 'Online Subscriber';
          const durationDays = Number(metadata.duration_days) || 365;

          if (hwid) {
            const now = Date.now();
            const cleanHwid = hwid.trim();
            const payload = {
              hwid: cleanHwid,
              customerName,
              email: session.customer_details?.email,
              plan: metadata.plan || 'Commercial Annual',
              licenseKey: `CSX-${cleanHwid.slice(0, 4).toUpperCase()}-${now.toString(36).toUpperCase()}`,
              issuedAt: now,
              expiresAt: now + (durationDays * 24 * 60 * 60 * 1000),
              maxDevices: 1,
              sessionId: session.id
            };

            const privateKeyBase64 = env.LICENSE_PRIVATE_KEY || DEFAULT_PRIVATE_KEY_BASE64;
            const signedToken = await signPayload(payload, privateKeyBase64);

            if (env.KV_LICENSES) {
              await env.KV_LICENSES.put(`license:${hwid}`, JSON.stringify(signedToken));
            }

            return jsonResponse({ success: true, hwid, token: signedToken });
          }
        }

        return jsonResponse({ received: true });
      }

      // 8. Admin Revocation Endpoint
      if (pathname === '/api/admin/revoke' && request.method === 'POST') {
        if (!authenticateAdmin(request, env)) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const { hwid, reason = 'Administrative revocation' } = await request.json();
        if (!hwid) return jsonResponse({ error: 'hwid required' }, 400);

        if (env.KV_LICENSES) {
          await env.KV_LICENSES.put(`revoked:${hwid}`, reason);
          await env.KV_LICENSES.delete(`license:${hwid}`);
        }

        return jsonResponse({ success: true, message: `License for HWID ${hwid} revoked.` });
      }

      return jsonResponse({ error: 'Endpoint not found' }, 404);
    } catch (err) {
      console.error('[Worker Error]', err);
      return jsonResponse({ error: err.message || 'Internal Server Error' }, 500);
    }
  }
};

/* ==========================================================================
   Helper Functions (Web Crypto & Formatting)
   ========================================================================== */

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: CORS_HEADERS
  });
}

function authenticateAdmin(request, env) {
  const adminKey = env.ADMIN_API_KEY || 'nandi_admin_secret_2026';
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim() === adminKey;
  }
  return request.headers.get('X-Admin-Key') === adminKey;
}

/**
 * Sign a payload object using Ed25519 PKCS#8 private key
 */
async function signPayload(payload, privateKeyBase64) {
  const privDer = base64ToArrayBuffer(privateKeyBase64);
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    privDer,
    { name: 'Ed25519' },
    false,
    ['sign']
  );

  const payloadStr = JSON.stringify(payload);
  const data = new TextEncoder().encode(payloadStr);
  const signatureBuffer = await crypto.subtle.sign({ name: 'Ed25519' }, cryptoKey, data);
  const signatureBase64 = arrayBufferToBase64(signatureBuffer);

  return {
    payload,
    signature: signatureBase64
  };
}

/**
 * Verify a payload object against an Ed25519 SPKI public key
 */
async function verifyPayload(payload, signatureBase64, publicKeyBase64) {
  const pubDer = base64ToArrayBuffer(publicKeyBase64);
  const cryptoKey = await crypto.subtle.importKey(
    'spki',
    pubDer,
    { name: 'Ed25519' },
    false,
    ['verify']
  );

  const payloadStr = JSON.stringify(payload);
  const data = new TextEncoder().encode(payloadStr);
  const signature = base64ToArrayBuffer(signatureBase64);

  return await crypto.subtle.verify({ name: 'Ed25519' }, cryptoKey, signature, data);
}

/**
 * Verify HMAC-SHA256 signature for webhooks
 */
async function verifyHmacSha256(secret, payloadText, expectedHexSignature) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(payloadText)
  );

  const hexSignature = Array.from(new Uint8Array(signatureBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  const expected = expectedHexSignature.toLowerCase();
  if (hexSignature.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < hexSignature.length; i++) {
    diff |= hexSignature.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verify Stripe-Signature header (`t=<ts>,v1=<hmac_sha256_hex>`)
 */
async function verifyStripeWebhookSignature(secret, rawBody, headerValue, toleranceSeconds = 300) {
  const parts = String(headerValue || '').split(',').map(p => p.trim());
  let timestamp = null;
  const v1Sigs = [];
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const k = part.slice(0, eqIdx).trim();
    const v = part.slice(eqIdx + 1).trim();
    if (k === 't') timestamp = v;
    if (k === 'v1') v1Sigs.push(v);
  }
  if (!timestamp || v1Sigs.length === 0) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > toleranceSeconds) {
    return false;
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  for (const sig of v1Sigs) {
    if (await verifyHmacSha256(secret, signedPayload, sig)) {
      return true;
    }
  }
  return false;
}

function base64ToArrayBuffer(base64) {
  const binaryString = atob(base64.replace(/\s+/g, ''));
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
