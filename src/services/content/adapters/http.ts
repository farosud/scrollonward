/** One JSON request with a timeout. Throws on a network error, a timeout or a non 2xx status. */
export type FetchLike = typeof fetch;

export async function fetchJson(doFetch: FetchLike, url: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctl?.abort();
      reject(new Error('timeout'));
    }, timeoutMs);
  });
  try {
    const res = await Promise.race([doFetch(url, { ...init, ...(ctl ? { signal: ctl.signal } : null) }), timeout]);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await Promise.race([res.json(), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };

/** API titles arrive HTML escaped. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e: string) => {
    if (ENTITIES[e]) return ENTITIES[e];
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return m;
  });
}
