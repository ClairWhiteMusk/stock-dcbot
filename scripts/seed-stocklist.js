// 在 Mac 上下載完整的上市＋上櫃清單，上傳到 Cloudflare KV。
// 櫃買中心常常不回應 Cloudflare 的連線，所以上櫃清單要靠這個腳本補；有新股票上櫃時再跑一次。
// 用法：npm run seed-stocklist
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadList } from '../src/data/stocklist.js';

const items = await downloadList();
const otc = items.filter((i) => i.market === 'otc').length;
console.log(`下載完成：上市 ${items.length - otc} 檔、上櫃 ${otc} 檔`);

const dir = mkdtempSync(join(tmpdir(), 'stocklist-'));
const file = join(dir, 'stocklist.json');
try {
  writeFileSync(file, JSON.stringify({ updatedAt: Date.now(), items }));
  execFileSync('npx', ['wrangler', 'kv', 'key', 'put', '--binding', 'STOCK_KV', 'stocklist', '--path', file, '--remote'], {
    stdio: 'inherit',
  });
  console.log('已上傳到 Cloudflare');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
