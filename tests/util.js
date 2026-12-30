const base = require('@playwright/test');
const DAY = 864e5;

/* Datos inventados con la misma forma que los de Apple: las pruebas no dependen de internet */
const shows = Array.from({ length: 40 }, (_, i) => ({ collectionId: 1000 + i, collectionName: `Programa ${i}`, artistName: `Autora ${i}`, artworkUrl600: '/icon-192.png', primaryGenreName: 'Noticias' }));
const lookup = (ids, limit) => ids.flatMap(id => {
  const s = shows.find(x => x.collectionId === +id);
  return s ? [{ wrapperType: 'track', ...s, trackCount: 5 }, ...Array.from({ length: Math.min(5, limit) }, (_, i) => ({
    wrapperType: 'podcastEpisode', trackId: +id * 100 + i, trackName: `Capítulo ${5 - i} de ${s.collectionName}`, collectionId: +id, collectionName: s.collectionName,
    episodeUrl: `https://audio.test/${id}-${i}.mp3`, releaseDate: new Date(Date.now() - (i * 7 + 1) * DAY).toISOString(), trackTimeMillis: 18e5, shortDescription: 'Descripción.' }))] : [];
});
const pod = i => ({ id: 1000 + i, title: `Programa ${i}`, author: `Autora ${i}`, art: 'icon-192.png', genre: 'Noticias' });
const ep = i => ({ id: `e${i}`, showId: 1000, show: 'Programa 0', title: `Episodio ${i}`, date: new Date(Date.now() - (i + 1) * DAY).toISOString(), dur: 1800, url: 'https://audio.test/x.mp3', art: 'icon-192.png', desc: 'Texto de la descripción. '.repeat(20) });

async function stub(page) {
  await page.route(u => !/^http:\/\/127\.0\.0\.1:8123\//.test(u.href), route => {
    const u = new URL(route.request().url());
    if (u.hostname !== 'itunes.apple.com') return route.abort();
    const cb = u.searchParams.get('callback');
    let d = { results: [] };
    if (u.pathname === '/search') d.results = shows;
    else if (u.pathname === '/lookup') d.results = lookup(u.searchParams.get('id').split(','), +u.searchParams.get('limit') || 1);
    else d = { feed: { entry: shows.slice(0, 10).map(s => ({ id: { attributes: { 'im:id': String(s.collectionId) } }, 'im:name': { label: s.collectionName }, 'im:artist': { label: s.artistName }, 'im:image': [{ label: 'icon-192.png' }], category: { attributes: { label: 'Noticias' } } })) } };
    return route.fulfill({ contentType: cb ? 'text/javascript' : 'application/json', headers: { 'access-control-allow-origin': '*' }, body: cb ? `${cb}(${JSON.stringify(d)})` : JSON.stringify(d) });
  });
}

const test = base.test.extend({
  /* abre la app con lo que se le pase ya guardado; al acabar, cualquier error de JavaScript hace fallar la prueba */
  app: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.stack || String(e)));
    await stub(page);
    await use(async (saved = {}) => {
      await page.addInitScript(s => {
        if (sessionStorage.getItem('sembrado')) return;
        sessionStorage.setItem('sembrado', '1');
        for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
      }, saved);
      await page.goto('/index.html');
      await base.expect(page.locator('.tabs')).toBeVisible();
      return page;
    });
    base.expect(errors).toEqual([]);
  }
});
module.exports = { test, expect: base.expect, pod, ep };
