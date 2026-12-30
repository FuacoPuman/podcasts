const { test, expect, ep } = require('./util');

/* Toques con su propia hora, para que la velocidad del gesto no dependa de lo rápido que vaya el ordenador */
async function finger(page) {
  const c = await page.context().newCDPSession(page);
  let t = Date.now() / 1000, x = 0, y = 0;
  const send = (type, pts) => c.send('Input.dispatchTouchEvent', { type, timestamp: t, touchPoints: pts });
  return {
    async down(X, Y) { x = X; y = Y; t += 1; await send('touchStart', [{ x, y }]); },
    async move(dy, ms = 400, dx = 0, steps = 10) { for (let i = 0; i < steps; i++) { t += ms / steps / 1000; x += dx / steps; y += dy / steps; await send('touchMove', [{ x, y }]); } },
    async up(rest = 200) { t += rest / 1000; await send('touchEnd', []); }, // rest: ms quieto antes de soltar
    async cancel() { await send('touchCancel', []); }
  };
}
const isOpen = (p, s) => p.evaluate(s => document.querySelector(s).classList.contains('open'), s);
const shift = (p, s) => p.evaluate(s => Math.round(new DOMMatrix(getComputedStyle(document.querySelector(s)).transform).m42), s);
const settled = async (p, s, open) => {
  await expect.poll(() => isOpen(p, s)).toBe(open);
  if (open) await expect.poll(() => shift(p, s)).toBe(0);
  expect(await p.evaluate(s => [document.querySelector(s).style.transform, document.querySelector('#scrim').style.opacity, document.querySelectorAll('.dragging').length], s)).toEqual(['', '', 0]);
};
const show = async (p, s, fn) => { await p.evaluate(fn); await expect.poll(() => shift(p, s)).toBe(0); };
const top = (p, s) => p.evaluate(s => document.querySelector(s).getBoundingClientRect().top, s);
const playing = { 'pod.current': ep(0), 'pod.queue': Array.from({ length: 8 }, (_, i) => ep(i + 1)) };

const panels = [
  ['#settings-sheet', () => openSheet('settings')], ['#up-sheet', () => openSheet('up')], ['#player', () => openPlayer()],
  ['#live', () => document.querySelector('#live').classList.add('open')], ['#spot', () => document.querySelector('#spot').classList.add('open')]
];
for (const [s, open] of panels) {
  test(`${s}: sigue al dedo, vuelve si es corto y se cierra si es largo o rápido`, async ({ app }) => {
    const p = await app(playing), f = await finger(p);
    await show(p, s, open);
    const y = (await top(p, s)) + 25;
    await f.down(195, y); await f.move(80);
    await expect.poll(() => shift(p, s)).toBeGreaterThan(50);
    expect(await shift(p, s)).toBeLessThanOrEqual(80);
    await f.up(); await settled(p, s, true);
    await f.down(195, y); await f.move(320); await f.up(); await settled(p, s, false);
    await show(p, s, open);
    await f.down(195, y); await f.move(100, 100, 0, 6); await f.up(5); await settled(p, s, false);
  });
}

test('un gesto interrumpido deja el panel abierto', async ({ app }) => {
  const p = await app(), f = await finger(p);
  await show(p, '#settings-sheet', () => openSheet('settings'));
  await f.down(195, await top(p, '#settings-sheet') + 25); await f.move(300); await f.cancel();
  await settled(p, '#settings-sheet', true);
});

test('dentro de un panel largo se puede bajar y subir sin cerrarlo', async ({ app }) => {
  const p = await app(), f = await finger(p), s = '#settings-sheet';
  const scroll = () => p.evaluate(() => document.querySelector('#settings-sheet').scrollTop);
  await show(p, s, () => openSheet('settings'));
  await f.down(195, 500); await f.move(-200); await f.up();
  await expect.poll(scroll).toBeGreaterThan(100);
  const was = await scroll();
  await f.down(195, 400); await f.move(60); await f.up();
  await expect.poll(scroll).toBeLessThan(was);
  await settled(p, s, true);
});

test('en el reproductor, deslizar hacia arriba sube las opciones', async ({ app }) => {
  const p = await app(playing), f = await finger(p), s = '#up-sheet';
  await show(p, '#player', () => openPlayer());
  await f.down(195, 500); await f.move(-60);
  await expect.poll(() => isOpen(p, s)).toBe(true);
  expect(await shift(p, s)).toBeGreaterThan(300);
  await f.up(); await settled(p, s, false);
  await f.down(195, 600); await f.move(-350); await f.up(); await settled(p, s, true);
  expect(await isOpen(p, '#player')).toBe(true);
});

test('el gesto sigue aunque el panel se repinte', async ({ app }) => {
  const p = await app(playing), f = await finger(p), s = '#up-sheet';
  await show(p, s, () => openSheet('up'));
  await f.down(80, await top(p, '#up-body h3') + 8); await f.move(70);
  await p.evaluate(() => renderUp());
  await f.move(280);
  await expect.poll(() => shift(p, s)).toBeGreaterThan(250);
  await f.up(); await settled(p, s, false);
});

test('la cola se reordena arrastrando y el panel no se mueve', async ({ app }) => {
  const p = await app(playing), f = await finger(p);
  await show(p, '#up-sheet', () => openSheet('up'));
  const g = p.locator('#up-sheet .grip').first();
  await g.scrollIntoViewIfNeeded();
  const b = await g.boundingBox();
  await f.down(b.x + b.width / 2, b.y + b.height / 2); await f.move(150);
  await expect.poll(() => p.locator('#up-sheet li').first().getAttribute('data-id')).toBe('e2');
  await f.up(); await settled(p, '#up-sheet', true);
  const ids = await p.evaluate(() => JSON.parse(localStorage.getItem('pod.queue')).map(e => e.id));
  expect(ids[0]).toBe('e2'); expect([...ids].sort()).toEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8']);
});

test('el control del temporizador no arrastra el panel', async ({ app }) => {
  const p = await app(), f = await finger(p), r = p.locator('#custom');
  await show(p, '#sleep-sheet', () => openSheet('sleep'));
  await r.scrollIntoViewIfNeeded();
  const b = await r.boundingBox();
  await f.down(b.x + b.width / 2, b.y + b.height / 2); await f.move(30, 400, 90); await f.up();
  await expect.poll(() => r.inputValue().then(Number)).toBeGreaterThan(75);
  await settled(p, '#sleep-sheet', true);
});

test('con el teclado abierto se esconden las barras, y al bajar por los resultados se cierra', async ({ app }) => {
  const p = await app({ ...playing, 'pod.tab2': 'search' }), f = await finger(p);
  await p.evaluate(() => { window.alto = innerHeight; Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => window.alto }); });
  const keyboard = open => p.evaluate(o => { window.alto = o ? 500 : document.documentElement.clientHeight; visualViewport.dispatchEvent(new Event('resize')); }, open);
  await p.locator('#q').fill('programa');
  await keyboard(true);
  await expect(p.locator('#search-body .pc')).toHaveCount(40);
  await expect(p.locator('.tabs')).toBeHidden(); await expect(p.locator('#mini')).toBeHidden();
  await p.waitForTimeout(1100); // pasado el plazo de comprobación, siguen escondidas
  await expect(p.locator('.tabs')).toBeHidden();
  await f.down(195, 450); await f.move(-200); await f.up();
  await expect(p.locator('#q')).not.toBeFocused();
  await keyboard(false);
  await expect(p.locator('.tabs')).toBeVisible(); await expect(p.locator('#mini')).toBeVisible();
  // Android: el teclado se cierra sin que el campo pierda el foco
  await p.evaluate(() => scrollTo(0, 0)); await p.locator('#q').focus(); await keyboard(true);
  await expect(p.locator('.tabs')).toBeHidden();
  await keyboard(false);
  await expect(p.locator('#q')).toBeFocused(); await expect(p.locator('.tabs')).toBeVisible();
});
