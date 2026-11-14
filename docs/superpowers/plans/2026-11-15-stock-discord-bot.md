# 股市查詢 Discord 機器人：實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal：** 做一個跑在 Cloudflare Workers 上的 Discord 機器人。允許名單裡的人可以用 `/tw`、`/us`、`/market`、`/watch` 查台股、美股的即時行情，並管理個人自選股。

**Architecture：** Discord 用 HTTP 互動模式把 `/` 指令 POST 到 Worker。Worker 先驗證簽章、檢查允許名單，然後先回覆「延遲回應」（type 5），接著用 `ctx.waitUntil` 去抓資料，抓完用 webhook PATCH 把結果補上。台股資料來自證交所 MIS 即時報價，美股來自 Finnhub。自選股和台股名稱清單存在 KV。

**Tech Stack：** JavaScript（ES modules）、Cloudflare Workers、wrangler 3、Workers KV、`discord-interactions`（驗證簽章、互動常數）、vitest（在 Node 跑測試，fetch 和 KV 都用假的代替）。

**Spec：** `docs/superpowers/specs/2026-11-15-stock-discord-bot-design.md`

## Global Constraints

- 全程免費：只用 Cloudflare 免費方案、Finnhub 免費版、證交所／櫃買中心公開資料。不需要綁信用卡的服務。
- 程式語言：JavaScript（不用 TypeScript）。
- 只回應 `/` 指令，不做定時匯報，不設 Cron Trigger。
- 允許名單：環境變數 `ALLOWED_USER_IDS`，Discord 使用者 ID 用逗號分隔。名單外的人只會收到只有自己看得到的「無權限」訊息。
- 3 秒內要回應：所有查詢指令都先回 type 5，再用 PATCH 補上結果。
- 回覆查詢結果時公開顯示在頻道；錯誤訊息和「無權限」只有下指令的人看得到（flags 64）。
- 顏色照台股習慣：漲紅 `0xE53935`、跌綠 `0x43A047`、平盤灰 `0x9E9E9E`。
- 自選股每人上限 20 檔。
- 美股大盤用 ETF 代替：DIA、QQQ、SPY。台股大盤用加權指數（`tse_t00.tw`）、櫃買指數（`otc_o00.tw`）。
- 非交易時段顯示最後成交價，並標示「已收盤」。台股交易時段：週一到週五 09:00–13:30（Asia/Taipei）；美股：週一到週五 09:30–16:00（America/New_York）。國定假日不另外處理。
- 機密資料（金鑰、token）只放 wrangler secret 或 `.dev.vars`，不能進 git。
- 本機需要 Node.js 20.6 以上（註冊腳本用到 `--env-file`）。

## Review Focus

1. **查不到的代號或名稱**（`/tw 9999`、`/us ZZZZ`、`/tw 不存在公司`）→ 只有自己看得到的「找不到 X」。不能出現空白卡片或是 0 元報價。（測試：Task 3、4、6）
2. **開盤後還沒有成交，或是 MIS 這次快照沒有成交價**（`z` 是 `"-"`）→ 改用昨收價，並標示「尚無成交」。不能顯示 NaN。（測試：Task 3）
3. **名稱對到很多檔股票**（`/tw 台積` 會對到台積電、台積電 ADR 之類）→ 完全符合優先；其次是開頭符合且只有一檔；多檔就列出最多 5 個候選讓使用者選。（測試：Task 4）
4. **上游資料掛掉**（MIS 被擋、逾時、Finnhub 回 429）→ 補上只有自己看得到的錯誤訊息。不能一直卡在「機器人思考中…」。（測試：Task 6）
5. **自選股的邊界情況**：重複加入同一檔、刪除清單裡沒有的、加入第 21 檔、清單是空的時候 `list` → 每種情況都要有明確的回覆。（測試：Task 7）

---

## 檔案結構

```
package.json
wrangler.toml
.dev.vars.example        # 本機用的環境變數範本
.gitignore
vitest.config.js
src/
  index.js               # Worker 入口：驗證簽章、PING、允許名單、分派指令
  discord.js             # 互動回應的工具函式：延遲回應、PATCH 補上結果、只有自己看得到的訊息
  auth.js                # isAllowed
  markethours.js         # isTwMarketOpen, isUsMarketOpen
  format.js              # 把報價做成 embed
  data/twse.js           # 證交所 MIS 即時報價
  data/finnhub.js        # Finnhub 報價
  data/stocklist.js      # 台股代號／名稱清單（存在 KV，過期才重新抓）
  watchlist.js           # 自選股的增刪查
  commands/definitions.js# 指令的 JSON 定義（註冊腳本會用）
  commands/tw.js
  commands/us.js
  commands/market.js
  commands/watch.js
scripts/
  register.js            # 把指令註冊到朋友的伺服器
  spike-worker.js        # Task 0 的連線測試（之後刪掉）
test/
  helpers.js             # fakeKV、mockFetch
  *.test.js
```

共用的資料型別（每個任務都照這個格式）：

```js
/** Quote 報價
 * { symbol: string, name: string, price: number, change: number,
 *   changePercent: number, volume: number|null, time: Date|null,
 *   noTrade: boolean, market: 'tw'|'us' }
 */
```

---

### Task 0：手動準備與連線測試（需要你操作）

**Files:**
- Create: `scripts/spike-worker.js`

這個任務要先確認一件事：證交所 MIS 網址能不能從 Cloudflare 連到。這會決定台股的資料來源。

- [ ] **Step 1（你）：建立帳號**
  - Cloudflare：https://dash.cloudflare.com/sign-up
  - Finnhub：https://finnhub.io/register，登入後在 Dashboard 複製 API Key
  - Discord 開發者入口：https://discord.com/developers/applications → New Application，名稱自訂
- [ ] **Step 2（你）：在本機登入 wrangler**

Run: `npx wrangler login`
Expected：瀏覽器跳出授權頁，按允許後終端機顯示 `Successfully logged in`

- [ ] **Step 3：寫 `scripts/spike-worker.js`**

寫一個最簡單的 Worker：`fetch` 時去請求 `https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=tse_2330.tw|tse_t00.tw&json=1&delay=0`，把 HTTP 狀態碼和回應內容的前 500 字原樣回傳。

- [ ] **Step 4：部署並測試**

Run: `npx wrangler deploy scripts/spike-worker.js --name stock-spike --compatibility-date 2024-09-23`，然後 `curl https://stock-spike.<你的子網域>.workers.dev`
Expected：狀態碼 200，內容有 `"msgArray"`，裡面有 `"c":"2330"`

- [ ] **Step 5：記錄結果、刪掉測試用的 Worker**

Run: `npx wrangler delete --name stock-spike`

**如果 Step 4 失敗**（403、逾時、`msgArray` 是空的）：先停下來回報。Task 3 會改成用 FinMind 免費版的 `https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice`，回傳的 `Quote` 格式不變，但會在卡片上標示「非即時（日資料）」。改之前要先跟使用者確認。

---

### Task 1：專案骨架、簽章驗證、PING、允許名單

**Files:**
- Create: `package.json`, `wrangler.toml`, `.dev.vars.example`, `.gitignore`, `vitest.config.js`, `src/index.js`, `src/auth.js`, `src/discord.js`, `test/helpers.js`
- Test: `test/auth.test.js`, `test/index.test.js`

**Interfaces:**
- Produces:
  - `isAllowed(userId: string, env: {ALLOWED_USER_IDS: string}) -> boolean`
  - `getUserId(interaction) -> string`：回傳 `interaction.member?.user?.id ?? interaction.user?.id`
  - `ephemeral(content: string) -> Response`：type 4，`flags: 64`
  - `deferred() -> Response`：type 5
  - `editOriginal(env, interaction, body: {content?, embeds?, flags?}) -> Promise<void>`：PATCH `https://discord.com/api/v10/webhooks/${env.DISCORD_APPLICATION_ID}/${interaction.token}/messages/@original`
  - `src/index.js` 預設匯出 `{ fetch(request, env, ctx) }`，指令分派表是 `handlers: Record<string, (interaction, env) => Promise<{content?, embeds?, flags?}>>`
  - `test/helpers.js`：`fakeKV() -> {get(key, type?), put(key, value), delete(key)}`（用 Map 實作，`type==='json'` 時做 JSON.parse）、`mockFetch(routes: Array<[RegExp, () => Response]>)`

- [ ] **Step 1：初始化**

Run: `git init && npm init -y && npm i discord-interactions && npm i -D wrangler vitest`

`package.json` 加上 `"type": "module"`，scripts 加 `"test": "vitest run"`、`"deploy": "wrangler deploy"`、`"register": "node --env-file=.dev.vars scripts/register.js"`。
`wrangler.toml`：`name = "stock-bot"`、`main = "src/index.js"`、`compatibility_date = "2024-09-23"`、KV binding `STOCK_KV`（id 先留空，Task 8 再填）。
`.gitignore`：`node_modules`、`.dev.vars`、`.wrangler`。
`.dev.vars.example` 列出：`DISCORD_PUBLIC_KEY`、`DISCORD_APPLICATION_ID`、`DISCORD_BOT_TOKEN`、`DISCORD_GUILD_ID`、`FINNHUB_API_KEY`、`ALLOWED_USER_IDS`。

- [ ] **Step 2：寫失敗的測試**

```js
// test/auth.test.js
test('允許名單內的人可以用', () => expect(isAllowed('111', {ALLOWED_USER_IDS: '111, 222'})).toBe(true));
test('名單外的人不行', () => expect(isAllowed('333', {ALLOWED_USER_IDS: '111,222'})).toBe(false));
test('名單是空的時候誰都不行', () => expect(isAllowed('111', {ALLOWED_USER_IDS: ''})).toBe(false));

// test/index.test.js（用 vi.mock 把 discord-interactions 的 verifyKey 換掉，可以控制它回 true 或 false）
test('簽章錯誤時回 401', ...)                 // verifyKey → false，status 401
test('PING 回 type 1', ...)                   // body {type:1} → json {type:1}
test('名單外的人收到只有自己看得到的無權限訊息', ...) // type 2，user 333 → data.flags 64，content 含「無權限」
test('名單內的人下指令時先回 type 5', ...)     // type 2，data.name 'tw' → json.type 5，ctx.waitUntil 有被呼叫
```

- [ ] **Step 3：跑測試，確認會失敗**

Run: `npm test`
Expected：FAIL（模組不存在）

- [ ] **Step 4：實作 `src/auth.js`、`src/discord.js`、`src/index.js`**

`index.js` 的流程：不是 POST 就回 405 → 讀 header 的 `X-Signature-Ed25519` 和 `X-Signature-Timestamp`，然後 `await verifyKey(body, sig, ts, env.DISCORD_PUBLIC_KEY)`，失敗回 401 → type 1 回 PONG → type 2 先檢查允許名單 → 指令不在 `handlers` 裡就回 ephemeral「未知指令」→ 否則 `ctx.waitUntil(run())` 並回 `deferred()`。

`run()` 用 try/catch 包住 handler：
- handler 回傳 `{embeds}` → `editOriginal(結果)`（公開顯示）
- handler 回傳 `{error: string}`，或丟出例外 → `sendEphemeralFollowup(env, interaction, 訊息)`

**為什麼錯誤要另外送：** 延遲回應是不是只有自己看得到，是在回 type 5 的時候就決定了，之後 PATCH 才加 `flags:64` 不會生效。所以 `discord.js` 要另外匯出 `sendEphemeralFollowup(env, interaction, content)`：先 POST `/webhooks/{app}/{token}` 送一則 `flags:64` 的後續訊息，再 DELETE `@original`，把公開的「思考中…」刪掉。

這個任務 `handlers` 先留空物件 `{}`，測試用的 `tw` 處理函式用注入的方式提供：`index.js` 匯出 `createWorker(handlers)`，預設匯出 `createWorker(realHandlers)`。

- [ ] **Step 5：跑測試，確認通過**

Run: `npm test`
Expected：PASS（7 個測試）

- [ ] **Step 6：Commit**

```bash
git add -A && git commit -m "feat: worker 骨架、簽章驗證、允許名單"
```

---

### Task 2：交易時段判斷與 embed 格式

**Files:**
- Create: `src/markethours.js`, `src/format.js`
- Test: `test/markethours.test.js`, `test/format.test.js`

**Interfaces:**
- Produces:
  - `isTwMarketOpen(now: Date) -> boolean`、`isUsMarketOpen(now: Date) -> boolean`：用 `Intl.DateTimeFormat` 搭配 `timeZone` 算出當地的星期和時分
  - `quoteEmbed(q: Quote, now: Date) -> object`：title `${q.name} (${q.symbol})`；description 第一行是 `**${價格}**  ${▲|▼|—} ${漲跌} (${漲跌幅}%)`；fields 有「成交量」（`market==='tw'` 時加單位「張」，`null` 就不顯示）；footer 是「盤中」或「已收盤」，`noTrade` 時改成「尚無成交，顯示昨收」；color 照 Global Constraints 的顏色
  - `listEmbed(title: string, quotes: Quote[], now: Date) -> object`：每檔一行 `名稱 代號  價格  ▲/▼ 漲跌幅%`，放在 description；color 灰色
  - `formatNumber(n: number) -> string`：小數兩位、千分位

- [ ] **Step 1：寫失敗的測試**

```js
test('台北時間週三 10:00 是開盤', () => expect(isTwMarketOpen(new Date('2026-11-18T02:00:00Z'))).toBe(true));
test('台北時間週三 13:31 是收盤', () => expect(isTwMarketOpen(new Date('2026-11-18T05:31:00Z'))).toBe(false));
test('台北時間週六是收盤', () => expect(isTwMarketOpen(new Date('2026-11-21T02:00:00Z'))).toBe(false));
test('紐約時間 10:00（冬令時間）是開盤', () => expect(isUsMarketOpen(new Date('2026-11-18T15:00:00Z'))).toBe(true));
test('紐約時間 09:29 是收盤', () => expect(isUsMarketOpen(new Date('2026-11-18T14:29:00Z'))).toBe(false));

const up = {symbol:'2330', name:'台積電', price:1050, change:15, changePercent:1.45, volume:23456, time:null, noTrade:false, market:'tw'};
test('上漲時是紅色、▲', () => { const e = quoteEmbed(up, OPEN); expect(e.color).toBe(0xE53935); expect(e.description).toContain('▲'); });
test('下跌時是綠色、▼', ...)    // change -5 → 0x43A047、'▼'
test('台股成交量單位是張', ...) // fields 裡有 '23,456 張'
test('收盤時 footer 顯示已收盤', ...)
test('noTrade 時 footer 顯示尚無成交', ...)
```

- [ ] **Step 2：跑測試，確認會失敗**　Run: `npm test` → FAIL
- [ ] **Step 3：實作兩個檔案**
- [ ] **Step 4：跑測試，確認通過**　Run: `npm test` → PASS
- [ ] **Step 5：Commit**　`git commit -am "feat: 交易時段判斷與報價卡片"`（新檔案要先 `git add`）

---

### Task 3：證交所即時報價

**Files:**
- Create: `src/data/twse.js`
- Test: `test/twse.test.js`

**Interfaces:**
- Produces: `fetchTwQuotes(items: Array<{code: string, market: 'tse'|'otc'}>) -> Promise<Quote[]>`
  - 請求：`https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${items.map(i=>`${i.market}_${i.code}.tw`).join('|')}&json=1&delay=0`，逾時 5 秒（`AbortSignal.timeout(5000)`）
  - 解析 `msgArray` 的每一筆：`c` 是代號、`n` 是名稱、`z` 是成交價、`y` 是昨收、`v` 是累積成交量（張）、`tlong` 是毫秒時間戳
  - `z` 是 `"-"` 或空字串時：`price = y`、`change = 0`、`noTrade = true`
  - `change = price - y`；`changePercent = change / y * 100`，四捨五入到小數兩位
  - 指數（`t00`、`o00`）的 `volume` 設成 `null`
  - HTTP 不是 200，或 `msgArray` 不是陣列 → throw `Error('TWSE_UNAVAILABLE')`
  - 回傳順序要跟 `items` 一致；MIS 沒回傳的代號就略過

- [ ] **Step 1：寫失敗的測試**（用 `mockFetch` 回假的 MIS JSON）

```js
test('解析一般報價', ...)       // z '1050.00', y '1035.00' → price 1050, change 15, changePercent 1.45, noTrade false
test('沒有成交價時改用昨收', ...) // z '-' → price 1035, change 0, noTrade true
test('多檔查詢照原本的順序回傳', ...)
test('指數的成交量是 null', ...)
test('HTTP 500 時丟出 TWSE_UNAVAILABLE', ...)
test('msgArray 缺少時丟出 TWSE_UNAVAILABLE', ...)
test('查不到的代號會被略過', ...) // 查兩檔，只回一檔 → 長度 1
```

- [ ] **Step 2：跑測試，確認會失敗** → FAIL
- [ ] **Step 3：實作**
- [ ] **Step 4：跑測試，確認通過** → PASS
- [ ] **Step 5：Commit** `feat: 證交所即時報價`

---

### Task 4：台股名稱清單與代號解析

**Files:**
- Create: `src/data/stocklist.js`
- Test: `test/stocklist.test.js`

**Interfaces:**
- Consumes：KV binding `env.STOCK_KV`
- Produces:
  - `getStockList(env, now: Date) -> Promise<Array<{code, name, market: 'tse'|'otc'}>>`：先讀 KV 的 `stocklist`（JSON 格式 `{updatedAt: number, items: [...]}`）。超過 24 小時，或 KV 裡沒有，就重新抓以下兩個來源：
    - 上市：`https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL`（欄位 `Code`、`Name`）→ `market:'tse'`
    - 上櫃：`https://www.tpex.org.tw/openapi/v1/tpex_mainboard_quotes`（欄位 `SecuritiesCompanyCode`、`CompanyName`）→ `market:'otc'`

    抓完寫回 KV。重新抓失敗時，如果 KV 有舊資料就沿用；完全沒有資料就 throw `Error('STOCKLIST_UNAVAILABLE')`
  - `resolveTwSymbol(query: string, list) -> {match: {code,name,market}} | {candidates: Array<{code,name}>} | {notFound: true}`
    1. 先去掉前後空白；代號完全符合（不分大小寫）→ match
    2. 名稱完全符合 → match
    3. 名稱包含 query：只有一筆 → match；兩筆以上 → candidates（最多 5 筆，名稱短的排前面）
    4. 都沒有 → notFound

- [ ] **Step 1：寫失敗的測試**

```js
const list = [{code:'2330',name:'台積電',market:'tse'},{code:'2303',name:'聯電',market:'tse'},{code:'6488',name:'環球晶',market:'otc'},{code:'00878',name:'國泰永續高股息',market:'tse'},{code:'00919',name:'群益台灣精選高息',market:'tse'}];
test('用代號找到', () => expect(resolveTwSymbol('2330', list).match.code).toBe('2330'));
test('用名稱找到', () => expect(resolveTwSymbol('環球晶', list).match.market).toBe('otc'));
test('部分名稱只對到一檔時直接回傳', () => expect(resolveTwSymbol('台積', list).match.code).toBe('2330'));
test('部分名稱對到多檔時回傳候選', () => expect(resolveTwSymbol('高', list).candidates).toHaveLength(2));
test('找不到', () => expect(resolveTwSymbol('9999', list).notFound).toBe(true));
test('KV 資料還新時不重新抓', ...)        // fetch 沒被呼叫
test('KV 資料過期時重新抓並寫回', ...)     // 合併上市和上櫃，KV put 有被呼叫
test('重新抓失敗時沿用舊資料', ...)
test('沒有任何資料時丟出 STOCKLIST_UNAVAILABLE', ...)
```

- [ ] **Step 2：跑測試，確認會失敗** → FAIL
- [ ] **Step 3：實作**
- [ ] **Step 4：跑測試，確認通過** → PASS
- [ ] **Step 5：Commit** `feat: 台股名稱清單與代號解析`

---

### Task 5：Finnhub 美股報價

**Files:**
- Create: `src/data/finnhub.js`
- Test: `test/finnhub.test.js`

**Interfaces:**
- Produces: `fetchUsQuote(symbol: string, apiKey: string) -> Promise<Quote|null>`
  - 先把 symbol 轉成大寫
  - 請求：`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(SYMBOL)}&token=${apiKey}`，逾時 5 秒
  - 回傳欄位：`c` 現價、`d` 漲跌、`dp` 漲跌幅、`pc` 昨收、`t` 秒級時間戳 → 對應到 `Quote`，`name = symbol`、`volume = null`、`market = 'us'`
  - `c === 0` 而且 `pc === 0` → 回傳 `null`（查不到）
  - HTTP 429 → throw `Error('FINNHUB_RATE_LIMIT')`；其他非 200 → throw `Error('FINNHUB_UNAVAILABLE')`

- [ ] **Step 1：寫失敗的測試**

```js
test('解析報價，代號轉成大寫', ...)      // 'aapl' → 請求網址含 AAPL，price === c
test('查不到時回傳 null', ...)           // {c:0,d:null,dp:null,pc:0}
test('429 時丟出 FINNHUB_RATE_LIMIT', ...)
test('500 時丟出 FINNHUB_UNAVAILABLE', ...)
```

- [ ] **Step 2–4：先失敗、再實作、再通過**
- [ ] **Step 5：Commit** `feat: Finnhub 美股報價`

---

### Task 6：`/tw`、`/us`、`/market` 指令

**Files:**
- Create: `src/commands/tw.js`, `src/commands/us.js`, `src/commands/market.js`, `src/commands/definitions.js`
- Modify: `src/index.js`（把這三個指令加進真正的 `handlers`）
- Test: `test/commands.test.js`

**Interfaces:**
- Consumes: `fetchTwQuotes`、`getStockList`、`resolveTwSymbol`、`fetchUsQuote`、`quoteEmbed`、`listEmbed`
- Produces:
  - 每個 handler 的簽名都是 `(interaction, env, now = new Date()) -> Promise<{embeds} | {error: string}>`
  - 從 `interaction.data.options` 取值的方式：`getOption(interaction, name) -> string|undefined`，放在 `src/discord.js`，用 `find(o => o.name === name)?.value` 取得（subcommand 時改從 `options[0].options` 找）
  - `definitions.js` 匯出 `COMMANDS` 陣列（給 Task 8 的註冊腳本用）：
    - `tw`：「查台股即時報價」，必填 string 參數 `symbol`：「股票代號或名稱，例如 2330 或 台積電」
    - `us`：「查美股即時報價」，必填 string 參數 `symbol`：「股票代號，例如 AAPL」
    - `market`：「大盤總覽（台股指數＋美股 ETF）」，沒有參數
    - `watch`（Task 7 用）：subcommand `add`（`symbol` 必填）、`remove`（`symbol` 必填）、`list`

各指令行為：
- `/tw`：resolve 的結果 → `notFound` 回 `{error: '找不到「X」'}`；`candidates` 回 `{error: '找到多檔，請用代號查：\n2330 台積電\n...'}`；`match` → 呼叫 `fetchTwQuotes`，回傳陣列是空的就當成找不到，否則回 `{embeds:[quoteEmbed]}`
- `/us`：結果是 `null` → `{error: '找不到「X」'}`
- `/market`：同時抓 `fetchTwQuotes([{code:'t00',market:'tse'},{code:'o00',market:'otc'}])` 和三檔 ETF（`Promise.allSettled`），組成一張 `listEmbed('大盤總覽', ...)`；失敗的那一部分在 description 最後加一行「台股資料暫時無法取得」或「美股資料暫時無法取得」；兩邊都失敗 → `{error}`
- 錯誤代碼對應的訊息（放在 `index.js` 的 `run()` 的 catch 裡）：`TWSE_UNAVAILABLE` →「證交所資料暫時無法取得」、`FINNHUB_RATE_LIMIT` →「美股查詢太頻繁，請一分鐘後再試」、其他 →「查詢失敗，請稍後再試」

- [ ] **Step 1：寫失敗的測試**（把 data 模組用 `vi.mock` 換掉）

```js
test('/tw 2330 回傳一張 embed', ...)
test('/tw 找不到時回傳 error', ...)
test('/tw 多檔候選時 error 列出代號', ...)
test('/us aapl 回傳一張 embed', ...)
test('/us 找不到時回傳 error', ...)
test('/market 兩邊都成功時列出 5 行', ...)
test('/market 台股失敗時仍顯示美股，並加註台股無法取得', ...)
test('run() 遇到 TWSE_UNAVAILABLE 時送出只有自己看得到的對應訊息', ...) // 在 index.test.js：sendEphemeralFollowup 被呼叫，content 含「證交所」
```

- [ ] **Step 2–4：先失敗、再實作、再通過**
- [ ] **Step 5：Commit** `feat: /tw /us /market 指令`

---

### Task 7：`/watch` 自選股

**Files:**
- Create: `src/watchlist.js`, `src/commands/watch.js`
- Modify: `src/index.js`（加入 `watch`）
- Test: `test/watchlist.test.js`, `test/watch.test.js`

**Interfaces:**
- Produces:
  - KV key：`watch:${userId}`，值是 JSON 陣列 `Array<{market:'tw'|'us', code: string, twMarket?: 'tse'|'otc', name?: string}>`
  - `getWatchlist(env, userId) -> Promise<Item[]>`
  - `addToWatchlist(env, userId, item) -> Promise<'added'|'duplicate'|'full'>`：上限 20，`market` 和 `code` 都一樣就算重複
  - `removeFromWatchlist(env, userId, {market, code}) -> Promise<'removed'|'missing'>`
  - `classifySymbol(input: string) -> 'tw'|'us'`：開頭是數字，或包含中日韓文字（`/\p{Script=Han}/u`）→ `'tw'`；其他 → `'us'`
- 指令行為：
  - `add`：先分類；tw 就跑 `resolveTwSymbol`（`notFound` 或 `candidates` 的處理方式同 `/tw`）；us 就先 `fetchUsQuote` 確認代號存在。成功 → `{embeds:[{description:'已加入 台積電 (2330)'}]}`；`duplicate` →「已經在自選股裡了」；`full` →「自選股最多 20 檔」
  - `remove`：us 代號轉大寫、tw 先 resolve 找出 code；`missing` →「自選股裡沒有 X」
  - `list`：清單是空的 → `{embeds:[{description:'自選股是空的，用 /watch add 加入'}]}`；否則台股一次用 `fetchTwQuotes` 查完，美股每檔各呼叫一次 `fetchUsQuote`（`Promise.allSettled`，失敗的那檔顯示「—」），組成 `listEmbed('我的自選股', ...)`
  - add、remove 的成功訊息都公開顯示

- [ ] **Step 1：寫失敗的測試**

```js
test('classifySymbol', () => { expect(classifySymbol('2330')).toBe('tw'); expect(classifySymbol('台積電')).toBe('tw'); expect(classifySymbol('00878')).toBe('tw'); expect(classifySymbol('aapl')).toBe('us'); });
test('加入後讀得到', ...)
test('重複加入時回 duplicate', ...)
test('第 21 檔回 full', ...)      // 先放 20 筆
test('刪除不存在的回 missing', ...)
test('不同使用者的清單互不影響', ...)
test('/watch list 清單空的時候提示用法', ...)
test('/watch list 台股和美股混在一起，台股只查一次', ...) // fetchTwQuotes 被呼叫 1 次
test('/watch list 某檔美股失敗時那一行顯示 —，其他照常', ...)
```

- [ ] **Step 2–4：先失敗、再實作、再通過**
- [ ] **Step 5：Commit** `feat: /watch 自選股`

---

### Task 8：部署、註冊指令、加入朋友的伺服器（部分需要你操作）

**Files:**
- Create: `scripts/register.js`, `README.md`
- Modify: `wrangler.toml`（填入 KV id）

**Interfaces:**
- Consumes: `COMMANDS`（Task 6）
- `scripts/register.js`：PUT `https://discord.com/api/v10/applications/${DISCORD_APPLICATION_ID}/guilds/${DISCORD_GUILD_ID}/commands`，header 帶 `Authorization: Bot ${DISCORD_BOT_TOKEN}`，body 是 `COMMANDS`。成功時印出已註冊的指令名稱；失敗時印出狀態碼和內容，並以 exit code 1 結束。用伺服器指令（guild commands）是因為會立刻生效，全域指令可能要等一小時。

- [ ] **Step 1：建立 KV**

Run: `npx wrangler kv namespace create STOCK_KV`
Expected：輸出一個 `id`，把它填進 `wrangler.toml`

- [ ] **Step 2（你）：到 Discord 開發者入口複製這些值**
  - General Information → `APPLICATION ID`、`PUBLIC KEY`
  - Bot → Reset Token → 複製 token（只會顯示一次）
  - 在 Discord 開啟開發者模式（設定 → 進階 → 開發者模式），然後：在朋友的伺服器名稱上按右鍵 → 複製伺服器 ID；在你和每個朋友的頭像上按右鍵 → 複製使用者 ID
  - 把以上的值和 Finnhub 金鑰填進 `.dev.vars`（照 `.dev.vars.example` 的格式）

- [ ] **Step 3：設定 secret 並部署**

Run（每個值都會提示你貼上）：`npx wrangler secret put DISCORD_PUBLIC_KEY`、`DISCORD_APPLICATION_ID`、`FINNHUB_API_KEY`、`ALLOWED_USER_IDS`，然後 `npm run deploy`
Expected：輸出 `https://stock-bot.<子網域>.workers.dev`

- [ ] **Step 4（你）：設定互動網址**

到 General Information → Interactions Endpoint URL，貼上 Step 3 的網址，按儲存。
Expected：儲存成功。Discord 會先送一個 PING 驗證網址，Task 1 已經處理好了。如果失敗，通常是 `DISCORD_PUBLIC_KEY` 貼錯。

- [ ] **Step 5：註冊指令**

Run: `npm run register`
Expected：印出 `tw, us, market, watch`

- [ ] **Step 6（你）：設成非公開，並加進朋友的伺服器**
  - Installation → Install Link 選 None → Bot → 關掉 Public Bot
  - Installation → Guild Install 的 scopes 只勾 `applications.commands`
  - 把這個網址傳給有「管理伺服器」權限的朋友，請他點開授權：`https://discord.com/oauth2/authorize?client_id=<APPLICATION_ID>&scope=applications.commands&integration_type=0`

  **注意：** 關掉 Public Bot 後，只有你自己能用這個授權網址。如果朋友才是伺服器管理員，有兩種做法：一、請朋友暫時把你設成有「管理伺服器」權限，由你來授權；二、先保持 Public Bot 開著，授權完再關掉。允許名單一直都在，所以第二種做法也不會讓外人能用。

- [ ] **Step 7：實際測試（Review Focus 的檢查表）**

在伺服器裡依序試：`/tw 2330`、`/tw 台積`、`/tw 高`、`/tw 9999`、`/us aapl`、`/us ZZZZ`、`/market`、`/watch add 2330`、`/watch add 2330`（重複）、`/watch add AAPL`、`/watch list`、`/watch remove 9999`。再請一個不在名單裡的朋友試 `/tw 2330`。
Expected：每一個都照 Review Focus 和 Task 6、7 寫的方式回應；名單外的人只會看到自己才看得到的「無權限」。

- [ ] **Step 8：寫 `README.md` 並 commit**

README 內容：怎麼增減允許名單（`npx wrangler secret put ALLOWED_USER_IDS` 後不用重新部署）、怎麼重新部署、怎麼重新註冊指令。

```bash
git add -A && git commit -m "chore: 部署、註冊指令腳本與說明文件"
```
