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
