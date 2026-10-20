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

        const payload = {
          hwid: hwid.trim(),
          customerName: customerName.trim(),
          email: email ? email.trim() : null,
          plan: plan.trim(),
          issuedAt: now,
          expiresAt: expiresAt,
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

        // Authenticate via Admin Key or valid transferSecret
        const isAdmin = authenticateAdmin(request, env);
        if (!isAdmin && transferSecret !== env.TRANSFER_SECRET) {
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

        if (webhookSecret && signature) {
          const isValid = await verifyHmacSha256(webhookSecret, rawBody, signature);
          if (!isValid) {
            return jsonResponse({ error: 'Invalid Razorpay webhook signature' }, 400);
          }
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
            const payload = {
              hwid: hwid.trim(),
              customerName,
              email: payment.email,
              plan,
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
        const event = JSON.parse(rawBody);

        if (event.type === 'checkout.session.completed') {
          const session = event.data?.object || {};
          const metadata = session.metadata || {};
          const hwid = metadata.hwid;
          const customerName = metadata.customer_name || session.customer_details?.name || 'Online Subscriber';
          const durationDays = Number(metadata.duration_days) || 365;

          if (hwid) {
            const now = Date.now();
            const payload = {
              hwid: hwid.trim(),
              customerName,
              email: session.customer_details?.email,
              plan: metadata.plan || 'Commercial Annual',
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

  return hexSignature.toLowerCase() === expectedHexSignature.toLowerCase();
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
