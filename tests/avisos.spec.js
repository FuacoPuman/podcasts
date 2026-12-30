const { test, expect, pod, ep } = require('./util');
const SRV = 'https://avisos.test', KEY = 'B'.repeat(87), srv = { url: SRV, key: KEY }, EP = 'https://web.push.apple.com/prueba';
const HOUR = 36e5, yes = { on: true, ok: true, at: Date.now(), sig: '', ids: [1000] };

/* Simula el permiso, la suscripción y el servidor. Devuelve lo que la app manda y los avisos que enseña */
async function fake(page, { permission = 'granted', status = 204 } = {}) {
  const calls = [], state = { status, calls };
  await page.addInitScript(([permission, EP]) => {
    window.shown = []; let sub = null;
    const make = () => ({ endpoint: EP, toJSON: () => ({ endpoint: EP, keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => { sub = null; return true; } });
    const N = function () {}; N.permission = permission; N.requestPermission = async () => N.permission = 'granted';
    Object.defineProperty(window, 'Notification', { value: N, configurable: true });
    Object.defineProperty(window, 'PushManager', { value: function () {}, configurable: true });
    const reg = { showNotification: async (t, o) => { window.shown.push([t, o.body]); }, pushManager: { getSubscription: async () => sub, subscribe: async o => { window.subOpts = { v: o.userVisibleOnly, n: o.applicationServerKey.length }; return sub = make(); } } };
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(reg), register: async () => reg, addEventListener() {} }, configurable: true });
  }, [permission, EP]);
  await page.route(u => u.href.startsWith('https://itunes.apple.com/lookup') && u.searchParams.get('entity') === 'podcast', r => {
    const u = new URL(r.request().url()), results = u.searchParams.get('id').split(',').map(i => ({ collectionId: +i, feedUrl: `http://rss.test/${i}.xml` }));
    return r.fulfill({ contentType: 'text/javascript', body: `${u.searchParams.get('callback')}(${JSON.stringify({ results })})` });
  });
  await page.route(SRV + '/key', r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, body: KEY }));
  await page.route(SRV + '/sub', r => {
    const q = r.request(), h = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'PUT, DELETE', 'access-control-allow-headers': 'content-type' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
    calls.push({ m: q.method(), b: q.postDataJSON() });
    return r.fulfill({ status: state.status, headers: h });
  });
  return state;
}
const urls = c => c.b.feeds.map(f => f.url);
const sp = { id: 'sp:abc', title: 'De Spotify', author: 'X', art: 'icon-192.png' };

test('activar desde Novedades manda los favoritos sin silenciar, y nada más', async ({ app, page }) => {
  const s = await fake(page, { permission: 'default' });
  const p = await app({ 'pod.favs': [pod(0), pod(1), sp], 'pod.muted': [1001], 'pod.g.pushSrv': srv });
  await p.locator('.tabs [data-tab=new]').click();
  await p.locator('#v-new [data-act=notif-on]').click();
  await expect.poll(() => s.calls.length).toBe(1);
  expect(s.calls[0]).toEqual({ m: 'PUT', b: { endpoint: EP, keys: { p256dh: 'p', auth: 'a' }, feeds: [{ url: 'https://rss.test/1000.xml', name: 'Programa 0' }] } });
  expect(await p.evaluate(() => window.subOpts)).toEqual({ v: true, n: 65 });
  await expect(p.locator('#toast')).toContainText('también con la app cerrada');
});

test('con los avisos ya permitidos, se ofrece activarlos con la app cerrada', async ({ app, page }) => {
  const s = await fake(page);
  const p = await app({ 'pod.favs': [pod(0)], 'pod.g.pushSrv': srv });
  await p.locator('.tabs [data-tab=new]').click();
  await p.locator('#v-new [data-act=push-on]').click();
  await expect.poll(() => s.calls.length).toBe(1);
  await expect(p.locator('#v-new [data-act=push-on]')).toHaveCount(0);
});

test('al silenciar un podcast se actualiza la lista del servidor', async ({ app, page }) => {
  const s = await fake(page);
  const p = await app({ 'pod.favs': [pod(0), pod(1)], 'pod.g.push': { on: true, ok: false }, 'pod.g.pushSrv': srv });
  await expect.poll(() => s.calls.length).toBe(1);
  expect(urls(s.calls[0])).toEqual(['https://rss.test/1000.xml', 'https://rss.test/1001.xml']);
  await p.locator('.tabs [data-tab=new]').click();
  await p.locator('#v-new [data-act=bell][data-pod="1001"]').first().click();
  await expect.poll(() => s.calls.length).toBe(2);
  expect(urls(s.calls[1])).toEqual(['https://rss.test/1000.xml']);
});

for (const [name, push, n] of [['no avisa dos veces de lo que ya cubre el servidor', yes, 0], ['si el servidor falla, avisa al abrir la app como siempre', { ...yes, ok: false }, 1]])
  test(name, async ({ app, page }) => {
    await fake(page, { status: push.ok ? 204 : 500 });
    const e = { ...ep(0), date: new Date(Date.now() - HOUR).toISOString() };
    const p = await app({ 'pod.favs': [pod(0)], 'pod.novSeen': Date.now() - 48 * HOUR, 'pod.g.push': push, 'pod.g.pushSrv': srv, 'pod.notified': [] });
    await expect.poll(() => p.evaluate(() => JSON.parse(localStorage.getItem('pod.notified') || '[]').length)).toBeGreaterThan(0);
    expect(await p.evaluate(() => window.shown.length)).toBe(n);
  });

test('desactivar en Ajustes lo borra del servidor', async ({ app, page }) => {
  const s = await fake(page);
  const p = await app({ 'pod.favs': [pod(0)], 'pod.g.push': { on: true, ok: false }, 'pod.g.pushSrv': srv });
  await expect.poll(() => s.calls.length).toBe(1);
  await p.locator('[data-sheet=settings], [data-act=settings], #open-settings').first().click();
  await p.locator('#notif-set [data-act=push-off]').click();
  await expect.poll(() => s.calls.at(-1)).toEqual({ m: 'DELETE', b: { endpoint: EP } });
  await expect(p.locator('#notif-set [data-act=push-on]')).toBeVisible();
});

test('sin servidor no se ofrece en Novedades; en Ajustes se pega la dirección y no va en la copia', async ({ app, page }) => {
  const s = await fake(page);
  const p = await app({ 'pod.favs': [pod(0)] });
  await p.locator('.tabs [data-tab=new]').click();
  await expect(p.locator('#v-new [data-act=push-on]')).toHaveCount(0);
  await p.locator('.tabs [data-tab=home]').click();
  await p.locator('#open-settings').click();
  p.once('dialog', d => d.accept('http://avisos.test'));
  await p.locator('#notif-set [data-act=push-on]').click();
  await expect(p.locator('#toast')).toContainText('no responde');
  expect(s.calls.length).toBe(0);
  p.once('dialog', d => d.accept(' https://avisos.test/ '));
  await p.locator('#notif-set [data-act=push-on]').click();
  await expect.poll(() => s.calls.length).toBe(1);
  await expect(p.locator('#notif-set [data-act=push-off]')).toBeVisible();
  await p.evaluate(() => { navigator.canShare = () => false; });
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('#bk-save').click()]);
  const copy = require('fs').readFileSync(await file.path(), 'utf8');
  expect(copy).toContain('Programa 0');
  expect(copy).not.toContain('avisos.test');
});

test('ni el código ni la configuración publicados llevan datos del servidor', () => {
  const files = require('child_process').execSync('git ls-files -co --exclude-standard', { encoding: 'utf8' }).trim().split('\n').filter(f => /\.(?:html|js|mjs|jsonc?|md|ya?ml|sql)$/.test(f));
  const bad = files.filter(f => /[\w-]+\.[\w-]+\.workers\.dev|"database_id": "[0-9a-f]{8}-|account_id"?\s*[:=]/.test(require('fs').readFileSync(f, 'utf8')));
  expect(bad).toEqual([]);
  const secret = files.filter(f => /(?:^|\/)(?:\.env|\.dev\.vars|wrangler\.jsonc$)/.test(f));
  expect(secret).toEqual([]);
});
