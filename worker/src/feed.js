// Lectura del principio de un RSS: solo los primeros episodios, para gastar muy poca CPU.
const MAX_BYTES = 262144, MAX_ITEMS = 6, DAY = 864e5, SOON = 10 * 60e3;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unesc = s => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, x, n) => {
  if (n) return ENT[n.toLowerCase()] ?? m;
  const c = d ? +d : parseInt(x, 16);
  return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m;
});
export function clean(s) {
  const cd = /<!\[CDATA\[([\s\S]*?)\]\]>/.exec(s);
  return unesc(cd ? cd[1] : unesc(s)).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
const tag = (x, t) => {
  const a = x.indexOf('<' + t); if (a < 0) return '';
  const b = x.indexOf('>', a) + 1, c = x.indexOf('</' + t + '>', b);
  return b && c >= 0 ? x.slice(b, c) : '';
};
const nextItem = (x, from) => {
  for (let i = from; (i = x.indexOf('<item', i)) >= 0; i += 5) if (/[\s>]/.test(x[i + 5] || '')) return i;
  return -1;
};
export function parseItems(xml) {
  const out = [];
  for (let i = nextItem(xml, 0); i >= 0 && out.length < MAX_ITEMS;) {
    const end = xml.indexOf('</item>', i); if (end < 0) break;
    const x = xml.slice(i, end), date = Date.parse(clean(tag(x, 'pubDate'))), title = clean(tag(x, 'title')).slice(0, 200);
    if (date) out.push({ id: (clean(tag(x, 'guid')) || title).slice(0, 150), title: title || 'Episodio nuevo', date });
    i = nextItem(xml, end);
  }
  return out;
}
export async function readItems(res) {
  const rd = res.body.getReader(); let td, x = '', n = 0, from = 0, items = 0;
  try {
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      if (!td) {
        const enc = /encoding=["']([\w-]+)/i.exec(new TextDecoder('latin1').decode(value.subarray(0, 200)))?.[1];
        try { td = new TextDecoder(enc || 'utf-8'); } catch { td = new TextDecoder(); }
      }
      x += td.decode(value, { stream: true }); n += value.length;
      for (let e; (e = x.indexOf('</item>', from)) >= 0; from = e + 7) items++;
      from = Math.max(from, x.length - 6);
      if (items >= MAX_ITEMS || n >= MAX_BYTES) break;
    }
  } finally { rd.cancel().catch(() => {}); }
  return parseItems(x);
}
/* Qué hay de nuevo respecto a lo guardado. La primera vez (last_date null) solo se toma nota. */
export function diff(feed, items, now) {
  const out = items.filter(i => i.date <= now + SOON), seen = JSON.parse(feed.seen || '[]');
  const last = Math.max(feed.last_date ?? 0, ...out.map(i => i.date));
  const fresh = feed.last_date == null ? [] : out.filter(i => i.date > feed.last_date && i.date > now - 3 * DAY && !seen.includes(i.id)).sort((a, b) => a.date - b.date);
  return { fresh, last: last || now, seen: [...new Set([...out.map(i => i.id), ...seen])].slice(0, 20) };
}
