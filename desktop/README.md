# 桌機模型設定

右鍵「查證」和 `/ask` 會優先把工作交給這台桌機上的 Qwen 模型；設定 SearXNG 後（第 5 節後面的「網路搜尋」），模型還可以上網搜尋。桌機沒開時，機器人會自動改用 Cloudflare 的線上模型，所以這份設定不做也能用，只是都會走線上模型（有每日額度限制）。

運作方式：

```
Discord 機器人（Cloudflare）──▶ Tailscale Funnel 網址 ──▶ 這台桌機的 desktop/server.js ──▶ Ollama 或 LM Studio
                                                                  │
                                                                  └──▶ 想完後直接更新 Discord 上的「思考中…」
```

`desktop/server.js` 只接受帶著正確密碼的請求，Ollama／LM Studio 本身不會對外公開。

## 1. 安裝 Node.js

到 https://nodejs.org 下載 LTS 版（20 以上），安裝完打開終端機確認：

```bash
node --version
```

## 2. 下載程式

```bash
git clone <你的私人 repo 網址>
cd <repo 資料夾>
```

這個程式不需要 `npm install`。

## 3. 確認模型

**Ollama**：確認 Ollama 有在執行，然後查模型名稱：

```bash
ollama list
```

記下 Qwen 那一行的 NAME，例如 `qwen3:30b`。

**LM Studio**：到 Developer（開發者）分頁，按 Start Server 啟動本機伺服器（預設 port 1234），模型名稱就是載入的模型 ID。

**Basalt／Basalt-Ada**：用 `bin/basalt serve --config basalt_config.json` 啟動（或開著它的網頁介面），伺服器的 port 看 `basalt_config.json` 裡的 `server.port`（範例是 8080）。在 PowerShell 查模型名稱：

```powershell
(Invoke-RestMethod http://127.0.0.1:8080/v1/models).data | Select-Object id
```

列出來的 `id` 就是模型名稱（設定檔裡有 `alias` 時就是 alias）。

其他支援 OpenAI 格式（`/v1/chat/completions`）的本機伺服器也可以用，方法一樣：把 `UPSTREAM_URL` 設成它的網址，`LOCAL_AI_MODEL` 設成 `/v1/models` 列出的名稱。

## 4. 產生密碼

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

把印出來的那串記下來，等一下桌機和 Cloudflare 都要用同一組。不要貼到聊天室或 GitHub。

## 5. 啟動桌機程式

在 repo 資料夾裡執行（把 `<密碼>`、`<模型名稱>` 換掉）。

**Windows（PowerShell）**

```powershell
$env:PROXY_TOKEN="<密碼>"
$env:LOCAL_AI_MODEL="<模型名稱>"
node desktop/server.js
```

**macOS／Linux**

```bash
PROXY_TOKEN="<密碼>" LOCAL_AI_MODEL="<模型名稱>" node desktop/server.js
```

預設連到 Ollama（`http://127.0.0.1:11434`）。用其他程式時多加一個 `UPSTREAM_URL` 設定：

- LM Studio：`http://127.0.0.1:1234`
- Basalt：`http://127.0.0.1:8080`（或你設定的 port）

PowerShell 寫成 `$env:UPSTREAM_URL="http://127.0.0.1:8080"`，macOS／Linux 加在指令前面：`UPSTREAM_URL=http://127.0.0.1:8080`。

看到「查證桌機程式已啟動」就成功了。之後每次工作會印一行結果，例如 `ask ok 23.4s 搜尋:ok`；不會印出訊息內容。

### 網路搜尋（SearXNG，選用）

設定後，查證和 `/ask` 時模型可以自己決定要不要上網搜尋，卡片會附上參考來源。沒設定也能用，只是不會搜尋。

1. **找到 SearXNG 的網址**：如果模型是透過 MCP 接 SearXNG，打開那個 MCP 的設定檔，找 `SEARXNG_URL`、`--url` 或類似的設定，例如 `http://127.0.0.1:8888`。
2. **開啟 JSON 格式**：打開 SearXNG 的 `settings.yml`，在 `search:` 底下的 `formats:` 加上 `json`，然後重開 SearXNG：

   ```yaml
   search:
     formats:
       - html
       - json
   ```

3. **確認可以用**（網址換成你的）：

   ```powershell
   Invoke-RestMethod "http://127.0.0.1:8888/search?q=test&format=json" | Select-Object -ExpandProperty results | Select-Object -First 3 title, url
   ```

   有列出結果就對了；出現 403 代表 JSON 格式還沒開。
4. **啟動時多加一個設定**：PowerShell 寫成 `$env:SEARXNG_URL="http://127.0.0.1:8888"`，macOS／Linux 加在指令前面：`SEARXNG_URL=http://127.0.0.1:8888`。

啟動時會試搜一次，印出「SearXNG 試搜成功」或失敗的原因。搜尋服務中途掛掉也不會讓查證失敗，模型會在沒有搜尋的情況下回答，卡片註明「搜尋服務沒有回應」。

## 6. 用 Tailscale 開放給機器人

1. 到 https://tailscale.com 註冊免費帳號，下載安裝 Tailscale 並登入。
2. 開另一個終端機執行：

   ```bash
   tailscale funnel --bg 11500
   ```

   第一次執行時，它可能會給你一個網址，要你在 Tailscale 網站上啟用 Funnel；照著做完再執行一次。
3. 畫面會顯示一個網址，像 `https://<電腦名稱>.<一串字>.ts.net`，把它記下來。

把網址和密碼交給 Cloudflare（在開發用的電腦上，repo 資料夾裡執行）：

```bash
npx wrangler secret put LOCAL_AI_URL
npx wrangler secret put LOCAL_AI_TOKEN
```

## 7. 開機自動啟動（選用）

**Windows：工作排程器**

1. 在 repo 資料夾建立 `start-desktop.cmd`，內容：

   ```
   set PROXY_TOKEN=<密碼>
   set LOCAL_AI_MODEL=<模型名稱>
   set UPSTREAM_URL=http://127.0.0.1:8080
   set SEARXNG_URL=http://127.0.0.1:8888
   node desktop\server.js
   ```

   這個檔案有密碼，repo 的 `.gitignore` 已經排除它，不會被 commit。
2. 開啟「工作排程器」→「建立基本工作」→ 觸發程序選「當我登入時」→ 動作選「啟動程式」，程式選剛剛的 `start-desktop.cmd`，「開始位置」填 repo 資料夾的路徑。

Tailscale 安裝後預設會開機自動執行，`--bg` 開的 Funnel 也會保留。

**macOS：launchd**

1. 建立 `~/Library/LaunchAgents/com.stockbot.desktop.plist`：

   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0">
   <dict>
     <key>Label</key><string>com.stockbot.desktop</string>
     <key>ProgramArguments</key>
     <array>
       <string>/usr/local/bin/node</string>
       <string>/完整路徑/repo/desktop/server.js</string>
     </array>
     <key>EnvironmentVariables</key>
     <dict>
       <key>PROXY_TOKEN</key><string>&lt;密碼&gt;</string>
       <key>LOCAL_AI_MODEL</key><string>&lt;模型名稱&gt;</string>
     </dict>
     <key>RunAtLoad</key><true/>
     <key>KeepAlive</key><true/>
   </dict>
   </plist>
   ```

   node 的路徑用 `which node` 查。
2. 載入：

   ```bash
   launchctl load ~/Library/LaunchAgents/com.stockbot.desktop.plist
   ```

## 8. 更新程式

```bash
git pull
```

然後重新啟動桌機程式（關掉終端機再執行一次，或重新登入讓自動啟動接手）。

## 常見問題

- **查證結果寫「目前使用線上模型」**：機器人連不到桌機。確認桌機程式和 Tailscale 都開著，並用 `tailscale funnel status` 確認 Funnel 有在跑。
- **出現「桌機模型判斷失敗，請再試一次」**：桌機程式有收到工作，但模型出錯或超過 5 分鐘。看桌機程式印出的那一行，括號裡會寫原因；常見的是 Ollama 沒開或模型名稱打錯。
- **同時有很多人查證**：桌機一次最多處理 2 個，其他的會自動改用線上模型。
