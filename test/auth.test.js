import { test, expect } from 'vitest';
import { isAllowed, parseGuildIds } from '../src/auth.js';

const env = { DISCORD_GUILD_ID: 'g1' };

test('指定伺服器裡的任何人都可以用', () => expect(isAllowed({ guild_id: 'g1', member: { user: { id: '999' } } }, env)).toBe(true));
test('其他伺服器不行', () => expect(isAllowed({ guild_id: 'g2' }, env)).toBe(false));
test('私訊（沒有伺服器）不行', () => expect(isAllowed({ user: { id: '111' } }, env)).toBe(false));
test('沒設定伺服器 ID 時誰都不行', () => expect(isAllowed({ guild_id: 'g1' }, {})).toBe(false));
test('伺服器 ID 前後有空白也能比對', () => expect(isAllowed({ guild_id: 'g1' }, { DISCORD_GUILD_ID: ' g1 ' })).toBe(true));

test('逗號分隔的多個伺服器都能用', () => {
  const env2 = { DISCORD_GUILD_ID: '111, 222,' };
  expect(isAllowed({ guild_id: '111' }, env2)).toBe(true);
  expect(isAllowed({ guild_id: '222' }, env2)).toBe(true);
  expect(isAllowed({ guild_id: '333' }, env2)).toBe(false);
  expect(isAllowed({}, env2)).toBe(false); // 私訊
});
test('parseGuildIds 去掉空白和空項目', () => {
  expect(parseGuildIds(' 111 ,,222, ')).toEqual(['111', '222']);
  expect(parseGuildIds(undefined)).toEqual([]);
});
