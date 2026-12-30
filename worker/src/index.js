// Servidor de avisos: mira los RSS de los podcasts que sigue cada móvil y le avisa de lo nuevo aunque la app esté cerrada.
import { readItems, diff } from './feed.js';
import { send, unb64u, publicKey } from './push.js';

const EVERY = 25 * 60e3, FEEDS_PER_RUN = 1, SENDS_PER_RUN = 5, MAX_FEEDS = 100, MAX_SUBS = 50, MAX_TRIES = 10, DAY = 864e5;
const PUSH_HOSTS = /^(?:[\w-]+\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com)$/;
const UA = 'PodcastsAvisos/1.0 (+https://github.com/FuacoPuman/podcasts)';

const url = s => { try { return typeof s === 'string' && s.length < 1000 ? new URL(s) : null; } catch { return null; } };
export const okEndpoint = s => { const u = url(s); return !!u && u.protocol === 'https:' && !u.port && !u.username && PUSH_HOSTS.test(u.hostname); };
export const okFeed = s => { const u = url(s); return !!u && u.protocol === 'https:' && !u.port && !u.username && /\.[a-z][a-z\d-]+$/i.test(u.hostname) && !/\.(?:workers\.dev|local|internal)$/i.test(u.hostname); };
const okKey = (s, n) => { try { return typeof s === 'string' && unb64u(s).length === n; } catch { return false; } };
export function validate(b) {
  if (!b || !okEndpoint(b.endpoint) || !okKey(b.keys?.p256dh, 65) || !okKey(b.keys?.auth, 16) || !Array.isArray(b.feeds) || b.feeds.length > MAX_FEEDS) return null;
  const feeds = new Map();
  for (const f of b.feeds) {
    if (!okFeed(f?.url) || typeof f.name !== 'string') return null;
    feeds.set(f.url, f.name.trim().slice(0, 100) || 'Podcast');
  }
  return { endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth, feeds: [...feeds] };
}
const subId = async e => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(e)))].map(x => x.toString(16).padStart(2, '0')).join('');
const dropSub = (db, id) => [db.prepare('DELETE FROM sub_feeds WHERE sub = ?').bind(id), db.prepare('DELETE FROM outbox WHERE sub = ?').bind(id), db.prepare('DELETE FROM subs WHERE id = ?').bind(id), tidy(db)];
const tidy = db => db.prepare('DELETE FROM feeds WHERE url NOT IN (SELECT url FROM sub_feeds)');

async function api(req, env) {
  const cors = { 'access-control-allow-origin': env.APP_ORIGIN, 'access-control-allow-methods': 'PUT, DELETE', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin', 'x-robots-tag': 'noindex' };
  const re = status => new Response(null, { status, headers: cors });
  const path = new URL(req.url).pathname;
  if (path !== '/sub' && path !== '/key') return re(404);
  if (req.headers.get('origin') !== env.APP_ORIGIN) return re(403);
  if (path === '/key') return req.method === 'GET' ? new Response(publicKey(env), { headers: cors }) : re(405);
  if (req.method === 'OPTIONS') return re(204);
  if (req.method !== 'PUT' && req.method !== 'DELETE') return re(405);
  if (+req.headers.get('content-length') > 200000) return re(413);
  let b; try { const t = await req.text(); if (t.length > 200000) return re(413); b = JSON.parse(t); } catch { return re(400); }
  const db = env.DB;
  if (req.method === 'DELETE') {
    if (!okEndpoint(b?.endpoint)) return re(400);
    await db.batch(dropSub(db, await subId(b.endpoint))); return re(204);
  }
  const s = validate(b); if (!s) return re(400);
  const id = await subId(s.endpoint);
  const n = await db.prepare('SELECT COUNT(*) AS n FROM subs WHERE id <> ?').bind(id).first();
  if (n.n >= MAX_SUBS) return re(507);
  const list = JSON.stringify(s.feeds);
  await db.batch([
    db.prepare('INSERT INTO subs (id, endpoint, p256dh, auth, updated) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, updated = excluded.updated').bind(id, s.endpoint, s.p256dh, s.auth, Date.now()),
    db.prepare('DELETE FROM sub_feeds WHERE sub = ?').bind(id),
    db.prepare("INSERT INTO sub_feeds (sub, url, name) SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?)").bind(id, list),
    db.prepare("INSERT OR IGNORE INTO feeds (url) SELECT json_extract(value, '$[0]') FROM json_each(?)").bind(list),
    tidy(db)
  ]);
  return re(204);
}

/* Avisos pendientes. Se borran al entregarse; si falla, se reintenta en la siguiente pasada. */
async function flush(env, now) {
  const db = env.DB;
  const { results } = await db.prepare('SELECT o.id AS oid, o.payload, o.tries, o.at, s.* FROM outbox o JOIN subs s ON s.id = o.sub ORDER BY o.tries, o.id LIMIT ?').bind(SENDS_PER_RUN).all();
  const ops = [], gone = new Set();
  for (const r of results) {
    if (gone.has(r.id)) continue;
    let st = 0; try { st = await send(r, r.payload, env); } catch (e) { console.log('push', String(e)); }
    if (st === 404 || st === 410) { gone.add(r.id); ops.push(...dropSub(db, r.id)); }
    else if ((st >= 200 && st < 300) || r.tries + 1 >= MAX_TRIES || now - r.at > DAY) ops.push(db.prepare('DELETE FROM outbox WHERE id = ?').bind(r.oid));
    else ops.push(db.prepare('UPDATE outbox SET tries = tries + 1 WHERE id = ?').bind(r.oid));
  }
  if (ops.length) await db.batch(ops);
}
async function check(env, f, now) {
  const db = env.DB;
  const fail = why => { console.log('feed', f.url, why); return db.prepare('UPDATE feeds SET fails = fails + 1 WHERE url = ?').bind(f.url).run(); };
  let res, items;
  try {
    res = await fetch(f.url, { headers: { 'user-agent': UA, ...(f.etag ? { 'if-none-match': f.etag } : {}) }, signal: AbortSignal.timeout(15000) });
    if (res.status === 304) return;
    if (!res.ok) { await res.body?.cancel(); return fail(res.status); }
    items = await readItems(res);
  } catch (e) { return fail(String(e)); }
  if (!items.length) return fail('sin episodios');
  const { fresh, last, seen } = diff(f, items, now);
  const put = (body, tag) => db.prepare("INSERT INTO outbox (sub, payload, at) SELECT sub, json_object('title', name, 'body', ?, 'tag', ?), ? FROM sub_feeds WHERE url = ?").bind(body, tag, now, f.url);
  // Con un episodio programado para más tarde no se guarda la etiqueta: hay que volver a leerlo aunque el RSS no cambie
  const etag = items.some(i => i.date > now) ? null : res.headers.get('etag');
  await db.batch([
    db.prepare('UPDATE feeds SET last_date = ?, seen = ?, etag = ?, fails = 0 WHERE url = ?').bind(last, JSON.stringify(seen), etag, f.url),
    ...(fresh.length > 3 ? [put(`${fresh.length} episodios nuevos`, 'nuevos')] : fresh.map(i => put(i.title, i.id)))
  ]);
}
export async function tick(env, now = Date.now()) {
  await flush(env, now);
  const { results } = await env.DB.prepare('SELECT * FROM feeds WHERE checked < ? ORDER BY checked LIMIT ?').bind(now - EVERY, FEEDS_PER_RUN).all();
  if (!results.length) return;
  // Se marcan antes de leerlos: si uno da problemas, no bloquea a los demás
  await env.DB.batch(results.map(f => env.DB.prepare('UPDATE feeds SET checked = ? WHERE url = ?').bind(now, f.url)));
  await Promise.all(results.map(f => check(env, f, now)));
}
export default {
  fetch: (req, env) => api(req, env),
  scheduled: (ev, env) => tick(env)
};
