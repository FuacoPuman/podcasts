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
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(reg), register: async () => reg, addEventListener: (t, f) => { if (t === 'message') window.swMsg = data => f({ data }); } }, configurable: true });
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
  const files = require('child_process').execSync('git ls-files -co --exclude-standard', { encoding: 'utf8' }).trim().split('\n').filter(f => /\.(?:html|js|mjs|jsonc?|md|ya?ml|sql|sh|py)$/.test(f));
  const bad = files.filter(f => /[\w-]+\.[\w-]+\.workers\.dev|"database_id": "[0-9a-f]{8}-|account_id"?\s*[:=]/.test(require('fs').readFileSync(f, 'utf8')));
  expect(bad).toEqual([]);
  // La dirección del entorno de prueba, si en este ordenador hay uno
  const fs = require('fs'), host = fs.existsSync('.env.prueba') && /PRUEBA_URL="?https?:\/\/([^"\/:\s]+)/.exec(fs.readFileSync('.env.prueba', 'utf8'))?.[1];
  if (host) expect(files.filter(f => fs.readFileSync(f, 'utf8').includes(host))).toEqual([]);
  const secret = files.filter(f => /(?:^|\/)(?:\.env|\.dev\.vars|wrangler(?:\.prueba)?\.jsonc$)/.test(f));
  expect(secret).toEqual([]);
});

/* ---------- Lista al día y abrir el episodio al tocar un aviso ---------- */
/* Apple de mentira que se puede cambiar a mitad de la prueba. Devuelve las peticiones de episodios que recibe */
async function apple(page, state = {}) {
  const asked = [];
  await page.route(u => u.href.startsWith('https://itunes.apple.com/lookup') && u.searchParams.get('entity') === 'podcastEpisode', r => {
    const u = new URL(r.request().url()), ids = u.searchParams.get('id').split(',').map(Number); asked.push(u);
    if (state.fail?.(ids)) return r.abort();
    const results = ids.flatMap(id => [{ wrapperType: 'track', collectionId: id, collectionName: `Programa ${id - 1000}` },
      ...(state.extra && id === 1000 ? [[9, state.extra]] : []).concat([[1, 'Antiguo']]).map(([n, t]) => ({ wrapperType: 'podcastEpisode', trackId: id * 100 + n, trackName: t, episodeGuid: `g${id}-${n}`, collectionId: id, collectionName: `Programa ${id - 1000}`, episodeUrl: 'https://audio.test/x.mp3', releaseDate: new Date(Date.now() - (n === 9 ? 1 : 30) * HOUR).toISOString() }))]);
    return r.fulfill({ contentType: 'text/javascript', body: `${u.searchParams.get('callback')}(${JSON.stringify({ results })})` });
  });
  return asked;
}
const aviso = (o = {}) => ({ tab: 'new', show: 'Programa 0', title: 'Estreno', guid: 'g1000-9', at: Date.now(), ...o });
const guardar = (p, a) => p.evaluate(async a => (await caches.open('pod-aviso')).put('./aviso', new Response(JSON.stringify(a))), a);
const guardado = p => p.evaluate(async () => !!await (await caches.open('pod-aviso')).match('./aviso'));
const ficha = p => p.locator('#ep-sheet.open .esh b');

/* En las ventanas temporales de las pruebas, WebKit olvida las cachés al recargar; con un perfil en disco, como en el iPhone, no */
const enDisco = test.extend({
  context: async ({ playwright, browserName, baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale, timezoneId, serviceWorkers }, use, info) => {
    const c = await playwright[browserName].launchPersistentContext(info.outputPath('perfil'), { baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale, timezoneId, serviceWorkers });
    await use(c); await c.close();
  },
  page: async ({ context }, use) => { await use(await context.newPage()); }
});

test('Novedades pide la lista con una dirección nueva y enseña el último episodio', async ({ app, page }) => {
  const st = {}, asked = await apple(page, st);
  const p = await app({ 'pod.favs': [pod(0)], 'pod.tab2': 'new' });
  await expect(p.locator('#v-new h3')).toHaveText(['Antiguo']);
  st.extra = 'Estreno';
  await p.evaluate(() => { const f = JSON.parse(localStorage.getItem('pod.feed')); f.t -= 2 * 60000; localStorage.setItem('pod.feed', JSON.stringify(f)); });
  await p.reload();
  await expect(p.locator('#v-new h3')).toHaveText(['Estreno', 'Antiguo']);
  expect(asked.length).toBe(2);
  expect(new Set(asked.map(u => u.searchParams.get('_'))).size).toBe(2); // aunque se abra dos veces en el mismo minuto
});

test('con más de 25 favoritos salen todos, y si falla una parte se queda lo que había', async ({ app, page }) => {
  const st = {}, asked = await apple(page, st);
  const p = await app({ 'pod.favs': Array.from({ length: 30 }, (_, i) => pod(i)) });
  const shows = () => p.evaluate(() => new Set(JSON.parse(localStorage.getItem('pod.feed') || '{"eps":[]}').eps.map(e => e.showId)).size);
  await expect.poll(shows).toBe(30);
  expect(asked.map(u => u.searchParams.get('id').split(',').length)).toEqual([25, 5]);
  st.fail = ids => ids.includes(1029); st.extra = 'Estreno';
  await p.evaluate(() => { const f = JSON.parse(localStorage.getItem('pod.feed')); f.t = 0; localStorage.setItem('pod.feed', JSON.stringify(f)); });
  await p.reload();
  await expect.poll(() => p.evaluate(() => JSON.parse(localStorage.getItem('pod.feed')).eps[0].title)).toBe('Estreno');
  expect(await shows()).toBe(30);
  await p.waitForTimeout(500);
  expect(asked.length).toBe(4); // un fallo no provoca peticiones sin parar
});

test('tocar un aviso con el reproductor abierto lo cierra y abre el episodio nuevo', async ({ app, page }) => {
  const st = {}; await apple(page, st); await fake(page);
  const p = await app({ 'pod.favs': [pod(0)], 'pod.current': ep(0) });
  await expect.poll(() => p.evaluate(() => !!localStorage.getItem('pod.feed'))).toBe(true);
  await p.locator('#mini').click({ position: { x: 60, y: 15 } });
  await expect(p.locator('#player')).toHaveClass(/open/);
  st.extra = 'Estreno';
  await p.evaluate(a => window.swMsg(a), aviso());
  await expect(ficha(p)).toHaveText('Estreno');
  await expect(p.locator('#player')).not.toHaveClass(/open/);
  await expect(p.locator('.tabs [data-tab=new]')).toHaveAttribute('aria-current', 'page');
});

enDisco('al arrancar se abre el aviso guardado, una sola vez; uno viejo no', async ({ app, page }) => {
  await apple(page, { extra: 'Estreno' });
  const p = await app({ 'pod.favs': [pod(0)] });
  await guardar(p, aviso()); await p.reload();
  await expect(ficha(p)).toHaveText('Estreno');
  expect(await guardado(p)).toBe(false);
  await p.reload(); await expect(p.locator('#v-new h3').first()).toHaveText('Estreno');
  await expect(ficha(p)).toHaveCount(0);
  await guardar(p, aviso({ at: Date.now() - 11 * 60000 })); await p.reload();
  await expect.poll(() => guardado(p)).toBe(false);
  await p.waitForTimeout(300); await expect(ficha(p)).toHaveCount(0);
});

enDisco('con varios perfiles, el aviso espera a que se elija uno', async ({ app, page }) => {
  await apple(page, { extra: 'Estreno' });
  const p = await app({ 'pod.favs': [pod(0)], 'pod.g.profiles': [{ id: 'main', name: 'Uno', color: 'blue' }, { id: 'p2', name: 'Dos', color: 'red' }] });
  await guardar(p, aviso()); await p.reload();
  await expect(p.locator('#who')).toBeVisible();
  await p.waitForTimeout(300); expect(await guardado(p)).toBe(true);
  await p.locator('#who-grid [data-prof=main]').click();
  await expect(ficha(p)).toHaveText('Estreno');
});

for (const [name, fail, text] of [['si Apple aún no tiene el episodio, lo dice', false, 'Apple aún no tiene'], ['si la lista no se puede cargar, no culpa a Apple', true, 'No se ha podido cargar']])
  test(name, async ({ app, page }) => {
    const st = {}; await apple(page, st); await fake(page);
    const p = await app({ 'pod.favs': [pod(0)] });
    await expect.poll(() => p.evaluate(() => !!localStorage.getItem('pod.feed'))).toBe(true);
    if (fail) st.fail = () => true;
    await p.evaluate(a => window.swMsg(a), aviso({ title: 'Antiguo' })); // mismo título que otro: no debe abrir el que no es
    await expect(p.locator('#toast')).toContainText(text);
    await expect(ficha(p)).toHaveCount(0);
    await expect(p.locator('#v-new h3')).toHaveText(['Antiguo']);
  });

test('sw.js: el aviso lleva su episodio, y al tocarlo se guarda y se manda', async () => {
  const on = {}, saved = {}, shown = [], sent = [], opened = []; let wins = [];
  const self = { addEventListener: (t, f) => { on[t] = f; }, registration: { showNotification: async (t, o) => { shown.push(o); } }, clients: { matchAll: async () => wins, openWindow: async u => { opened.push(u); } } };
  const caches = { open: async n => ({ put: async (k, r) => { saved[n + k] = await r.json(); } }) };
  require('vm').runInNewContext(require('fs').readFileSync('sw.js', 'utf8'), { self, caches, Response, URL });
  const fire = async (t, e) => { let w; on[t]({ ...e, waitUntil: x => { w = x; } }); await w; };
  const push = d => fire('push', { data: { json: () => d } }), tap = data => fire('notificationclick', { notification: { close() {}, data } });
  await push({ title: 'Programa 0', body: 'Estreno', tag: 'g1' });
  await push({ title: 'Programa 0', body: '4 episodios nuevos', tag: 'nuevos' });
  const json = x => JSON.parse(JSON.stringify(x));
  expect(json(shown.map(o => o.data))).toEqual([{ tab: 'new', show: 'Programa 0', title: 'Estreno', guid: 'g1' }, { tab: 'new' }]);
  await tap(shown[0].data);
  expect(opened).toEqual(['./#novedades']);
  expect(saved['pod-aviso./aviso']).toMatchObject({ guid: 'g1', at: expect.any(Number) });
  wins = [{ postMessage: m => sent.push(m), focus: async () => {} }];
  await tap(shown[0].data);
  expect(json(sent)).toEqual([saved['pod-aviso./aviso']]);
  expect(opened.length).toBe(1);
});
