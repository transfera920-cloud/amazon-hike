import type { HighlightItem } from '../types.js';
import { getYouTubeVideoId } from './url.js';

/** 首頁「最新活動花絮」顯示的影片數量 */
export const HOME_HIGHLIGHT_COUNT = 3;

export interface HomeHighlight {
  id: string;
  videoId: string;
  title: string;
  uploadDate: string;
  thumbnail: string;
}

/** YouTube 縮圖（hqdefault 一定存在；比 maxresdefault 穩定） */
export function youtubeThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * 挑出首頁要顯示的花絮：已啟用、有標題、網址能解析出 YouTube 影片 ID。
 * 有日期的依日期新到舊排在前面，沒日期的依後台排序序號排在後面。
 * 前台元件與 Worker 的初始 HTML 共用這支，確保兩邊內容一致。
 */
export function pickLatestHighlights(
  list: HighlightItem[] | undefined,
  limit: number = HOME_HIGHLIGHT_COUNT
): HomeHighlight[] {
  const isDate = (s?: string) => /^\d{4}-\d{2}-\d{2}$/.test((s || '').trim());
  return (list || [])
    .filter((h) => h.enabled && (h.title || '').trim() && getYouTubeVideoId(h.youtubeUrl))
    .slice()
    .sort((a, b) => {
      const da = isDate(a.uploadDate) ? a.uploadDate!.trim() : '';
      const db = isDate(b.uploadDate) ? b.uploadDate!.trim() : '';
      if (da && db && da !== db) return db.localeCompare(da);
      if (da && !db) return -1;
      if (!da && db) return 1;
      return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    })
    .slice(0, limit)
    .map((h) => {
      const videoId = getYouTubeVideoId(h.youtubeUrl)!;
      return {
        id: h.id,
        videoId,
        title: (h.title || '').trim(),
        uploadDate: isDate(h.uploadDate) ? h.uploadDate!.trim() : '',
        thumbnail: youtubeThumbnail(videoId),
      };
    });
}
