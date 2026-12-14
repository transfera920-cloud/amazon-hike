import React, { useState } from 'react';
import { Download, RotateCcw, ShieldCheck } from 'lucide-react';

interface BackupInfo {
  key: string;
  kind: 'daily' | 'hourly' | 'manual';
  label: string;
  iso: string;
}

interface BackupPanelProps {
  token: string;
}

const MANUAL_LABELS: Array<[RegExp, string]> = [
  [/^before-delete-/, '刪除資料之前'],
  [/^before-batch-delete/, '批次刪除之前'],
  [/^before-reset-nav/, '重設導覽按鈕之前'],
  [/^before-import/, '批次匯入之前'],
  [/^before-restore/, '還原備份之前'],
];

function describe(b: BackupInfo): { title: string; time: string } {
  const d = new Date(b.iso);
  const taipei = (opts: Intl.DateTimeFormatOptions) =>
    d.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false, ...opts });
  if (b.kind === 'daily') {
    return { title: '每日備份：當天第一次修改前', time: b.iso.slice(0, 10) };
  }
  if (b.kind === 'hourly') {
    return {
      title: '每小時備份：該小時第一次修改前',
      time: taipei({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
    };
  }
  const hit = MANUAL_LABELS.find(([re]) => re.test(b.label));
  return {
    title: hit ? hit[1] : '手動快照',
    time: taipei({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

/**
 * 後台「備份與還原」：
 * - 下載完整備份：把網站資料庫存成 JSON 檔放在自己電腦（不含上傳的圖片與 GPX）。
 * - 還原：每次儲存前系統會自動留存改動前的版本，這裡可以選一份還原；還原前會先把目前的資料再備份一份。
 */
export const BackupPanel: React.FC<BackupPanelProps> = ({ token }) => {
  const [backups, setBackups] = useState<BackupInfo[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [busyKey, setBusyKey] = useState('');

  const auth = { Authorization: `Bearer ${token}` };

  const loadBackups = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/backups', { headers: auth, cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || `讀取失敗 (HTTP ${res.status})`);
      setBackups(json.backups || []);
    } catch (err: any) {
      setMessage({ text: err.message || '讀取備份清單失敗', isError: true });
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async () => {
    setMessage(null);
    try {
      const res = await fetch('/api/admin/export', { headers: auth, cache: 'no-store' });
      if (!res.ok) throw new Error(`下載失敗 (HTTP ${res.status})`);
      const blob = await res.blob();
      const match = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = match ? match[1] : 'amazon-hike-backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage({ text: '已下載備份檔，請存放在自己的電腦或雲端硬碟', isError: false });
    } catch (err: any) {
      setMessage({ text: err.message || '下載備份失敗', isError: true });
    }
  };

  const handleRestore = async (b: BackupInfo) => {
    const { title, time } = describe(b);
    if (!window.confirm(`確定要還原到「${title}（${time}）」嗎？\n\n目前的資料會先自動備份一份，之後仍可再還原回來。`)) return;
    setBusyKey(b.key);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/restore-backup', {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: b.key }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || `還原失敗 (HTTP ${res.status})`);
      window.alert('還原完成，頁面將重新載入。');
      window.location.reload();
    } catch (err: any) {
      setMessage({ text: err.message || '還原失敗', isError: true });
      setBusyKey('');
    }
  };

  return (
    <details
      className="mb-4 border border-neutral-800 rounded bg-neutral-900/40"
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open && backups === null) loadBackups();
      }}
    >
      <summary className="cursor-pointer select-none px-4 py-2.5 text-xs font-medium text-neutral-300 flex items-center gap-2">
        <ShieldCheck size={14} className="text-emerald-400" />
        <span>備份與還原</span>
      </summary>

      <div className="px-4 pb-4 pt-1 space-y-3 text-xs text-neutral-300">
        <p className="leading-relaxed text-neutral-400">
          系統每次儲存前，會自動留下改動前的版本：每天一份（保留 90 天）、每小時一份（保留 7 天），刪除或重設前也會多留一份。
          備份只含網站資料，不含上傳的圖片與 GPX 檔，這兩類請保留原始檔。
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold transition-colors"
          >
            <Download size={13} />
            <span>下載完整備份 (JSON)</span>
          </button>
          <button
            type="button"
            onClick={loadBackups}
            disabled={loading}
            className="px-3 py-1.5 rounded border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 transition-colors"
          >
            {loading ? '讀取中…' : '重新整理清單'}
          </button>
        </div>

        {message && (
          <div className={message.isError ? 'text-rose-300' : 'text-emerald-300'} role="status">
            {message.text}
          </div>
        )}

        {backups !== null && backups.length === 0 && !loading && (
          <p className="text-neutral-500">目前還沒有自動備份。第一次儲存資料後就會出現。</p>
        )}

        {backups !== null && backups.length > 0 && (
          <ul className="divide-y divide-neutral-800 border border-neutral-800 rounded max-h-72 overflow-y-auto">
            {backups.map((b) => {
              const { title, time } = describe(b);
              return (
                <li key={b.key} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <div className="font-medium text-neutral-200">{title}</div>
                    <div className="font-mono text-[11px] text-neutral-500">{time}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestore(b)}
                    disabled={busyKey !== ''}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 transition-colors"
                  >
                    <RotateCcw size={12} />
                    <span>{busyKey === b.key ? '還原中…' : '還原'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </details>
  );
};
