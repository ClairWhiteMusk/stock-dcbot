# 股市查詢 Discord 機器人

在朋友的 Discord 伺服器用 `/` 指令查台股、美股即時行情。跑在 Cloudflare Workers 免費方案上，不需要自己的電腦開著。

## 指令

| 指令 | 說明 |
|---|---|
| `/tw 2330`、`/tw 台積電` | 台股即時報價（上市、上櫃都可以） |
| `/us AAPL` | 美股即時報價 |
| `/market` | 加權指數、櫃買指數，以及 DIA／QQQ／SPY（代表道瓊、那斯達克、S&P 500） |
| `/watch add <代號>`、`/watch remove <代號>`、`/watch list` | 個人自選股，每人最多 20 檔 |

只有在 `DISCORD_GUILD_ID` 指定的伺服器裡才能用（可以填多個，用逗號隔開，例如 `111,222`；改了之後要重新 `npm run register`），伺服器裡的每個人都可以用；其他伺服器和私訊只會看到「無權限」。

## 常用操作

更換使用的伺服器（存檔後立即生效，不用重新部署；記得也要重新註冊指令）：

```bash
npx wrangler secret put DISCORD_GUILD_ID
```

修改程式後重新部署：

```bash
npm run deploy
```

修改指令定義（`src/commands/definitions.js`）後重新註冊：

```bash
npm run register
```

更新台股清單（新股票上櫃後找不到時）：

```bash
npm run seed-stocklist
```

跑測試：

```bash
npm test
```

## 資料來源

- 台股：證交所 MIS 即時報價（非正式 API，約 5 秒延遲）
- 台股代號／名稱清單：證交所、櫃買中心 OpenAPI，每 24 小時更新一次，存在 KV
  - 櫃買中心常常不回應 Cloudflare 的連線，這時會沿用上次存的上櫃清單。有新股票上櫃、`/tw` 卻找不到時，在這台電腦執行一次 `npm run seed-stocklist`，它會從這裡下載完整清單再上傳
- 美股：Finnhub 免費版（每分鐘 60 次）
