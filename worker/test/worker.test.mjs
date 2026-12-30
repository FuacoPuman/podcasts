import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { encrypt, vapid, b64u, unb64u } from '../src/push.js';
import { parseItems, readItems, diff } from '../src/feed.js';
import worker, { tick, validate, okEndpoint, okFeed } from '../src/index.js';

const NOW = Date.parse('2026-12-31T12:00:00Z'), MIN = 60e3, ORIGIN = 'https://app.test';
const item = (n, ago, extra = '') => `<item><title><![CDATA[Cap. ${n} & más]]></title><guid isPermaLink="false">g${n}</guid><pubDate>${new Date(NOW - ago * MIN).toUTCString()}</pubDate>${extra}</item>`;
const rss = (...i) => `<?xml version="1.0" encoding="UTF-8"?><rss><channel><title>X</title>${i.join('')}</channel></rss>`;

/* D1 imitado con SQLite de verdad */
function d1() {
  const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const prepare = (q, a = []) => ({ bind: (...b) => prepare(q, b), all: async () => ({ results: db.prepare(q).all(...a) }), first: async () => db.prepare(q).get(...a) ?? null, run: async () => db.prepare(q).run(...a) });
  return { raw: db, prepare, batch: async s => { db.exec('BEGIN'); try { for (const x of s) await x.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
let env, feeds, pushes, pushStatus, ua, realFetch;
beforeEach(async () => {
  const v = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  env = { DB: d1(), APP_ORIGIN: ORIGIN, APP_URL: ORIGIN + '/', VAPID_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', v.privateKey)) };
  ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  feeds = {}; pushes = []; pushStatus = 201; realFetch = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    if (u.includes('push.apple.com')) { pushes.push({ u, o }); return new Response(null, { status: pushStatus }); }
    const f = feeds[u]; if (!f) return new Response('', { status: 500 });
    if (f.etag && o.headers['if-none-match'] === f.etag) return new Response(null, { status: 304 });
    return new Response(f.x, { headers: f.etag ? { etag: f.etag } : {} });
  };
});
afterEach(() => { globalThis.fetch = realFetch; });
const EP = 'https://web.push.apple.com/abc', F = 'https://feeds.test/a.xml';
const body = async (o = {}) => ({ endpoint: EP, keys: { p256dh: b64u(await crypto.subtle.exportKey('raw', ua.publicKey)), auth: b64u(new Uint8Array(16)) }, feeds: [{ url: F, name: 'Programa A' }], ...o });
const call = (method, b, origin = ORIGIN) => worker.fetch(new Request('https://w.test/sub', { method, headers: { origin }, body: JSON.stringify(b) }), env);
const rows = q => env.DB.raw.prepare(q).all();

test('cifrado: ejemplo oficial del RFC 8291', async () => {
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', raw = unb64u(pub), EC = { name: 'ECDH', namedCurve: 'P-256' };
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u(raw.slice(1, 33)), y: b64u(raw.slice(33)) };
  const pair = { publicKey: await crypto.subtle.importKey('raw', raw, EC, true, []), privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, EC, true, ['deriveBits']) };
  const out = await encrypt('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', pair, unb64u('DGv6ra1nlYgDCS1FRnbzlw'));
  assert.equal(b64u(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
test('firma VAPID válida y sin correo', async () => {
  const h = await vapid('https://firma.push.apple.com/x', env), [, t, k] = /^vapid t=(.+), k=(.+)$/.exec(h), [a, b, s] = t.split('.');
  const key = await crypto.subtle.importKey('raw', unb64u(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64u(s), new TextEncoder().encode(a + '.' + b)));
  const c = JSON.parse(new TextDecoder().decode(unb64u(b)));
  assert.equal(c.aud, 'https://firma.push.apple.com'); assert.equal(c.sub, ORIGIN + '/');
});
test('RSS: títulos, fechas y lectura solo del principio', async () => {
  const it = parseItems(rss(item(2, 10), '<item><title>Tom &amp;amp; &#201;l</title><pubDate>2026-12-30T01:45:00+01:00</pubDate></item>', '<item><title>sin fecha</title></item>'));
  assert.deepEqual(it.map(i => [i.id, i.title]), [['g2', 'Cap. 2 & más'], ['Tom & Él', 'Tom & Él']]);
  let sent = 0; const chunk = new TextEncoder().encode(item(1, 5).repeat(20));
  const big = new Response(new ReadableStream({ pull(c) { if (++sent > 500) c.close(); else c.enqueue(chunk); } }));
  assert.equal((await readItems(big)).length, 6); assert.ok(sent < 5);
});
test('novedades: ni antiguos, ni repetidos, ni programados', () => {
  const f = { last_date: NOW - 60 * MIN, seen: '["g1"]' }, i = (id, ago) => ({ id, title: id, date: NOW - ago * MIN });
  const d = diff(f, [i('futuro', -120), i('g3', 5), i('g2', 20), i('g1', 10), i('viejo', 90)], NOW);
  assert.deepEqual(d.fresh.map(x => x.id), ['g2', 'g3']); assert.ok(!d.seen.includes('futuro')); assert.equal(d.last, NOW - 5 * MIN);
  assert.equal(diff({ last_date: null, seen: '[]' }, [i('g3', 5)], NOW).fresh.length, 0);
});
test('validación', async () => {
  const b = await body(); assert.ok(validate(b));
  for (const e of ['http://web.push.apple.com/x', 'https://evil.com/web.push.apple.com', 'https://web.push.apple.com.evil.com/', 'https://a@web.push.apple.com/', 'x', null]) assert.equal(okEndpoint(e), false);
  for (const e of ['http://a.com/f', 'https://127.0.0.1/f', 'https://[::1]/f', 'https://localhost/f', 'https://a.com:8080/f', 'https://x.workers.dev/', 'file:///etc/passwd']) assert.equal(okFeed(e), false, e);
  assert.equal(validate({ ...b, feeds: Array(101).fill(b.feeds[0]) }), null);
  assert.equal(validate({ ...b, keys: { p256dh: 'x', auth: 'y' } }), null); assert.equal(validate(null), null);
});
test('API: origen, alta, cambio de lista y baja', async () => {
  const key = origin => worker.fetch(new Request('https://w.test/key', { headers: { origin } }), env);
  assert.match(await (await key(ORIGIN)).text(), /^[\w-]{87}$/); assert.equal((await key('https://otra.test')).status, 403);
  assert.equal((await call('PUT', await body(), 'https://otra.test')).status, 403);
  assert.equal((await call('PUT', { hola: 1 })).status, 400);
  const r = await call('PUT', await body()); assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN);
  await call('PUT', await body({ feeds: [{ url: 'https://feeds.test/b.xml', name: "Programa 'B'" }] }));
  assert.deepEqual(rows('SELECT url, name FROM sub_feeds').map(x => ({ ...x })), [{ url: 'https://feeds.test/b.xml', name: "Programa 'B'" }]);
  assert.equal(rows('SELECT * FROM feeds').length, 1); assert.equal(rows('SELECT * FROM subs').length, 1);
  assert.equal((await call('DELETE', { endpoint: EP })).status, 204);
  for (const t of ['subs', 'feeds', 'sub_feeds', 'outbox']) assert.equal(rows(`SELECT * FROM ${t}`).length, 0);
});
test('de principio a fin: un aviso por episodio, una sola vez, y reintento si falla', async () => {
  await call('PUT', await body()); feeds[F] = { x: rss(item(1, 60)), etag: 'v1' };
  let t = NOW; await tick(env, t); await tick(env, t += MIN); assert.equal(pushes.length, 0);
  feeds[F] = { x: rss(item(2, 1), item(1, 60)), etag: 'v2' };
  await tick(env, t += 26 * MIN); assert.equal(rows('SELECT * FROM outbox').length, 1);
  pushStatus = 500; await tick(env, t += MIN); assert.equal(rows('SELECT tries FROM outbox')[0].tries, 1);
  pushStatus = 201; await tick(env, t += MIN); assert.equal(rows('SELECT * FROM outbox').length, 0); assert.equal(pushes.length, 2);
  await tick(env, t += 26 * MIN); await tick(env, t += MIN); assert.equal(pushes.length, 2);
  assert.equal(pushes[1].o.headers['content-encoding'], 'aes128gcm');
});
test('más de 3 de golpe van en uno; una suscripción caducada se borra', async () => {
  await call('PUT', await body()); feeds[F] = { x: rss(item(1, 60)) };
  await tick(env, NOW); feeds[F] = { x: rss(...[5, 4, 3, 2].map(n => item(n, 6 - n)), item(1, 60)) };
  await tick(env, NOW + 26 * MIN);
  assert.deepEqual(rows('SELECT payload FROM outbox').map(r => JSON.parse(r.payload)), [{ title: 'Programa A', body: '4 episodios nuevos', tag: 'nuevos' }]);
  pushStatus = 410; await tick(env, NOW + 27 * MIN); assert.equal(rows('SELECT * FROM subs').length, 0); assert.equal(rows('SELECT * FROM feeds').length, 0);
});
test('un RSS caído no frena a los demás', async () => {
  await call('PUT', await body({ feeds: [{ url: 'https://feeds.test/roto.xml', name: 'R' }, { url: F, name: 'A' }] })); feeds[F] = { x: rss(item(1, 60)) };
  await tick(env, NOW); await tick(env, NOW + MIN);
  assert.deepEqual(rows('SELECT fails, last_date IS NULL AS n FROM feeds ORDER BY fails').map(x => ({ ...x })), [{ fails: 0, n: 0 }, { fails: 1, n: 1 }]);
});
