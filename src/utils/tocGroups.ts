/**
 * 目錄分類設定（登山入門 /intro、登山工具 /tools 共用）。
 * - 後台編輯項目時勾選「目錄分類」，會存成 tocGroup（值 = 下面的 title）。
 * - 沒勾選（自動）的項目，改用 refs 對應：
 *     入門：網址 /chapterNN/ 的編號（數字）
 *     工具：站內 toolNN（例如 'tool01'），或外部/子網域的網站名稱（例如 'sos.amazon-hike.com'）
 *   都對不到就放「其他專文／其他工具」。
 */
export interface TocGroupDef {
  title: string;
  refs: (number | string)[];
}

export const INTRO_TOC_GROUPS: TocGroupDef[] = [
  { title: '入門與規劃', refs: [1, 2, 15, 25, 28] },
  { title: '地圖・氣象・導航', refs: [3, 4, 5, 12, 13, 26] },
  { title: '裝備・體能・技巧', refs: [6, 7, 16, 24, 33, 34, 37] },
  { title: '風險與應變', refs: [9, 10, 11, 19, 35, 38] },
  { title: '隊伍與領隊', refs: [8, 17, 20, 21, 22, 23] },
  { title: '健康與補給', refs: [14, 18, 27, 29, 30, 31, 32] },
];
export const INTRO_TOC_OTHER = '其他專文';

export const TOOL_TOC_GROUPS: TocGroupDef[] = [
  { title: '裝備・補給計算', refs: ['tool01', 'tool02', 'tool09', 'tool10', 'tool11'] },
  { title: '行程・撤退決策', refs: ['tool03', 'tool04', 'tool05', 'tool07', 'tool13', 'tool14'] },
  { title: '氣象・路況', refs: ['tool06', 'tool39', 'tool26', 'stations.amazon-hike.com'] },
  {
    title: '地圖・路線',
    refs: [
      'tool08',
      'tool15',
      'sunriver-map-database.ai.studio',
      'ranger.suann.net',
      'twmap.happyman.idv.tw',
    ],
  },
  {
    title: '通訊・緊急・救援',
    refs: ['tool12', 'tool17', 'tool27', 'sos.amazon-hike.com', 'refuge.amazon-hike.com'],
  },
  {
    title: '交通・住宿・生活',
    refs: ['shuttle.amazon-hike.com', 'transfer.amazon-hike.com', 'traffic.amazon-hike.com', 'tool28', 'tool36'],
  },
  { title: '法規・保險・團務', refs: ['violations.amazon-hike.com', 'tool25', 'tool16'] },
  {
    title: '資料・統計',
    refs: ['rate.amazon-hike.com', 'accident.amazon-hike.com', 'indigenous.amazon-hike.com'],
  },
];
export const TOOL_TOC_OTHER = '其他工具';

/** 網址 /chapterNN/ → 數字 NN */
export function chapterNumber(s: string): number | null {
  const m = (s || '').match(/chapter0*(\d+)/i);
  return m ? Number(m[1]) : null;
}

/** 工具網址 → 'toolNN'（站內）或網站名稱（外部／子網域） */
export function toolRef(url: string): string | null {
  const u = (url || '').trim();
  if (!u) return null;
  const m = u.match(/(?:^|\/)tool0*(\d+)(?:\/|$|\*)/i);
  if (m) return `tool${m[1].padStart(2, '0')}`;
  try {
    return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

/** 上方說明：第一段放在目錄上方，其餘放在目錄下方 */
export function splitLeadAndRest(text?: string): { lead: string; rest: string } {
  const paras = (text || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((t) => t.trim())
    .filter(Boolean);
  return { lead: paras[0] || '', rest: paras.slice(1).join('\n\n') };
}
