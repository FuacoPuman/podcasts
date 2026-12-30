// Web Push: cifrado del mensaje (RFC 8291) y firma VAPID (RFC 8292), solo con WebCrypto.
const enc = new TextEncoder(), C = crypto.subtle;
export const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const hkdf = async (salt, ikm, info, len) => new Uint8Array(await C.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await C.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), len * 8));

/* pair y salt solo se pasan en las pruebas */
export async function encrypt(text, p256dh, auth, pair, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const EC = { name: 'ECDH', namedCurve: 'P-256' }, ua = unb64u(p256dh);
  pair ||= await C.generateKey(EC, true, ['deriveBits']);
  const as = new Uint8Array(await C.exportKey('raw', pair.publicKey));
  const secret = new Uint8Array(await C.deriveBits({ name: 'ECDH', public: await C.importKey('raw', ua, EC, false, []) }, pair.privateKey, 256));
  const ikm = await hkdf(unb64u(auth), secret, cat(enc.encode('WebPush: info\0'), ua, as), 32);
  const [cek, nonce] = await Promise.all([hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)]);
  const body = new Uint8Array(await C.encrypt({ name: 'AES-GCM', iv: nonce }, await C.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, as.length]), as, body);
}
export const publicKey = env => { const j = JSON.parse(env.VAPID_JWK); return b64u(cat(new Uint8Array([4]), unb64u(j.x), unb64u(j.y))); };
const tokens = new Map();
export async function vapid(endpoint, env, now = Date.now()) {
  const aud = new URL(endpoint).origin, hit = tokens.get(aud);
  if (hit && hit.exp - now > 36e5) return hit.h;
  const jwk = JSON.parse(env.VAPID_JWK), exp = now + 12 * 36e5;
  const key = await C.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = [{ typ: 'JWT', alg: 'ES256' }, { aud, exp: Math.floor(exp / 1000), sub: env.APP_URL }].map(o => b64u(enc.encode(JSON.stringify(o)))).join('.');
  const sig = await C.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head));
  const h = `vapid t=${head}.${b64u(sig)}, k=${publicKey(env)}`;
  tokens.set(aud, { h, exp }); return h;
}
export async function send(sub, payload, env) {
  const body = await encrypt(payload, sub.p256dh, sub.auth);
  const r = await fetch(sub.endpoint, { method: 'POST', body, redirect: 'manual', signal: AbortSignal.timeout(10000),
    headers: { authorization: await vapid(sub.endpoint, env), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'normal' } });
  if (!r.ok) console.log('push', r.status, (await r.text()).slice(0, 200)); else await r.body?.cancel();
  return r.status;
}
