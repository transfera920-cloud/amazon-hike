import React from 'react';
import { ChevronDown, ChevronRight, ExternalLink, ListOrdered } from 'lucide-react';
import type { TocGroupDef } from '../utils/tocGroups.js';

export interface TocEntry {
  key: string;
  title: string;
  href: string;
  external?: boolean;
  onClick?: (ev: React.MouseEvent) => void;
  /** 後台勾選的分類名稱（空白 = 自動） */
  group?: string;
  /** 自動分類用的對應值（章節編號或工具名稱） */
  ref?: number | string | null;
}

interface TocNavProps {
  id: string;
  ariaLabel: string;
  groups: TocGroupDef[];
  otherTitle: string;
  entries: TocEntry[];
}

/** 分類目錄：先看後台勾選的分類，沒勾選就依 ref 自動分類，都對不到放最後的「其他」。 */
export const TocNav: React.FC<TocNavProps> = ({ id, ariaLabel, groups, otherTitle, entries }) => {
  if (entries.length === 0) return null;

  const titles = groups.map((g) => g.title);
  const byTitle = new Map<string, TocEntry[]>();
  const rest: TocEntry[] = [];
  for (const e of entries) {
    let title = e.group && titles.includes(e.group) ? e.group : undefined;
    if (!title && e.ref != null) title = groups.find((g) => g.refs.includes(e.ref as number | string))?.title;
    if (!title) {
      rest.push(e);
      continue;
    }
    byTitle.set(title, [...(byTitle.get(title) || []), e]);
  }
  const blocks = titles
    .filter((t) => byTitle.has(t))
    .map((t) => ({ title: t, items: byTitle.get(t)! }));
  if (rest.length > 0) blocks.push({ title: otherTitle, items: rest });

  return (
    <nav aria-label={ariaLabel} className="mb-6 rounded border border-neutral-800 bg-neutral-900/40" id={id}>
      <details open className="group/toc">
        <summary className="flex items-center justify-between gap-2 cursor-pointer select-none px-4 py-3 text-sm font-bold text-neutral-100 hover:text-emerald-400 transition-colors list-none [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2">
            <ListOrdered size={16} className="text-emerald-400" />
            目錄
          </span>
          <ChevronDown size={16} className="text-neutral-500 transition-transform group-open/toc:rotate-180" />
        </summary>
        <div className="px-4 pb-4 pt-1 space-y-5">
          {blocks.map((g) => (
            <div key={g.title}>
              <p className="px-2 mb-1 text-xs font-bold tracking-wide text-emerald-400">{g.title}</p>
              <ol className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-0.5">
                {g.items.map((e) => (
                  <li key={e.key}>
                    <a
                      href={e.href}
                      {...(e.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                      onClick={e.onClick}
                      className="group/link flex items-center justify-between gap-2 rounded px-2 py-1.5 text-sm text-neutral-200 hover:bg-neutral-800/60 hover:text-emerald-400 transition-colors"
                    >
                      <span className="leading-snug underline decoration-neutral-600 decoration-1 underline-offset-4 group-hover/link:decoration-emerald-400/70 transition-colors">
                        {e.title}
                      </span>
                      {e.external ? (
                        <ExternalLink size={13} aria-hidden="true" className="shrink-0 text-neutral-600 group-hover/link:text-emerald-400 transition-colors" />
                      ) : (
                        <ChevronRight size={15} aria-hidden="true" className="shrink-0 text-neutral-600 group-hover/link:text-emerald-400 group-hover/link:translate-x-0.5 transition-all" />
                      )}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </details>
    </nav>
  );
};
