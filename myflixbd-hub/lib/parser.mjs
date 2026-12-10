import { load } from 'cheerio';
import { createHash } from 'node:crypto';
export const text = s => String(s || '').replace(/\s+/g, ' ').trim();
const adult = /(?:adult|porn|xxx|18\s*\+|desiboobs)/i;
export function safeUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const u = new URL(value.trim(), base);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || adult.test(u.href)) return null;
    u.hash = '';
    return u.href;
  } catch { return null; }
}
export function internal(value, base) {
  const url = safeUrl(value, base);
  return url && new URL(url).origin === new URL(base).origin ? url : null;
}
export function detailUrl(value, base) {
  const url = internal(value, base);
  return url && /^\/(movie|tv-show)\/[^/]+\/?$/.test(new URL(url).pathname) ? url : null;
}
export function sectionFor(url) {
  const parts = new URL(url).pathname.split('/').filter(Boolean);
  if (parts[0] === 'movie') return { slug: 'movies', name: 'Movies', url: new URL('/movie/', url).href };
  if (parts[0] === 'tv-show') return { slug: 'series', name: 'Series', url: new URL('/tv-show/', url).href };
  return { slug: parts.slice(0, 2).join('-').toLowerCase(), name: parts.slice(0, 2).join(' / '), url };
}
export function listing(html, url) {
  const $ = load(html), details = new Set(), pages = new Set(), sections = new Map();
  const xml = load(html, { xmlMode: true });
  xml('loc').each((_, el) => {
    const target = internal(text(xml(el).text()), url);
    if (!target) return;
    if (detailUrl(target, url)) details.add(target);
    else if (/\.xml(?:\?|$)/i.test(target) || /\/(movie|tv-show|movie-genre|tv-genre)\//.test(new URL(target).pathname)) pages.add(target);
  });
  $('a[href],link[rel="next"]').each((_, el) => {
    const target = internal($(el).attr('href'), url);
    if (!target || adult.test($(el).text())) return;
    if (detailUrl(target, url)) { details.add(target); return; }
    const path = new URL(target).pathname;
    if (/^\/(?:movie|tv-show)\/(?:page\/\d+\/?)?$/.test(path) || /^\/(?:movie-genre|tv-genre)\/[^/]+\/(?:page\/\d+\/?)?$/.test(path) || (new URL(target).searchParams.has('paged') && /^\/(movie|tv-show|movie-genre|tv-genre)(\/|$)/.test(path))) {
      pages.add(target);
      if (!/\/page\//.test(path)) {
        const section = sectionFor(target);
        section.name = text($(el).text()) || section.name;
        sections.set(section.slug, section);
      }
    }
  });
  return { details: [...details], pages: [...pages], sections: [...sections.values()] };
}
export function parseDetail(html, url) {
  const $ = load(html);
  const title = text($('h1').first().text() || $('meta[property="og:title"]').attr('content'));
  if (!title || adult.test(title)) throw new Error('Missing or excluded content title');
  const links = new Map();
  function add(value, label = '', hint = '') {
    const target = safeUrl(value, url);
    if (!target || adult.test(label)) return;
    const path = new URL(target).pathname;
    let kind = hint;
    if (/\.(m3u8|mpd)$/i.test(path)) kind = 'stream';
    else if (/\.(mp4|mkv|webm|avi|zip)$/i.test(path)) kind = hint === 'stream' ? hint : 'download';
    if (!kind && /download|ডাউনলোড/i.test(label)) kind = 'download';
    if (!kind && /watch|play|stream|server|দেখুন/i.test(label)) kind = 'stream';
    if (!['stream', 'download', 'embed'].includes(kind)) return;
    const key = `${kind}:${target}`;
    if (!links.has(key)) links.set(key, { url: target, kind, label: text(label) || new URL(target).hostname, host: new URL(target).hostname, direct: /\.(mp4|webm|m3u8|mpd|mkv)$/i.test(path) });
  }
  // Related-card links are never treated as media links.
  $('a[href]').each((_, el) => {
    const label = text($(el).text());
    if (!detailUrl($(el).attr('href'), url)) add($(el).attr('href'), label);
  });
  $('video[src],video source[src],audio[src]').each((_, el) => add($(el).attr('src'), $(el).attr('title'), 'stream'));
  $('iframe[src]').each((_, el) => {
    const src = $(el).attr('src');
    if (/player|embed|stream|video/i.test(`${src} ${$(el).attr('title') || ''}`)) add(src, $(el).attr('title') || 'Embedded player', 'embed');
  });
  $('[data-url],[data-src],[data-file],[data-video],[data-stream],[data-href]').each((_, el) => {
    for (const attr of ['data-url','data-src','data-file','data-video','data-stream','data-href']) {
      const label = text($(el).text() || $(el).attr('title'));
      add($(el).attr(attr), label, /^(data-video|data-stream)$/.test(attr) ? 'stream' : '');
    }
  });
  // Only parse data; never eval scripts or execute remote player code.
  function walk(value, label = '', depth = 0) {
    if (depth > 30 || value == null) return;
    if (Array.isArray(value)) { for (const item of value) walk(item, label, depth + 1); return; }
    if (typeof value !== 'object') return;
    const name = text(value.label || value.title || value.name || label);
    for (const [key, v] of Object.entries(value)) {
      if (typeof v === 'string' && /^(file|src|contentUrl|embedUrl|stream|video_url|download_url)$/i.test(key)) add(v, name, /download/i.test(key) ? 'download' : /embed/i.test(key) ? 'embed' : 'stream');
      else if (typeof v === 'object') walk(v, name, depth + 1);
    }
  }
  $('script').each((_, el) => {
    const source = $(el).html() || '';
    try { walk(JSON.parse(source)); } catch { /* Not JSON. Extract literal media URLs only. */ }
    for (const match of source.matchAll(/["']((?:https?:)?(?:\\\/|\/){2}[^"'\s<>]+)["']/g)) {
      const candidate = match[1].replace(/\\\//g, '/').replace(/\\u0026/g, '&');
      if (/\.(m3u8|mpd|mp4|webm)(?:\?|$)/i.test(candidate)) add(candidate, 'Player source', 'stream');
    }
  });
  const categories = new Map([[sectionFor(url).slug, sectionFor(url)]]);
  $('a[href]').each((_, el) => {
    const target = internal($(el).attr('href'), url);
    // Avoid assigning every global navigation category to every title.
    if (target && /\/(movie-genre|tv-genre)\/[^/]+\/?$/.test(new URL(target).pathname) && $(el).closest('nav,header,footer,aside,.menu').length === 0 && $(el).closest('article,.genres,.genre,.metadata,.movie-info,.tv-info').length) {
      const s = sectionFor(target); s.name = text($(el).text()) || s.name; categories.set(s.slug, s);
    }
  });
  const poster = safeUrl($('meta[property="og:image"]').attr('content') || $('article img,main img').first().attr('data-src') || $('article img,main img').first().attr('src'), url);
  const records = [...links.values()];
  return {
    id: createHash('sha256').update(new URL(url).pathname.replace(/\/$/, '')).digest('hex').slice(0, 20),
    url, title, type: new URL(url).pathname.startsWith('/movie/') ? 'movie' : 'series',
    poster, description: text($('meta[name="description"],meta[property="og:description"]').first().attr('content')),
    sections: [...categories.keys()], section_records: [...categories.values()], links: records,
    stream_status: records.some(l => l.kind === 'stream' || l.kind === 'embed') ? 'found' : 'not_exposed_in_html',
    fetched_at: new Date().toISOString()
  };
}
