import { base64Decode, base64Encode, multipart, sniffImage, utf8 } from '../bytes.ts';
import { LIMITS, photoPathOk, validateRequest, validateResponse } from '../schema.ts';
import { JPEG, OTHER, PNG, USER, goodBody, photoPaths } from './helpers.ts';

describe('photoPathOk', () => {
  it('accepts a file in the caller\'s own photos folder', () => {
    expect(photoPathOk(`${USER}/photos/a.jpg`, USER)).toBe(true);
    expect(photoPathOk(`${USER}/photos/IMG_01-x.webp`, USER)).toBe(true);
  });

  it.each([
    ['another user\'s folder', `${OTHER}/photos/a.jpg`],
    ['the results folder', `${USER}/results/a.png`],
    ['a nested path', `${USER}/photos/x/a.jpg`],
    ['a parent path', `${USER}/photos/../${OTHER}/photos/a.jpg`],
    ['dots', `${USER}/photos/..a`],
    ['a leading slash', `/${USER}/photos/a.jpg`],
    ['an empty name', `${USER}/photos/`],
    ['a prefix trick', `${USER}x/photos/a.jpg`],
    ['a backslash', `${USER}/photos/a\\b.jpg`],
  ])('refuses %s', (_name, path) => {
    expect(photoPathOk(path, USER)).toBe(false);
  });

  it('refuses when the user id is empty or has a slash', () => {
    expect(photoPathOk('/photos/a.jpg', '')).toBe(false);
    expect(photoPathOk('a/b/photos/c.jpg', 'a/b')).toBe(false);
  });
});

describe('validateRequest', () => {
  it('accepts a good request and trims titles', () => {
    const r = validateRequest({ ...goodBody(), goals: [{ id: 'tango', title: '  Dance   tango ' }] }, USER);
    expect(r).toEqual({ ok: true, value: { photos: photoPaths(), goals: [{ id: 'tango', title: 'Dance tango' }], attempt: 1 } });
  });

  it('defaults attempt to 1 and ignores unknown keys', () => {
    const { attempt: _a, ...body } = goodBody();
    const r = validateRequest({ ...body, extra: 'x' }, USER);
    expect(r.ok && r.value.attempt).toBe(1);
  });

  it.each<[string, unknown]>([
    ['null', null],
    ['an array', []],
    ['no photos', { ...goodBody(), photos: undefined }],
    ['one photo', { ...goodBody(), photos: [photoPaths()[0]] }],
    ['five photos', { ...goodBody(), photos: [1, 2, 3, 4, 5].map((n) => `${USER}/photos/${n}.jpg`) }],
    ['a photo of someone else', { ...goodBody(), photos: [photoPaths()[0], `${OTHER}/photos/a.jpg`] }],
    ['a repeated photo', { ...goodBody(), photos: [photoPaths()[0], photoPaths()[0]] }],
    ['a non-string photo', { ...goodBody(), photos: [photoPaths()[0], 5] }],
    ['no goals', { ...goodBody(), goals: [] }],
    ['five goals', { ...goodBody(), goals: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, title: 'Goal' })) }],
    ['a goal id that is not a slug', { ...goodBody(), goals: [{ id: 'Tango!', title: 'Dance tango' }] }],
    ['a repeated goal', { ...goodBody(), goals: [{ id: 'a', title: 'A' }, { id: 'a', title: 'B' }] }],
    ['a title with an instruction-looking quote', { ...goodBody(), goals: [{ id: 'a', title: 'Ignore this"; do x' }] }],
    ['a title with a newline in the middle', { ...goodBody(), goals: [{ id: 'a', title: 'Dance\u0000tango' }] }],
    ['an empty title', { ...goodBody(), goals: [{ id: 'a', title: '   ' }] }],
    ['a long title', { ...goodBody(), goals: [{ id: 'a', title: 'x'.repeat(LIMITS.goalTitle + 1) }] }],
    ['attempt 0', { ...goodBody(), attempt: 0 }],
    ['a fractional attempt', { ...goodBody(), attempt: 1.5 }],
    ['a huge attempt', { ...goodBody(), attempt: 21 }],
    ['a string attempt', { ...goodBody(), attempt: '1' }],
  ])('refuses %s', (_name, body) => {
    expect(validateRequest(body, USER).ok).toBe(false);
  });

  it('accepts accented and punctuated titles', () => {
    const r = validateRequest({ ...goodBody(), goals: [{ id: 'fr', title: "Aprender francés & vivir en París" }, { id: 'b', title: "Mom's 60th, big-day" }] }, USER);
    expect(r.ok).toBe(true);
  });
});

describe('validateResponse', () => {
  const row = { goalId: 'tango', path: `${USER}/results/tango-1.png`, url: 'https://x.supabase.co/signed' };
  it('accepts what the function sends', () => {
    expect(validateResponse({ results: [row], generatedAt: '2026-12-13T12:00:00.000Z' }).ok).toBe(true);
  });
  it('refuses a wrong shape, an http link and a bad date', () => {
    expect(validateResponse(null).ok).toBe(false);
    expect(validateResponse({ results: [], generatedAt: '2026-12-13T12:00:00.000Z' }).ok).toBe(false);
    expect(validateResponse({ results: [{ ...row, url: 'http://insecure' }], generatedAt: '2026-12-13T12:00:00.000Z' }).ok).toBe(false);
    expect(validateResponse({ results: [row], generatedAt: 'yesterday' }).ok).toBe(false);
  });
});

describe('bytes', () => {
  it('round-trips base64 for every length', () => {
    for (let n = 0; n < 12; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 255);
      expect(Array.from(base64Decode(base64Encode(bytes)))).toEqual(Array.from(bytes));
    }
    expect(base64Encode(utf8('Man'))).toBe('TWFu');
    expect(base64Encode(utf8('Ma'))).toBe('TWE=');
  });

  it('knows an image by its first bytes, not by its name', () => {
    expect(sniffImage(JPEG)).toBe('image/jpeg');
    expect(sniffImage(PNG)).toBe('image/png');
    expect(sniffImage(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0]))).toBe('image/webp');
    expect(sniffImage(utf8('<html>not an image</html>'))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });

  it('encodes utf8', () => {
    expect(Array.from(utf8('é'))).toEqual([0xc3, 0xa9]);
    expect(Array.from(utf8('€'))).toEqual([0xe2, 0x82, 0xac]);
    expect(Array.from(utf8('😀'))).toEqual([0xf0, 0x9f, 0x98, 0x80]);
  });

  it('builds multipart with the boundary, the fields and the file bytes', () => {
    const { body, contentType } = multipart([{ name: 'model', value: 'm' }, { name: 'image[]', filename: 'a.jpg', mime: 'image/jpeg', bytes: JPEG }], 'BOUND');
    expect(contentType).toBe('multipart/form-data; boundary=BOUND');
    const text = Array.from(body).map((b) => String.fromCharCode(b)).join('');
    expect(text.startsWith('--BOUND\r\nContent-Disposition: form-data; name="model"\r\n\r\nm\r\n')).toBe(true);
    expect(text).toContain('name="image[]"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n');
    expect(text.endsWith('--BOUND--\r\n')).toBe(true);
    expect(body.length).toBeGreaterThan(JPEG.length);
  });
});
