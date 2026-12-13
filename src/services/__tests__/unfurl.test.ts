import { isJunkTitle, normalizeUrl, noteCard, oEmbedEndpoint, parseOEmbed, parseOpenGraph, plainCard, readSlug, registrableDomain, siteName, youtubeThumbnail } from '../unfurl/parse';
import { SAMPLE_LINK, createUnfurlService, mockUnfurl } from '../unfurl/service';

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
    for (const junk of ['https://ihttps://www.instagram.com/reel/x', 'http://localhost:8081/feed', 'tango', 'a..b', 'https://exa mple.com']) expect(normalizeUrl(junk)).toBeNull();
    expect(normalizeUrl('https://Example.com:8443/blog/first-post')).toMatchObject({ host: 'example.com', title: 'First post' });
  });
});

describe('parsing', () => {
  const n = normalizeUrl(YT)!;
  it('reads oEmbed JSON', () => {
    expect(parseOEmbed(OEMBED, n)).toMatchObject({ title: 'Rick Astley & friends', author: 'Rick Astley', thumbnailUrl: OEMBED.thumbnail_url, platform: 'YouTube', quality: 'rich', source: 'oembed' });
    expect(parseOEmbed({ title: 'T' }, n)?.thumbnailUrl).toBe(youtubeThumbnail('dQw4w9WgXcQ'));
    expect(parseOEmbed({ html: '<iframe>' }, normalizeUrl('https://www.tiktok.com/@a/video/1')!)).toBeNull();
    expect(parseOEmbed(null, n)).toBeNull();
  });
  it('reads OpenGraph, Twitter and title tags', () => {
    const a = normalizeUrl('https://blog.example.com/tango')!;
    const html = `<html><head><title>Fallback</title><meta property="og:title" content="Tango for beginners &#39;25"><meta content="/img/a.jpg" property="og:image"><meta property="og:site_name" content="Blog"></head></html>`;
    expect(parseOpenGraph(html, a)).toMatchObject({ title: "Tango for beginners '25", thumbnailUrl: 'https://blog.example.com/img/a.jpg', siteName: 'Blog', platform: 'Example', domain: 'blog.example.com', quality: 'rich', source: 'opengraph' });
    expect(parseOpenGraph('<meta name="twitter:title" content="Tw"><meta name="twitter:image" content="https://x.test/i.png">', a)).toMatchObject({ title: 'Tw', thumbnailUrl: 'https://x.test/i.png' });
    expect(parseOpenGraph('<title> Just a  title </title>', a)?.title).toBe('Just a title');
    expect(parseOpenGraph('<p>nothing</p>', a)).toBeNull();
  });
  it('makes a plain card from the URL', () => {
    expect(plainCard(normalizeUrl(SAMPLE_LINK)!)).toMatchObject({ title: 'Instagram reel', platform: 'Instagram', domain: 'instagram.com', quality: 'fallback', source: 'fallback' });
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
  it('falls back to the URL-only card on network errors, bad status and skipped providers', async () => {
    const boom = jest.fn(async () => { throw new TypeError('Failed to fetch'); });
    const svc = createUnfurlService({ fetch: boom as unknown as typeof fetch, storage: null });
    expect(await svc.unfurl(YT)).toMatchObject({ title: 'YouTube video', quality: 'fallback', source: 'fallback', thumbnailUrl: youtubeThumbnail('dQw4w9WgXcQ') });
    const bad = createUnfurlService({ fetch: (async () => res('', false)) as unknown as typeof fetch, storage: null });
    expect(await bad.unfurl('https://example.com/x')).toMatchObject({ source: 'fallback', quality: 'fallback', platform: 'Example' });
    const skipped = createUnfurlService({ fetch: boom as unknown as typeof fetch, storage: null, skip: ['instagram'] });
    boom.mockClear();
    expect((await skipped.unfurl(SAMPLE_LINK)).title).toContain('tango');
    expect(boom).not.toHaveBeenCalled();
    expect(await skipped.unfurl('garbage in')).toMatchObject({ title: 'garbage in', platform: 'Link', domain: '', quality: 'fallback' });
  });

  it('does not cache URL-only cards, so a later try can still get the real preview', async () => {
    let online = false;
    const fetchMock = jest.fn(async () => { if (!online) throw new TypeError('Failed to fetch'); return res(OEMBED); });
    const svc = createUnfurlService({ fetch: fetchMock as unknown as typeof fetch, storage: null });
    expect((await svc.unfurl(YT)).quality).toBe('fallback');
    online = true;
    expect(await svc.unfurl(YT)).toMatchObject({ quality: 'rich', title: 'Rick Astley & friends' });
  });

  it('treats a login wall or an error page as no preview', async () => {
    const wall = createUnfurlService({ fetch: (async () => res('<title>Login • Instagram</title>')) as unknown as typeof fetch, storage: null });
    expect(await wall.unfurl('https://www.instagram.com/tangoclasses_ba/reel/C8xYz12abCd/')).toMatchObject({ title: 'Instagram reel by @tangoclasses_ba', handle: '@tangoclasses_ba', quality: 'fallback' });
    const check = createUnfurlService({ fetch: (async () => res('<title>Just a moment...</title>')) as unknown as typeof fetch, storage: null });
    expect(await check.unfurl('https://example.com/blog/how-to-save-your-first-10000/')).toMatchObject({ title: 'How to save your first 10000', quality: 'fallback' });
  });

  describe('in a browser (corsLimited)', () => {
    const web = (fetchMock: jest.Mock) => createUnfurlService({ fetch: fetchMock as unknown as typeof fetch, storage: null, corsLimited: true });

    it('never requests pages that block cross-origin reads', async () => {
      const fetchMock = jest.fn(async () => res('<title>should not be read</title>'));
      const svc = web(fetchMock);
      const blocked: [string, string, string][] = [
        ['https://www.instagram.com/reel/C8xYz12abCd/', 'Instagram', 'Instagram reel'],
        ['https://www.instagram.com/tangoclasses_ba/', 'Instagram', 'Instagram profile @tangoclasses_ba'],
        ['https://www.facebook.com/watch/?v=1234567890123', 'Facebook', 'Facebook video'],
        ['https://x.com/someone/status/1790000000000000000', 'X', 'X post by @someone'],
        ['https://www.pinterest.com/pin/how-to-save-your-first-10000--123456789/', 'Pinterest', 'How to save your first 10000'],
        ['https://medium.com/@jane/how-to-save-your-first-10000-3f2a9c1d7b21', 'Medium', 'How to save your first 10000'],
        ['https://en.wikipedia.org/wiki/Tango', 'Wikipedia', 'Tango'],
        ['https://www.nytimes.com/2026/01/02/well/how-to-start-running.html', 'Nytimes', 'How to start running'],
        ['https://www.strava.com/activities/1234567890', 'Strava', 'Strava activity'],
      ];
      for (const [url, platform, title] of blocked) {
        const card = await svc.unfurl(url);
        expect(card).toMatchObject({ platform, title, quality: 'fallback', source: 'fallback' });
        expect(card.thumbnailUrl).toBeUndefined();
        expect(card.domain).toBe(normalizeUrl(url)!.host);
      }
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('still uses oEmbed where CORS allows it', async () => {
      const tiktok = { title: 'easy 15 minute pasta carbonara #pasta', author_name: 'Chef Marco', author_unique_id: 'chef.marco', provider_name: 'TikTok', thumbnail_url: 'https://p16.tiktokcdn.com/x.jpg' };
      const fetchMock = jest.fn(async (url: string) => res(url.includes('tiktok') ? tiktok : OEMBED));
      const svc = web(fetchMock);
      expect(await svc.unfurl('https://www.tiktok.com/@chef.marco/video/7301234567890123456?lang=en')).toMatchObject({
        title: 'easy 15 minute pasta carbonara #pasta', author: 'Chef Marco', handle: '@chef.marco', platform: 'TikTok', kind: 'video', quality: 'rich', source: 'oembed',
      });
      expect((await svc.unfurl(YT)).quality).toBe('rich');
      await svc.unfurl('https://vimeo.com/76979871');
      await svc.unfurl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc');
      const called = fetchMock.mock.calls.map((c) => String(c[0]).split('?')[0]);
      expect(called).toEqual(['https://www.tiktok.com/oembed', 'https://www.youtube.com/oembed', 'https://vimeo.com/api/oembed.json', 'https://open.spotify.com/oembed']);
    });

    it('gives the clean card when a CORS-friendly endpoint fails too', async () => {
      const svc = web(jest.fn(async () => { throw new TypeError('Failed to fetch'); }));
      expect(await svc.unfurl('https://www.tiktok.com/@chef.marco/video/7301234567890123456')).toMatchObject({ title: 'TikTok video by @chef.marco', handle: '@chef.marco', quality: 'fallback' });
    });

    it('keeps the demo sample as its fixture without a request', async () => {
      const fetchMock = jest.fn();
      expect(await web(fetchMock).unfurl(SAMPLE_LINK)).toMatchObject({ title: 'Couple dancing tango at a milonga, live bandoneon', quality: 'rich', source: 'mock' });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});

describe('reading a URL without fetching it', () => {
  const read = (url: string) => normalizeUrl(url)!;

  it.each<[string, Partial<ReturnType<typeof read>>]>([
    // Instagram
    ['https://www.instagram.com/reel/C8xYz12abCd/', { platform: 'Instagram', kind: 'reel', id: 'C8xYz12abCd', title: 'Instagram reel' }],
    ['https://www.instagram.com/p/C8xYz12abCd/?img_index=1', { kind: 'post', title: 'Instagram post' }],
    ['https://www.instagram.com/tangoclasses_ba/reel/C8xYz12abCd/?igsh=MWQ1', { kind: 'reel', handle: '@tangoclasses_ba', title: 'Instagram reel by @tangoclasses_ba', url: 'https://www.instagram.com/reel/C8xYz12abCd/' }],
    ['https://www.instagram.com/tangoclasses_ba/', { kind: 'profile', handle: '@tangoclasses_ba', title: 'Instagram profile @tangoclasses_ba' }],
    ['instagram.com/explore/tags/tangoargentino/', { kind: 'article', tags: ['tangoargentino'], title: 'Instagram #tangoargentino' }],
    ['https://www.instagram.com/stories/tangoclasses_ba/3391234567890123456/', { handle: '@tangoclasses_ba', title: 'Instagram story by @tangoclasses_ba' }],
    // TikTok
    ['https://www.tiktok.com/@chef.marco/video/7301234567890123456', { platform: 'TikTok', kind: 'video', handle: '@chef.marco', id: '7301234567890123456', title: 'TikTok video by @chef.marco' }],
    ['https://www.tiktok.com/@chef.marco', { kind: 'profile', title: 'TikTok profile @chef.marco' }],
    ['https://vm.tiktok.com/ZMabc123/', { kind: 'short', title: 'TikTok video' }],
    ['https://www.tiktok.com/tag/yoga', { tags: ['yoga'], title: 'TikTok #yoga' }],
    // YouTube
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s', { platform: 'YouTube', kind: 'video', title: 'YouTube video' }],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', { kind: 'short', title: 'YouTube Short' }],
    ['https://www.youtube.com/@yogawithadriene', { kind: 'profile', handle: '@yogawithadriene', title: 'YouTube channel @yogawithadriene' }],
    ['https://www.youtube.com/results?search_query=yoga+for+beginners', { slug: 'yoga for beginners', title: 'YouTube search: yoga for beginners' }],
    // Other platforms
    ['https://x.com/someone/status/1790000000000000000?s=20', { platform: 'X', kind: 'post', handle: '@someone', title: 'X post by @someone' }],
    ['https://twitter.com/hashtag/marathon', { platform: 'X', tags: ['marathon'], title: 'X #marathon' }],
    ['https://www.facebook.com/tangoclub/videos/1234567890123/', { platform: 'Facebook', kind: 'video', title: 'Facebook video by @tangoclub' }],
    ['https://fb.watch/abc123XYZ/', { platform: 'Facebook', kind: 'video', title: 'Facebook video' }],
    ['https://www.pinterest.com/pin/how-to-save-your-first-10000--123456789/', { platform: 'Pinterest', kind: 'post', slug: 'How to save your first 10000', title: 'How to save your first 10000' }],
    ['https://www.pinterest.com/pin/123456789012345678/', { platform: 'Pinterest', title: 'Pinterest pin' }],
    ['https://pin.it/4AbCdEf', { platform: 'Pinterest', title: 'Pinterest pin' }],
    ['https://ar.pinterest.com/janedoe/small-balcony-garden/', { platform: 'Pinterest', handle: '@janedoe', title: 'Small balcony garden' }],
    ['https://medium.com/@jane/how-to-save-your-first-10000-3f2a9c1d7b21', { platform: 'Medium', handle: '@jane', title: 'How to save your first 10000' }],
    ['https://jane.substack.com/p/learning-french-at-40', { platform: 'Substack', handle: '@jane', title: 'Learning french at 40' }],
    ['https://www.reddit.com/r/running/comments/1abcd2e/my_first_half_marathon/', { platform: 'Reddit', kind: 'post', tags: ['running'], title: 'My first half marathon' }],
    ['https://en.wikipedia.org/wiki/Tango', { platform: 'Wikipedia', host: 'en.wikipedia.org', title: 'Tango' }],
    ['https://es.wikipedia.org/wiki/Buenos_Aires', { platform: 'Wikipedia', title: 'Buenos Aires' }],
    ['https://es.wikipedia.org/wiki/Cer%C3%A1mica', { title: 'Cerámica' }],
    ['https://www.strava.com/activities/1234567890', { platform: 'Strava', title: 'Strava activity' }],
    ['https://open.spotify.com/playlist/37i9dQZF1DX4sWSpwq3LiO?si=abc', { platform: 'Spotify', title: 'Spotify playlist' }],
    ['https://www.goodreads.com/book/show/40121378-atomic-habits', { platform: 'Goodreads', title: 'Atomic habits' }],
    ['https://www.duolingo.com/course/fr/en/Learn-French', { platform: 'Duolingo', title: 'Learn French' }],
    // Articles
    ['https://example.com/blog/how-to-save-your-first-10000/', { platform: 'Example', kind: 'article', slug: 'How to save your first 10000', title: 'How to save your first 10000' }],
    ['https://www.nytimes.com/2026/01/02/well/how-to-start-running.html?utm_source=x', { platform: 'Nytimes', title: 'How to start running' }],
    ['https://blog.my-site.co.uk/2026/05/10-easy-pasta-recipes_for-weeknights.php', { platform: 'My Site', title: '10 easy pasta recipes for weeknights' }],
    ['https://example.com/posts/8841', { title: 'Page on Example' }],
    ['https://example.com/a/3f2a9c1d7b21e4', { title: 'Page on Example' }],
    ['https://example.com', { title: 'Example', platform: 'Example' }],
    ['https://example.com/tag/sourdough', { tags: ['sourdough'], title: 'Sourdough' }],
  ])('%s', (url, expected) => {
    const n = read(url);
    expect(n).toMatchObject(expected);
    // The card built from it is always clean: no ids, no raw URL, a badge and a domain.
    const card = plainCard(n);
    expect(card).toMatchObject({ title: n.title, platform: n.platform, domain: n.host, kind: n.kind, quality: 'fallback' });
    expect(card.title).not.toMatch(/https?:|\/|[0-9a-f]{10}|\d{7}/i);
    expect(card.title.length).toBeGreaterThan(0);
    if (n.id) expect(card.title).not.toContain(n.id);
    if (n.provider !== 'youtube') expect(card.thumbnailUrl).toBeUndefined();
  });

  it('reads slugs as words and rejects ids', () => {
    expect(readSlug('how-to-save-your-first-10000')).toBe('How to save your first 10000');
    expect(readSlug('my_first_half_marathon')).toBe('My first half marathon');
    expect(readSlug('The_Old_Man_and_the_Sea')).toBe('The Old Man and the Sea');
    expect(readSlug('40121378-atomic-habits')).toBe('Atomic habits');
    expect(readSlug('C8xYz12abCd')).toBeNull();
    expect(readSlug('6718335390845095173')).toBeNull();
    expect(readSlug('3f2a9c1d7b21')).toBeNull();
    expect(readSlug('index.html')).toBeNull();
    expect(readSlug('watch')).toBeNull();
  });

  it('names a site from its hostname', () => {
    expect(siteName('www.instagram.com')).toBe('Instagram');
    expect(siteName('vm.tiktok.com')).toBe('TikTok');
    expect(siteName('pinterest.es')).toBe('Pinterest');
    expect(siteName('blog.la-nacion.com.ar')).toBe('La Nacion');
    expect(registrableDomain('blog.example.co.uk')).toBe('example.co.uk');
    expect(registrableDomain('en.wikipedia.org')).toBe('wikipedia.org');
  });

  it('knows which links have a CORS-friendly oEmbed', () => {
    expect(oEmbedEndpoint(read('https://vimeo.com/76979871'))).toContain('https://vimeo.com/api/oembed.json?url=');
    expect(oEmbedEndpoint(read('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT'))).toContain('https://open.spotify.com/oembed?url=');
    expect(oEmbedEndpoint(read('https://www.instagram.com/reel/C8xYz12abCd/'))).toBeNull();
    expect(oEmbedEndpoint(read('https://example.com/blog/post'))).toBeNull();
  });

  it('spots titles that are not the content', () => {
    const ig = read('https://www.instagram.com/reel/C8xYz12abCd/');
    for (const t of ['Instagram', 'Login • Instagram', 'Just a moment...', 'Access Denied', '404 Not Found', 'Page not found', 'https://www.instagram.com/reel/C8xYz12abCd/']) expect(isJunkTitle(t, ig)).toBe(true);
    expect(isJunkTitle('TikTok - Make Your Day', read('https://www.tiktok.com/@a/video/1'))).toBe(true);
    for (const t of ['Tango en Buenos Aires: milonga night', 'Instagram tips for small studios', 'Error handling in Python']) expect(isJunkTitle(t, ig)).toBe(false);
  });

  it('reads the description and drops a junk title from a page', () => {
    const a = read('https://example.com/p/8841');
    const html = '<title>Cómo empezar a meditar</title><meta name="description" content="Diez minutos cada mañana.">';
    expect(parseOpenGraph(html, a)).toMatchObject({ title: 'Cómo empezar a meditar', description: 'Diez minutos cada mañana.', quality: 'rich' });
    expect(parseOpenGraph('<title>Just a moment...</title>', a)).toBeNull();
  });

  it('makes a clean card even when the input is not a link', async () => {
    expect(noteCard('  learn   guitar ')).toMatchObject({ title: 'learn guitar', platform: 'Link', domain: '', quality: 'fallback' });
    expect(noteCard('x'.repeat(200)).title.length).toBeLessThanOrEqual(80);
    expect(await mockUnfurl.unfurl('not a url')).toMatchObject({ title: 'not a url', quality: 'fallback' });
    expect(await mockUnfurl.unfurl('https://www.instagram.com/reel/C8xYz12abCd/')).toMatchObject({ title: 'Instagram reel', source: 'fallback' });
  });
});
