// Offline fixture site used by `node test/e2e.mjs`.
// Mimics the shape of the real source: nav sections, paginated listings,
// detail pages with poster + download / stream / subtitle links.

import http from 'node:http';

const PORT = Number(process.env.FIXTURE_PORT || 4500 + Math.floor(Math.random() * 300));

const POSTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#182430"/><text x="150" y="225" fill="#4da3ff" font-size="22" text-anchor="middle" font-family="sans-serif">poster</text></svg>`;

const SECTIONS = {
  alpha: ['the-chosen', 'devils-crest', 'vivant'],
  beta: ['clayface-2026', 'dark-season-2'],
  gamma: ['blue-box', 'overgeared'],
};

const ITEMS = {
  'alpha/the-chosen': {
    title: 'The Chosen (Season 1-6) Dual Audio Hindi-English 480p 720p 1080p',
    desc: 'The Chosen complete series, dual audio.',
    links: [
      ['https://hubcloud.example/extract/abc123', '1080p [1.4GB] HubCloud'],
      ['https://pixeldrain.com/u/xyz789', '720p [500MB] PixelDrain'],
      ['https://example-cdn.test/files/the-chosen-s01e01.mkv', '480p [190MB] Direct'],
      ['https://streamtape.example/e/abc', 'Watch online'],
      ['https://example-cdn.test/files/the-chosen.srt', 'English subtitle'],
    ],
    iframe: 'https://vidsrc.example/embed/tt1234',
  },
  'alpha/devils-crest': {
    title: 'Devils Crest (Season 1) Multi Audio 480p 720p 1080p',
    desc: 'Devils Crest multi audio.',
    links: [
      ['https://gofile.io/d/abc', '1080p [830MB] Gofile'],
      ['https://mega.nz/file/xyz', '720p [180MB] Mega'],
    ],
  },
  'alpha/vivant': {
    title: 'Vivant (Season 1) Multi Audio 480p 720p 1080p',
    desc: 'Vivant.',
    links: [['https://drive.google.com/file/d/abcd/view', '1080p [1.6GB] GDrive']],
  },
  'beta/clayface-2026': {
    title: 'Clayface (2026) Dual Audio Hindi-English 2160p 1080p WEB-DL',
    desc: 'Clayface movie.',
    links: [
      ['https://filepress.example/file/abc', '4K HDR [12GB] FilePress'],
      ['https://example-cdn.test/files/clayface-2160p.mkv', '2160p [12GB] direct'],
      ['https://example-cdn.test/files/clayface-2026.torrent?kind=torrent', '2160p torrent file'],
    ],
  },
  'beta/dark-season-2': {
    title: 'Dark (Season 2) Hindi English German 1080p',
    desc: 'Dark season two.',
    links: [['https://streamwish.example/e/1a2b', '1080p StreamWish']],
  },
  'gamma/blue-box': {
    title: 'Blue Box (Season 1 & 2) Hindi Dubbed 1080p 720p',
    desc: 'Anime series.',
    links: [
      ['https://example-cdn.test/files/blue-box-s02e09.mkv', '1080p [400MB]'],
      ['https://doodstream.example/e/zzz', '720p DoodStream'],
    ],
  },
  'gamma/overgeared': {
    title: 'Overgeared (Season 1) Hindi Dubbed 1080p 720p E11 Added',
    desc: 'Anime series.',
    links: [['https://pixeldrain.com/u/qqq', '1080p [500MB]']],
  },
};

function page(title, body) {
  return `<!doctype html><html><head><title>${title}</title>
  <meta property="og:title" content="${title}">
  <meta property="og:image" content="http://127.0.0.1:${PORT}/poster.svg">
  <meta property="og:description" content="fixture page">
  </head><body>
  <header><nav>
    <a href="/">Home</a>
    <a href="/alpha">Alpha</a>
    <a href="/beta">Beta</a>
    <a href="/gamma">Gamma</a>
    <a href="/contact">Contact</a>
  </nav></header>
  <main>${body}</main></body></html>`;
}

function card(slug, title) {
  return `<article class="card">
    <a href="/${slug}"><img src="/poster.svg" alt="${title} poster">
    <h3>${title}</h3></a>
  </article>`;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (/^\/(advancedsearch\.php|metadata\/)/.test(url.pathname) && iaRoute(url, res) !== false) return;
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (path === '/poster.svg') {
    res.writeHead(200, { 'content-type': 'image/svg+xml' });
    return res.end(POSTER_SVG);
  }

  if (path === '/') {
    const body = `<h1>Latest</h1>${Object.entries(ITEMS)
      .slice(0, 3)
      .map(([slug, item]) => card(slug, item.title))
      .join('')}`;
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(page('Fixture home', body));
  }

  const [section, ...rest] = path.slice(1).split('/');

  if (!SECTIONS[section]) {
    res.writeHead(404, { 'content-type': 'text/html' });
    return res.end(page('404', '<p>not found</p>'));
  }

  if (!rest.length) {
    const pageNum = Number(url.searchParams.get('page') || 1);
    const slugs = Object.keys(ITEMS).filter((s) => s.startsWith(`${section}/`));
    const perPage = section === 'gamma' ? 1 : 2;
    const slice = slugs.slice((pageNum - 1) * perPage, pageNum * perPage);
    const body = `<h1>${section}</h1>
      ${slice.map((s) => card(s, ITEMS[s].title)).join('')}
      <div class="pagination">
        ${pageNum * perPage < slugs.length ? `<a class="next" href="/${section}?page=${pageNum + 1}">Next »</a>` : ''}
      </div>`;
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(page(section, body));
  }

  const slug = `${section}/${rest.join('/')}`;
  const item = ITEMS[slug];
  if (!item) {
    res.writeHead(404, { 'content-type': 'text/html' });
    return res.end(page('404', '<p>no item</p>'));
  }
  const body = `<h1>${item.title}</h1>
    <div class="entry-content">
      <p>${item.desc}</p>
      <img src="/poster.svg" alt="poster">
      ${item.iframe ? `<iframe src="${item.iframe}" title="player"></iframe>` : ''}
      ${item.links.map(([href, label, kind]) => `<a href="${href}"${kind ? ` data-kind="${kind}"` : ''}>${label}</a>`).join('\n')}
      <a href="/${section}">back</a>
    </div>`;
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(page(item.title, body));
});

// ---- minimal Internet Archive API emulation (used by test/archive-e2e.mjs) ----
export const IA = {
  collection: 'feature_films',
  docs: [
    { identifier: 'night-of-the-living-dead', title: 'Night of the Living Dead', year: '1968', description: 'Classic horror.' },
    { identifier: 'plan-9', title: 'Plan 9 from Outer Space', year: '1959', description: 'Sci-fi cult movie.' },
    { identifier: 'metropolis', title: 'Metropolis', year: '1927', description: 'Silent science fiction film.' },
  ],
  files: {
    'night-of-the-living-dead': [
      { name: 'night.mp4', size: '734003200', format: 'MPEG4' },
      { name: 'night.ia.mp4', size: '900000000', format: 'MPEG4' },
      { name: 'night.ogv', size: '400000000', format: 'Ogg Video' },
      { name: 'night.srt', size: '41000', format: 'SubRip' },
      { name: 'night_thumb.jpg', size: '9000', format: 'JPEG Thumb' },
    ],
    'plan-9': [{ name: 'plan9.mp4', size: '500000000', format: 'MPEG4' }],
    metropolis: [{ name: 'metropolis.mp4', size: '1500000000', format: 'MPEG4' }],
  },
};

function iaRoute(url, res) {
  const json = (body) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === '/advancedsearch.php') {
    return json({ response: { numFound: IA.docs.length, docs: IA.docs } });
  }
  if (url.pathname.startsWith('/metadata/')) {
    const id = decodeURIComponent(url.pathname.split('/')[2] || '');
    const doc = IA.docs.find((d) => d.identifier === id);
    if (!doc) {
      res.writeHead(404).end('{}');
      return;
    }
    return json({ metadata: doc, files: IA.files[id] || [] });
  }
  return false;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`fixture site on http://127.0.0.1:${PORT}`);
});
