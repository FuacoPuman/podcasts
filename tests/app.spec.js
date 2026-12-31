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

test('los podcasts de Spotify salen al buscarlos, con sus episodios', async ({ app }) => {
  const n = JSON.parse(fs.readFileSync('spotify.json', 'utf8')).shows[0].eps.length;
  const p = await app({ 'pod.tab2': 'search' });
  await p.locator('#q').fill('camino de mario');
  await p.locator('#search-body .pc', { hasText: 'El Camino de Mario' }).click();
  await expect(p.locator('#detail-body .nep')).toHaveCount(n);
});

test('se borra el registro de audio que guardaban versiones anteriores', async ({ app }) => {
  const p = await app({ 'pod.g.alog': [[1, 'suena']], 'pod.favs': [pod(0)] });
  expect(await p.evaluate(() => localStorage.getItem('pod.g.alog'))).toBeNull();
  await p.locator('#open-settings').click();
  await expect(p.locator('#settings-sheet')).not.toContainText('registro de audio');
});
