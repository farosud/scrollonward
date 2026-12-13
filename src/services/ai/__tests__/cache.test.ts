import { createTtlCache } from '../cache';

describe('the TTL cache', () => {
  it('returns what was set until it expires', () => {
    let time = 1000;
    const cache = createTtlCache<string>({ now: () => time });
    cache.set('a', 'one', 500);
    expect(cache.get('a')).toBe('one');
    time += 499;
    expect(cache.get('a')).toBe('one');
    time += 1;
    expect(cache.get('a')).toBeUndefined();
    // An expired entry is gone, not just hidden.
    expect(cache.size()).toBe(0);
  });

  it('gives each entry its own time to live', () => {
    let time = 0;
    const cache = createTtlCache<number>({ now: () => time });
    cache.set('short', 1, 10);
    cache.set('long', 2, 1000);
    time = 500;
    expect(cache.get('short')).toBeUndefined();
    expect(cache.get('long')).toBe(2);
    // Setting again replaces the value and restarts the clock.
    cache.set('long', 3, 100);
    time = 599;
    expect(cache.get('long')).toBe(3);
    time = 600;
    expect(cache.get('long')).toBeUndefined();
  });

  it('drops the least recently used entry when it is full', () => {
    const cache = createTtlCache<number>({ max: 3, now: () => 0 });
    cache.set('a', 1, 1000);
    cache.set('b', 2, 1000);
    cache.set('c', 3, 1000);
    // Reading "a" makes "b" the oldest.
    expect(cache.get('a')).toBe(1);
    cache.set('d', 4, 1000);
    expect(cache.size()).toBe(3);
    expect(cache.get('b')).toBeUndefined();
    expect([cache.get('a'), cache.get('c'), cache.get('d')]).toEqual([1, 3, 4]);
  });

  it('does not keep an entry with no time to live, and can be cleared', () => {
    const cache = createTtlCache<number>({ now: () => 0 });
    cache.set('a', 1, 0);
    expect(cache.get('a')).toBeUndefined();
    cache.set('b', 2, 1000);
    cache.set('c', 3, 1000);
    cache.delete('b');
    expect(cache.get('b')).toBeUndefined();
    cache.clear();
    expect(cache.size()).toBe(0);
  });
});
