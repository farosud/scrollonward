import { normalizeUrl, parseOEmbed, parseOpenGraph, plainCard, youtubeThumbnail } from '../unfurl/parse';
import { SAMPLE_LINK, createUnfurlService } from '../unfurl/service';

const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const OEMBED = { title: 'Rick Astley &amp; friends', author_name: 'Rick Astley', provider_name: 'YouTube', thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' };
const res = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body, text: async () => String(body) }) as unknown as Response;

describe('normalizeUrl', () => {
  it('canonicalizes YouTube links', () => {
    for (const u of ['youtu.be/dQw4w9WgXcQ?si=abc', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&feature=share', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://youtube.com/embed/dQw4w9WgXcQ#x']) {
      expect(normalizeUrl(u)).toMatchObject({ url: YT, provider: 'youtube', id: 'dQw4w9WgXcQ' });
    }
    expect(normalizeUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ')?.kind).toBe('short');
  });
  it('handles TikTok, Instagram and articles', () => {
    expect(normalizeUrl('https://vm.tiktok.com/ZMabc123/?k=1')).toMatchObject({ url: 'https://vm.tiktok.com/ZMabc123/', provider: 'tiktok', kind: 'short' });
    expect(normalizeUrl('https://www.tiktok.com/@scout2015/video/6718335390845095173?lang=en')).toMatchObject({ url: 'https://www.tiktok.com/@scout2015/video/6718335390845095173', handle: '@scout2015', id: '6718335390845095173' });
    expect(normalizeUrl('https://instagram.com/reels/C9tAnGo2027/?igshid=x')).toMatchObject({ url: SAMPLE_LINK, provider: 'instagram', id: 'C9tAnGo2027', kind: 'reel' });
    expect(normalizeUrl('HTTP://Example.com/a/b/?utm_source=x&id=7#top')).toMatchObject({ url: 'https://example.com/a/b?id=7', provider: 'article' });
    expect(normalizeUrl('not a url')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
  });
});

describe('parsing', () => {
  const n = normalizeUrl(YT)!;
  it('reads oEmbed JSON', () => {
    expect(parseOEmbed(OEMBED, n)).toMatchObject({ title: 'Rick Astley & friends', author: 'Rick Astley', thumbnailUrl: OEMBED.thumbnail_url, source: 'oembed' });
    expect(parseOEmbed({ title: 'T' }, n)?.thumbnailUrl).toBe(youtubeThumbnail('dQw4w9WgXcQ'));
    expect(parseOEmbed({ html: '<iframe>' }, normalizeUrl('https://www.tiktok.com/@a/video/1')!)).toBeNull();
    expect(parseOEmbed(null, n)).toBeNull();
  });
  it('reads OpenGraph, Twitter and title tags', () => {
    const a = normalizeUrl('https://blog.example.com/tango')!;
    const html = `<html><head><title>Fallback</title><meta property="og:title" content="Tango for beginners &#39;25"><meta content="/img/a.jpg" property="og:image"><meta property="og:site_name" content="Blog"></head></html>`;
    expect(parseOpenGraph(html, a)).toMatchObject({ title: "Tango for beginners '25", thumbnailUrl: 'https://blog.example.com/img/a.jpg', siteName: 'Blog', source: 'opengraph' });
    expect(parseOpenGraph('<meta name="twitter:title" content="Tw"><meta name="twitter:image" content="https://x.test/i.png">', a)).toMatchObject({ title: 'Tw', thumbnailUrl: 'https://x.test/i.png' });
    expect(parseOpenGraph('<title> Just a  title </title>', a)?.title).toBe('Just a title');
    expect(parseOpenGraph('<p>nothing</p>', a)).toBeNull();
  });
  it('makes a plain card from the URL', () => {
    expect(plainCard(normalizeUrl(SAMPLE_LINK)!)).toMatchObject({ title: 'Instagram reel C9tAnGo2027', source: 'fallback' });
    expect(plainCard(n).thumbnailUrl).toBe(youtubeThumbnail('dQw4w9WgXcQ'));
  });
});

describe('createUnfurlService', () => {
  it('fetches oEmbed once and then serves the cache', async () => {
    const fetchMock = jest.fn(async () => res(OEMBED));
    const svc = createUnfurlService({ fetch: fetchMock as unknown as typeof fetch, storage: null });
    expect((await svc.unfurl('https://youtu.be/dQw4w9WgXcQ')).title).toBe('Rick Astley & friends');
    expect(String(fetchMock.mock.calls[0])).toContain('https://www.youtube.com/oembed?url=');
    await svc.unfurl(YT);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('expires the cache after the TTL', async () => {
    let t = 0;
    const fetchMock = jest.fn(async () => res(OEMBED));
    const svc = createUnfurlService({ fetch: fetchMock as unknown as typeof fetch, storage: null, ttlMs: 10, now: () => t });
    await svc.unfurl(YT);
    t = 11;
    await svc.unfurl(YT);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it('falls back on network errors, bad status and skipped providers', async () => {
    const boom = jest.fn(async () => { throw new TypeError('Failed to fetch'); });
    const svc = createUnfurlService({ fetch: boom as unknown as typeof fetch, storage: null });
    expect(await svc.unfurl(YT)).toMatchObject({ source: 'mock', thumbnailUrl: youtubeThumbnail('dQw4w9WgXcQ') });
    const bad = createUnfurlService({ fetch: (async () => res('', false)) as unknown as typeof fetch, storage: null });
    expect((await bad.unfurl('https://example.com/x')).source).toBe('mock');
    const skipped = createUnfurlService({ fetch: boom as unknown as typeof fetch, storage: null, skip: ['instagram'] });
    boom.mockClear();
    expect((await skipped.unfurl(SAMPLE_LINK)).title).toContain('tango');
    expect(boom).not.toHaveBeenCalled();
    expect((await skipped.unfurl('garbage in')).source).toBe('mock');
  });
});
