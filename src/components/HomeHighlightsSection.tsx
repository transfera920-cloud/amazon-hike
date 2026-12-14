import React from 'react';
import { Play } from 'lucide-react';
import type { HighlightItem } from '../types.js';
import { pickLatestHighlights } from '../utils/homeHighlights.js';

interface HomeHighlightsSectionProps {
  highlights?: HighlightItem[];
}

/**
 * 首頁「最新活動花絮」：最近 3 支影片的縮圖＋標題，點了前往花絮頁觀看。
 * 這裡只放縮圖、不載入 YouTube 播放器，所以不會拖慢首頁。
 * 同樣的內容也由 Worker 注入首頁原始 HTML（見 server/worker.ts 的 buildHomeHighlightsHtml）。
 */
export const HomeHighlightsSection: React.FC<HomeHighlightsSectionProps> = ({ highlights }) => {
  const items = pickLatestHighlights(highlights);
  if (items.length === 0) return null;

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pb-4" data-home-highlights>
      <section className="border-t border-neutral-800 pt-8 mt-8">
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <h2 className="text-lg sm:text-xl font-bold text-neutral-100">最新活動花絮</h2>
          <a
            href="/highlights"
            className="text-sm text-emerald-400 hover:text-emerald-300 underline underline-offset-2 whitespace-nowrap"
          >
            看全部花絮
          </a>
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {items.map((item) => (
            <li key={item.id}>
              <a
                href="/highlights"
                className="group block h-full border border-neutral-800 rounded bg-neutral-900/40 overflow-hidden hover:border-emerald-700/70 focus:outline-none focus-visible:border-emerald-500 transition-colors"
              >
                <div className="relative aspect-video w-full bg-black overflow-hidden">
                  <img
                    src={item.thumbnail}
                    alt={`${item.title}（活動花絮影片縮圖）`}
                    width={480}
                    height={360}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="flex items-center justify-center w-11 h-11 rounded-full bg-black/60 text-white group-hover:bg-emerald-600/90 transition-colors">
                      <Play size={18} fill="currentColor" aria-hidden="true" />
                    </span>
                  </span>
                </div>
                <div className="p-3">
                  <h3 className="text-sm font-bold text-neutral-100 leading-snug">{item.title}</h3>
                  {item.uploadDate && (
                    <time dateTime={item.uploadDate} className="block mt-1 text-xs text-neutral-500">
                      {item.uploadDate}
                    </time>
                  )}
                </div>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
