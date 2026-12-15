## 頁尾版權聲明（2026-12-15）
- `Footer.tsx` 新增版權聲明（年份自動取當年），並連到 /policies。完整的「網站內容著作權與使用說明」請在後台「政策與條款管理」新增一則。

## 資安與備份更新（2026-12-14）
- 後台登入：程式碼裡不再有任何寫死的通行證或密碼。登入成功後發放有簽章、12 小時到期的通行證；簽章金鑰是 Cloudflare 環境變數 `ADMIN_TOKEN`（沒設就用 `ADMIN_PASSWORD`）。把 `ADMIN_TOKEN` 換成新字串，所有已登入的通行證立刻失效。
- 登入防暴力破解：同一個 IP 連續輸錯 5 次，鎖定 15 分鐘；密碼比對改為固定時間比對。
- 自動備份：每次儲存資料前，先把改動前的版本存進 KV（`backup_d_*` 每天一份保留 90 天、`backup_h_*` 每小時一份保留 7 天）；刪除、批次刪除、重設、批次匯入、還原之前另存 `backup_m_*` 快照（保留 90 天）。
- 後台新增「備份與還原」面板：下載完整備份 JSON、從清單還原（還原前會先備份目前資料）。對應 API：`GET /api/admin/export`、`GET /api/admin/backups`、`POST /api/admin/restore-backup`。
- 備份只含網站資料庫 JSON，**不含**上傳的圖片（KV `img_*`）與 GPX 檔，請自行保留原始檔。
- 安全標頭新增 `X-Frame-Options: SAMEORIGIN` 與 `Permissions-Policy`。
- 部署前必做：在 Cloudflare 設定 `ADMIN_PASSWORD`（新的長密碼）與 `ADMIN_TOKEN`（32 字元以上的隨機字串），兩者都用 Secret 類型。
- 測試：`test-worker.ts` 新增 13 項（舊通行證／偽造／過期被拒、登入鎖定、自動備份、還原、匯出需登入），原有測試不受影響；測試檔內不再放任何看起來像真實密碼的字串。

## 首頁圖片與花絮更新（2026-12-14）
- 行事曆活動（CalendarActivity）新增三個選填欄位：`image`（活動照片）、`imageAlt`（照片說明）、`location`（活動地點／登山口）。後台「活動行事曆管理」可填，照片可直接上傳（自動縮成 WebP）。
- Event 結構化資料的 `image`：行事曆填的照片 → 對應行程頁的 ogImage／封面圖 → 全站預設圖。`location`：行事曆填的地點 → 對應行程頁的所屬國家公園 → 「台灣山區」。行程頁自動同步行事曆時，會保留後台手動填的照片與地點。
- 首頁新增「最新活動花絮」區塊：取最近 3 支已啟用、有標題、可解析 YouTube ID 的影片（有日期的新到舊在前），只顯示縮圖，連到 /highlights。前台元件 `HomeHighlightsSection` 與 Worker 初始 HTML `buildHomeHighlightsHtml` 共用 `src/utils/homeHighlights.ts`。
- 注意：首頁區塊的內容順序為 行事曆 → 最新活動花絮 → 首頁內容區塊。

## GEO 更新（2026-12-14，第二版）
- 首頁 WebPage 補 name（用頁面上看得到的 H1 文字）、description、author，並輸出作者 Person 節點。Service 節點已從首頁移除（名稱在頁面上看不到，會被「結構化資料名稱需與可見內容一致」的檢查扣分）；服務說明仍在 /ai/service.json。
- 首頁（靜態 HTML 與前端）新增可見的作者署名行：「林裕彥（亞馬遜國家山岳協會領隊）整理｜更新日期｜關於協會與作者資歷」，與 /intro 相同格式。
- 首頁 FAQPage 現在會讀兩個來源：(1) 前台按鈕首頁「下文」的「常見問題」；(2) 標題含「常見問題」的「首頁區塊」，每題一段，格式「Q：問題？／A：答案」。目前線上的「登山活動常見問題」屬於第二種，之前讀不到。/ai/faq.json 同步使用同一份資料。
- 新增 /.well-known/ai.txt、/ai/summary.json、/ai/faq.json、/ai/service.json，路徑已加入 wrangler.jsonc 的 run_worker_first。
- 所有回應加 X-Content-Type-Options、Referrer-Policy、Strict-Transport-Security（不含 includeSubDomains）。

# 亞馬遜國家山岳協會 (Amazon Alpine Association)

## 專案簡介
亞馬遜國家山岳協會官方網站前台與後台管理系統。

## 前台顯示規範

**規範核心**：前台（非後台）任何頁面，都不得把「內部路徑、內部 ID、slug」當作可見文字顯示給訪客。

- **禁止顯示範例**：`/nav/btn_xxxx`、`/chapter01`、`/{categorySlug}/{activitySlug}`、按鈕 id、活動 id、slug 等。
- **涵蓋範圍**：適用於以後新增或維護的任何頁面、元件、卡片、標籤、麵包屑、頁尾或除錯資訊。
- **正常連結不受限**：正常的 `href`、`onClick`、`pushState` 等導覽行為不受限制，但不要把路徑字串直接印在畫面（JSX 文字節點）上。
- **後台不受限**：後台（`AdminPage.tsx`）可以顯示這些系統識別與路徑資料，以利管理者檢視與複製，不受此規範限制。
- **允許之內容資料**：內容資料不算內部路徑，可正常顯示：
  - 影片網址（如活動或花絮宣傳之 YouTube 連結）
  - 問卷編號（如 `#1`, `#2` 排序編號）
  - 更新日期（如專文更新日期）
  - 活動標題、描述、行程規劃及使用者在後台填寫之文字內容

### 實作檢查清單
之後每次新增或修改前台元件時，請主動搜尋確認是否含有把以下欄位直接渲染成可見文字的情況：
- `button.id`
- `activity.id`
- `activity.slug`
- `chapter.slug`
- `currentPath`
- `window.location.pathname`

若有，必須移除可見文字節點；這些欄位僅允許放進 `href`、`key`、DOM `id` 屬性、`onClick` 參數或 SEO meta 標籤中。
