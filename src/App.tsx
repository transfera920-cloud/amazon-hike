import {Moon, RotateCcw, Search, Sun, X} from 'lucide-react';
import {useEffect, useMemo, useState, type KeyboardEvent} from 'react';
import {ContactCard} from './components/ContactCard';
import {EmergencyHero} from './components/EmergencyHero';
import {LocationCard} from './components/LocationCard';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PWAInstallButton} from './components/PWAInstallButton';
import {RescueTemplateCard} from './components/RescueTemplateCard';
import {
  CATEGORIES,
  EMERGENCY_CONTACTS,
  PARK_META,
  type ContactCategory,
  type ParkId,
} from './data';
import type {GeoPosition} from './utils/location';
import {matchesContactSearch} from './utils/phone';

type ThemeMode = 'dark' | 'light';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return window.localStorage.getItem('mountain-emergency-theme') === 'light'
        ? 'light'
        : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [activeParkId, setActiveParkId] = useState<ParkId>('yushan');
  const [selectedRegion, setSelectedRegion] = useState<string>('全部');
  const [selectedRoute, setSelectedRoute] = useState<string>('全部');
  const [selectedCategory, setSelectedCategory] = useState<
    '全部' | ContactCategory
  >('全部');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [position, setPosition] = useState<GeoPosition | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('mountain-emergency-theme', theme);
    } catch {
      // storage unavailable: theme just won't persist
    }

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute(
        'content',
        theme === 'dark' ? '#09090b' : '#fafafa',
      );
    }
  }, [theme]);

  const activePark = useMemo(
    () => PARK_META.find((p) => p.id === activeParkId) ?? PARK_META[0],
    [activeParkId],
  );

  const handleSelectPark = (parkId: ParkId) => {
    setActiveParkId(parkId);
    setSelectedRegion('全部');
    setSelectedRoute('全部');
    setSelectedCategory('全部');
    setSearchQuery('');
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, id: ParkId) => {
    const idx = PARK_META.findIndex((p) => p.id === id);
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % PARK_META.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + PARK_META.length) % PARK_META.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = PARK_META.length - 1;
    if (next < 0) return;
    e.preventDefault();
    handleSelectPark(PARK_META[next].id);
    document.getElementById(`tab-${PARK_META[next].id}`)?.focus();
  };

  const handleResetFilters = () => {
    setSelectedRegion('全部');
    setSelectedRoute('全部');
    setSelectedCategory('全部');
    setSearchQuery('');
  };

  const filteredContacts = useMemo(() => {
    return EMERGENCY_CONTACTS.filter((contact) => {
      if (contact.park !== activePark.name) return false;

      if (selectedRegion !== '全部' && contact.region !== selectedRegion) {
        return false;
      }

      if (selectedRoute !== '全部' && !contact.routes.includes(selectedRoute)) {
        return false;
      }

      if (
        selectedCategory !== '全部' &&
        contact.category !== selectedCategory
      ) {
        return false;
      }

      if (!matchesContactSearch(contact, searchQuery)) {
        return false;
      }

      return true;
    });
  }, [activePark.name, selectedRegion, selectedRoute, selectedCategory, searchQuery]);

  // If current park has 0 results during search, find counts in other parks to help disoriented hikers
  const otherParkMatches = useMemo(() => {
    if (!searchQuery.trim() || filteredContacts.length > 0) return [];
    return PARK_META.filter((p) => p.id !== activeParkId)
      .map((park) => ({
        park,
        count: EMERGENCY_CONTACTS.filter(
          (c) => c.park === park.name && matchesContactSearch(c, searchQuery),
        ).length,
      }))
      .filter((entry) => entry.count > 0);
  }, [activeParkId, filteredContacts.length, searchQuery]);

  const hasActiveFilters =
    selectedRegion !== '全部' ||
    selectedRoute !== '全部' ||
    selectedCategory !== '全部' ||
    searchQuery.trim().length > 0;

  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-100">
      <nav
        aria-label="站內導覽"
        className="border-b border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 text-sm font-semibold sm:px-6">
          <a
            href="https://amazon-hike.com/"
            className="inline-flex min-h-[44px] items-center gap-1 text-zinc-800 hover:text-red-600 dark:text-zinc-200 dark:hover:text-red-400"
          >
            ← 亞馬遜國家山岳協會
          </a>
          <a
            href="https://amazon-hike.com/tools"
            className="inline-flex min-h-[44px] items-center gap-1 text-zinc-800 hover:text-red-600 dark:text-zinc-200 dark:hover:text-red-400"
          >
            更多登山工具 →
          </a>
        </div>
      </nav>

      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <h1 className="truncate text-lg font-bold tracking-tight text-zinc-950 dark:text-white sm:text-xl">
            台灣登山緊急聯絡
          </h1>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() =>
                setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
              }
              aria-label={
                theme === 'dark' ? '切換為淺色模式' : '切換為深色模式'
              }
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-zinc-100 px-3.5 py-2 text-base font-semibold text-zinc-900 transition-colors hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>淺色</span>
                </>
              ) : (
                <>
                  <Moon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>深色</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
        <OfflineIndicator />

        <EmergencyHero />

        <LocationCard
          position={position}
          onPosition={setPosition}
          onSelectPark={handleSelectPark}
        />

        <RescueTemplateCard position={position} />

        <section
          aria-labelledby="directory-heading"
          className="space-y-4 pt-2"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="directory-heading"
              className="text-xl font-bold text-zinc-950 dark:text-white sm:text-2xl"
            >
              國家公園急救聯絡單位
            </h2>
            <p className="text-base text-zinc-600 dark:text-zinc-400">
              依園區、路線與單位類別快速篩選
            </p>
          </div>

          {/* 公園分頁切換 Tabs */}
          <div
            role="tablist"
            aria-label="選擇國家公園"
            className="flex gap-2 overflow-x-auto pb-1"
          >
            {PARK_META.map((park) => {
              const isSelected = park.id === activeParkId;
              return (
                <button
                  key={park.id}
                  id={`tab-${park.id}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  aria-controls="park-panel"
                  tabIndex={isSelected ? 0 : -1}
                  onKeyDown={(e) => handleTabKeyDown(e, park.id)}
                  onClick={() => handleSelectPark(park.id)}
                  className={`inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl px-4 py-2.5 text-base font-bold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 ${
                    isSelected
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800'
                  }`}
                >
                  {park.name}
                </button>
              );
            })}
          </div>

          <div
            id="park-panel"
            role="tabpanel"
            aria-labelledby={`tab-${activeParkId}`}
            className="space-y-4"
          >
          {/* 搜尋框 */}
          <div className="relative">
            <label htmlFor="contact-search" className="sr-only">
              搜尋單位名稱、地名、路線名或電話號碼
            </label>
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-500 dark:text-zinc-400"
              aria-hidden="true"
            />
            <input
              id="contact-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋單位名稱、地名、路線或電話（如 2702200）"
              className="min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white py-3 pl-11 pr-12 text-base text-zinc-950 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white dark:placeholder:text-zinc-400 dark:focus:border-red-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="清除搜尋文字"
                className="absolute right-1.5 top-1/2 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* 地區 / 路線篩選 Chips */}
          <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <div>
              <p className="mb-2 text-base font-semibold text-zinc-700 dark:text-zinc-300">
                地區篩選
              </p>
              <div className="flex flex-wrap gap-2">
                {['全部', ...activePark.regions].map((region) => {
                  const active = selectedRegion === region;
                  return (
                    <button
                      key={region}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedRegion(region)}
                      className={`inline-flex min-h-[48px] items-center justify-center rounded-xl px-3.5 py-2 text-base font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 ${
                        active
                          ? 'bg-red-700 text-white dark:bg-red-700'
                          : 'border border-zinc-300 bg-zinc-50 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {region}
                    </button>
                  );
                })}
              </div>
            </div>

            {activePark.routes.length > 0 && (
              <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
                <p className="mb-2 text-base font-semibold text-zinc-700 dark:text-zinc-300">
                  路線聯絡窗口
                </p>
                <div className="flex flex-wrap gap-2">
                  {activePark.routes.map((route) => {
                    const active = selectedRoute === route;
                    return (
                      <button
                        key={route}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setSelectedRoute(active ? '全部' : route)
                        }
                        className={`inline-flex min-h-[48px] items-center justify-center rounded-xl px-3.5 py-2 text-base font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 ${
                          active
                            ? 'bg-red-700 text-white dark:bg-red-700'
                            : 'border border-zinc-300 bg-zinc-50 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {route}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <p className="mb-2 text-base font-semibold text-zinc-700 dark:text-zinc-300">
                單位類別
              </p>
              <div className="flex flex-wrap gap-2">
                {(['全部', ...CATEGORIES] as const).map((category) => {
                  const active = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCategory(category)}
                      className={`inline-flex min-h-[48px] items-center justify-center rounded-xl px-3.5 py-2 text-base font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 ${
                        active
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                          : 'border border-zinc-300 bg-zinc-50 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 結果統計與重設 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              aria-live="polite"
              className="text-base font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums"
            >
              {activePark.name}：共 {filteredContacts.length} 筆聯絡資料
            </p>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-base font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>重設篩選</span>
              </button>
            )}
          </div>

          {/* 聯絡單位清單 */}
          {filteredContacts.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredContacts.map((contact) => (
                <ContactCard key={contact.id} contact={contact} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                在「{activePark.name}」找不到符合條件的聯絡單位
              </p>
              <p className="mt-2 text-base text-zinc-600 dark:text-zinc-400">
                可嘗試清除部分篩選條件，或改用關鍵字搜尋。
              </p>

              {otherParkMatches.length > 0 && (
                <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                  {otherParkMatches.map(({park, count}) => (
                    <button
                      key={park.id}
                      type="button"
                      onClick={() => handleSelectPark(park.id)}
                      className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-red-700 px-4 py-2.5 text-base font-bold text-white hover:bg-red-800"
                    >
                      在「{park.name}」找到 {count} 筆，點此切換
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-4">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-zinc-300 bg-zinc-100 px-5 py-2.5 text-base font-bold text-zinc-900 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  顯示「{activePark.name}」全部單位
                </button>
              </div>
            </div>
          )}
          </div>
        </section>
      </main>

      <footer className="mt-8 border-t border-zinc-200 bg-white px-4 py-8 dark:border-zinc-800 dark:bg-zinc-950 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-5">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              資料來源與頁面更新日期
            </h2>
            <ul className="mt-2.5 space-y-2 text-base text-zinc-700 dark:text-zinc-300">
              {PARK_META.map((park) => (
                <li
                  key={park.id}
                  className="flex flex-wrap items-baseline gap-x-2 gap-y-1"
                >
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {park.name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    更新日期：{park.updatedAt}
                  </span>
                  <span aria-hidden="true">·</span>
                  <a
                    href={park.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-zinc-400 underline-offset-4 hover:text-red-600 dark:hover:text-red-400 break-all"
                  >
                    {park.sourceUrl}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800 sm:flex-row">
            <a
              href="https://amazon-hike.com/"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-red-600 px-5 py-2 text-base font-bold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
            >
              回到亞馬遜國家山岳協會首頁
            </a>
            <a
              href="https://amazon-hike.com/tools"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-zinc-300 bg-zinc-100 px-5 py-2 text-base font-semibold text-zinc-900 transition-colors hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              更多登山工具
            </a>
          </div>

          <p className="border-t border-zinc-200 pt-4 text-base leading-relaxed text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
            本工具資料整理自臺灣登山申請一站式服務網，僅供參考，出發前請再向官方確認。緊急狀況請優先撥打 119 或 112。
          </p>
        </div>
      </footer>
    </div>
  );
}
