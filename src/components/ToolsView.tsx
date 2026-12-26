import React from 'react';
import { PageTextBlock } from './PageTextBlock.js';
import { ArrowLeft, ArrowRight, ExternalLink, Wrench } from 'lucide-react';
import type { ToolItem } from '../types.js';
import { normalizeToolUrl, isInternalUrl } from '../utils/url.js';
import { TOOL_TOC_GROUPS, TOOL_TOC_OTHER, toolRef, splitLeadAndRest } from '../utils/tocGroups.js';
import { TocNav, type TocEntry } from './TocNav.js';
import { cleanBackendText } from '../data/homeContent.js';

interface ToolsViewProps {
  tools: ToolItem[];
  /** 後台「前台導覽按鈕」的上方說明 */
  introContent?: string;
  /** 後台「前台導覽按鈕」的下方說明 */
  bottomContent?: string;
  onBack: () => void;
}

export const ToolsView: React.FC<ToolsViewProps> = ({ tools, onBack, introContent, bottomContent }) => {
  const { lead: introLead, rest: introRest } = splitLeadAndRest(introContent);
  const tocEntries: TocEntry[] = tools.map((tool) => {
    const url = normalizeToolUrl(tool.url);
    return {
      key: tool.id,
      ref: toolRef(tool.url),
      group: tool.tocGroup,
      title: tool.title,
      href: url || '#',
      external: !isInternalUrl(url),
    };
  });

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6" aria-label="登山工具專區">
      {/* Breadcrumb / Back button */}
      <div className="mb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors py-1"
          id="tools-back-btn"
        >
          <ArrowLeft size={14} />
          <span>回到上一頁</span>
        </button>
      </div>

      {/* Section Title */}
      <div className="border-b border-neutral-800 pb-4 mb-6">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded bg-neutral-900 border border-neutral-800 text-emerald-400">
            <Wrench size={20} />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-neutral-100">
              登山工具與氣象服務
            </h1>
            <p className="text-xs text-neutral-400 mt-0.5">
              高山氣象查詢、入山入園申辦、步道路況與實用數位山林工具
            </p>
          </div>
        </div>
      </div>

      {/* 上方說明：第一段在目錄上方，其餘在目錄下方 */}
      <PageTextBlock text={introLead} position="top" />

      <TocNav
        id="tools-toc"
        ariaLabel="登山工具目錄"
        groups={TOOL_TOC_GROUPS}
        otherTitle={TOOL_TOC_OTHER}
        entries={tocEntries}
      />

      <PageTextBlock text={introRest} position="top" />

      {/* Tools List */}
      {tools.length === 0 ? (
        <div className="p-12 text-center text-xs text-neutral-500 border border-neutral-800 rounded bg-neutral-900/40">
          目前暫無登山工具資料
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tools.map((tool) => {
            const url = normalizeToolUrl(tool.url);
            // 站內工具頁（/tool01/ 等）同分頁開啟；子網域或外部網址才另開分頁
            const internal = isInternalUrl(url);

            return (
              <a
                key={tool.id}
                href={url || '#'}
                {...(internal ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
                className="group border border-neutral-800 rounded bg-neutral-900/40 p-5 hover:border-neutral-700/80 hover:bg-neutral-900/80 transition-all flex flex-col justify-between"
                id={`tool-item-${tool.id}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-bold text-neutral-100 group-hover:text-emerald-400 transition-colors">
                      {cleanBackendText(tool.title)}
                    </h2>
                    {internal ? (
                      <ArrowRight size={14} className="text-neutral-500 group-hover:text-emerald-400 shrink-0 mt-1 transition-colors" />
                    ) : (
                      <ExternalLink size={14} className="text-neutral-500 group-hover:text-emerald-400 shrink-0 mt-1 transition-colors" />
                    )}
                  </div>
                  {tool.description && (
                    <p className="text-xs sm:text-sm text-neutral-400 mt-2 leading-relaxed">
                      {cleanBackendText(tool.description)}
                    </p>
                  )}
                </div>

                <div className="pt-4 mt-2 border-t border-neutral-800/60 flex items-center text-xs font-semibold text-emerald-400 group-hover:text-emerald-300">
                  <span>前往工具服務</span>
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
