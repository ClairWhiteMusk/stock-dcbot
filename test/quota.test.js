import { test, expect } from 'vitest';
import { takeAskQuota } from '../src/ai/quota.js';
import { fakeKV } from './helpers.js';

test('每天台北時間 20 次，第 21 次拒絕，key 和過期時間正確', async () => {
  const kv = fakeKV();
  const env = { STOCK_KV: kv };
  const now = new Date('2026-12-12T17:00:00Z'); // 台北 12/13 01:00
  for (let i = 0; i < 20; i++) expect(await takeAskQuota(env, now)).toBe(true);
  expect(await takeAskQuota(env, now)).toBe(false);
  expect(kv.put).toHaveBeenLastCalledWith('ask-quota:2026-12-13', '20', { expirationTtl: 172800 });
  expect(kv.put).toHaveBeenCalledTimes(20);
});

test('隔天重新計算', async () => {
  const kv = fakeKV({ 'ask-quota:2026-12-12': '20' });
  expect(await takeAskQuota({ STOCK_KV: kv }, new Date('2026-12-12T15:59:00Z'))).toBe(false); // 台北 12/12 23:59
  expect(await takeAskQuota({ STOCK_KV: kv }, new Date('2026-12-12T16:00:00Z'))).toBe(true); // 台北 12/13 00:00
});

test('可以指定上限', async () => {
  const kv = fakeKV();
  expect(await takeAskQuota({ STOCK_KV: kv }, new Date(), 1)).toBe(true);
  expect(await takeAskQuota({ STOCK_KV: kv }, new Date(), 1)).toBe(false);
});
