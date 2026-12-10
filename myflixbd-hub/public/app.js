const $ = s => document.querySelector(s);
let page = 1, pages = 0, controller, serial = 0;
function node(tag, value, cls) { const el = document.createElement(tag); if (value) el.textContent = value; if (cls) el.className = cls; return el; }
function safeUrl(value) { try { const u = new URL(value); return ['http:','https:'].includes(u.protocol) ? u.href : null; } catch { return null; } }
function link(url, label) { const el = node('a', label, 'link'); el.href = safeUrl(url) || '#'; el.target = '_blank'; el.rel = 'noopener noreferrer'; return el; }
async function json(url, signal) { const res = await fetch(url, { signal }); if (!res.ok) throw new Error(`API: HTTP ${res.status}`); return res.json(); }
function show(item) {
  const body = $('#detail-body'); body.replaceChildren(node('div', item.type.toUpperCase(), 'tag'), node('h2', item.title));
  if (item.description) body.append(node('p', item.description, 'notice'));
  body.append(link(item.url, 'মূল কনটেন্ট পেজ ↗'));
  if (item.poster) body.append(link(item.poster, 'পোস্টার / ইমেজ ↗'));
  for (const [kind, title] of [['stream','স্ট্রিমিং'],['embed','প্লেয়ার সার্ভার'],['download','ডাউনলোড']]) {
    body.append(node('h3', title));
    const links = item.links.filter(l => l.kind === kind);
    if (!links.length) body.append(node('p', 'প্রকাশ্য HTML-এ লিংক পাওয়া যায়নি।', 'notice'));
    for (const l of links) {
      body.append(link(l.url, `${l.label} · ${l.host}${l.direct ? ' · Direct' : ' · Server page'}`));
      if (kind === 'stream' && /\.(mp4|webm)(?:\?|$)/i.test(l.url)) {
        const video = node('video'); video.controls = true; video.preload = 'none'; video.src = safeUrl(l.url); body.append(video);
      }
    }
  }
  body.append(node('p', 'HLS, iframe ও অন্য সার্ভারের লিংক নতুন ট্যাবে খুলবে। CORS, DRM, মেয়াদোত্তীর্ণ টোকেন বা উৎসের সীমাবদ্ধতার জন্য প্লেব্যাক ব্যর্থ হতে পারে।', 'notice'));
  $('#detail').showModal();
}
async function load() {
  const request = ++serial;
  controller?.abort(); controller = new AbortController();
  const params = new URLSearchParams({ page, limit: 36 });
  if ($('#search').value) params.set('q', $('#search').value);
  if ($('#sections').value) params.set('section', $('#sections').value);
  if ($('#type').value) params.set('type', $('#type').value);
  $('#error').textContent = '';
  $('#count').textContent = 'লোড হচ্ছে…';
  try {
    const data = await json(`/api/all?${params}`, controller.signal);
    if (request !== serial) return;
    pages = data.pages;
    $('#grid').replaceChildren();
    for (const item of data.items) {
      const card = node('button', '', 'card'), poster = node('div', '', 'poster');
      poster.append(node('span', item.type === 'movie' ? '▶' : '▤'));
      if (safeUrl(item.poster)) { const img = node('img'); img.src = item.poster; img.alt = item.title; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.onerror = () => img.remove(); poster.replaceChildren(img); }
      card.append(poster, node('h3', item.title), node('div', `${item.type} / ${item.links.length} links`, 'tag'));
      card.onclick = () => show(item); $('#grid').append(card);
    }
    if (!data.items.length) $('#grid').append(node('div', data.updated_at ? 'এই ফিল্টারে কোনো কনটেন্ট পাওয়া যায়নি।' : 'এখনও লাইভ সিঙ্ক করা হয়নি। npm run crawl চালান অথবা GitHub Actions থেকে MyFlixBD catalog sync চালু করুন। কোনো নমুনা কনটেন্টকে লাইভ ফলাফল হিসেবে দেখানো হচ্ছে না।', 'empty'));
    $('#count').textContent = `${data.total} কনটেন্ট`;
    $('#page').textContent = `${page} / ${Math.max(1, pages)}`;
    const c = data.crawl;
    $('#status').textContent = `সর্বশেষ সিঙ্ক: ${data.updated_at ? new Date(data.updated_at).toLocaleString('bn-BD') : 'এখনও হয়নি'} · বাকি কাজ: ${c.pending} · অমীমাংসিত: ${c.unresolved} · ${c.complete ? 'বর্তমান ক্রল চক্র শেষ' : 'সম্পূর্ণ সংগ্রহ এখনও নিশ্চিত নয়'}${data.warning ? ' · ' + data.warning : ''}`;
    $('#prev').disabled = page <= 1; $('#next').disabled = page >= pages;
  } catch (e) { if (e.name !== 'AbortError') { $('#error').textContent = `ক্যাটালগ লোড করা যায়নি। ${e.message}`; $('#count').textContent = ''; } }
}
async function sections() {
  const data = await json('/api/sections'); const current = $('#sections').value;
  $('#sections').replaceChildren(new Option('সব বিভাগ', ''));
  for (const s of data.sections) $('#sections').append(new Option(`${s.name} (${s.count})`, s.slug));
  $('#sections').value = current;
}
$('#filters').onsubmit = e => { e.preventDefault(); page = 1; load(); };
$('#sections').onchange = $('#type').onchange = () => { page = 1; load(); };
$('#prev').onclick = () => { page--; load(); }; $('#next').onclick = () => { page++; load(); };
$('#close').onclick = () => $('#detail').close();
$('#detail').addEventListener('close', () => { for (const video of $('#detail').querySelectorAll('video')) { video.pause(); video.removeAttribute('src'); video.load(); } });
sections().catch(e => { $('#error').textContent = e.message; }); load();
setInterval(() => { if (!document.hidden && !$('#detail').open) { sections().catch(() => {}); load(); } }, 60000);
