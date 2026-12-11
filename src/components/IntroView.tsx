import React from 'react';
import { PageTextBlock } from './PageTextBlock.js';
import { ArrowLeft, BookOpen, ChevronDown, ChevronRight, Calendar, ExternalLink, ListOrdered } from 'lucide-react';
import { normalizeUrl } from '../utils/url.js';
import { isFormalChapterSlug } from '../utils/activitySeo.js';
import type { ChapterItem, IntroItem } from '../types.js';

interface IntroViewProps {
  chapters?: ChapterItem[];
  intros?: IntroItem[];
  /** 後台「前台導覽按鈕」的上方說明 */
  introContent?: string;
  /** 後台「前台導覽按鈕」的下方說明 */
  bottomContent?: string;
  onBack: () => void;
  onSelectChapter?: (slug: string) => void;
}

/** 只允許站內連結（/ 開頭或 https://amazon-hike.com），避免導讀內文被塞入外部或危險連結 */
function isSafeGuideHref(href: string): boolean {
  return /^\/(?!\/)/.test(href) || /^https:\/\/amazon-hike\.com(\/|$)/i.test(href);
}

/** 將導讀內文中的 [文字](網址) 轉為連結，其餘維持純文字（不使用 dangerouslySetInnerHTML） */
function renderGuideParagraph(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    if (isSafeGuideHref(m[2])) {
      nodes.push(
        <a
          key={`g-${i++}`}
          href={m[2]}
          className="text-emerald-400 underline underline-offset-2 hover:text-emerald-300"
        >
          {m[1]}
        </a>
      );
    } else {
      nodes.push(m[1]);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/**
 * 目錄分類：數字 = 章節編號（網址 /chapterNN/ 的 NN）。
 * 新增章節後，把編號加進對應分類即可；沒列進任何分類的會自動出現在最後的「其他專文」。
 */
const TOC_GROUPS: { title: string; nums: number[] }[] = [
  { title: '入門與規劃', nums: [1, 2, 15, 25, 28] },
  { title: '地圖・氣象・導航', nums: [3, 4, 5, 12, 13, 26] },
  { title: '裝備・體能・技巧', nums: [6, 7, 16, 24, 33, 34, 37] },
  { title: '風險與應變', nums: [9, 10, 11, 19, 35, 38] },
  { title: '隊伍與領隊', nums: [8, 17, 20, 21, 22, 23] },
  { title: '健康與補給', nums: [14, 18, 27, 29, 30, 31, 32] },
];

function chapterNumber(s: string): number | null {
  const m = (s || '').match(/chapter0*(\d+)/i);
  return m ? Number(m[1]) : null;
}

export const IntroView: React.FC<IntroViewProps> = ({
  chapters = [],
  intros = [],
  onBack,
  onSelectChapter,
  introContent,
  bottomContent,
}) => {
  // Prefer chapters if available, otherwise fallback to intros if any
  const hasChapters = chapters.length > 0;

  // 導讀置頂：pinned 的項目獨立顯示在最上方，不放入一般卡片列表
  const pinnedIntros = intros.filter((i) => i.pinned);
  const listIntros = intros.filter((i) => !i.pinned);

  // 目錄資料：有 chapters 用 chapters，否則用 intros（與下方卡片一致）
  const tocEntries = hasChapters
    ? chapters.map((item) => {
        const isFormal = isFormalChapterSlug(item.slug);
        return {
          key: item.id,
          num: chapterNumber(item.slug),
          title: item.title,
          href: isFormal ? `/${item.slug.toLowerCase()}/` : `/intro/${item.slug}`,
          external: false,
          onClick: isFormal
            ? undefined
            : (ev: React.MouseEvent) => {
                ev.preventDefault();
                if (onSelectChapter) onSelectChapter(item.slug);
                else window.location.pathname = `/intro/${item.slug}`;
              },
        };
      })
    : listIntros.map((item) => ({
        key: item.id,
        num: chapterNumber(item.url),
        title: item.title,
        href: normalizeUrl(item.url) || '#',
        external: true,
        onClick: undefined as ((ev: React.MouseEvent) => void) | undefined,
      }));

  const tocGroups = (() => {
    const used = new Set<string>();
    const out = TOC_GROUPS.map((g) => {
      const items = g.nums
        .map((n) => tocEntries.find((e) => e.num === n && !used.has(e.key)))
        .filter((e): e is (typeof tocEntries)[number] => !!e);
      items.forEach((e) => used.add(e.key));
      return { title: g.title, items };
    }).filter((g) => g.items.length > 0);
    const rest = tocEntries.filter((e) => !used.has(e.key));
    if (rest.length > 0) out.push({ title: '其他專文', items: rest });
    return out;
  })();

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6" aria-label="登山入門專區">
      {/* Breadcrumb / Back button (回到上一層) */}
      <div className="mb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors py-1"
          id="intro-back-btn"
        >
          <ArrowLeft size={14} />
          <span>回到上一頁</span>
        </button>
      </div>

      {/* Section Title */}
      <div className="border-b border-neutral-800 pb-4 mb-6">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded bg-neutral-900 border border-neutral-800 text-emerald-400">
            <BookOpen size={20} />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-neutral-100">
              登山入門
            </h1>
            <p className="text-xs text-neutral-400 mt-0.5">
              高山健行觀念、裝備配置與山林實用常識專題指南（共 {chapters.length || listIntros.length} 講）
            </p>
          </div>
        </div>
      </div>

      <PageTextBlock text={introContent} position="top" />

      {/* 導讀（置頂） */}
      {pinnedIntros.map((guide) => {
        const paragraphs = (guide.content || guide.description || '')
          .split(/\n{2,}/)
          .map((t) => t.trim())
          .filter(Boolean);
        return (
          <section
            key={guide.id}
            id={`intro-guide-${guide.id}`}
            aria-label="登山入門導讀"
            className="mb-6 rounded border border-emerald-900/60 bg-emerald-950/20 p-5 sm:p-6"
          >
            <h2 className="text-base sm:text-lg font-bold text-emerald-300 mb-3">
              {guide.title}
            </h2>
            <div className="space-y-3 text-sm text-neutral-300 leading-relaxed">
              {paragraphs.map((para, idx) => (
                <p key={idx} className="whitespace-pre-line">
                  {renderGuideParagraph(para)}
                </p>
              ))}
            </div>
            {guide.url && (
              <a
                href={normalizeUrl(guide.url) || '#'}
                className="inline-flex items-center gap-1 mt-4 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
              >
                <span>延伸閱讀</span>
                <ChevronRight size={14} />
              </a>
            )}
          </section>
        );
      })}

      {/* 目錄：與下方卡片同一份後台資料，後台新增／排序後自動更新 */}
      {tocEntries.length > 0 && (
        <nav
          aria-label="登山入門目錄"
          className="mb-6 rounded border border-neutral-800 bg-neutral-900/40"
          id="intro-toc"
        >
          <details open className="group/toc">
            <summary className="flex items-center justify-between gap-2 cursor-pointer select-none px-4 py-3 text-sm font-bold text-neutral-100 hover:text-emerald-400 transition-colors list-none [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-2">
                <ListOrdered size={16} className="text-emerald-400" />
                目錄
              </span>
              <ChevronDown size={16} className="text-neutral-500 transition-transform group-open/toc:rotate-180" />
            </summary>
            <div className="px-4 pb-4 pt-1 space-y-5">
              {tocGroups.map((g) => (
                <div key={g.title}>
                  <p className="px-2 mb-1 text-xs font-bold tracking-wide text-emerald-400">{g.title}</p>
                  <ol className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-0.5">
                    {g.items.map((e) => (
                      <li key={e.key}>
                        <a
                          href={e.href}
                          {...(e.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                          onClick={e.onClick}
                          className="block rounded px-2 py-1.5 text-sm text-neutral-300 hover:bg-neutral-800/60 hover:text-emerald-400 transition-colors"
                        >
                          <span className="leading-snug">{e.title}</span>
                        </a>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </details>
        </nav>
      )}

      {/* Chapters / Articles List */}
      {!hasChapters && listIntros.length === 0 ? (
        pinnedIntros.length > 0 ? null : (
        <div className="p-12 text-center text-xs text-neutral-500 border border-neutral-800 rounded bg-neutral-900/40">
          目前暫無登山入門專文資料
        </div>
        )
      ) : hasChapters ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {chapters.map((item) => {
            const isFormal = isFormalChapterSlug(item.slug);
            const href = isFormal ? `/${item.slug.toLowerCase()}/` : `/intro/${item.slug}`;

            return (
              <a
                key={item.id}
                href={href}
                onClick={(e) => {
                  if (isFormal) {
                    return;
                  }
                  e.preventDefault();
                  if (onSelectChapter) {
                    onSelectChapter(item.slug);
                  } else {
                    window.location.pathname = `/intro/${item.slug}`;
                  }
                }}
                className="group border border-neutral-800 rounded bg-neutral-900/40 p-5 hover:border-neutral-700/80 hover:bg-neutral-900/80 transition-all flex flex-col justify-between cursor-pointer"
                id={`chapter-card-${item.slug}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-bold text-neutral-100 group-hover:text-emerald-400 transition-colors">
                      {item.title}
                    </h2>
                    <ChevronRight size={16} className="text-neutral-500 group-hover:text-emerald-400 group-hover:translate-x-0.5 shrink-0 mt-1 transition-all" />
                  </div>
                  {item.description && (
                    <p className="text-xs sm:text-sm text-neutral-400 mt-2 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="pt-4 mt-3 border-t border-neutral-800/60 flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-400 group-hover:text-emerald-300">
                    閱讀完整專文
                  </span>
                  {item.updatedAt && (
                    <span className="text-neutral-500 inline-flex items-center gap-1 font-mono text-[11px]">
                      <Calendar size={11} />
                      {item.updatedAt}
                    </span>
                  )}
                </div>
              </a>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {listIntros.map((item) => {
            const url = normalizeUrl(item.url);
            return (
              <a
                key={item.id}
                href={url || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="group border border-neutral-800 rounded bg-neutral-900/40 p-5 hover:border-neutral-700/80 hover:bg-neutral-900/80 transition-all flex flex-col justify-between"
                id={`intro-item-${item.id}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-bold text-neutral-100 group-hover:text-emerald-400 transition-colors">
                      {item.title}
                    </h2>
                    <ExternalLink size={14} className="text-neutral-500 group-hover:text-emerald-400 shrink-0 mt-1 transition-colors" />
                  </div>
                  {item.description && (
                    <p className="text-xs sm:text-sm text-neutral-400 mt-2 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="pt-4 mt-2 border-t border-neutral-800/60 flex items-center text-xs font-semibold text-emerald-400 group-hover:text-emerald-300">
                  <span>閱讀完整專文</span>
                </div>
              </a>
            );
          })}
        </div>
      )}

      <PageTextBlock text={bottomContent} position="bottom" />
    </main>
  );
};


