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

// Public verification key fallback (override with env.LICENSE_PUBLIC_KEY)
// Private signing key MUST be set securely via `wrangler secret put LICENSE_PRIVATE_KEY`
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
          service: 'CemSteax Cloud Licensing API',
          version: '2.0.0',
          timestamp: new Date().toISOString()
        });
      }

      // 3. Issue License (Admin Only)
      if (pathname === '/api/license/issue' && request.method === 'POST') {
        if (!authenticateAdmin(request, env)) {
          return jsonResponse({ error: 'Unauthorized: Invalid Admin Key' }, 401);
        }

        const privateKeyBase64 = getPrivateKeyBase64(env);
        if (!privateKeyBase64) {
          return jsonResponse({ error: 'Server licensing signing key is not configured' }, 503);
        }

        const body = await parseJsonBody(request);
        if (!body) {
          return jsonResponse({ error: 'Invalid JSON request body' }, 400);
        }

        const { customerName, email, plan = 'Commercial Desktop', hwid, durationDays = 365, maxDevices = 1 } = body;
        const cleanHwid = typeof hwid === 'string' ? hwid.trim() : '';
        const cleanCustomerName = typeof customerName === 'string' ? customerName.trim() : '';
        const parsedDays = Number(durationDays);

        if (!cleanCustomerName || !cleanHwid) {
          return jsonResponse({ error: 'Missing required parameters: customerName and hwid are required' }, 400);
        }
        if (!Number.isFinite(parsedDays) || parsedDays <= 0) {
          return jsonResponse({ error: 'durationDays must be a positive number' }, 400);
        }

        const now = Date.now();
        const expiresAt = now + (parsedDays * 24 * 60 * 60 * 1000);
        const isTrial = /\btrial\b/i.test(String(plan));
        const licenseKey = `${isTrial ? 'TRIAL' : 'CSX'}-${cleanHwid.slice(0, 4).toUpperCase()}-${now.toString(36).toUpperCase()}`;

        const payload = {
          hwid: cleanHwid,
          customerName: cleanCustomerName,
          email: typeof email === 'string' && email.trim() ? email.trim() : null,
          plan: String(plan || 'Commercial Desktop').trim(),
          licenseKey,
          issuedAt: now,
          expiresAt: expiresAt,
          isTrial,
          maxDevices: Math.max(1, Number(maxDevices) || 1)
        };

        const signedToken = await signPayload(payload, privateKeyBase64);

        // Store in KV if available and clear any prior revocation flag for this HWID
        if (env.KV_LICENSES) {
          await env.KV_LICENSES.delete(`revoked:${cleanHwid}`);
          await env.KV_LICENSES.put(`license:${cleanHwid}`, JSON.stringify(signedToken));
          if (payload.email) {
            await env.KV_LICENSES.put(`email:${payload.email.toLowerCase()}`, JSON.stringify(signedToken));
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
        const body = await parseJsonBody(request);
        if (!body) {
          return jsonResponse({ error: 'Invalid JSON request body' }, 400);
        }

        const cleanHwid = typeof body.hwid === 'string' ? body.hwid.trim() : '';
        const token = body.token;

        if (!cleanHwid && !token) {
          return jsonResponse({ error: 'HWID or token required for verification' }, 400);
        }

        // If KV is bound, check revocation first and inspect latest token
        if (env.KV_LICENSES && cleanHwid) {
          const isRevoked = await env.KV_LICENSES.get(`revoked:${cleanHwid}`);
          if (isRevoked) {
            return jsonResponse({ valid: false, revoked: true, error: `License has been revoked: ${isRevoked}` }, 403);
          }

          const stored = await env.KV_LICENSES.get(`license:${cleanHwid}`);
          if (stored) {
            const parsed = JSON.parse(stored);
            const payloadObj = typeof parsed.payload === 'string' ? JSON.parse(parsed.payload) : parsed.payload;
            if (payloadObj?.hwid && payloadObj.hwid !== '*' && payloadObj.hwid !== cleanHwid) {
              return jsonResponse({ valid: false, error: 'Hardware ID mismatch in license record' }, 403);
            }
            const isExpired = Date.now() > Number(payloadObj?.expiresAt);
            return jsonResponse({
              valid: !isExpired,
              isExpired,
              latestToken: !isExpired ? parsed : undefined,
              expiresAt: payloadObj?.expiresAt,
              customerName: payloadObj?.customerName,
              plan: payloadObj?.plan,
              error: isExpired ? 'License subscription has expired' : undefined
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

          const payloadObj = typeof token.payload === 'string' ? JSON.parse(token.payload) : token.payload;
          if (cleanHwid && payloadObj.hwid && payloadObj.hwid !== '*' && payloadObj.hwid !== cleanHwid) {
            return jsonResponse({ valid: false, error: 'Hardware ID mismatch' }, 403);
          }

          const isExpired = Date.now() > Number(payloadObj.expiresAt);
          return jsonResponse({
            valid: !isExpired,
            isExpired,
            expiresAt: payloadObj.expiresAt,
            customerName: payloadObj.customerName,
            plan: payloadObj.plan
          });
        }

        return jsonResponse({ valid: false, error: 'No matching record or token provided' }, 404);
      }

      // 5. Machine Transfer (Deactivate Old HWID & Issue for New HWID)
      if (pathname === '/api/license/transfer' && request.method === 'POST') {
        const body = await parseJsonBody(request);
        if (!body) {
          return jsonResponse({ error: 'Invalid JSON request body' }, 400);
        }

        const cleanOldHwid = typeof body.oldHwid === 'string' ? body.oldHwid.trim() : '';
        const cleanNewHwid = typeof body.newHwid === 'string' ? body.newHwid.trim() : '';
        const transferSecret = typeof body.transferSecret === 'string' ? body.transferSecret : '';

        if (!cleanOldHwid || !cleanNewHwid) {
          return jsonResponse({ error: 'oldHwid and newHwid are required' }, 400);
        }

        // Authenticate via Admin Key or configured transferSecret (constant-time)
        const isAdmin = authenticateAdmin(request, env);
        const hasValidTransferSecret = Boolean(
          env.TRANSFER_SECRET &&
          transferSecret &&
          constantTimeEqual(transferSecret, env.TRANSFER_SECRET)
        );
        if (!isAdmin && !hasValidTransferSecret) {
          return jsonResponse({ error: 'Unauthorized transfer request' }, 401);
        }

        const privateKeyBase64 = getPrivateKeyBase64(env);
        if (!privateKeyBase64) {
          return jsonResponse({ error: 'Server licensing signing key is not configured' }, 503);
        }

        let existingLicense = null;
        if (env.KV_LICENSES) {
          const isRevoked = await env.KV_LICENSES.get(`revoked:${cleanOldHwid}`);
          if (isRevoked) {
            return jsonResponse({ error: `Source license was already revoked: ${isRevoked}` }, 403);
          }
          const stored = await env.KV_LICENSES.get(`license:${cleanOldHwid}`);
          if (stored) existingLicense = JSON.parse(stored);
        }

        if (!existingLicense && body.token) {
          if (!body.token.payload || !body.token.signature) {
            return jsonResponse({ error: 'Invalid fallback token structure' }, 400);
          }
          const pubKeyBase64 = env.LICENSE_PUBLIC_KEY || DEFAULT_PUBLIC_KEY_BASE64;
          const isValidFallback = await verifyPayload(body.token.payload, body.token.signature, pubKeyBase64);
          if (!isValidFallback) {
            return jsonResponse({ error: 'Invalid cryptographic signature on fallback token' }, 400);
          }
          existingLicense = body.token;
        }

        if (!existingLicense || !existingLicense.payload) {
          return jsonResponse({ error: 'Original license for old HWID not found' }, 404);
        }

        const oldPayloadObj = typeof existingLicense.payload === 'string'
          ? JSON.parse(existingLicense.payload)
          : existingLicense.payload;

        if (oldPayloadObj.hwid && oldPayloadObj.hwid !== '*' && oldPayloadObj.hwid !== cleanOldHwid) {
          return jsonResponse({ error: 'Fallback token does not match oldHwid' }, 403);
        }

        // Create transferred token with remaining validity
        const newPayload = {
          ...oldPayloadObj,
          hwid: cleanNewHwid,
          transferredFrom: cleanOldHwid,
          transferredAt: Date.now()
        };

        const newSignedToken = await signPayload(newPayload, privateKeyBase64);

        if (env.KV_LICENSES) {
          // Invalidate old HWID & clear revocation on new HWID
          await env.KV_LICENSES.put(`revoked:${cleanOldHwid}`, 'transferred');
          await env.KV_LICENSES.delete(`license:${cleanOldHwid}`);
          await env.KV_LICENSES.delete(`revoked:${cleanNewHwid}`);
          // Store new HWID
          await env.KV_LICENSES.put(`license:${cleanNewHwid}`, JSON.stringify(newSignedToken));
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

        let event;
        try {
          event = JSON.parse(rawBody);
        } catch (_) {
          return jsonResponse({ error: 'Malformed Razorpay webhook JSON' }, 400);
        }
        console.log(`[Razorpay Webhook] Received event: ${event.event}`);

        if (event.event === 'payment.captured' || event.event === 'order.paid') {
          const privateKeyBase64 = getPrivateKeyBase64(env);
          if (!privateKeyBase64) {
            return jsonResponse({ error: 'Server licensing signing key is not configured' }, 503);
          }

          const payment = event.payload?.payment?.entity || {};
          const notes = payment.notes || {};
          const customerName = String(notes.customer_name || payment.email || 'Online Subscriber').trim();
          const cleanHwid = typeof notes.hwid === 'string' ? notes.hwid.trim() : '';
          const plan = String(notes.plan || 'Commercial Annual').trim();
          const parsedDays = Number(notes.duration_days);
          const durationDays = Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : 365;

          if (cleanHwid) {
            const signedToken = await issueWebhookRenewalToken(env, {
              hwid: cleanHwid,
              customerName,
              email: payment.email || null,
              plan,
              durationDays,
              extraFields: { paymentId: payment.id },
              privateKeyBase64
            });

            console.log(`[Razorpay Webhook] Auto-issued license for HWID: ${cleanHwid}`);
            return jsonResponse({ success: true, hwid: cleanHwid, token: signedToken });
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

        let event;
        try {
          event = JSON.parse(rawBody);
        } catch (_) {
          return jsonResponse({ error: 'Malformed Stripe webhook JSON' }, 400);
        }

        if (event.type === 'checkout.session.completed') {
          const privateKeyBase64 = getPrivateKeyBase64(env);
          if (!privateKeyBase64) {
            return jsonResponse({ error: 'Server licensing signing key is not configured' }, 503);
          }

          const session = event.data?.object || {};
          const metadata = session.metadata || {};
          const cleanHwid = typeof metadata.hwid === 'string' ? metadata.hwid.trim() : '';
          const customerName = String(metadata.customer_name || session.customer_details?.name || 'Online Subscriber').trim();
          const parsedDays = Number(metadata.duration_days);
          const durationDays = Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : 365;
          const plan = String(metadata.plan || 'Commercial Annual').trim();

          if (cleanHwid) {
            const signedToken = await issueWebhookRenewalToken(env, {
              hwid: cleanHwid,
              customerName,
              email: session.customer_details?.email || null,
              plan,
              durationDays,
              extraFields: { sessionId: session.id },
              privateKeyBase64
            });

            return jsonResponse({ success: true, hwid: cleanHwid, token: signedToken });
          }
        }

        return jsonResponse({ received: true });
      }

      // 8. Admin Revocation Endpoint
      if (pathname === '/api/admin/revoke' && request.method === 'POST') {
        if (!authenticateAdmin(request, env)) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const body = await parseJsonBody(request);
        if (!body) {
          return jsonResponse({ error: 'Invalid JSON request body' }, 400);
        }
        const cleanHwid = typeof body.hwid === 'string' ? body.hwid.trim() : '';
        const reason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim() : 'Administrative revocation';
        if (!cleanHwid) return jsonResponse({ error: 'hwid required' }, 400);

        if (env.KV_LICENSES) {
          await env.KV_LICENSES.put(`revoked:${cleanHwid}`, reason);
          await env.KV_LICENSES.delete(`license:${cleanHwid}`);
        }

        return jsonResponse({ success: true, message: `License for HWID ${cleanHwid} revoked.` });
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

function constantTimeEqual(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  if (!s1 || s1.length !== s2.length) return false;
  let diff = 0;
  for (let i = 0; i < s1.length; i++) {
    diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
  }
  return diff === 0;
}

function getPrivateKeyBase64(env) {
  const key = typeof env?.LICENSE_PRIVATE_KEY === 'string' ? env.LICENSE_PRIVATE_KEY.trim() : '';
  return key || null;
}

async function parseJsonBody(request) {
  try {
    return await request.json();
  } catch (_) {
    return null;
  }
}

async function issueWebhookRenewalToken(env, { hwid, customerName, email, plan, durationDays, extraFields = {}, privateKeyBase64 }) {
  const now = Date.now();
  let startMs = now;
  if (env.KV_LICENSES) {
    try {
      const existingRaw = await env.KV_LICENSES.get(`license:${hwid}`);
      if (existingRaw) {
        const existing = JSON.parse(existingRaw);
        const existingPayload = typeof existing.payload === 'string' ? JSON.parse(existing.payload) : existing.payload;
        if (existingPayload?.expiresAt && Number(existingPayload.expiresAt) > now) {
          startMs = Number(existingPayload.expiresAt);
        }
      }
    } catch (_) {}
  }

  const isTrial = /\btrial\b/i.test(String(plan));
  const payload = {
    hwid,
    customerName,
    email,
    plan,
    licenseKey: `${isTrial ? 'TRIAL' : 'CSX'}-${hwid.slice(0, 4).toUpperCase()}-${now.toString(36).toUpperCase()}`,
    issuedAt: now,
    expiresAt: startMs + (durationDays * 24 * 60 * 60 * 1000),
    isTrial,
    maxDevices: 1,
    ...extraFields
  };

  const signedToken = await signPayload(payload, privateKeyBase64);
  if (env.KV_LICENSES) {
    await env.KV_LICENSES.delete(`revoked:${hwid}`);
    await env.KV_LICENSES.put(`license:${hwid}`, JSON.stringify(signedToken));
    if (email) {
      await env.KV_LICENSES.put(`email:${String(email).toLowerCase()}`, JSON.stringify(signedToken));
    }
  }
  return signedToken;
}

function authenticateAdmin(request, env) {
  const adminKey = typeof env?.ADMIN_API_KEY === 'string' ? env.ADMIN_API_KEY.trim() : '';
  if (!adminKey) return false;
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    return constantTimeEqual(authHeader.slice(7).trim(), adminKey);
  }
  const headerKey = request.headers.get('X-Admin-Key') || '';
  return constantTimeEqual(headerKey, adminKey);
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

  const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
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

  const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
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
