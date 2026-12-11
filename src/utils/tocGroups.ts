/**
 * 登山入門目錄的分類。
 * - 後台編輯登山入門項目時，勾選「目錄分類」會存成 IntroItem.tocGroup（值 = 下面的 title）。
 * - 沒有勾選的項目，改用 nums（網址 /chapterNN/ 的編號）當預設分類；都對不到就放「其他專文」。
 */
export const TOC_GROUPS: { title: string; nums: number[] }[] = [
  { title: '入門與規劃', nums: [1, 2, 15, 25, 28] },
  { title: '地圖・氣象・導航', nums: [3, 4, 5, 12, 13, 26] },
  { title: '裝備・體能・技巧', nums: [6, 7, 16, 24, 33, 34, 37] },
  { title: '風險與應變', nums: [9, 10, 11, 19, 35, 38] },
  { title: '隊伍與領隊', nums: [8, 17, 20, 21, 22, 23] },
  { title: '健康與補給', nums: [14, 18, 27, 29, 30, 31, 32] },
];

export const TOC_OTHER_TITLE = '其他專文';

export function chapterNumber(s: string): number | null {
  const m = (s || '').match(/chapter0*(\d+)/i);
  return m ? Number(m[1]) : null;
}
