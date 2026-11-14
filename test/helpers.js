import { vi } from 'vitest';

export function fakeKV(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    get: vi.fn(async (key, type) => {
      const v = store.has(key) ? store.get(key) : null;
      if (v === null) return null;
      return type === 'json' ? JSON.parse(v) : v;
    }),
    put: vi.fn(async (key, value) => { store.set(key, value); }),
    delete: vi.fn(async (key) => { store.delete(key); }),
  };
}

// routes: Array<[RegExp, (url, init) => Response]>
export function mockFetch(routes) {
  const fn = vi.fn(async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    for (const [re, handler] of routes) if (re.test(url)) return handler(url, init);
    throw new Error(`unmocked fetch: ${url}`);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
