import {
  loadDatabaseWorker,
  saveDatabaseWorker,
  formatPublicData,
  createBackupSnapshot,
  listBackups,
  restoreBackup,
  WorkerEnv
} from './db-kv.js';
import type {
  ChapterItem,
  IntroItem,
  ToolItem,
  HighlightItem,
  PolicyItem,
  HomeBlockItem,
  NavButtonBlock,
  SurveyItem,
  NavButtonItem,
  NavButtonEntry,
  NavButtonActivity,
  CalendarActivity
} from '../src/types.js';
import {
  RESERVED_SLUGS,
  getCategorySlug,
  isFormalChapterSlug,
  processBatchImportActivities,
} from '../src/utils/activitySeo.js';
import {
  cleanTripItinerary,
  buildCalendarActivityFromItinerary,
  syncCalendarActivityWithItinerary,
  removeCalendarActivityForActivity,
  removeCalendarActivitiesForNavButton,
} from '../src/utils/itineraryHelper.js';
import { normalizeToolUrl } from '../src/utils/url.js';

/** 活動照片網址：只接受 http(s) 或站內路徑，其餘一律當作沒填 */
function cleanCalendarImage(raw: unknown): string {
  const v = String(raw ?? '').trim();
  if (!v || v.length > 600) return '';
  return /^https?:\/\//i.test(v) || v.startsWith('/') ? v : '';
}

function jsonResponse(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    },
  });
}

/* ───────────────────────── 後台驗證 ─────────────────────────
 * 登入成功後發一個「有期限、有簽章」的通行證（12 小時）：
 *   格式  <到期時間秒>.<HMAC-SHA256 簽章>
 * 簽章金鑰來自 Cloudflare 環境變數 ADMIN_TOKEN（沒設就退回用 ADMIN_PASSWORD）。
 * 程式碼裡不再有任何寫死的通行證；把 ADMIN_TOKEN 換成新的字串，所有已登入的通行證立刻失效。
 */
const SESSION_TTL_SEC = 12 * 60 * 60;
const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_SEC = 15 * 60;
const textEncoder = new TextEncoder();
const loginFailMemory = new Map<string, { count: number; resetAt: number }>();

function getAuthSecret(env: WorkerEnv): string {
  return (env.ADMIN_TOKEN || env.ADMIN_PASSWORD || '').trim();
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** 比對兩段文字，不因為「前幾個字就不同」而提早結束，避免被用回應時間猜密碼 */
function timingSafeEqual(a: string, b: string): boolean {
  const ea = textEncoder.encode(a);
  const eb = textEncoder.encode(b);
  let diff = ea.length ^ eb.length;
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

async function issueSessionToken(env: WorkerEnv): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const sig = await hmacHex(getAuthSecret(env), `admin-session:${exp}`);
  return `${exp}.${sig}`;
}

async function verifyAdmin(request: Request, env: WorkerEnv): Promise<boolean> {
  const secret = getAuthSecret(env);
  if (!secret) return false;
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.substring(7).trim();
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const exp = Number(token.slice(0, dot));
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = await hmacHex(secret, `admin-session:${exp}`);
  return timingSafeEqual(token.slice(dot + 1), expected);
}

function clientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

async function getLoginFails(env: WorkerEnv, ip: string): Promise<number> {
  if (env.ASSOCIATION_DB) {
    try {
      const v = await env.ASSOCIATION_DB.get(`rl_login_${ip}`, 'text');
      return v ? parseInt(v, 10) || 0 : 0;
    } catch {
      // 讀不到就退回記憶體計數
    }
  }
  const m = loginFailMemory.get(ip);
  return m && m.resetAt > Date.now() ? m.count : 0;
}

async function addLoginFail(env: WorkerEnv, ip: string, current: number): Promise<void> {
  const next = current + 1;
  loginFailMemory.set(ip, { count: next, resetAt: Date.now() + LOGIN_LOCK_SEC * 1000 });
  if (env.ASSOCIATION_DB) {
    try {
      await env.ASSOCIATION_DB.put(`rl_login_${ip}`, String(next), { expirationTtl: LOGIN_LOCK_SEC });
    } catch {
      // 記憶體計數仍然有效
    }
  }
}

async function clearLoginFails(env: WorkerEnv, ip: string): Promise<void> {
  loginFailMemory.delete(ip);
  if (env.ASSOCIATION_DB) {
    try {
      await env.ASSOCIATION_DB.delete(`rl_login_${ip}`);
    } catch {
      // ignore
    }
  }
}

export async function handleApiRequest(
  request: Request,
  env: WorkerEnv,
  url: URL
): Promise<Response> {
  const method = request.method.toUpperCase();
  const path = url.pathname;

  // Handle CORS preflight
  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
    });
  }

  // GET /api/health
  if (path === '/api/health' && method === 'GET') {
    return jsonResponse({
      status: 'ok',
      service: 'api',
      environment: 'production',
    });
  }

  // GET /api/public-data or /api/content
  if ((path === '/api/public-data' || path === '/api/content') && method === 'GET') {
    try {
      const db = await loadDatabaseWorker(env);
      const data = formatPublicData(db);
      return jsonResponse({ success: true, data });
    } catch (err: any) {
      return jsonResponse({ success: false, error: err.message }, 500);
    }
  }

  // GET /api/calendar-activities or /api/activities
  if ((path === '/api/calendar-activities' || path === '/api/activities') && method === 'GET') {
    try {
      const db = await loadDatabaseWorker(env);
      const list = (db.calendarActivities || [])
        .filter((a) => a.enabled)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      return jsonResponse({ success: true, source: 'db', activities: list });
    } catch (err: any) {
      return jsonResponse({ success: false, error: err.message, activities: [] }, 500);
    }
  }

  // Public Image Serving: GET/HEAD /api/images/<32-hex-id>.<ext>
  if (path.startsWith('/api/images/')) {
    if (method !== 'GET' && method !== 'HEAD') {
      return new Response('Not Found', { status: 404 });
    }
    const imgMatch = path.match(/^\/api\/images\/([0-9a-f]{32})\.(jpg|jpeg|png|webp|gif)$/i);
    if (!imgMatch) {
      return new Response('Not Found', { status: 404 });
    }
    const imgId = imgMatch[1].toLowerCase();
    const ext = imgMatch[2].toLowerCase();
    const extToMime: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      gif: 'image/gif',
    };
    if (!env.ASSOCIATION_DB || typeof env.ASSOCIATION_DB.getWithMetadata !== 'function') {
      return new Response('Not Found', { status: 404 });
    }
    try {
      const result = await env.ASSOCIATION_DB.getWithMetadata(`img_${imgId}`, 'arrayBuffer');
      if (!result || !result.value) {
        return new Response('Not Found', { status: 404 });
      }
      const contentType =
        (result.metadata && typeof result.metadata.contentType === 'string' && result.metadata.contentType) ||
        extToMime[ext] ||
        'application/octet-stream';
      return new Response(method === 'HEAD' ? null : result.value, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
          'Access-Control-Allow-Origin': '*',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  }

  // Public GPX Serving: GET/HEAD /api/gpx/<32-hex-id>.gpx（以附件方式下載）
  if (path.startsWith('/api/gpx/')) {
    if (method !== 'GET' && method !== 'HEAD') {
      return new Response('Not Found', { status: 404 });
    }
    const gpxMatch = path.match(/^\/api\/gpx\/([0-9a-f]{32})\.gpx$/i);
    if (!gpxMatch || !env.ASSOCIATION_DB || typeof env.ASSOCIATION_DB.getWithMetadata !== 'function') {
      return new Response('Not Found', { status: 404 });
    }
    const gpxId = gpxMatch[1].toLowerCase();
    try {
      const result = await env.ASSOCIATION_DB.getWithMetadata(`gpx_${gpxId}`, 'arrayBuffer');
      if (!result || !result.value) {
        return new Response('Not Found', { status: 404 });
      }
      const rawName =
        (result.metadata && typeof result.metadata.fileName === 'string' && result.metadata.fileName) ||
        `${gpxId}.gpx`;
      let asciiName = rawName.replace(/[^A-Za-z0-9._-]/g, '_');
      // 檔名若幾乎全為中文，備用 ASCII 檔名改用 route.gpx，避免出現 ____.gpx
      if (!/[A-Za-z0-9]/.test(asciiName.replace(/\.gpx$/i, ''))) asciiName = 'route.gpx';
      // 手機相容性：
      // 1. 使用 application/octet-stream，避免 iOS / Android 瀏覽器因不認得 application/gpx+xml 而嘗試預覽或擋下載
      // 2. 不再使用 CSP sandbox（未帶 allow-downloads 時，部分手機瀏覽器會阻擋下載）
      // 3. 附上 Content-Length，讓手機瀏覽器能正確顯示下載進度
      const byteLength = (result.value as ArrayBuffer).byteLength;
      return new Response(method === 'HEAD' ? null : result.value, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(byteLength),
          'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(rawName)}`,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'",
          'Access-Control-Allow-Origin': '*',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  }

  // Admin APIs
  if (path.startsWith('/api/admin/')) {
    // POST /api/admin/login
    if (path === '/api/admin/login' && method === 'POST') {
      try {
        const body: any = await request.json();
        const pwd = body?.password;
        if (!pwd) {
          return jsonResponse({ error: '請輸入管理密碼' }, 400);
        }
        const expectedPwd = (env.ADMIN_PASSWORD || '').trim();
        if (!expectedPwd) {
          console.warn('[Admin Auth] 尚未設定環境變數 ADMIN_PASSWORD，拒絕後台登入請求。');
          return jsonResponse({ error: '系統尚未設定後台管理密碼 (ADMIN_PASSWORD)，請先設定環境變數' }, 500);
        }
        if (String(pwd).length > 200) {
          return jsonResponse({ error: '管理員認證密碼不符' }, 401);
        }
        const ip = clientIp(request);
        const fails = await getLoginFails(env, ip);
        if (fails >= LOGIN_MAX_FAILS) {
          return jsonResponse({ error: '嘗試次數過多，請 15 分鐘後再試' }, 429);
        }
        if (timingSafeEqual(String(pwd), expectedPwd)) {
          await clearLoginFails(env, ip);
          const token = await issueSessionToken(env);
          return jsonResponse({ success: true, token });
        }
        await addLoginFail(env, ip, fails);
        return jsonResponse({ error: '管理員認證密碼不符' }, 401);
      } catch {
        return jsonResponse({ error: '無效的請求內容' }, 400);
      }
    }

    // Require Auth for all other admin routes
    if (!(await verifyAdmin(request, env))) {
      return jsonResponse({ error: '未授權存取：請先登入後台管理系統' }, 401);
    }

    // GET /api/admin/export：下載完整網站資料（JSON）。不含上傳的圖片與 GPX 檔。
    if (path === '/api/admin/export' && method === 'GET') {
      try {
        const db = await loadDatabaseWorker(env);
        const day = new Date().toISOString().slice(0, 10);
        return new Response(JSON.stringify(db, null, 2), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="amazon-hike-backup-${day}.json"`,
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // GET /api/admin/backups：列出可還原的備份
    if (path === '/api/admin/backups' && method === 'GET') {
      try {
        return jsonResponse({ success: true, backups: await listBackups(env) });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/restore-backup  { key }
    if (path === '/api/admin/restore-backup' && method === 'POST') {
      try {
        const body: any = await request.json().catch(() => ({}));
        await restoreBackup(env, String(body?.key || ''));
        return jsonResponse({ success: true });
      } catch (err: any) {
        return jsonResponse({ error: err.message || '還原失敗' }, 400);
      }
    }

    // POST /api/admin/upload-image
    if (path === '/api/admin/upload-image' && method === 'POST') {
      try {
        const rawContentType = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
        const mimeToExt: Record<string, string> = {
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
          'image/gif': 'gif',
        };
        const ext = mimeToExt[rawContentType];
        if (!ext) {
          return jsonResponse({ error: '僅支援上傳 JPG、PNG、WebP 或 GIF 圖片格式（不支援 SVG）' }, 400);
        }

        const maxBytes = 5 * 1024 * 1024;
        const contentLengthHeader = request.headers.get('Content-Length');
        if (contentLengthHeader && Number(contentLengthHeader) > maxBytes) {
          return jsonResponse({ error: '圖片檔案大小不得超過 5MB' }, 413);
        }

        const buffer = await request.arrayBuffer();
        if (!buffer || buffer.byteLength === 0) {
          return jsonResponse({ error: '上傳的圖片內容為空' }, 400);
        }
        if (buffer.byteLength > maxBytes) {
          return jsonResponse({ error: '圖片檔案大小不得超過 5MB' }, 413);
        }

        if (!env.ASSOCIATION_DB) {
          return jsonResponse({ error: '系統尚未綁定 Cloudflare KV (ASSOCIATION_DB)，無法儲存圖片' }, 500);
        }

        const randomBytes = new Uint8Array(16);
        crypto.getRandomValues(randomBytes);
        const id = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');

        await env.ASSOCIATION_DB.put(`img_${id}`, buffer, {
          metadata: { contentType: rawContentType },
        });

        return jsonResponse({
          success: true,
          url: `${url.origin}/api/images/${id}.${ext}`,
          size: buffer.byteLength,
        });
      } catch (err: any) {
        return jsonResponse({ error: err.message || '圖片上傳失敗' }, 500);
      }
    }

    // POST /api/admin/upload-gpx（Body 為 GPX 原始文字，檔名放在 X-File-Name，需 encodeURIComponent）
    if (path === '/api/admin/upload-gpx' && method === 'POST') {
      try {
        const maxBytes = 5 * 1024 * 1024;
        const contentLengthHeader = request.headers.get('Content-Length');
        if (contentLengthHeader && Number(contentLengthHeader) > maxBytes) {
          return jsonResponse({ error: 'GPX 檔案大小不得超過 5MB' }, 413);
        }

        const buffer = await request.arrayBuffer();
        if (!buffer || buffer.byteLength === 0) {
          return jsonResponse({ error: '上傳的 GPX 內容為空' }, 400);
        }
        if (buffer.byteLength > maxBytes) {
          return jsonResponse({ error: 'GPX 檔案大小不得超過 5MB' }, 413);
        }

        let text = '';
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
        } catch {
          return jsonResponse({ error: '檔案不是有效的 UTF-8 文字，請確認是 GPX 檔' }, 400);
        }
        if (!/<gpx[\s>]/i.test(text)) {
          return jsonResponse({ error: '檔案內容不是 GPX 格式（找不到 <gpx> 標籤）' }, 400);
        }
        if (/<script[\s>]|<!ENTITY/i.test(text)) {
          return jsonResponse({ error: 'GPX 內容含有不允許的標籤，已拒絕上傳' }, 400);
        }

        let fileName = '';
        try {
          fileName = decodeURIComponent(request.headers.get('X-File-Name') || '');
        } catch {
          fileName = '';
        }
        fileName = fileName.replace(/[\u0000-\u001f\\/:*?"<>|]/g, '').trim().slice(0, 100);
        if (!/\.gpx$/i.test(fileName)) {
          fileName = `${fileName || 'route'}.gpx`;
        }

        if (!env.ASSOCIATION_DB) {
          return jsonResponse({ error: '系統尚未綁定 Cloudflare KV (ASSOCIATION_DB)，無法儲存 GPX' }, 500);
        }

        const randomBytes = new Uint8Array(16);
        crypto.getRandomValues(randomBytes);
        const id = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');

        await env.ASSOCIATION_DB.put(`gpx_${id}`, buffer, {
          metadata: { contentType: 'application/gpx+xml', fileName },
        });

        return jsonResponse({
          success: true,
          url: `/api/gpx/${id}.gpx`,
          fileName,
          size: buffer.byteLength,
        });
      } catch (err: any) {
        return jsonResponse({ error: err.message || 'GPX 上傳失敗' }, 500);
      }
    }

    // GET /api/admin/data
    if (path === '/api/admin/data' && method === 'GET') {
      try {
        const db = await loadDatabaseWorker(env);
        return jsonResponse({ success: true, data: db });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-chapter
    if (path === '/api/admin/save-chapter' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: ChapterItem = await request.json();

        const rawSlug = (item.slug || '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
        const cleanSlug = rawSlug.replace(/[^a-z0-9-_]/g, '') || `chapter_${Date.now()}`;
        const todayStr = new Date().toISOString().split('T')[0];

        if (!Array.isArray(db.chapters)) {
          db.chapters = [];
        }

        const cleanTitle = (item.title || '').trim();
        const cleanDescription = (item.description || '').trim();
        const cleanContent = (item.content || '').trim();
        const cleanCoverImage = (item.coverImage || '').trim() || undefined;
        const cleanEnabled = item.enabled ?? true;
        const cleanSortOrder = Number(item.sortOrder) || 0;
        const chapterId = item.id || `chap_${Date.now()}`;

        const existingChapter = db.chapters.find((c) => c.id === chapterId);

        let finalUpdatedAt: string;
        if (!existingChapter) {
          // 新增章節：設為今天日期
          finalUpdatedAt = todayStr;
        } else {
          // 編輯現有章節：檢查 title、description、content、coverImage 任一欄位是否與現有值不同
          const isContentModified =
            existingChapter.title !== cleanTitle ||
            (existingChapter.description || '') !== cleanDescription ||
            (existingChapter.content || '') !== cleanContent ||
            (existingChapter.coverImage || undefined) !== cleanCoverImage;

          if (isContentModified) {
            // 內容有變更，一律覆寫為今天的日期
            finalUpdatedAt = todayStr;
          } else {
            // 內容無變更（例如僅調整排序或開關啟用狀態），保留原先的 updatedAt
            finalUpdatedAt = existingChapter.updatedAt || todayStr;
          }
        }

        const cleanItem: ChapterItem = {
          id: chapterId,
          slug: cleanSlug,
          title: cleanTitle,
          description: cleanDescription,
          content: cleanContent,
          coverImage: cleanCoverImage,
          enabled: cleanEnabled,
          sortOrder: cleanSortOrder,
          updatedAt: finalUpdatedAt,
        };

        const idx = db.chapters.findIndex((c) => c.id === cleanItem.id);
        if (idx >= 0) db.chapters[idx] = cleanItem;
        else db.chapters.push(cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-intro
    if (path === '/api/admin/save-intro' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: IntroItem = await request.json();
        const cleanItem: IntroItem = {
          id: item.id || `intro_${Date.now()}`,
          title: (item.title || '').trim(),
          description: (item.description || '').trim(),
          content: (item.content || '').trim(),
          url: (item.url || '').trim(),
          enabled: item.enabled ?? true,
          sortOrder: Number(item.sortOrder) || 0,
          pinned: item.pinned === true,
          ...(String(item.tocGroup || '').trim()
            ? { tocGroup: String(item.tocGroup).trim().slice(0, 30) }
            : {}),
        };
        const idx = db.intros.findIndex((i) => i.id === cleanItem.id);
        if (idx >= 0) db.intros[idx] = cleanItem;
        else db.intros.push(cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-tool
    if (path === '/api/admin/save-tool' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: ToolItem = await request.json();
        const cleanItem: ToolItem = {
          id: item.id || `tool_${Date.now()}`,
          title: (item.title || '').trim(),
          description: (item.description || '').trim(),
          url: normalizeToolUrl(item.url),
          enabled: item.enabled ?? true,
          sortOrder: Number(item.sortOrder) || 0,
          ...(String(item.tocGroup || '').trim()
            ? { tocGroup: String(item.tocGroup).trim().slice(0, 30) }
            : {}),
        };
        const idx = db.tools.findIndex((t) => t.id === cleanItem.id);
        if (idx >= 0) db.tools[idx] = cleanItem;
        else db.tools.push(cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-calendar-activity
    if (path === '/api/admin/save-calendar-activity' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: CalendarActivity = await request.json();

        if (!item.title || !item.title.trim()) {
          return jsonResponse({ error: '活動名稱為必填欄位' }, 400);
        }
        if (!item.startDate || !item.startDate.trim()) {
          return jsonResponse({ error: '開始日期為必填欄位' }, 400);
        }
        if (!item.url || !item.url.trim()) {
          return jsonResponse({ error: '活動超連結為必填欄位' }, 400);
        }

        const sDate = item.startDate.trim();
        const eDate = (item.endDate && item.endDate.trim()) ? item.endDate.trim() : sDate;

        let days = item.days;
        if (!days && sDate && eDate) {
          const d1 = new Date(sDate).getTime();
          const d2 = new Date(eDate).getTime();
          if (!isNaN(d1) && !isNaN(d2)) {
            days = Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1);
          }
        }

        const cleanItem: CalendarActivity = {
          id: item.id || `cal_${Date.now()}`,
          title: (item.title || '').trim(),
          startDate: sDate,
          endDate: eDate,
          url: (item.url || '').trim(),
          days: days || 1,
          enabled: item.enabled ?? true,
          sortOrder: Number(item.sortOrder) || 0,
          sourceActivityId: item.sourceActivityId || undefined,
          ...(cleanCalendarImage(item.image) ? { image: cleanCalendarImage(item.image) } : {}),
          ...((item.imageAlt || '').trim() ? { imageAlt: String(item.imageAlt).trim().slice(0, 200) } : {}),
          ...((item.location || '').trim() ? { location: String(item.location).trim().slice(0, 120) } : {}),
        };

        if (!Array.isArray(db.calendarActivities)) {
          db.calendarActivities = [];
        }

        const idx = db.calendarActivities.findIndex((a) => a.id === cleanItem.id);
        if (idx >= 0) db.calendarActivities[idx] = cleanItem;
        else db.calendarActivities.push(cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-highlight
    if (path === '/api/admin/save-highlight' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: HighlightItem = await request.json();
        if (!item.youtubeUrl || !item.youtubeUrl.trim()) {
          return jsonResponse({ error: 'YouTube URL 為必填欄位' }, 400);
        }
        const cleanItem: HighlightItem = {
          id: item.id || `hl_${Date.now()}`,
          youtubeUrl: item.youtubeUrl.trim(),
          description: String(item.description || '').replace(/\r\n?/g, '\n').trim().slice(0, 2000),
          title: String(item.title || '').trim().slice(0, 100),
          uploadDate: /^\d{4}-\d{2}-\d{2}$/.test(String(item.uploadDate || '').trim())
            ? String(item.uploadDate).trim()
            : '',
          relatedUrl: String(item.relatedUrl || '').trim().slice(0, 300),
          enabled: item.enabled ?? true,
          sortOrder: Number(item.sortOrder) || 0,
        };
        const idx = db.highlights.findIndex((h) => h.id === cleanItem.id);
        if (idx >= 0) {
          db.highlights[idx] = cleanItem;
        } else {
          // 新增：越晚新增的越前面（# 數字越小）。
          // 新項目若排在序號 N，原本序號 >= N 的項目全部順延 +1，避免重複序號。
          const insertAt = cleanItem.sortOrder >= 1 ? cleanItem.sortOrder : 1;
          cleanItem.sortOrder = insertAt;
          db.highlights.forEach((h) => {
            if ((h.sortOrder ?? 0) >= insertAt) h.sortOrder = (h.sortOrder ?? 0) + 1;
          });
          db.highlights.push(cleanItem);
        }

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-survey
    if (path === '/api/admin/save-survey' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const { surveyUrl }: any = await request.json();
        db.surveyUrl = (surveyUrl || '').trim();
        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, surveyUrl: db.surveyUrl });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-survey-item
    if (path === '/api/admin/save-survey-item' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: SurveyItem = await request.json();
        if (!item.title || !item.title.trim()) {
          return jsonResponse({ error: '問卷名稱為必填欄位' }, 400);
        }
        if (!item.url || !item.url.trim()) {
          return jsonResponse({ error: '問卷網址為必填欄位' }, 400);
        }
        const cleanItem: SurveyItem = {
          id: item.id || `survey_${Date.now()}`,
          title: item.title.trim(),
          url: item.url.trim(),
          description: (item.description || '').trim(),
          enabled: item.enabled ?? true,
          sortOrder: Number(item.sortOrder) || 0,
        };
        const idx = db.surveys.findIndex((s) => s.id === cleanItem.id);
        if (idx >= 0) db.surveys[idx] = cleanItem;
        else db.surveys.push(cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-nav-button
    if (path === '/api/admin/save-nav-button' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: NavButtonItem = await request.json();
        if (!item.title || !item.title.trim()) {
          return jsonResponse({ error: '按鈕名稱為必填欄位' }, 400);
        }

        const cleanCatSlug = (item.categorySlug || '').trim().toLowerCase();
        if (cleanCatSlug) {
          if (RESERVED_SLUGS.has(cleanCatSlug) || isFormalChapterSlug(cleanCatSlug)) {
            return jsonResponse({ error: '此代稱與系統既有路徑衝突，請更換' }, 400);
          }
        }

        if (!Array.isArray(db.navButtons)) {
          db.navButtons = [];
        }

        const effectiveCatSlug = getCategorySlug({
          id: item.id || 'new',
          title: item.title.trim(),
          categorySlug: cleanCatSlug || undefined,
        });

        const isDuplicateCat = db.navButtons.some(
          (b) => b.id !== item.id && getCategorySlug(b) === effectiveCatSlug
        );
        if (isDuplicateCat) {
          return jsonResponse({ error: '此分類網址代稱已被其他按鈕使用，請更換' }, 400);
        }

        const cleanItem: NavButtonItem = {
          id: item.id || `btn_${Date.now()}`,
          title: item.title.trim(),
          url: (item.url || '').trim(),
          isExternal: Boolean(item.isExternal),
          enabled: item.enabled ?? true,
          sortOrder: Number(item.sortOrder) || 0,
          categorySlug: cleanCatSlug || undefined,
          mobileBar: typeof item.mobileBar === 'boolean' ? item.mobileBar : undefined,
          hideFromNav: item.hideFromNav === true ? true : undefined,
      introContent: (item.introContent || '').trim().slice(0, 10000) || undefined,
          footerContent: (item.footerContent || '').trim().slice(0, 10000) || undefined,
          seoTitle: (item.seoTitle || '').trim().slice(0, 120) || undefined,
          metaDescription: (item.metaDescription || '').trim().slice(0, 200) || undefined,
          heroImage: (item.heroImage || '').trim().slice(0, 500) || undefined,
          heroImageAlt: (item.heroImageAlt || '').trim().slice(0, 120) || undefined,
        };
        const idx = db.navButtons.findIndex((b) => b.id === cleanItem.id);
        if (idx >= 0) db.navButtons[idx] = cleanItem;
        else db.navButtons.push(cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-nav-button-entry
    if (path === '/api/admin/save-nav-button-entry' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: NavButtonEntry = await request.json();
        if (!item.title || !item.title.trim()) {
          return jsonResponse({ error: '項目標題為必填欄位' }, 400);
        }
        if (!item.url || !item.url.trim()) {
          return jsonResponse({ error: '連結網址為必填欄位' }, 400);
        }
        if (!item.navButtonId || !item.navButtonId.trim()) {
          return jsonResponse({ error: '所屬按鈕為必填欄位' }, 400);
        }

        if (!Array.isArray(db.navButtonEntries)) {
          db.navButtonEntries = [];
        }

        const cleanItem: NavButtonEntry = {
          id: item.id || `entry_${Date.now()}`,
          navButtonId: item.navButtonId.trim(),
          title: item.title.trim(),
          description: (item.description || '').trim(),
          url: item.url.trim(),
          sortOrder: Number(item.sortOrder) || 0,
        };

        const idx = db.navButtonEntries.findIndex((e) => e.id === cleanItem.id);
        if (idx >= 0) db.navButtonEntries[idx] = cleanItem;
        else db.navButtonEntries.push(cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-nav-button-activity
    if (path === '/api/admin/save-nav-button-activity' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: NavButtonActivity = await request.json();
        if (!item.title || !item.title.trim()) {
          return jsonResponse({ error: '行程／活動名稱為必填欄位' }, 400);
        }
        if (!item.navButtonId || !item.navButtonId.trim()) {
          return jsonResponse({ error: '所屬按鈕為必填欄位' }, 400);
        }
        if (!item.slug || !item.slug.trim()) {
          return jsonResponse({ error: '主站內部路徑為必填欄位' }, 400);
        }

        const rawSlug = item.slug.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
        const cleanSlug = rawSlug.replace(/[^a-z0-9-_]/g, '') || `activity_${Date.now()}`;

        if (!Array.isArray(db.navButtonActivities)) {
          db.navButtonActivities = [];
        }

        const isDuplicateSlug = db.navButtonActivities.some(
          (a) =>
            a.id !== item.id &&
            a.navButtonId === item.navButtonId.trim() &&
            a.slug.toLowerCase() === cleanSlug
        );
        if (isDuplicateSlug) {
          return jsonResponse({ error: '同一個分類底下已有相同代稱（slug）的活動，請更換' }, 400);
        }

        const cleanItem: NavButtonActivity = {
          id: item.id || `act_${Date.now()}`,
          navButtonId: item.navButtonId.trim(),
          slug: cleanSlug,
          title: item.title.trim(),
          description: (item.description || '').trim(),
          externalUrl: (item.externalUrl || '').trim(),
          detailUrl: /^(\/(?!\/)|https:\/\/(www\.)?amazon-hike\.com(\/|$))/i.test((item.detailUrl || '').trim()) ? (item.detailUrl || '').trim() : undefined,
          sortOrder: Number(item.sortOrder) || 0,
          enabled: item.enabled ?? true,
          content: (item.content || '').trim() || undefined,
          coverImage: (item.coverImage || '').trim() || undefined,
          gallery: Array.isArray(item.gallery) ? item.gallery.map((g) => String(g).trim()).filter(Boolean) : undefined,
          youtubeUrl: (item.youtubeUrl || '').trim() || undefined,
          showYoutube: item.showYoutube ?? undefined,
          showExternalUrl: item.showExternalUrl ?? undefined,
          seoTitle: (item.seoTitle || '').trim() || undefined,
          metaDescription: (item.metaDescription || '').trim() || undefined,
          ogImage: (item.ogImage || '').trim() || undefined,
          nationalPark: (item.nationalPark || '').trim() || undefined,
          gpxUrl: /^(\/|https:\/\/)/i.test((item.gpxUrl || '').trim()) ? (item.gpxUrl || '').trim() : undefined,
          gpxFileName: (item.gpxUrl || '').trim()
            ? (item.gpxFileName || '').replace(/[\u0000-\u001f\\/:*?"<>|]/g, '').trim().slice(0, 100) || undefined
            : undefined,
          updatedAt: new Date().toISOString().split('T')[0],
          itinerary: item.itinerary ? cleanTripItinerary(item.itinerary) : undefined,
        };

        const idx = db.navButtonActivities.findIndex((a) => a.id === cleanItem.id);
        if (idx >= 0) db.navButtonActivities[idx] = cleanItem;
        else db.navButtonActivities.push(cleanItem);

        syncCalendarActivityWithItinerary(db, cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/import-nav-button-activities
    if (path === '/api/admin/import-nav-button-activities' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const body: any = await request.json();
        const navButtonId = String(body?.navButtonId || '').trim();
        const items = Array.isArray(body?.items)
          ? body.items
          : Array.isArray(body?.peaks)
          ? body.peaks
          : null;

        if (!navButtonId) {
          return jsonResponse({ error: '所屬按鈕為必填欄位' }, 400);
        }
        if (!items || !Array.isArray(items)) {
          return jsonResponse({ error: '請提供有效的匯入陣列 (items)' }, 400);
        }

        if (!Array.isArray(db.navButtonActivities)) {
          db.navButtonActivities = [];
        }

        const result = processBatchImportActivities(db.navButtonActivities, navButtonId, items, true);
        await createBackupSnapshot(env, 'before-import');
        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, ...result });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/delete-nav-button-activities  { navButtonId, ids: string[] }
    // 批次刪除同一個按鈕底下的活動（只會刪除「屬於該按鈕」的 id，其他按鈕的資料不受影響）
    if (path === '/api/admin/delete-nav-button-activities' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const body: any = await request.json();
        const navButtonId = String(body?.navButtonId || '').trim();
        const ids: string[] = Array.isArray(body?.ids) ? body.ids.map((x: any) => String(x)) : [];
        if (!navButtonId) return jsonResponse({ error: '所屬按鈕為必填欄位' }, 400);
        if (ids.length === 0) return jsonResponse({ error: '沒有要刪除的項目' }, 400);

        const idSet = new Set(ids);
        const all = db.navButtonActivities || [];
        const targets = all.filter((a) => idSet.has(String(a.id)) && String(a.navButtonId) === navButtonId);
        targets.forEach((a) => removeCalendarActivityForActivity(db, String(a.id)));
        const targetIds = new Set(targets.map((a) => String(a.id)));
        db.navButtonActivities = all.filter((a) => !targetIds.has(String(a.id)));

        await createBackupSnapshot(env, 'before-batch-delete');
        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, deleted: targets.length });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/reset-nav-buttons
    if (path === '/api/admin/reset-nav-buttons' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        // Reset nav buttons to default baseline
        db.navButtons = [
          { id: 'btn_calendar', title: '活動行事曆', url: '/', isExternal: false, enabled: true, sortOrder: 1 },
          { id: 'btn_recent', title: '近期活動', url: 'https://amazon-trail.ai.studio/activity/', isExternal: true, enabled: true, sortOrder: 2 },
          { id: 'btn_intro', title: '登山入門', url: '/intro', isExternal: false, enabled: true, sortOrder: 3 },
          { id: 'btn_tools', title: '登山工具', url: '/tools', isExternal: false, enabled: true, sortOrder: 4 },
          { id: 'btn_highlights', title: '活動花絮', url: '/highlights', isExternal: false, enabled: true, sortOrder: 5 },
          { id: 'btn_survey', title: '問卷調查', url: '/surveys', isExternal: false, enabled: true, sortOrder: 6 },
          { id: 'btn_policies', title: '政策與條款', url: '/policies', isExternal: false, enabled: true, sortOrder: 7 },
          { id: 'btn_routes', title: '行程總表', url: 'https://amazon-data.ai.studio/routes', isExternal: true, enabled: true, sortOrder: 8 },
        ];
        await createBackupSnapshot(env, 'before-reset-nav');
        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, navButtons: db.navButtons });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-policy
    if (path === '/api/admin/save-policy' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: PolicyItem = await request.json();
        if (!item.title || !item.title.trim()) {
          return jsonResponse({ error: '條款標題為必填欄位' }, 400);
        }
        if (!item.content || !item.content.trim()) {
          return jsonResponse({ error: '條款內容為必填欄位' }, 400);
        }
        const cleanItem: PolicyItem = {
          id: item.id || `pol_${Date.now()}`,
          title: item.title.trim(),
          content: item.content.trim(),
          enabled: item.enabled ?? true,
          sortOrder: Number(item.sortOrder) || 0,
        };
        const idx = db.policies.findIndex((p) => p.id === cleanItem.id);
        if (idx >= 0) db.policies[idx] = cleanItem;
        else db.policies.push(cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }


    // POST /api/admin/save-home-block（首頁內容區塊：新增／編輯）
    if (path === '/api/admin/save-home-block' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: Partial<HomeBlockItem> = await request.json();
        const title = String(item.title || '').trim();
        const content = String(item.content || '').trim();
        if (!title) return jsonResponse({ error: '區塊標題為必填欄位' }, 400);
        if (!content) return jsonResponse({ error: '區塊內容為必填欄位' }, 400);
        if (title.length > 100) return jsonResponse({ error: '區塊標題請控制在 100 字以內' }, 400);
        if (content.length > 10000) return jsonResponse({ error: '區塊內容請控制在 10000 字以內' }, 400);
        const cleanItem: HomeBlockItem = {
          id: item.id || `hb_${Date.now()}`,
          title,
          content,
          enabled: item.enabled ?? true,
          sortOrder: Number(item.sortOrder) || 0,
          updatedAt: new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10),
        };
        if (!Array.isArray(db.homeBlocks)) db.homeBlocks = [];
        const idx = db.homeBlocks.findIndex((b) => b.id === cleanItem.id);
        if (idx >= 0) db.homeBlocks[idx] = cleanItem;
        else db.homeBlocks.push(cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // POST /api/admin/save-nav-button-block（各按鈕專屬的內容區塊：新增／編輯）
    if (path === '/api/admin/save-nav-button-block' && method === 'POST') {
      try {
        const db = await loadDatabaseWorker(env);
        const item: Partial<NavButtonBlock> = await request.json();
        const navButtonId = String(item.navButtonId || '').trim();
        const title = String(item.title || '').trim();
        const content = String(item.content || '').trim();
        if (!navButtonId) return jsonResponse({ error: '所屬按鈕為必填欄位' }, 400);
        if (!(db.navButtons || []).some((b) => b.id === navButtonId)) {
          return jsonResponse({ error: '找不到所屬的前台按鈕' }, 400);
        }
        if (!title) return jsonResponse({ error: '區塊標題為必填欄位' }, 400);
        if (!content) return jsonResponse({ error: '區塊內容為必填欄位' }, 400);
        if (title.length > 100) return jsonResponse({ error: '區塊標題請控制在 100 字以內' }, 400);
        if (content.length > 10000) return jsonResponse({ error: '區塊內容請控制在 10000 字以內' }, 400);
        if (!Array.isArray(db.navButtonBlocks)) db.navButtonBlocks = [];
        const existing = item.id ? db.navButtonBlocks.find((b) => b.id === item.id) : undefined;
        if (existing && existing.navButtonId !== navButtonId) {
          return jsonResponse({ error: '不能變更區塊所屬的按鈕' }, 400);
        }
        const cleanItem: NavButtonBlock = {
          id: item.id || `nb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          navButtonId,
          title,
          content,
          enabled: item.enabled ?? true,
          sortOrder: Number(item.sortOrder) || 0,
          updatedAt: new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10),
        };
        const idx = db.navButtonBlocks.findIndex((b) => b.id === cleanItem.id);
        if (idx >= 0) db.navButtonBlocks[idx] = cleanItem;
        else db.navButtonBlocks.push(cleanItem);

        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true, item: cleanItem });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // DELETE or POST item deletion
    const isDeleteRoute =
      (method === 'DELETE' && path.startsWith('/api/admin/item/')) ||
      (method === 'POST' && path === '/api/admin/delete-item');

    if (isDeleteRoute) {
      try {
        let type = '';
        let id = '';
        if (method === 'DELETE') {
          const parts = path.replace('/api/admin/item/', '').split('/');
          type = parts[0] || '';
          id = parts[1] || '';
        } else {
          const body: any = await request.json().catch(() => ({}));
          type = body?.type;
          id = body?.id;
        }

        if (!type || !id) {
          return jsonResponse({ error: '缺少必要欄位 type 或 id' }, 400);
        }

        const db = await loadDatabaseWorker(env);
        const normType = type.toLowerCase();
        const targetId = String(id);

        if (normType === 'chapter') {
          db.chapters = (db.chapters || []).filter((c) => String(c.id) !== targetId);
        } else if (normType === 'intro') {
          db.intros = (db.intros || []).filter((i) => String(i.id) !== targetId);
        } else if (normType === 'tool') {
          db.tools = (db.tools || []).filter((t) => String(t.id) !== targetId);
        } else if (normType === 'highlight') {
          db.highlights = (db.highlights || []).filter((h) => String(h.id) !== targetId);
        } else if (normType === 'policy') {
          db.policies = (db.policies || []).filter((p) => String(p.id) !== targetId);
        } else if (normType === 'homeblock' || normType === 'home_block') {
          db.homeBlocks = (db.homeBlocks || []).filter((b) => String(b.id) !== targetId);
        } else if (
          normType === 'navbuttonblock' ||
          normType === 'nav_button_block' ||
          normType === 'navbuttonblocks'
        ) {
          db.navButtonBlocks = (db.navButtonBlocks || []).filter((b) => String(b.id) !== targetId);
        } else if (normType === 'survey') {
          db.surveys = (db.surveys || []).filter((s) => String(s.id) !== targetId);
          const first = db.surveys.find((s) => s.enabled);
          db.surveyUrl = first ? first.url : '';
        } else if (normType === 'navbutton' || normType === 'nav_button') {
          removeCalendarActivitiesForNavButton(db, targetId);
          db.navButtons = (db.navButtons || []).filter((b) => String(b.id) !== targetId);
          db.navButtonActivities = (db.navButtonActivities || []).filter((a) => String(a.navButtonId) !== targetId);
          db.navButtonBlocks = (db.navButtonBlocks || []).filter((b) => String(b.navButtonId) !== targetId);
        } else if (
          normType === 'navbuttonentry' ||
          normType === 'nav_button_entry' ||
          normType === 'navbuttonentries'
        ) {
          db.navButtonEntries = (db.navButtonEntries || []).filter((e) => String(e.id) !== targetId);
        } else if (
          normType === 'navbuttonactivity' ||
          normType === 'nav_button_activity' ||
          normType === 'navbuttonactivities'
        ) {
          removeCalendarActivityForActivity(db, targetId);
          db.navButtonActivities = (db.navButtonActivities || []).filter((a) => String(a.id) !== targetId);
        } else if (
          normType === 'calendaractivity' ||
          normType === 'calendar_activity' ||
          normType === 'calendaractivities'
        ) {
          db.calendarActivities = (db.calendarActivities || []).filter((a) => String(a.id) !== targetId);
        } else {
          return jsonResponse({ error: `未知的資料類別: ${type}` }, 400);
        }

        await createBackupSnapshot(env, `before-delete-${normType}`);
        await saveDatabaseWorker(db, env);
        return jsonResponse({ success: true });
      } catch (err: any) {
        return jsonResponse({ error: err.message }, 500);
      }
    }
  }

  // Any other /api/* route: ALWAYS JSON 404!
  return jsonResponse(
    {
      success: false,
      error: `API 端點未找到 (404 Not Found): ${method} ${path}`,
    },
    404
  );
}
