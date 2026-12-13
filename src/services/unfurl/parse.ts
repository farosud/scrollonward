/** Pure URL and response parsing for link unfurling. No fetch, no storage. */
import type { LinkProvider } from '@/src/domain';

export type LinkKind = 'video' | 'short' | 'reel' | 'post' | 'profile' | 'article';

/** Everything the URL alone tells us. Pure pattern matching: no request is made. */
export type NormalizedUrl = {
  /** Canonical URL: https, no tracking query, no fragment. The cache key. */
  url: string;
  provider: LinkProvider;
  /** Hostname without www: "instagram.com", "en.wikipedia.org". */
  host: string;
  /** Site name for the badge: "Instagram", "Wikipedia", or the hostname made readable ("Example"). */
  platform: string;
  kind: LinkKind;
  /** YouTube video id, TikTok video id or Instagram shortcode. Never shown to the user. */
  id?: string;
  /** "@chef.marco": the account, channel or author named in the path. */
  handle?: string;
  /** Words read from the path slug: "How to save your first 10000". */
  slug?: string;
  /** Hashtags, topics and search words named in the path or query. */
  tags?: string[];
  /** A readable title made from the above: "Instagram reel", "TikTok video by @chef.marco". */
  title: string;
};

export type Unfurled = {
  url: string;
  provider: LinkProvider;
  title: string;
  description?: string;
  author?: string;
  handle?: string;
  thumbnailUrl?: string;
  siteName?: string;
  /** Badge label, e.g. "Instagram". Always set. */
  platform: string;
  kind: LinkKind;
  /** Hostname to show under the title. Empty when the input was not a URL. */
  domain: string;
  /** rich: read from the page or its oEmbed. fallback: made from the URL alone. */
  quality: 'rich' | 'fallback';
  source: 'oembed' | 'opengraph' | 'fallback' | 'mock';
};

/* ---------------- site names ---------------- */

const SITES: [suffix: string, name: string][] = [
  ['instagram.com', 'Instagram'], ['instagr.am', 'Instagram'], ['tiktok.com', 'TikTok'], ['youtube.com', 'YouTube'],
  ['youtu.be', 'YouTube'], ['youtube-nocookie.com', 'YouTube'], ['facebook.com', 'Facebook'], ['fb.watch', 'Facebook'],
  ['fb.com', 'Facebook'], ['x.com', 'X'], ['twitter.com', 'X'], ['pin.it', 'Pinterest'], ['medium.com', 'Medium'],
  ['wikipedia.org', 'Wikipedia'], ['reddit.com', 'Reddit'], ['substack.com', 'Substack'], ['strava.com', 'Strava'],
  ['spotify.com', 'Spotify'], ['vimeo.com', 'Vimeo'], ['goodreads.com', 'Goodreads'], ['duolingo.com', 'Duolingo'],
  ['linkedin.com', 'LinkedIn'], ['github.com', 'GitHub'], ['threads.net', 'Threads'], ['twitch.tv', 'Twitch'],
];

const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'gob', 'edu', 'ac']);

/** "blog.example.co.uk" -> "example.co.uk". */
export function registrableDomain(host: string): string {
  const parts = host.split('.');
  const n = parts.length >= 3 && parts[parts.length - 1].length === 2 && SECOND_LEVEL.has(parts[parts.length - 2]) ? 3 : 2;
  return parts.slice(-n).join('.');
}

/** A name for the site from its hostname alone: known sites by name, the rest by their domain label. */
export function siteName(host: string): string {
  const h = host.toLowerCase().replace(/^www\./, '');
  for (const [suffix, name] of SITES) if (h === suffix || h.endsWith(`.${suffix}`)) return name;
  if (/(^|\.)pinterest\.[a-z.]+$/.test(h)) return 'Pinterest';
  const label = registrableDomain(h).split('.')[0];
  return label.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || h;
}

/* ---------------- slugs ---------------- */

/** Path words that say where on a site we are, not what the page is about. */
const PATH_NOISE = new Set(
  ('index home main default watch video videos post posts article articles blog news story stories p a s r u user users ' +
    'profile category categories tag tags topic topics hashtag search results explore discover feed share view item items ' +
    'page pages en es fr de pt it us uk ar mx www amp m id ref login signup about contact shop store product products ' +
    'pin pins ideas wiki comments status activities athletes track album playlist episode show artist book books ' +
    'course courses embed live shorts reel reels tv groups events photo photos permalink').split(' '),
);

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Ids, hashes and counters: "C8xYz12abCd", "6718335390845095173", "3f2a9c1d7b". */
function looksLikeId(word: string): boolean {
  if (/^\d+$/.test(word)) return word.length >= 7;
  const mixed = /\d/.test(word) && /[a-z]/i.test(word);
  return mixed && (word.length >= 8 || /^[0-9a-f]+$/i.test(word) && word.length >= 6);
}

/**
 * Reads one path segment as words: "how-to-save-your-first-10000" -> "How to
 * save your first 10000". Null when the segment is an id, a file name or site
 * plumbing rather than words.
 */
export function readSlug(segment: string): string | null {
  const raw = safeDecode(segment)
    .replace(/\.(html?|php|aspx?|jsp|shtml|amp)$/i, '')
    .replace(/^\d{5,}[-_.]+(?=\p{L})/u, '')
    .replace(/--\d+$/, '');
  const words = raw.split(/[-_+.\s]+/).filter(Boolean);
  // A trailing id or hash is how most sites end a slug: "my-first-10k-3f2a9c1d7b".
  while (words.length > 1 && looksLikeId(words[words.length - 1])) words.pop();
  if (!words.length || words.some(looksLikeId)) return null;
  const real = words.filter((w) => /\p{L}{2,}/u.test(w));
  if (!real.length) return null;
  if (words.length === 1 && (PATH_NOISE.has(words[0].toLowerCase()) || words[0].length < 3)) return null;
  const text = words.join(' ');
  return text === text.toLowerCase() ? text[0].toUpperCase() + text.slice(1) : text;
}

/** The most title-like slug in a path, looking from the end. */
function bestSlug(segments: string[]): string | undefined {
  const read = segments.map(readSlug);
  for (let i = read.length - 1; i >= 0; i--) if (read[i]?.includes(' ')) return read[i]!;
  for (let i = read.length - 1; i >= 0; i--) if (read[i]) return read[i]!;
  return undefined;
}

const HANDLE = /^[\w.]{2,30}$/;
const asHandle = (name: string | undefined) => (name && HANDLE.test(name.replace(/^@/, '')) ? `@${name.replace(/^@/, '')}` : undefined);
const by = (handle?: string) => (handle ? ` by ${handle}` : '');
const tagTitle = (platform: string, tags?: string[]) => (tags?.length ? `${platform} #${tags[0]}` : undefined);

const INSTAGRAM_RESERVED = new Set(['explore', 'accounts', 'direct', 'about', 'developer', 'legal', 'reels', 'reel', 'stories', 'p', 'tv', 'web', 'challenge']);

/* ---------------- normalize ---------------- */

export function normalizeUrl(input: string): NormalizedUrl | null {
  let raw = input.trim();
  if (!raw || /\s/.test(raw)) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  const m = /^https?:\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?/i.exec(raw);
  // A real hostname, or it is not a link: typos and pasted-together text get the plain note card instead.
  if (!m || !/^([\p{L}\d-]+\.)+\p{L}{2,}(:\d+)?$/u.test(m[1])) return null;
  const host = m[1].toLowerCase().replace(/:\d+$/, '').replace(/^(www|m|mobile)\./, '');
  const path = m[2].replace(/\/+$/, '');
  const query = new Map(
    (m[3] ?? '').split('&').filter(Boolean).map((p) => p.split('=') as [string, string]),
  );
  const seg = path.split('/').filter(Boolean);
  const searched = (...keys: string[]) => {
    const q = keys.map((k) => query.get(k)).find(Boolean);
    return q ? safeDecode(q.replace(/\+/g, ' ')).trim() || undefined : undefined;
  };
  const tagAfter = (...names: string[]) => {
    const i = seg.findIndex((s) => names.includes(s.toLowerCase()));
    const tag = i >= 0 && seg[i + 1] ? safeDecode(seg[i + 1]).replace(/^#/, '') : '';
    return tag && !looksLikeId(tag) ? [tag] : undefined;
  };

  if (host === 'youtu.be' || host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
    const yt = { provider: 'youtube', host: 'youtube.com', platform: 'YouTube' } as const;
    const id =
      host === 'youtu.be' ? seg[0]
      : seg[0] === 'watch' ? query.get('v')
      : ['shorts', 'embed', 'live', 'v'].includes(seg[0]) ? seg[1]
      : undefined;
    if (id && /^[\w-]{6,}$/.test(id)) {
      const kind = seg[0] === 'shorts' ? 'short' : 'video';
      return { ...yt, url: `https://www.youtube.com/watch?v=${id}`, id, kind, title: kind === 'short' ? 'YouTube Short' : 'YouTube video' };
    }
    const q = seg[0] === 'results' ? searched('search_query') : undefined;
    if (q) return { ...yt, url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, kind: 'article', slug: q, tags: [q], title: `YouTube search: ${q}` };
    const tags = tagAfter('hashtag');
    const handle = seg[0]?.startsWith('@') ? asHandle(seg[0]) : ['c', 'user'].includes(seg[0]) ? asHandle(seg[1]) : undefined;
    const title = tagTitle('YouTube', tags) ?? (handle ? `YouTube channel ${handle}` : seg[0] === 'playlist' ? 'YouTube playlist' : seg[0] === 'channel' ? 'YouTube channel' : 'YouTube');
    return { ...yt, url: `https://www.youtube.com${path}`, kind: 'profile', handle, tags, title };
  }
  if (host.endsWith('tiktok.com')) {
    const tt = { provider: 'tiktok', platform: 'TikTok' } as const;
    if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com' || seg[0] === 't') {
      return { ...tt, url: `https://${host}${path}/`, host, id: seg[seg.length - 1], kind: 'short', title: 'TikTok video' };
    }
    const handle = seg[0]?.startsWith('@') ? asHandle(seg[0]) : undefined;
    const id = seg[1] === 'video' || seg[1] === 'photo' ? seg[2] : undefined;
    const tags = tagAfter('tag');
    const slug = seg[0] === 'discover' ? bestSlug(seg.slice(1)) : undefined;
    const kind = id ? (seg[1] === 'photo' ? 'post' : 'video') : handle ? 'profile' : 'article';
    const title = id ? `TikTok ${kind}${by(handle)}` : handle ? `TikTok profile ${handle}` : tagTitle('TikTok', tags) ?? slug ?? 'TikTok';
    return { ...tt, url: `https://www.tiktok.com${path}`, host: 'tiktok.com', id, handle, kind, tags, slug, title };
  }
  if (host === 'instagram.com' || host === 'instagr.am') {
    const ig = { provider: 'instagram', host: 'instagram.com', platform: 'Instagram' } as const;
    const first = seg[0] && !INSTAGRAM_RESERVED.has(seg[0].toLowerCase()) ? asHandle(seg[0]) : undefined;
    const i = seg.findIndex((s) => ['reel', 'reels', 'p', 'tv'].includes(s));
    if (i >= 0 && seg[i + 1]) {
      const kind = seg[i] === 'p' ? 'post' : 'reel';
      // instagram.com/<user>/reel/<id>/ names the account; the canonical link drops it, so keep it here.
      const handle = i === 1 ? first : undefined;
      return { ...ig, url: `https://www.instagram.com/${kind === 'post' ? 'p' : 'reel'}/${seg[i + 1]}/`, id: seg[i + 1], handle, kind, title: `Instagram ${kind}${by(handle)}` };
    }
    const tags = tagAfter('tags');
    const handle = seg[0] === 'stories' ? asHandle(seg[1]) : first;
    const kind = seg[0] === 'stories' ? 'post' : handle ? 'profile' : 'article';
    const title = seg[0] === 'stories' ? `Instagram story${by(handle)}` : handle ? `Instagram profile ${handle}` : tagTitle('Instagram', tags) ?? 'Instagram';
    return { ...ig, url: `https://www.instagram.com${path}/`, handle, kind, tags, title };
  }

  // Everything else keeps its query (it can be the page), minus tracking parameters.
  const kept = [...query].filter(([k]) => !/^(utm_|fbclid|gclid|igshid|si$|ref$|mc_)/i.test(k));
  const qs = kept.length ? `?${kept.map(([k, v]) => (v === undefined ? k : `${k}=${v}`)).join('&')}` : '';
  const platform = siteName(host);
  const out: NormalizedUrl = { url: `https://${m[1].toLowerCase()}${path}${qs}`, provider: 'article', host, platform, kind: 'article', title: '' };
  const q = searched('q', 'query', 'search_query');
  let what: string | undefined;

  if (platform === 'X') {
    out.handle = seg[0] && !['hashtag', 'search', 'i', 'home', 'explore'].includes(seg[0]) ? asHandle(seg[0]) : undefined;
    out.tags = tagAfter('hashtag');
    if (seg[1] === 'status') [out.kind, what] = ['post', `X post${by(out.handle)}`];
    else if (out.handle) [out.kind, what] = ['profile', `X profile ${out.handle}`];
  } else if (platform === 'Facebook') {
    const page = host !== 'fb.watch' && seg[0] && !['watch', 'reel', 'groups', 'events', 'share', 'photo', 'story.php', 'permalink.php', 'profile.php'].includes(seg[0]) ? asHandle(seg[0]) : undefined;
    out.handle = page;
    if (host === 'fb.watch' || seg[0] === 'watch' || seg.includes('videos')) [out.kind, what] = ['video', `Facebook video${by(page)}`];
    else if (seg.includes('reel')) [out.kind, what] = ['reel', 'Facebook reel'];
    else if (seg.includes('posts') || /^(photo|story\.php|permalink\.php)$/.test(seg[0] ?? '')) [out.kind, what] = ['post', `Facebook post${by(page)}`];
    else if (seg[0] === 'groups' || seg[0] === 'events') out.slug = bestSlug(seg.slice(1));
    else if (page && seg.length === 1) [out.kind, what] = ['profile', `Facebook page ${page}`];
  } else if (platform === 'Pinterest') {
    if (host === 'pin.it' || seg[0] === 'pin') {
      out.kind = 'post';
      out.slug = seg[0] === 'pin' ? bestSlug(seg.slice(1, 2)) : undefined;
      what = 'Pinterest pin';
    } else if (seg[0] === 'ideas' || seg[0] === 'search') out.slug = seg[0] === 'ideas' ? bestSlug(seg.slice(1)) : undefined;
    else if (seg.length >= 2) [out.handle, out.slug, what] = [asHandle(seg[0]), bestSlug(seg.slice(1)), 'Pinterest board'];
    else if (seg.length === 1) [out.kind, out.handle, what] = ['profile', asHandle(seg[0]), `Pinterest profile ${asHandle(seg[0]) ?? ''}`.trim()];
  } else if (platform === 'Medium' || platform === 'Substack') {
    const sub = host.split('.').length > 2 ? host.split('.')[0] : undefined;
    out.handle = seg[0]?.startsWith('@') ? asHandle(seg[0]) : asHandle(sub);
    out.slug = bestSlug(seg.filter((s) => !s.startsWith('@')));
    if (!out.slug && out.handle && seg.length <= 1) [out.kind, what] = ['profile', `${platform} profile ${out.handle}`];
    else what = `${platform} story${by(out.handle)}`;
  } else if (platform === 'Reddit') {
    const sub = seg[0] === 'r' && seg[1] ? seg[1] : undefined;
    out.tags = sub ? [sub] : undefined;
    out.slug = seg[2] === 'comments' ? bestSlug(seg.slice(4)) : undefined;
    what = seg[2] === 'comments' ? `Reddit post in r/${sub}` : sub ? `Reddit r/${sub}` : undefined;
    if (seg[2] === 'comments') out.kind = 'post';
  } else if (platform === 'Wikipedia') {
    const page = seg[0] === 'wiki' && seg[1] ? safeDecode(seg.slice(1).join('/')).replace(/_/g, ' ').trim() : '';
    if (page && !page.includes(':')) out.slug = page;
  } else if (platform === 'Strava') {
    what = seg[0] === 'activities' ? 'Strava activity' : seg[0] === 'athletes' ? 'Strava athlete' : seg[0] === 'routes' ? 'Strava route' : seg[0] === 'clubs' ? 'Strava club' : undefined;
    if (seg[0] === 'clubs') out.slug = bestSlug(seg.slice(1));
    if (seg[0] === 'athletes') out.kind = 'profile';
  } else if (platform === 'Spotify') {
    const type = ['track', 'album', 'playlist', 'episode', 'show', 'artist'].find((t) => seg.includes(t));
    what = type ? `Spotify ${type === 'show' ? 'podcast' : type}` : undefined;
  } else if (platform === 'Vimeo') {
    if (/^\d+$/.test(seg[seg.length - 1] ?? '')) [out.kind, out.id, what] = ['video', seg[seg.length - 1], 'Vimeo video'];
  } else {
    out.tags = tagAfter('tag', 'tags', 'topic', 'topics', 'hashtag', 'category');
    out.slug = bestSlug(seg);
  }

  if (q) [out.slug, out.tags] = [out.slug ?? q, [...(out.tags ?? []), q]];
  out.title =
    out.slug ?? what ?? tagTitle(platform, out.tags) ?? (seg.length ? `Page on ${platform}` : platform);
  return out;
}

export function youtubeThumbnail(id: string): string {
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

export function oEmbedEndpoint(n: NormalizedUrl): string | null {
  const u = encodeURIComponent(n.url);
  if (n.provider === 'youtube' && n.id) return `https://www.youtube.com/oembed?url=${u}&format=json`;
  if (n.provider === 'tiktok') return `https://www.tiktok.com/oembed?url=${u}`;
  if (n.platform === 'Vimeo' && n.id) return `https://vimeo.com/api/oembed.json?url=${u}`;
  if (n.platform === 'Spotify' && n.host === 'open.spotify.com') return `https://open.spotify.com/oembed?url=${u}`;
  return null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (all, name) => ENTITIES[name.toLowerCase()] ?? all);
}

const clean = (v: unknown) => (typeof v === 'string' ? decodeEntities(v).replace(/\s+/g, ' ').trim() : '');

/** Login walls, bot checks and error pages answer with a title too. It is not the page's title. */
const JUNK_TITLE = [
  /^(log ?in|sign ?in|sign ?up)\b/i,
  /^(just a moment|attention required|access denied|security check|are you a (robot|human)|verify(ing)? (you|that))/i,
  /^(page )?not found\b/i,
  /^(40[134]|50[023])( (not found|forbidden|unauthorized|internal|bad gateway|service|error).*)?$/i,
  /^(error|forbidden|redirecting|loading|untitled)\W*$/i,
  /^javascript is (not available|disabled)/i,
  /^\W*$/,
];
const junk = (text: string) => JUNK_TITLE.some((re) => re.test(text));

export function isJunkTitle(title: string, n: NormalizedUrl): boolean {
  const t = title.trim();
  if (junk(t) || /^https?:\/\//i.test(t)) return true;
  // "Instagram", "TikTok - Make Your Day", "Login • Instagram": the site, not the content.
  const parts = t.toLowerCase().split(/\s*[|•·\-–—:]\s*/).filter(Boolean);
  const isSite = (part: string) => part === n.platform.toLowerCase() || part === n.host;
  return parts.some(isSite) && parts.every((part) => isSite(part) || junk(part) || part === 'make your day');
}

/** The fields every card shares, taken from the URL. */
function cardBase(n: NormalizedUrl) {
  return { url: n.url, provider: n.provider, platform: n.platform, kind: n.kind, domain: n.host, handle: n.handle };
}

/** Reads an oEmbed JSON body. Null when it carries nothing we can show. */
export function parseOEmbed(json: unknown, n: NormalizedUrl): Unfurled | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as Record<string, unknown>;
  const title = clean(o.title);
  const thumb = clean(o.thumbnail_url) || (n.provider === 'youtube' && n.id ? youtubeThumbnail(n.id) : '');
  if (!title && !thumb) return null;
  const unique = clean(o.author_unique_id);
  return {
    ...cardBase(n),
    handle: n.handle ?? (unique ? `@${unique}` : undefined),
    title: title || n.title,
    description: clean(o.description) || undefined,
    author: clean(o.author_name) || undefined,
    thumbnailUrl: /^https?:\/\//.test(thumb) ? thumb : undefined,
    siteName: clean(o.provider_name) || n.platform,
    quality: title ? 'rich' : 'fallback',
    source: 'oembed',
  };
}

/** Reads OpenGraph, Twitter card and <title> tags out of a page. Null for login walls and error pages. */
export function parseOpenGraph(html: string, n: NormalizedUrl): Unfurled | null {
  const head = html.slice(0, 200_000);
  const meta = new Map<string, string>();
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (key && content && !meta.has(key)) meta.set(key, clean(content[1] ?? content[2]));
  }
  const title = meta.get('og:title') || meta.get('twitter:title') || clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1]);
  if (!title || isJunkTitle(title, n)) return null;
  let image = meta.get('og:image') || meta.get('og:image:url') || meta.get('twitter:image') || '';
  if (image.startsWith('//')) image = `https:${image}`;
  else if (image.startsWith('/')) image = `https://${/^https:\/\/([^/]+)/.exec(n.url)?.[1]}${image}`;
  return {
    ...cardBase(n),
    title,
    description: meta.get('og:description') || meta.get('twitter:description') || meta.get('description') || undefined,
    author: meta.get('author') || meta.get('article:author') || undefined,
    thumbnailUrl: /^https?:\/\//.test(image) ? image : undefined,
    siteName: meta.get('og:site_name') || n.platform,
    quality: 'rich',
    source: 'opengraph',
  };
}

/**
 * The card we can always make, from the URL alone: a site badge, a readable
 * title and the domain. No ids, no raw URL and no image we cannot be sure of.
 */
export function plainCard(n: NormalizedUrl): Unfurled {
  return {
    ...cardBase(n),
    title: n.title,
    author: n.handle,
    thumbnailUrl: n.provider === 'youtube' && n.id ? youtubeThumbnail(n.id) : undefined,
    siteName: n.platform,
    quality: 'fallback',
    source: 'fallback',
  };
}

/** A card for input that is not a link at all, so the drop still has something clean to show. */
export function noteCard(input: string): Unfurled {
  const text = input.replace(/\s+/g, ' ').trim();
  return {
    url: text,
    provider: 'article',
    title: text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text || 'Link',
    platform: 'Link',
    kind: 'article',
    domain: '',
    quality: 'fallback',
    source: 'fallback',
  };
}
