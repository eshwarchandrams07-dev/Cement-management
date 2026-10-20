import crypto from 'node:crypto';

async function testWebCrypto() {
  const PRIV_KEY_BASE64 = 'MC4CAQAwBQYDK2VwBCIEIPAqBKhjRyilqCqRrMVzngqsJOujN2uMizf2uKSAudKw';
  const PUB_KEY_BASE64 = 'MCowBQYDK2VwAyEAJ8zUe1K1E16QksTkR3hEJ2XBMUTHkOKyyUfuNsW6Yw0=';

  const privDer = Buffer.from(PRIV_KEY_BASE64, 'base64');
  const pubDer = Buffer.from(PUB_KEY_BASE64, 'base64');

  const subtle = globalThis.crypto?.subtle || crypto.webcrypto?.subtle;
  console.log('Testing WebCrypto subtle available:', !!subtle);

  const privKey = await subtle.importKey(
    'pkcs8',
    privDer,
    { name: 'Ed25519' },
    false,
    ['sign']
  );
  console.log('Private key imported successfully');

  const pubKey = await subtle.importKey(
    'spki',
    pubDer,
    { name: 'Ed25519' },
    false,
    ['verify']
  );
  console.log('Public key imported successfully');

  const testPayload = JSON.stringify({ test: 'hello world', hwid: 'abc123' });
  const data = new TextEncoder().encode(testPayload);

  const signature = await subtle.sign({ name: 'Ed25519' }, privKey, data);
  console.log('Signature length:', signature.byteLength);

  const isValid = await subtle.verify({ name: 'Ed25519' }, pubKey, signature, data);
  console.log('Verification result:', isValid);

  if (!isValid) throw new Error('WebCrypto Ed25519 signature verification failed');
}

testWebCrypto().catch(console.error);
