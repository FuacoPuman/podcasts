const fs = require('fs');
const { test, expect, pod, ep } = require('./util');
const tabBtn = (p, t) => p.locator(`.tabs [data-tab=${t}]`);

test('la versión de index.html y la de novedades.json coinciden', () => {
  const v = /const VERSION = '([^']+)'/.exec(fs.readFileSync('index.html', 'utf8'))[1];
  expect(JSON.parse(fs.readFileSync('novedades.json', 'utf8')).v).toBe(v);
});

test('la app no aparece en buscadores', async ({ app }) => {
  const p = await app();
  await expect(p.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
});

test('todas las pestañas abren', async ({ app }) => {
  const p = await app({ 'pod.favs': [pod(0)] });
  for (const [t, v] of [['new', '#v-new'], ['search', '#v-search'], ['live', '#v-live'], ['list', '#v-list'], ['home', '#v-home']]) {
    await tabBtn(p, t).click();
    await expect(p.locator(v)).toBeVisible();
    await expect(tabBtn(p, t)).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => p.locator(v).innerText()).not.toBe('');
  }
});

test('Radio y TV carga los canales', async ({ app }) => {
  const p = await app();
  await tabBtn(p, 'live').click();
  await expect(p.locator('#live-body')).toContainText('La 1');
});

test('buscar, abrir un podcast y guardarlo en Mi lista', async ({ app }) => {
  const p = await app();
  await tabBtn(p, 'search').click();
  await p.locator('#q').fill('programa');
  await expect(p.locator('#search-body .pc')).toHaveCount(40);
  await p.locator('#search-body .pc').nth(3).click();
  await expect(p.locator('.dtitle')).toHaveText('Programa 3');
  await expect(p.locator('#detail-body .nep')).toHaveCount(5);
  await p.locator('#detail-head [data-act=fav]').click();
  await p.reload();
  await tabBtn(p, 'list').click();
  await expect(p.locator('#list-body .pc')).toHaveAttribute('aria-label', 'Programa 3');
});

test('añadir a la cola y quitar', async ({ app }) => {
  const p = await app({ 'pod.favs': [pod(0)], 'pod.tab2': 'list' });
  await p.locator('#list-body .pc').click();
  const q = p.locator('#detail-body .nep').first().locator('[data-act=q]');
  await q.click();
  await expect(q).toHaveAttribute('aria-label', 'Quitar de la cola');
  expect(await p.evaluate(() => JSON.parse(localStorage.getItem('pod.queue')).length)).toBe(1);
  await q.click();
  await expect(q).toHaveAttribute('aria-label', 'Añadir a la cola');
});

test('cada perfil tiene su lista', async ({ app }) => {
  const p = await app({
    'pod.g.profiles': [{ id: 'main', name: 'Ana', color: 'red' }, { id: 'p2', name: 'Leo', color: 'blue' }],
    'pod.favs': [pod(1)], 'pod.p.p2.favs': [pod(2)], 'pod.tab2': 'list', 'pod.p.p2.tab2': 'list'
  });
  await p.locator('[data-prof=main]').click();
  await expect(p.locator('#list-body .pc')).toHaveAttribute('aria-label', 'Programa 1');
  await p.evaluate(() => openWho(false, false));
  await p.locator('[data-prof=p2]').click();
  await expect(p.locator('#list-body .pc')).toHaveAttribute('aria-label', 'Programa 2');
});

test('guardar una copia y restaurarla', async ({ app }) => {
  const p = await app({ 'pod.favs': [pod(5)], 'pod.queue': [ep(1), ep(2)], 'pod.tab2': 'list' });
  await p.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }); openSheet('settings'); });
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('#bk-save').click()]);
  const path = await file.path();
  await p.evaluate(() => { localStorage.setItem('pod.favs', '[]'); localStorage.setItem('pod.queue', '[]'); });
  await p.locator('#bk-file').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: fs.readFileSync(path) });
  await Promise.all([p.waitForEvent('load'), p.locator('#bk-go').click()]);
  await expect(p.locator('#list-body .pc')).toHaveAttribute('aria-label', 'Programa 5');
  expect(await p.evaluate(() => JSON.parse(localStorage.getItem('pod.queue')).map(e => e.id))).toEqual(['e1', 'e2']);
});

test('un archivo que no es una copia no cambia nada', async ({ app }) => {
  const p = await app({ 'pod.favs': [pod(5)] });
  await p.locator('#bk-file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hola":1}') });
  await expect(p.locator('#toast')).toContainText('no es una copia');
  expect(await p.evaluate(() => JSON.parse(localStorage.getItem('pod.favs')).length)).toBe(1);
});

test('lo que quedaba de Spotify se borra en todos los perfiles, y lo demás se queda', async ({ app }) => {
  const sp = { id: 'sp:abc', title: 'De Spotify', author: 'X', art: 'icon-192.png' }, spEp = { ...ep(9), id: 'sp:xyz', showId: 'sp:abc' }, now = Date.now();
  const data = x => ({
    [x + 'favs']: [sp, pod(0)], [x + 'queue']: [spEp, ep(1)], [x + 'recent']: [spEp, ep(1)], [x + 'history']: [{ ep: spEp, at: now }, { ep: ep(1), at: now }],
    [x + 'muted']: ['sp:abc', 1001], [x + 'notified']: ['sp:xyz', 'e1'], [x + 'prog']: { 'sp:xyz': { p: 50, d: 100, t: now }, e1: { p: 50, d: 100, t: now } },
    [x + 'feed']: { t: now, key: 'x', eps: [spEp, ep(1)] }, [x + 'current']: spEp
  });
  const p = await app({ ...data('pod.'), ...data('pod.p.p2.'), 'pod.g.profiles': [{ id: 'main', name: 'Uno', color: 'red' }, { id: 'p2', name: 'Dos', color: 'blue' }], 'pod.g.chap': { 'sp:xyz': { l: [], at: now }, e1: { l: [], at: now } }, 'pod.g.descs': { 'sp:abc': { d: 'x', at: now }, 1000: { d: 'y', at: now } } });
  const left = await p.evaluate(() => Object.fromEntries(Object.entries(localStorage).map(([k, v]) => [k, JSON.parse(v)])));
  expect(JSON.stringify(left)).not.toContain('"sp:');
  for (const x of ['pod.', 'pod.p.p2.']) {
    expect(left[x + 'favs'].map(f => f.id)).toEqual([1000]);
    expect(left[x + 'queue'].map(e => e.id)).toEqual(['e1']);
    expect(left[x + 'recent'].map(e => e.id)).toEqual(['e1']);
    expect(left[x + 'history'].map(h => h.ep.id)).toEqual(['e1']);
    expect(left[x + 'muted']).toEqual([1001]);
    expect(left[x + 'notified']).toContain('e1');
    expect(Object.keys(left[x + 'prog'])).toEqual(['e1']);
    expect(left[x + 'current']).toBe(null);
  }
  expect(left['pod.p.p2.feed'].eps.map(e => e.id)).toEqual(['e1']);
  expect(Object.keys(left['pod.g.chap'])).toEqual(['e1']);
  expect(Object.keys(left['pod.g.descs'])).toEqual(['1000']);
});

test('buscar enseña los podcasts de Apple y nada de Spotify', async ({ app }) => {
  const p = await app({ 'pod.tab2': 'search' });
  await p.locator('#q').fill('programa');
  await expect(p.locator('#search-body .pc')).toHaveCount(40);
  await expect(p.locator('#search-body')).not.toContainText('Spotify');
});

test('si la búsqueda falla, lo dice', async ({ app, page }) => {
  const p = await app({ 'pod.tab2': 'search' });
  await page.route('https://itunes.apple.com/search*', r => r.abort());
  await p.locator('#q').fill('programa');
  await expect(p.locator('#search-body')).toContainText('No se pudo buscar');
});

test('se borra el registro de audio que guardaban versiones anteriores', async ({ app }) => {
  const p = await app({ 'pod.g.alog': [[1, 'suena']], 'pod.favs': [pod(0)] });
  expect(await p.evaluate(() => localStorage.getItem('pod.g.alog'))).toBeNull();
  await p.locator('#open-settings').click();
  await expect(p.locator('#settings-sheet')).not.toContainText('registro de audio');
});
