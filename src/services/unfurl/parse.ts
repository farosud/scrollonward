/** Pure URL and response parsing for link unfurling. No fetch, no storage. */
import type { LinkProvider } from '@/src/domain';

export type NormalizedUrl = {
  /** Canonical URL: https, no tracking query, no fragment. The cache key. */
  url: string;
  provider: LinkProvider;
  host: string;
  /** YouTube video id, TikTok video id or Instagram shortcode. */
  id?: string;
  handle?: string;
  kind: 'video' | 'short' | 'reel' | 'post' | 'profile' | 'article';
};

export type Unfurled = {
  url: string;
  provider: LinkProvider;
  title: string;
  author?: string;
  thumbnailUrl?: string;
  siteName?: string;
  source: 'oembed' | 'opengraph' | 'fallback' | 'mock';
};

export function normalizeUrl(input: string): NormalizedUrl | null {
  let raw = input.trim();
  if (!raw || /\s/.test(raw)) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  const m = /^https?:\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?/i.exec(raw);
  if (!m || !m[1].includes('.')) return null;
  const host = m[1].toLowerCase().replace(/^(www|m|mobile)\./, '');
  const path = m[2].replace(/\/+$/, '');
  const query = new Map(
    (m[3] ?? '').split('&').filter(Boolean).map((p) => p.split('=') as [string, string]),
  );
  const seg = path.split('/').filter(Boolean);

  if (host === 'youtu.be' || host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
    const id =
      host === 'youtu.be' ? seg[0]
      : seg[0] === 'watch' ? query.get('v')
      : ['shorts', 'embed', 'live', 'v'].includes(seg[0]) ? seg[1]
      : undefined;
    if (id && /^[\w-]{6,}$/.test(id)) {
      return { url: `https://www.youtube.com/watch?v=${id}`, provider: 'youtube', host: 'youtube.com', id, kind: seg[0] === 'shorts' ? 'short' : 'video' };
    }
    return { url: `https://www.youtube.com${path}`, provider: 'youtube', host: 'youtube.com', kind: 'profile' };
  }
  if (host.endsWith('tiktok.com')) {
    if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com' || seg[0] === 't') {
      return { url: `https://${host}${path}/`, provider: 'tiktok', host, id: seg[seg.length - 1], kind: 'short' };
    }
    const handle = seg[0]?.startsWith('@') ? seg[0] : undefined;
    const id = seg[1] === 'video' ? seg[2] : undefined;
    return { url: `https://www.tiktok.com${path}`, provider: 'tiktok', host: 'tiktok.com', id, handle, kind: id ? 'video' : 'profile' };
  }
  if (host === 'instagram.com' || host === 'instagr.am') {
    const i = seg.findIndex((s) => ['reel', 'reels', 'p', 'tv'].includes(s));
    if (i >= 0 && seg[i + 1]) {
      const kind = seg[i] === 'p' ? 'post' : 'reel';
      return { url: `https://www.instagram.com/${kind === 'post' ? 'p' : 'reel'}/${seg[i + 1]}/`, provider: 'instagram', host: 'instagram.com', id: seg[i + 1], kind };
    }
    return { url: `https://www.instagram.com${path}/`, provider: 'instagram', host: 'instagram.com', handle: seg[0] ? `@${seg[0]}` : undefined, kind: 'profile' };
  }
  // Articles keep their query (it can be the page), minus tracking parameters.
  const kept = [...query].filter(([k]) => !/^(utm_|fbclid|gclid|igshid|si$|ref$|mc_)/i.test(k));
  const qs = kept.length ? `?${kept.map(([k, v]) => (v === undefined ? k : `${k}=${v}`)).join('&')}` : '';
  return { url: `https://${m[1].toLowerCase()}${path}${qs}`, provider: 'article', host, kind: 'article' };
}

export function youtubeThumbnail(id: string): string {
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

export function oEmbedEndpoint(n: NormalizedUrl): string | null {
  const u = encodeURIComponent(n.url);
  if (n.provider === 'youtube' && n.id) return `https://www.youtube.com/oembed?url=${u}&format=json`;
  if (n.provider === 'tiktok') return `https://www.tiktok.com/oembed?url=${u}`;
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

/** Reads an oEmbed JSON body. Null when it carries nothing we can show. */
export function parseOEmbed(json: unknown, n: NormalizedUrl): Unfurled | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as Record<string, unknown>;
  const title = clean(o.title);
  const thumb = clean(o.thumbnail_url) || (n.provider === 'youtube' && n.id ? youtubeThumbnail(n.id) : '');
  if (!title && !thumb) return null;
  return {
    url: n.url,
    provider: n.provider,
    title: title || plainCard(n).title,
    author: clean(o.author_name) || undefined,
    thumbnailUrl: /^https?:\/\//.test(thumb) ? thumb : undefined,
    siteName: clean(o.provider_name) || undefined,
    source: 'oembed',
  };
}

/** Reads OpenGraph, Twitter card and <title> tags out of a page. */
export function parseOpenGraph(html: string, n: NormalizedUrl): Unfurled | null {
  const head = html.slice(0, 200_000);
  const meta = new Map<string, string>();
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (key && content && !meta.has(key)) meta.set(key, clean(content[1] ?? content[2]));
  }
  const title = meta.get('og:title') || meta.get('twitter:title') || clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1]);
  if (!title) return null;
  let image = meta.get('og:image') || meta.get('og:image:url') || meta.get('twitter:image') || '';
  if (image.startsWith('//')) image = `https:${image}`;
  else if (image.startsWith('/')) image = `https://${/^https:\/\/([^/]+)/.exec(n.url)?.[1]}${image}`;
  return {
    url: n.url,
    provider: n.provider,
    title,
    author: meta.get('author') || meta.get('article:author') || undefined,
    thumbnailUrl: /^https?:\/\//.test(image) ? image : undefined,
    siteName: meta.get('og:site_name') || n.host,
    source: 'opengraph',
  };
}

/** The card we can always make, from the URL alone. */
export function plainCard(n: NormalizedUrl): Unfurled {
  const title =
    n.provider === 'youtube' ? 'YouTube video'
    : n.provider === 'tiktok' ? (n.handle ? `TikTok by ${n.handle}` : 'TikTok video')
    : n.provider === 'instagram' ? (n.id ? `Instagram ${n.kind} ${n.id}` : `Instagram ${n.handle ?? 'post'}`)
    : n.host;
  return {
    url: n.url,
    provider: n.provider,
    title,
    author: n.handle,
    thumbnailUrl: n.provider === 'youtube' && n.id ? youtubeThumbnail(n.id) : undefined,
    siteName: n.host,
    source: 'fallback',
  };
}
