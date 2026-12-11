import { test, expect } from 'vitest';
import { buildCard, buildCardContext } from '../src/factcheck/card.js';

const CTX = { excerpt: '台積電營收創新高，所以下週一定漲', link: 'https://discord.com/channels/g1/c1/m1', facts: ['台積電(2330) 現價 1,050.00'] };
const r = (fv, fn, lv, ln) => ({ fact: { verdict: fv, note: fn }, logic: { verdict: lv, note: ln } });
const field = (embed, name) => embed.fields.find((f) => f.name === name);

test('事實正確、推論不成立時是紅色，兩項分開顯示', () => {
  const e = buildCard(r('correct', '營收確實創新高', 'flawed', '營收創新高不代表股價會漲'), CTX, 'local');
  expect(e.title).toBe('🔍 查證結果');
  expect(e.color).toBe(0xC62828);
  expect(e.fields.map((f) => f.name)).toEqual(['事實', '推論', '參考數據', '原訊息']);
  expect(field(e, '事實').value).toBe('✅ 正確 — 營收確實創新高');
  expect(field(e, '推論').value).toBe('❌ 不成立 — 營收創新高不代表股價會漲');
});

test('事實正確、推論有漏洞時是黃色', () => {
  expect(buildCard(r('correct', 'a', 'weak', 'b'), CTX, 'local').color).toBe(0xF9A825);
});

test('事實錯誤時就算推論成立也是紅色', () => {
  expect(buildCard(r('wrong', 'a', 'sound', 'b'), CTX, 'local').color).toBe(0xC62828);
});

test('兩項都成立時是綠色', () => {
  expect(buildCard(r('correct', 'a', 'sound', 'b'), CTX, 'local').color).toBe(0x2E7D32);
});

test('事實無法確認、推論成立時是灰色', () => {
  expect(buildCard(r('unknown', 'a', 'sound', 'b'), CTX, 'local').color).toBe(0x9E9E9E);
});

test('事實正確、沒有推論時是綠色', () => {
  expect(buildCard(r('correct', 'a', 'none', ''), CTX, 'local').color).toBe(0x2E7D32);
});

test('兩項都是 none 時是灰色，標籤沒有破折號', () => {
  const e = buildCard(r('none', '', 'none', ''), CTX, 'local');
  expect(e.color).toBe(0x9E9E9E);
  expect(field(e, '事實').value).toBe('➖ 沒有事實陳述');
  expect(field(e, '推論').value).toBe('➖ 沒有推論');
});

test('其他標籤文字', () => {
  const e = buildCard(r('partial', 'a', 'unknown', 'b'), CTX, 'local');
  expect(field(e, '事實').value).toBe('⚠️ 部分正確 — a');
  expect(field(e, '推論').value).toBe('❓ 無法判斷 — b');
  expect(field(buildCard(r('wrong', 'a', 'weak', 'b'), CTX, 'local'), '推論').value).toBe('⚠️ 有漏洞 — b');
  expect(field(buildCard(r('unknown', 'a', 'sound', 'b'), CTX, 'local'), '事實').value).toBe('❓ 無法確認 — a');
});

test('參考數據用換行接起來；沒有時不放', () => {
  const two = { ...CTX, facts: ['A', 'B'] };
  expect(field(buildCard(r('none', '', 'none', ''), two, 'local'), '參考數據').value).toBe('A\nB');
  expect(field(buildCard(r('none', '', 'none', ''), { ...CTX, facts: [] }, 'local'), '參考數據')).toBeUndefined();
});

test('原訊息欄位有摘要和連結', () => {
  expect(field(buildCard(r('none', '', 'none', ''), CTX, 'local'), '原訊息').value)
    .toBe('> 台積電營收創新高，所以下週一定漲\n[查看原訊息](https://discord.com/channels/g1/c1/m1)');
});

test('footer 依來源不同', () => {
  expect(buildCard(r('none', '', 'none', ''), CTX, 'local').footer.text).toBe('由桌機模型判斷・AI 判斷僅供參考');
  expect(buildCard(r('none', '', 'none', ''), CTX, 'cloud').footer.text).toBe('目前使用線上模型（有每日額度限制）・未搜尋網路・AI 判斷僅供參考');
});

const msg = (content) => ({ id: 'm1', channel_id: 'c1', content });

test('buildCardContext 產生摘要、連結和數據', () => {
  expect(buildCardContext({ guild_id: 'g1', channel_id: 'c1' }, msg('短訊息'), ['F'])).toEqual({
    excerpt: '短訊息', link: 'https://discord.com/channels/g1/c1/m1', facts: ['F'],
  });
});

test('buildCardContext 摘要超過 100 字加 …', () => {
  const ctx = buildCardContext({ guild_id: 'g1' }, msg('字'.repeat(101)), []);
  expect(ctx.excerpt).toBe('字'.repeat(100) + '…');
});

test('buildCardContext 摘要的換行改成空白，避免引用格式跑掉', () => {
  expect(buildCardContext({ guild_id: 'g1' }, msg('第一行\n第二行'), []).excerpt).toBe('第一行 第二行');
});

test('buildCardContext 私訊連結用 @me', () => {
  expect(buildCardContext({ channel_id: 'c1' }, msg('x'), []).link).toBe('https://discord.com/channels/@me/c1/m1');
});

test('buildCardContext 截斷時不會把 emoji 切成一半', () => {
  const ctx = buildCardContext({ guild_id: 'g1' }, msg('字'.repeat(99) + '😀x'), []);
  expect(ctx.excerpt).toBe('字'.repeat(99) + '😀…');
});

test('note 和摘要裡的偽裝連結會被拆開，看得到真正的網址', () => {
  const e = buildCard(r('wrong', '[點此領獎](https://evil.example)', 'none', ''), { ...CTX, excerpt: '看 [官網](https://evil.example/x)' }, 'local');
  expect(field(e, '事實').value).toBe('❌ 錯誤 — 點此領獎 (https://evil.example)');
  expect(field(e, '原訊息').value).toContain('> 看 官網 (https://evil.example/x)');
  expect(JSON.stringify(e.fields.slice(0, 1))).not.toContain('](');
});

test('有來源時在參考數據之後、原訊息之前加參考來源', () => {
  const card = buildCard(r('correct', 'a', 'none', ''), CTX, 'local', { status: 'ok', sources: [{ title: 'T', url: 'https://x.tw' }] });
  expect(card.fields.map((f) => f.name)).toEqual(['事實', '推論', '參考數據', '參考來源', '原訊息']);
  expect(field(card, '參考來源').value).toBe('T — https://x.tw');
  expect(card.footer.text).toBe('由桌機模型判斷・已搜尋網路・AI 判斷僅供參考');
});
