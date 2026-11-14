export const MAX_WATCH = 20;

const key = (userId) => `watch:${userId}`;
const same = (a, b) => a.market === b.market && a.code === b.code;

export function classifySymbol(input) {
  const s = String(input ?? '').trim();
  return /^\d/.test(s) || /\p{Script=Han}/u.test(s) ? 'tw' : 'us';
}

export async function getWatchlist(env, userId) {
  return (await env.STOCK_KV.get(key(userId), 'json')) ?? [];
}

const save = (env, userId, items) => env.STOCK_KV.put(key(userId), JSON.stringify(items));

export async function addToWatchlist(env, userId, item) {
  const items = await getWatchlist(env, userId);
  if (items.some((i) => same(i, item))) return 'duplicate';
  if (items.length >= MAX_WATCH) return 'full';
  await save(env, userId, [...items, item]);
  return 'added';
}

export async function removeFromWatchlist(env, userId, target) {
  const items = await getWatchlist(env, userId);
  const rest = items.filter((i) => !same(i, target));
  if (rest.length === items.length) return 'missing';
  await save(env, userId, rest);
  return 'removed';
}
