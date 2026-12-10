// Link / title / quality classification helpers. Pure functions, no network.

export const DOWNLOAD_HOSTS = [
  'drive.google.com', 'docs.google.com', 'mega.nz', 'mega.io', 'pixeldrain.com', 'pixeldrain.dev',
  'hubcloud', 'hubdrive', 'gdflix', 'gdtot', 'filepress', 'filebee', 'filesbee', 'gofile.io',
  'mediafire.com', 'dropbox.com', '1fichier.com', 'solidfiles', 'mixdrop', 'upfiles', 'uploadhub',
  'onlinemovieshindi', 'shareweekly', 'dropgalaxy', 'usersdrive', 'clicknupload', 'nitroflare',
  'rapidgator', 'katfile', 'ddownload', 'hexupload', 'buzzheavier', 'filemoon', 'streamhub',
  'onedrive.live.com', '1drv.ms', 'mydrive', 'zippyshare', 'krakenfiles', 'easyupload',
  'send.cm', 'uploadrar', 'ouo.io', 'shrinkme', 'gplinks', 'gtlinks', 'linkvertise',
];

export const STREAM_HOSTS = [
  'streamtape', 'dood', 'doodstream', 'voe', 'vidsrc', 'vidcloud', 'streamhub', 'filemoon',
  'mixdrop', 'embedsito', 'embedsb', 'multiembed', 'smashystream', '2embed', 'player.', 'youtube.com',
  'youtu.be', 'dailymotion', 'ok.ru', 'vimeo', 'jwplayer', 'gdriveplayer', 'streamwish', 'luluvdo',
  'megacloud', 'vidhide', 'streamlare', 'upstream', 'netmagcdn', 'rapidcloud', 'abyssplayer',
];

export const DOWNLOAD_EXT = ['.mkv', '.mp4', '.avi', '.m4v', '.webm', '.zip', '.rar', '.7z', '.torrent', '.apk'];
export const SUBTITLE_EXT = ['.srt', '.vtt', '.ass', '.sub'];
export const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif', '.svg'];
export const STREAM_EXT = ['.m3u8', '.mpd'];

const QUALITY_RE = /\b(2160p|1440p|1080p|720p|480p|360p|4k|uhd|hdr10\+?|hdr|dv|dolby\s?vision|hevc|x265|x264|10\s?bit|8\s?bit|web-?dl|webrip|blu-?ray|bdrip|hdrip|hdtc|hdcam|dvdrip|remux)\b/gi;
const SIZE_RE = /(\d+(?:\.\d+)?)\s*(kb|mb|gb|tb)\b/i;
const EPISODE_RE = /\bS(\d{1,2})[\s._-]?E(\d{1,3})\b|\bSeason\s*(\d{1,2})\b|\bE(\d{1,3})\b/gi;

export function absolute(url, base) {
  if (!url) return '';
  try {
    return new URL(url, base).href;
  } catch {
    return '';
  }
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function cleanText(s) {
  return String(s || '')
    .replace(/\u200b|\u200e|\u200f/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugify(s) {
  return cleanText(s)
    .toLowerCase()
    .replace(/['’"]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function extractQuality(text) {
  const found = new Set();
  for (const m of String(text || '').matchAll(QUALITY_RE)) found.add(m[1].toLowerCase());
  return [...found];
}

export function extractSize(text) {
  const m = String(text || '').match(SIZE_RE);
  if (!m) return null;
  const value = Number(m[1]);
  const unit = m[2].toUpperCase();
  return { raw: `${m[1]} ${unit}`, bytes: Math.round(value * { KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 }[unit]) };
}

export function extractEpisodeInfo(text) {
  const s = String(text || '');
  const m = s.match(/\bS(\d{1,2})[\s._-]?E(\d{1,3})\b/i);
  if (m) return { season: Number(m[1]), episode: Number(m[2]) };
  const se = s.match(/\bSeason\s*(\d{1,2})\b/i);
  const ep = s.match(/\b(?:Episode|Ep|E)\s*(\d{1,3})\b/i);
  if (se || ep) return { season: se ? Number(se[1]) : null, episode: ep ? Number(ep[1]) : null };
  return { season: null, episode: null };
}

const LANG_WORDS = [
  ['hindi', 'Hindi'], ['english', 'English'], ['tamil', 'Tamil'], ['telugu', 'Telugu'],
  ['malayalam', 'Malayalam'], ['kannada', 'Kannada'], ['bengali', 'Bengali'], ['bangla', 'Bengali'], ['marathi', 'Marathi'],
  ['punjabi', 'Punjabi'], ['urdu', 'Urdu'], ['japanese', 'Japanese'], ['korean', 'Korean'],
  ['chinese', 'Chinese'], ['turkish', 'Turkish'], ['spanish', 'Spanish'], ['french', 'French'],
  ['german', 'German'], ['dual audio', 'Dual Audio'], ['multi audio', 'Multi Audio'],
];

export function extractLanguages(text) {
  const lower = String(text || '').toLowerCase();
  const out = [];
  for (const [needle, label] of LANG_WORDS) if (lower.includes(needle)) out.push(label);
  return [...new Set(out)];
}

export function extOf(url) {
  try {
    const p = new URL(url).pathname.toLowerCase();
    const dot = p.lastIndexOf('.');
    return dot === -1 ? '' : p.slice(dot);
  } catch {
    return '';
  }
}

/**
 * Classify a single link into a link record used by the API/UI.
 * kind: download | stream | subtitle | torrent | embed | page | image | other
 */
export function classifyLink(href, label = '', ctx = {}) {
  const url = absolute(href, ctx.base || undefined);
  if (!url || !/^https?:/i.test(url)) return null;
  const host = hostOf(url);
  const ext = extOf(url);
  const text = cleanText(`${label} ${decodeURIComponentSafe(url)}`).toLowerCase();

  let kind = 'page';
  if (ctx.embed) kind = 'embed';
  if (STREAM_EXT.includes(ext)) kind = 'stream';
  else if (SUBTITLE_EXT.includes(ext)) kind = 'subtitle';
  else if (DOWNLOAD_EXT.includes(ext) && ext !== '.torrent') kind = 'download';
  else if (ext === '.torrent' || url.startsWith('magnet:')) kind = 'torrent';
  else if (IMAGE_EXT.includes(ext)) kind = 'image';
  else if (DOWNLOAD_HOSTS.some((h) => host.includes(h))) kind = 'download';
  else if (STREAM_HOSTS.some((h) => host.includes(h))) kind = 'stream';

  // an iframe/player embed stays an embed unless it points at a real file
  if (ctx.embed && !STREAM_EXT.includes(ext) && !DOWNLOAD_EXT.includes(ext) && !SUBTITLE_EXT.includes(ext)) {
    kind = 'embed';
  }

  return {
    url,
    host,
    label: cleanText(label).slice(0, 300) || host || url,
    kind,
    quality: extractQuality(`${label} ${url}`),
    size: extractSize(label),
    is_direct_file: DOWNLOAD_EXT.includes(ext) || STREAM_EXT.includes(ext) || SUBTITLE_EXT.includes(ext),
    ext: ext || null,
  };
}

export function decodeURIComponentSafe(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export const LINK_KINDS = ['download', 'stream', 'embed', 'subtitle', 'torrent', 'image', 'page', 'other'];
