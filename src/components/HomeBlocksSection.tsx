import React from 'react';
import type { HomeBlockItem } from '../types.js';
import { renderLinkedText, renderParagraph } from './PageTextBlock.js';
import { cleanBackendText, ensureHomeRefundFaq } from '../data/homeContent.js';

interface HomeBlocksSectionProps {
  blocks?: HomeBlockItem[];
}

/**
 * 首頁行事曆下方的「內容區塊」（後台「首頁區塊管理」可新增、編輯、排序、停用）。
 * 標題為 H2；內文以空白行分段，支援 [文字](網址) 連結。
 * 同樣的內容也由 Worker 注入首頁原始 HTML，搜尋引擎不必執行 JavaScript 就能讀到。
 */
export const HomeBlocksSection: React.FC<HomeBlocksSectionProps> = ({ blocks }) => {
  const list = (blocks || [])
    .filter((b) => b.enabled && (b.title || '').trim() && (b.content || '').trim())
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  if (list.length === 0) return null;

  // 頁面更新日期：取上述區塊最新的真實 updatedAt（沒有就不顯示）；Worker 的初始 HTML 與結構化資料用同一個日期
  const latestUpdated = list
    .map((b) => b.updatedAt)
    .filter((d): d is string => /^\d{4}-\d{2}-\d{2}/.test(d || ''))
    .map((d) => d.slice(0, 10))
    .sort()
    .pop();

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pb-12" data-home-blocks>
      {list.map((block) => {
        const paragraphs = ensureHomeRefundFaq(block.content)
          .replace(/\r\n?/g, '\n')
          .split(/\n\s*\n/)
          .map((p) => p.trim())
          .filter(Boolean);
        return (
          <section key={block.id} className="border-t border-neutral-800 pt-8 mt-8 first:mt-0">
            <h2 className="text-lg sm:text-xl font-bold text-neutral-100 mb-4">{cleanBackendText(block.title)}</h2>
            <div className="space-y-3 text-sm sm:text-base leading-relaxed text-neutral-300">
              {paragraphs.map((p, i) => (
                renderParagraph(p, i, { className: "whitespace-pre-line", levelOffset: 1 })
              ))}
            </div>
          </section>
        );
      })}
      <p className="mt-8 text-xs text-neutral-500">
        林裕彥（亞馬遜國家山岳協會領隊）整理
        {latestUpdated && (
          <>
            ｜更新日期：<time dateTime={latestUpdated}>{latestUpdated}</time>
          </>
        )}
        ｜
        <a href="/about/" className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2">
          關於協會與作者資歷
        </a>
      </p>
    </div>
  );
};
