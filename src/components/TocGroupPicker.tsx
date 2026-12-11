import React from 'react';
import type { TocGroupDef } from '../utils/tocGroups.js';

interface Props {
  name: string;
  groups: TocGroupDef[];
  value?: string;
  onChange: (value: string) => void;
  otherLabel: string;
}

/** 後台「目錄分類」單選：自動 / 各分類 */
export const TocGroupPicker: React.FC<Props> = ({ name, groups, value, onChange, otherLabel }) => (
  <div>
    <span className="block text-neutral-300 font-medium mb-1">
      目錄分類（前台「目錄」依此分組；選「自動」會依預設對應分類，對不到會放在「{otherLabel}」）
    </span>
    <div className="flex flex-wrap gap-x-4 gap-y-1.5" role="radiogroup" aria-label="目錄分類">
      {[{ title: '', label: '自動' }, ...groups.map((g) => ({ title: g.title, label: g.title }))].map((opt) => (
        <label key={opt.title || 'auto'} className="inline-flex items-center gap-1.5 text-neutral-300 cursor-pointer">
          <input
            type="radio"
            name={name}
            checked={(value || '') === opt.title}
            onChange={() => onChange(opt.title)}
            className="border-neutral-700 text-emerald-600 focus:ring-0"
          />
          <span>{opt.label}</span>
        </label>
      ))}
    </div>
  </div>
);
