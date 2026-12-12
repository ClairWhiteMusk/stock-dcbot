# 股市查詢 Discord 機器人

在朋友的 Discord 伺服器用 `/` 指令查台股、美股即時行情。跑在 Cloudflare Workers 免費方案上，不需要自己的電腦開著。

## 指令

| 指令 | 說明 |
|---|---|
| `/tw 2330`、`/tw 台積電` | 台股即時報價（上市、上櫃都可以） |
| `/us AAPL` | 美股即時報價 |
| `/market` | 加權指數、櫃買指數，以及 DIA／QQQ／SPY（代表道瓊、那斯達克、S&P 500） |
| `/watch add <代號>`、`/watch remove <代號>`、`/watch list` | 個人自選股，每人最多 20 檔 |
| `/ask <問題>` | 問 AI 問題（最多 300 字）。會先查問題裡提到的股票報價；桌機模型有設定 SearXNG 時還會上網搜尋，卡片附上參考來源 |
| 對訊息按右鍵 →「應用程式」→「查證」 | AI 分開判斷這段話的事實和推論對不對 |

`/ask` 和「查證」優先交給桌機模型（見 [desktop/README.md](desktop/README.md)）。桌機沒開時改用 Cloudflare 的線上模型：不能搜尋網路，而且有每日額度（約 35 次，兩者共用）；其中 `/ask` 每天最多用 20 次，剩下留給查證。

只有在 `DISCORD_GUILD_ID` 指定的伺服器裡才能用（可以填多個，用逗號隔開，例如 `111,222`；改了之後要重新 `npm run register`），伺服器裡的每個人都可以用；其他伺服器和私訊只會看到「無權限」。

## 常用操作

更換使用的伺服器（存檔後立即生效，不用重新部署；記得也要重新註冊指令）：

```bash
npx wrangler secret put DISCORD_GUILD_ID
```

修改程式後 push 到 `main`，GitHub Actions 會自動跑測試、部署到 Cloudflare（[.github/workflows/deploy.yml](.github/workflows/deploy.yml)）。改到指令定義（`src/commands/definitions.js`）時也會自動重新註冊指令。測試沒過就不會部署，結果在 GitHub 的 Actions 頁面看。

GitHub Actions 需要在 repo 的 Settings → Secrets and variables → Actions 設定這些 secret：`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`、`DISCORD_APPLICATION_ID`、`DISCORD_GUILD_ID`、`DISCORD_BOT_TOKEN`。改了伺服器清單時，GitHub 上的 `DISCORD_GUILD_ID` 也要一起改。

桌機程式（`desktop/`）不會自動更新：push 之後要在桌機上 `git pull`，再重開程式。

手動部署（不經過 GitHub）：

```bash
npm run deploy
```

手動重新註冊指令：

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
