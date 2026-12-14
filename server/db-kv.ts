import baselineData from '../data/association_db.json';
import type {
  AssociationDatabase,
  PublicDataResponse
} from '../src/types.js';

export interface KVNamespaceLike {
  get(key: string, type: 'text'): Promise<string | null>;
  get(key: string, type: 'json'): Promise<any | null>;
  get(key: string): Promise<string | null>;
  getWithMetadata?(
    key: string,
    type: 'arrayBuffer'
  ): Promise<{ value: ArrayBuffer | null; metadata: Record<string, any> | null }>;
  put(
    key: string,
    value: string | ArrayBuffer,
    options?: { metadata?: Record<string, unknown>; expirationTtl?: number }
  ): Promise<void>;
  delete(key: string): Promise<void>;
  list?(options?: {
    prefix?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>;
}

export interface WorkerEnv {
  ASSOCIATION_DB?: KVNamespaceLike;
  ASSETS?: { fetch(request: Request | string): Promise<Response> };
  ADMIN_TOKEN?: string;
  ADMIN_PASSWORD?: string;
}

export const KV_KEY = 'association_data';
const LEGACY_KV_KEY = 'association_db';

/**
 * Validates that an object contains the required fields of an AssociationDatabase
 */
export function isValidDatabase(obj: any): obj is AssociationDatabase {
  return (
    obj &&
    typeof obj === 'object' &&
    Array.isArray(obj.tools) &&
    Array.isArray(obj.policies) &&
    Array.isArray(obj.highlights) &&
    Array.isArray(obj.navButtons) &&
    (!obj.calendarActivities || Array.isArray(obj.calendarActivities))
  );
}

let memoryWorkerDb: AssociationDatabase | null = null;

/**
 * 檢查環境中是否已綁定 Cloudflare KV。
 */
export function isKVBound(env?: WorkerEnv): env is WorkerEnv & { ASSOCIATION_DB: KVNamespaceLike } {
  return Boolean(env && env.ASSOCIATION_DB);
}

/**
 * 確保資料庫包含 chapters 集合欄位；若缺失，只補一個空陣列，
 * 絕不自動塞入罐頭範例內容（真實章節內容一律由後台手動新增）。
 */
function ensureChapters(db: AssociationDatabase): boolean {
  if (!Array.isArray(db.chapters)) {
    db.chapters = [];
    return true;
  }
  return false;
}

/**
 * 確保資料庫包含 navButtonEntries 集合欄位；若缺失，補一個空陣列。
 */
function ensureNavButtonEntries(db: AssociationDatabase): boolean {
  if (!Array.isArray(db.navButtonEntries)) {
    db.navButtonEntries = [];
    return true;
  }
  return false;
}

/**
 * 確保資料庫包含 navButtonActivities 集合欄位；若缺失，補一個空陣列。
 */
function ensureNavButtonActivities(db: AssociationDatabase): boolean {
  if (!Array.isArray(db.navButtonActivities)) {
    db.navButtonActivities = [];
    return true;
  }
  return false;
}

/**
 * 確保資料庫包含 calendarActivities 集合欄位；若缺失，補一個空陣列。
 */
function ensureCalendarActivities(db: AssociationDatabase): boolean {
  if (!Array.isArray(db.calendarActivities)) {
    db.calendarActivities = [];
    return true;
  }
  return false;
}

/**
 * 確保資料庫包含 homeBlocks（首頁內容區塊）集合欄位；若缺失，補一個空陣列。
 */
function ensureHomeBlocks(db: AssociationDatabase): boolean {
  if (!Array.isArray(db.homeBlocks)) {
    db.homeBlocks = [];
    return true;
  }
  return false;
}

/**
 * 確保資料庫包含 navButtonBlocks（各按鈕專屬的內容區塊）集合欄位；若缺失，補一個空陣列。
 */
function ensureNavButtonBlocks(db: AssociationDatabase): boolean {
  if (!Array.isArray(db.navButtonBlocks)) {
    db.navButtonBlocks = [];
    return true;
  }
  return false;
}

/**
 * 「KV 優先 + 安全容錯」讀取機制：
 * 1. 若環境有綁定 ASSOCIATION_DB，優先讀取 Cloudflare KV (association_data)。
 * 2. 若 KV 內已有資料，直接返回線上權威資料，絕不覆蓋。
 * 3. 若 KV 尚無資料，首次載入種子檔並自動寫入 KV。
 * 4. 若尚未綁定 KV（如暫時移除綁定時），安全退回至種子資料/記憶體暫存，確保網站 100% 正常運作不當機。
 */
export async function loadDatabaseWorker(env?: WorkerEnv): Promise<AssociationDatabase> {
  if (isKVBound(env)) {
    try {
      // 1. 優先嘗試讀取 association_data
      let kvValue = await env.ASSOCIATION_DB.get(KV_KEY, 'json');

      // 2. 向下相容檢查 legacy 鍵名
      if (!kvValue || !isValidDatabase(kvValue)) {
        kvValue = await env.ASSOCIATION_DB.get(LEGACY_KV_KEY, 'json');
      }

      // 3. 若 KV 內已有正式資料，直接返回線上權威資料，絕不覆蓋
      if (kvValue && isValidDatabase(kvValue)) {
        const needsSaveChapters = ensureChapters(kvValue);
        const needsSaveEntries = ensureNavButtonEntries(kvValue);
        const needsSaveActivities = ensureNavButtonActivities(kvValue);
        const needsSaveCalendar = ensureCalendarActivities(kvValue);
        const needsSaveHomeBlocks = ensureHomeBlocks(kvValue);
        const needsSaveNavBlocks = ensureNavButtonBlocks(kvValue);
        const needsSave =
          needsSaveChapters ||
          needsSaveEntries ||
          needsSaveActivities ||
          needsSaveCalendar ||
          needsSaveHomeBlocks ||
          needsSaveNavBlocks;
        if (needsSave) {
          try {
            await env.ASSOCIATION_DB.put(KV_KEY, JSON.stringify(kvValue, null, 2));
          } catch (e) {
            console.warn('⚠️ [Cloudflare KV] 更新補全 chapters/navButtonEntries/navButtonActivities/calendarActivities 失敗:', e);
          }
        }
        memoryWorkerDb = kvValue;
        return kvValue;
      }

      // 4. 僅在 KV 完全沒有資料時（首次啟動），才載入靜態種子檔並自動初始化到 KV
      console.log('ℹ️ [Cloudflare KV] KV 為空，首次載入種子檔 baselineData 並自動寫入 KV (key: association_data)...');
      const seed = JSON.parse(JSON.stringify(baselineData)) as AssociationDatabase;
      ensureChapters(seed);
      ensureNavButtonEntries(seed);
      ensureNavButtonActivities(seed);
      ensureCalendarActivities(seed);
      ensureHomeBlocks(seed);
      ensureNavButtonBlocks(seed);
      try {
        await env.ASSOCIATION_DB.put(KV_KEY, JSON.stringify(seed, null, 2));
        console.log('✅ [Cloudflare KV] 初始種子資料已成功存入 Cloudflare KV');
      } catch (err: any) {
        console.warn('⚠️ [Cloudflare KV] 初次種子寫入 KV 失敗:', err);
      }
      memoryWorkerDb = seed;
      return seed;
    } catch (err: any) {
      console.error('❌ [Cloudflare KV] 讀取 KV 發生異常:', err);
    }
  } else {
    console.warn(
      '⚠️ [Cloudflare KV 尚未綁定] env.ASSOCIATION_DB 未定義。' +
      '系統已安全降級讀取初始資料，前台運作正常。若需跨裝置永久保存資料，請於 Cloudflare 綁定 KV 命名空間。'
    );
  }

  // 若尚未綁定 KV 或讀取異常時的安全退回機制
  if (memoryWorkerDb && isValidDatabase(memoryWorkerDb)) {
    ensureChapters(memoryWorkerDb);
    ensureNavButtonEntries(memoryWorkerDb);
    ensureNavButtonActivities(memoryWorkerDb);
    ensureCalendarActivities(memoryWorkerDb);
    ensureHomeBlocks(memoryWorkerDb);
    ensureNavButtonBlocks(memoryWorkerDb);
    return memoryWorkerDb;
  }

  const seed = JSON.parse(JSON.stringify(baselineData)) as AssociationDatabase;
  ensureChapters(seed);
  ensureNavButtonEntries(seed);
  ensureNavButtonActivities(seed);
  ensureCalendarActivities(seed);
  ensureHomeBlocks(seed);
  ensureNavButtonBlocks(seed);
  memoryWorkerDb = seed;
  return seed;
}

/**
 * 寫入 Cloudflare KV 機制：
 * 1. 驗證資料庫結構完整性。
 * 2. 若環境有綁定 ASSOCIATION_DB，直通寫入 Cloudflare KV (Key: association_data)。
 * 3. 若尚未綁定 KV，暫存於記憶體並發出警告，確保不拋出未捕獲錯誤。
 */
export async function saveDatabaseWorker(data: AssociationDatabase, env?: WorkerEnv): Promise<void> {
  if (!isValidDatabase(data)) {
    throw new Error('拒絕儲存：資料庫物件結構不符，缺少必要陣列欄位 (tools, policies, highlights, navButtons)');
  }

  memoryWorkerDb = data;

  if (isKVBound(env)) {
    // 覆蓋之前先把「改動前」的版本留一份（每天一份、每小時一份），寫壞了還能還原
    await snapshotBeforeWrite(env);
    try {
      await env.ASSOCIATION_DB.put(KV_KEY, JSON.stringify(data, null, 2));
      console.log('✅ [Cloudflare KV] 成功直通寫入 Cloudflare KV (key: association_data)');
      return;
    } catch (err: any) {
      console.error('❌ [Cloudflare KV] 寫入 KV 失敗:', err);
      throw new Error(`直通寫入 Cloudflare KV 失敗: ${err.message || String(err)}`);
    }
  }

  console.warn(
    '⚠️ [Cloudflare KV 尚未綁定] 資料僅更新於當前實例記憶體。' +
    '請在 Cloudflare 綁定 ASSOCIATION_DB 以實現跨裝置永久持久化。'
  );
}

/**
 * Formats public-facing data (filtering enabled items, ordered by sortOrder)
 */
export function formatPublicData(db: AssociationDatabase): PublicDataResponse {
  const enabledSurveys = (db.surveys || [])
    .filter((s) => s.enabled)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  const resolvedSurveyUrl = db.surveyUrl || (enabledSurveys[0]?.url) || '';

  return {
    surveyUrl: resolvedSurveyUrl,
    surveys: enabledSurveys,
    navButtons: (db.navButtons || [])
      .filter((b) => b.enabled)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    navButtonEntries: (db.navButtonEntries || [])
      .slice()
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    navButtonActivities: (db.navButtonActivities || [])
      .filter((a) => a.enabled)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    chapters: (db.chapters || [])
      .filter((c) => c.enabled)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    intros: (db.intros || [])
      .filter((i) => i.enabled)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    tools: (db.tools || [])
      .filter((t) => t.enabled)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    highlights: (db.highlights || [])
      .filter((h) => h.enabled)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    policies: (db.policies || [])
      .filter((p) => p.enabled)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    homeBlocks: (db.homeBlocks || [])
      .filter((b) => b.enabled)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    navButtonBlocks: (db.navButtonBlocks || [])
      .filter((b) => b.enabled)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    calendarActivities: (db.calendarActivities || [])
      .filter((a) => a.enabled)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
  };
}


/* ───────────────────────── 自動備份與還原 ─────────────────────────
 * 備份存在同一個 KV 命名空間，鍵名以 backup_ 開頭：
 *   backup_d_YYYYMMDD            每天第一次修改前的狀態（保留 90 天）
 *   backup_h_YYYYMMDDTHH         每小時第一次修改前的狀態（保留 7 天）
 *   backup_m_YYYYMMDDTHHMMSSZ_*  刪除、重設、匯入、還原之前的手動快照（保留 90 天）
 * 時間一律為 UTC。備份只包含網站資料庫 JSON，不含上傳的圖片與 GPX 檔。
 */
const DAY_SEC = 24 * 60 * 60;
const BACKUP_KEY_RE = /^backup_(d_\d{8}|h_\d{8}T\d{2}|m_\d{8}T\d{6}Z_[a-z0-9-]{1,40})$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function utcParts(d: Date) {
  const ymd = `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`;
  const hh = pad2(d.getUTCHours());
  const hms = `${hh}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}`;
  return { ymd, hh, hms };
}

async function snapshotBeforeWrite(env: WorkerEnv & { ASSOCIATION_DB: KVNamespaceLike }): Promise<void> {
  try {
    const prev = await env.ASSOCIATION_DB.get(KV_KEY, 'text');
    if (!prev) return;
    const p = utcParts(new Date());
    const targets: Array<[string, number]> = [
      [`backup_d_${p.ymd}`, 90 * DAY_SEC],
      [`backup_h_${p.ymd}T${p.hh}`, 7 * DAY_SEC],
    ];
    for (const [key, ttl] of targets) {
      const exists = await env.ASSOCIATION_DB.get(key, 'text');
      if (!exists) await env.ASSOCIATION_DB.put(key, prev, { expirationTtl: ttl });
    }
  } catch (err) {
    // 備份失敗不能擋住正常儲存
    console.warn('⚠️ [Backup] 自動備份失敗，仍繼續儲存:', err);
  }
}

/** 做一份手動快照（刪除／重設／匯入／還原之前呼叫）。失敗不丟錯，回傳 null。 */
export async function createBackupSnapshot(env: WorkerEnv | undefined, label: string): Promise<string | null> {
  if (!isKVBound(env)) return null;
  try {
    const prev = await env.ASSOCIATION_DB.get(KV_KEY, 'text');
    if (!prev) return null;
    const safeLabel = (label || 'manual').toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').slice(0, 40) || 'manual';
    const p = utcParts(new Date());
    const key = `backup_m_${p.ymd}T${p.hms}Z_${safeLabel}`;
    await env.ASSOCIATION_DB.put(key, prev, { expirationTtl: 90 * DAY_SEC });
    return key;
  } catch (err) {
    console.warn('⚠️ [Backup] 建立快照失敗:', err);
    return null;
  }
}

export interface BackupInfo {
  key: string;
  kind: 'daily' | 'hourly' | 'manual';
  label: string;
  iso: string; // UTC 時間（ISO 格式）
}

function describeBackup(key: string): BackupInfo | null {
  let m = key.match(/^backup_d_(\d{4})(\d{2})(\d{2})$/);
  if (m) return { key, kind: 'daily', label: '當天第一次修改前', iso: `${m[1]}-${m[2]}-${m[3]}T00:00:00Z` };
  m = key.match(/^backup_h_(\d{4})(\d{2})(\d{2})T(\d{2})$/);
  if (m) return { key, kind: 'hourly', label: '該小時第一次修改前', iso: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:00:00Z` };
  m = key.match(/^backup_m_(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z_([a-z0-9-]+)$/);
  if (m) return { key, kind: 'manual', label: m[7], iso: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` };
  return null;
}

/** 列出所有備份，新的在前。 */
export async function listBackups(env: WorkerEnv | undefined): Promise<BackupInfo[]> {
  if (!isKVBound(env) || typeof env.ASSOCIATION_DB.list !== 'function') return [];
  const out: BackupInfo[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    const res = await env.ASSOCIATION_DB.list({ prefix: 'backup_', limit: 1000, cursor });
    for (const k of res.keys) {
      const info = describeBackup(k.name);
      if (info) out.push(info);
    }
    if (res.list_complete || !res.cursor) break;
    cursor = res.cursor;
  }
  return out.sort((a, b) => b.iso.localeCompare(a.iso));
}

/** 還原指定備份。還原前會先把目前的資料再備份一份，所以還原也能反悔。 */
export async function restoreBackup(env: WorkerEnv | undefined, key: string): Promise<void> {
  if (!isKVBound(env)) throw new Error('尚未綁定 Cloudflare KV，無法還原');
  if (!BACKUP_KEY_RE.test(key)) throw new Error('備份編號格式不正確');
  const text = await env.ASSOCIATION_DB.get(key, 'text');
  if (!text) throw new Error('找不到這份備份（可能已超過保留期限）');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('這份備份的內容無法讀取');
  }
  if (!isValidDatabase(parsed)) throw new Error('這份備份的資料結構不完整，已拒絕還原');
  await createBackupSnapshot(env, 'before-restore');
  await env.ASSOCIATION_DB.put(KV_KEY, JSON.stringify(parsed, null, 2));
  memoryWorkerDb = parsed;
}
