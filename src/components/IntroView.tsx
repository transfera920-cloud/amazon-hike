import React, { useState } from 'react';
import { PageTextBlock } from './PageTextBlock.js';
import { ArrowLeft, BookOpen, ChevronRight, Calendar, ExternalLink } from 'lucide-react';
import { normalizeUrl } from '../utils/url.js';
import { isFormalChapterSlug } from '../utils/activitySeo.js';
import { INTRO_TOC_GROUPS, INTRO_TOC_OTHER, chapterNumber, splitLeadAndRest } from '../utils/tocGroups.js';
import { TocNav, type TocEntry } from './TocNav.js';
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


const INTRO_FAQS: { q: string; a: React.ReactNode }[] = [
  { q: '登山新手第一次上山，要先學什麼？', a: <>先學觀念與規劃，不是先買裝備。順序是：選適合的路線、看懂天氣、準備基本裝備、留守回報、知道迷路與高山症怎麼處理。裝備買錯可以換，判斷錯了會出事。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter01/">登山入門指南</a>、<a className="text-emerald-400 underline underline-offset-2" href="/chapter02/">登山行前規劃</a>。</> },
  { q: '第一次爬山適合去哪裡？', a: <>從低海拔、路況明確、來回時間短的郊山開始，不要第一次就挑戰百岳。先累積體能與經驗，再逐步進階中級山與百岳。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter28/">新手第一次爬山去哪裡</a>。</> },
  { q: '登山新手必備裝備有哪些？', a: <>基本必備：登山鞋、背包、兩截式雨衣、頭燈、充足飲水、行動糧、保暖衣物、手機離線地圖與行動電源。不要穿棉質上衣與牛仔褲，濕了會失溫。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter06/">登山裝備知識</a>。</> },
  { q: '登山新手水要帶多少？背包多重才合理？', a: <>一日郊山飲水約 1.5 至 2 公升，依天氣、路線與個人流汗量調整，寧可多帶不要少帶。背包總重含水量在內，建議不超過體重的五分之一，新手先輕量化，不要背太多不必要的東西，過度負重本身就不安全。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/tool02/">飲水量估算</a>、<a className="text-emerald-400 underline underline-offset-2" href="/tool01/">裝備重量計算器</a>、<a className="text-emerald-400 underline underline-offset-2" href="/chapter38/">安全感陷阱</a>。</> },
  { q: '爬山前一天要準備什麼？', a: <>確認天氣預報、路線與折返時間、交通接駁、申請是否完成、保險是否有效，並把行程留給留守人。裝備前一晚打包檢查，不要出發當天才整理。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter43/">登山行程的安全餘裕</a>、<a className="text-emerald-400 underline underline-offset-2" href="/chapter15/">登山法規與申請</a>。</> },
  { q: '登山需要保險與申請嗎？', a: <>需要。入山入園申請要合法完成，登山險要保，領隊證照要確認。申請與保險不是形式，是出事時救援與理賠的依據。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter15/">登山法規與申請</a>、<a className="text-emerald-400 underline underline-offset-2" href="/tool25/">登山險最低保額查詢</a>。</> },
  { q: '天氣預報說會下雨，還可以出發嗎？', a: <>不要只看降雨量。風速、溫度、濕度、日長時間與隊員耐受程度都要一起看。預報其實很準，是看解讀功力；即時天候系統性連續不佳，就撤退。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter04/">登山氣象判讀</a>、<a className="text-emerald-400 underline underline-offset-2" href="/chapter41/">Windy 圖層教學手冊</a>。</> },
  { q: '行程要怎麼安排才不會太趕？', a: <>一天規劃的時間不應該超過日長，甚至更短；每天行走時間應該平均，預留交通接駁、休息與備援。細節請看<a className="text-emerald-400 underline underline-offset-2" href="/chapter43/">登山行程的安全餘裕</a>。</> },
  { q: '什麼是留守人？一定要有嗎？', a: <>要。留守人是山下固定接收回報、判斷是否啟動救援的人，不是等消息的人。出發前把路線、宿點、折返時間與隊員名單留給留守人，定時或到營地回報。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter23/">登山留守人不是等消息的人</a>。</> },
  { q: '登山迷路怎麼辦？', a: <>先停下來，不要亂走。確認位置、保暖、保留電力，依 STOP 原則處理，並聯絡留守人或求援。迷路從以為自己還在正確路線上就開始了。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter26/">登山迷路完整教學指南</a>、<a className="text-emerald-400 underline underline-offset-2" href="/chapter26/ch-15/">STOP 迷途應變原則</a>。</> },
  { q: '山上覺得很冷、發抖，需要注意什麼？', a: <>失溫不見得是因為冷，是因為濕。濕了、冷了要主動跟領隊說，不要等。處理越早越好，請看<a className="text-emerald-400 underline underline-offset-2" href="/chapter42/">失溫要命的不是冷，是沒人發現</a>。</> },
  { q: '高山症有什麼症狀？怎麼辦？', a: <>頭痛、噁心、食慾不振、睡不好、力不從心，都可能是高山症。力不從心幾乎都是高反，不要硬撐。走不動、原因不明，一律以高山症論定，立即啟動專業救援並評估下撤。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter40/">高山症怎麼辦</a>、<a className="text-emerald-400 underline underline-offset-2" href="/chapter27/">高度適應與高山反應</a>。</> },
  { q: '新手第一次過夜要準備什麼？', a: <>第一次過夜建議選有山屋的路線，降低風險；或路況明確的營地。必備帳篷或山屋睡袋、保暖衣物、頭燈、充足飲水與糧食。乾衣物與睡袋保持乾燥最重要，濕了會失溫，睡袋與乾衣物要防水打包。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter33/">帳篷返潮的原理與預防</a>、<a className="text-emerald-400 underline underline-offset-2" href="/chapter34/">登山帳篷搭設</a>、<a className="text-emerald-400 underline underline-offset-2" href="/chapter31/">登山睡眠</a>。</> },
  { q: '跟團跟自組隊哪個比較安全？', a: <>安全不在形式，在判斷。合格領隊帶隊、行程留給留守人、隊員能力與路線匹配，才是安全關鍵。自組隊若無人負責判斷與撤退決策，風險更高。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter38/">安全感陷阱</a>、<a className="text-emerald-400 underline underline-offset-2" href="/chapter21/">登山領隊訓練與隊伍管理</a>。</> },
  { q: '登山鞋一定要買很貴的嗎？', a: <>不用買最貴，要買合腳、防滑、包覆足夠的。價格不是安全保證，合腳與抓地力才是；新鞋不要第一次上山就穿，先在平地與郊山試走。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter06/">登山裝備知識</a>。</> },
  { q: '登山有什麼不能穿的衣服？', a: <>不要穿棉質上衣與牛仔褲，濕了不易乾、會失溫。選排汗快乾的化纖或羊毛衣物，兩截式雨衣與保暖層必帶。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter24/">登山裝備防潮與乾燥管理</a>、<a className="text-emerald-400 underline underline-offset-2" href="/chapter42/">失溫要命的不是冷，是沒人發現</a>。</> },
  { q: '新手可以自己一個人爬山嗎？', a: <>不建議。先跟有經驗的山友或合格領隊累積經驗，學判斷，再評估獨攀。安全感不等於安全，有裝備、有手機，不代表有判斷力。延伸閱讀：<a className="text-emerald-400 underline underline-offset-2" href="/chapter38/">安全感陷阱</a>。</> },
];

const IntroFaq: React.FC = () => (
  <section aria-label="常見問題" className="my-6">
    <h2 className="text-lg font-bold text-neutral-100 mb-4">常見問題</h2>
    <div className="space-y-5">
      {INTRO_FAQS.map((f) => (
        <div key={f.q}>
          <h3 className="text-base font-bold text-neutral-100 mb-1.5">{f.q}</h3>
          <p className="text-sm text-neutral-300 leading-relaxed">{f.a}</p>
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


