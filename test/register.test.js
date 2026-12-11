import { test, expect, vi } from 'vitest';
import { registerCommands } from '../scripts/register-lib.js';

test('每個伺服器各 PUT 一次，失敗的記下來、其他照常註冊', async () => {
  const fetchImpl = vi.fn(async (url) => url.includes('/guilds/222/')
    ? new Response('Missing Access', { status: 403 })
    : new Response(JSON.stringify([{ name: 'tw' }]), { status: 200 }));
  const r = await registerCommands({ appId: 'app', guildIds: ['111', '222', '333'], botToken: 't', commands: [{ name: 'tw' }], fetchImpl });
  expect(fetchImpl).toHaveBeenCalledTimes(3);
  expect(fetchImpl.mock.calls[0][0]).toBe('https://discord.com/api/v10/applications/app/guilds/111/commands');
  expect(fetchImpl.mock.calls[0][1].method).toBe('PUT');
  expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bot t');
  expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual([{ name: 'tw' }]);
  expect(r.ok).toEqual(['111', '333']);
  expect(r.failed).toEqual([{ guildId: '222', status: 403, body: 'Missing Access' }]);
});
