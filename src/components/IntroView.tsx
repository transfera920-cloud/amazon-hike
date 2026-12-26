import React, { useState } from 'react';
import { PageTextBlock } from './PageTextBlock.js';
import { ArrowLeft, BookOpen, ChevronRight, Calendar, ExternalLink } from 'lucide-react';
import { normalizeUrl } from '../utils/url.js';
import { isFormalChapterSlug } from '../utils/activitySeo.js';
import { INTRO_TOC_GROUPS, INTRO_TOC_OTHER, chapterNumber, splitLeadAndRest } from '../utils/tocGroups.js';
import { TocNav, type TocEntry } from './TocNav.js';
import type { ChapterItem, IntroItem } from '../types.js';
import { INTRO_FAQS, INTRO_EDUCATION_HEADING, INTRO_EDUCATION_PARAGRAPHS, INTRO_EDUCATION_LINKS } from '../data/introContent.js';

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


const CHECKLIST_ITEMS = [
  '天氣預報看過了，風速、溫度、濕度都確認',
  '路線、折返時間、天黑時間寫下來了',
  '入山入園申請完成，登山險有效',
  '行程留給留守人，回報時間約定好了',
  '裝備檢查：登山鞋、兩截式雨衣、頭燈、保暖衣物',
  '飲水、行動糧、備用糧食足夠',
  '手機離線地圖下載，行動電源充飽',
  '隊員能力與健康狀況確認，不舒服要主動說',
];

const InteractiveChecklist: React.FC = () => {
  const [checked, setChecked] = useState<boolean[]>(() => CHECKLIST_ITEMS.map(() => false));
  const done = checked.filter(Boolean).length;
  return (
    <section aria-label="出發前檢核表" className="my-6 border border-neutral-800 rounded bg-neutral-900/40 p-5">
      <h2 className="text-base font-bold text-neutral-100 mb-1">出發前檢核表</h2>
      <p className="text-xs text-neutral-400 mb-3">已完成 {done} / {CHECKLIST_ITEMS.length}</p>
      <ul className="space-y-2">
        {CHECKLIST_ITEMS.map((item, i) => (
          <li key={item}>
            <label className="flex items-start gap-2.5 text-sm text-neutral-300 leading-relaxed cursor-pointer">
              <input
                type="checkbox"
                checked={checked[i]}
                onChange={() => setChecked((prev) => prev.map((v, j) => (j === i ? !v : v)))}
                className="mt-1 h-4 w-4 shrink-0 accent-emerald-500"
              />
              <span className={checked[i] ? 'line-through text-neutral-500' : ''}>{item}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
};



const IntroFaq: React.FC = () => (
  <section aria-label="常見問題" className="my-6">
    <h2 className="text-lg font-bold text-neutral-100 mb-4">常見問題</h2>
    <div className="space-y-5">
      {INTRO_FAQS.map((f) => (
        <div key={f.q}>
          <h3 className="text-base font-bold text-neutral-100 mb-1.5">{f.q}</h3>
          <p className="text-sm text-neutral-300 leading-relaxed">
            {f.a}
            {f.links && f.links.length > 0 && (
              <>延伸閱讀：{f.links.map((l, i) => (
                <React.Fragment key={l.href + l.text}>
                  {i > 0 && '、'}
                  <a className="text-emerald-400 underline underline-offset-2" href={l.href}>{l.text}</a>
                </React.Fragment>
              ))}。</>
            )}
          </p>
        </div>
      ))}
    </div>
  </section>
);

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

  const { lead: introLead, rest: introRest } = splitLeadAndRest(introContent);

  // 頁面更新日期：取章節最新的真實 updatedAt（沒有就不顯示日期）
  const latestUpdated = chapters
    .map((c) => c.updatedAt)
    .filter((d): d is string => /^\d{4}-\d{2}-\d{2}/.test(d || ''))
    .map((d) => d.slice(0, 10))
    .sort()
    .pop();

  // 導讀置頂（pinned）只是後台標記，不影響前台：目錄與卡片列表都會包含它，分類也照後台選的 tocGroup
  const listIntros = intros;

  // 目錄資料：有 chapters 用 chapters，否則用 intros（與下方卡片一致）
  const tocEntries: TocEntry[] = hasChapters
    ? chapters.map((item) => {
        const isFormal = isFormalChapterSlug(item.slug);
        return {
          key: item.id,
          ref: chapterNumber(item.slug),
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
        ref: chapterNumber(item.url),
        group: item.tocGroup,
        title: item.title,
        href: normalizeUrl(item.url) || '#',
        external: true,
      }));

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
            <p className="text-xs text-neutral-500 mt-1">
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
        </div>
      </div>

      {/* 上方說明：第一段（開場）在目錄上方，其餘（學習路線）在目錄下方，讓目錄不被長文字擠到很下面 */}
      <PageTextBlock text={introLead} position="top" />
      {/* 六步驟摘要句（code 固定，GEO 引用用） */}
      <section aria-label="六步驟摘要" className="my-6 border border-neutral-800 rounded bg-neutral-900/40 p-5">
        <h2 className="text-base font-bold text-neutral-100 mb-3">六步驟摘要</h2>
        <ul className="space-y-2 text-sm text-neutral-300 leading-relaxed">
          <li>第一步摘要：多數山域意外在出發前就埋下伏筆，行前規劃是最重要的風險控制。</li>
          <li>第二步摘要：地圖決定你在哪裡，天氣決定你該不該出發、何時撤退。</li>
          <li>第三步摘要：裝備、水源與體能準備越充分，山上能做的選擇越多。</li>
          <li>第四步摘要：山上風險多半來自時間、判斷與團隊決策，不只是技術。</li>
          <li>第五步摘要：迷路從以為自己還在正確路線上就開始，先停下來再判斷。</li>
          <li>第六步摘要：求援、通訊與申請出發前備妥，意外時才有餘裕應變。</li>
        </ul>
      </section>

      {/* 登山教育段落：與 worker prerender 同一份資料（src/data/introContent.ts） */}
      <section aria-label="登山教育" className="my-6 border border-neutral-800 rounded bg-neutral-900/40 p-5">
        <h2 className="text-base font-bold text-neutral-100 mb-3">{INTRO_EDUCATION_HEADING}</h2>
        {INTRO_EDUCATION_PARAGRAPHS.map((para) => (
          <p key={para.slice(0, 12)} className="text-sm text-neutral-300 leading-relaxed mb-3">{para}</p>
        ))}
        <p className="text-sm text-neutral-300 leading-relaxed">
          延伸閱讀：{INTRO_EDUCATION_LINKS.map((l, i) => (
            <React.Fragment key={l.href}>
              {i > 0 && '、'}
              <a className="text-emerald-400 underline underline-offset-2" href={l.href}>{l.text}</a>
            </React.Fragment>
          ))}。
        </p>
      </section>

      {/* 目錄：與下方卡片同一份後台資料，後台新增／排序後自動更新 */}
      <TocNav
        id="intro-toc"
        ariaLabel="登山入門目錄"
        groups={INTRO_TOC_GROUPS}
        otherTitle={INTRO_TOC_OTHER}
        entries={tocEntries}
      />

      <PageTextBlock text={introRest} position="top" />


      {/* Chapters / Articles List */}
      {!hasChapters && listIntros.length === 0 ? (
        <div className="p-12 text-center text-xs text-neutral-500 border border-neutral-800 rounded bg-neutral-900/40">
          目前暫無登山入門專文資料
        </div>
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

      {(() => {
        const text = bottomContent || '';
        const start = text.indexOf('## 出發前檢核表');
        const end = text.indexOf('## 常見問題');
        if (start >= 0 && end > start) {
          return (
            <>
              <PageTextBlock text={text.slice(0, start)} position="bottom" />
              <InteractiveChecklist />
              <IntroFaq />
            </>
          );
        }
        return <PageTextBlock text={bottomContent} position="bottom" />;
      })()}
    </main>
  );
};


