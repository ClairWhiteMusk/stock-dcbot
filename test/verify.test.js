import { test, expect } from 'vitest';
import { createWorker } from '../src/index.js';

const hex = (buf) => Buffer.from(buf).toString('hex');

async function signed(body, { tamper = false } = {}) {
  const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const pub = hex(await crypto.subtle.exportKey('raw', kp.publicKey));
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = hex(await crypto.subtle.sign('Ed25519', kp.privateKey, new TextEncoder().encode(ts + body)));
  const req = new Request('https://bot.test/', {
    method: 'POST',
    headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': ts },
    body: tamper ? body.replace('1', '2') : body,
  });
  return { req, env: { DISCORD_PUBLIC_KEY: pub } };
}

test('真實的 Ed25519 簽章可以通過，PING 回 type 1', async () => {
  const { req, env } = await signed('{"type":1}');
  const res = await createWorker({}).fetch(req, env, { waitUntil() {} });
  expect(await res.json()).toEqual({ type: 1 });
});

test('內容被竄改時回 401', async () => {
  const { req, env } = await signed('{"type":1}', { tamper: true });
  const res = await createWorker({}).fetch(req, env, { waitUntil() {} });
  expect(res.status).toBe(401);
});
