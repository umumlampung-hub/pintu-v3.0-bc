import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  FileCheck2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { MenuId } from '../types/pintu';
import type {
  ExpiryUrgency,
  MtlRadarItem,
  MtlRadarSource,
  MtlRadarSummary,
} from '../utils/expiryRadar';
import { paginateList } from '../utils/formatters';
import { buildMtlWhatsAppReminderText, copyTextToClipboard } from '../utils/morningBrief';
import { PaginationControls } from './CommonUI';

interface ExpiryRadarCardProps {
  summary: MtlRadarSummary;
  todayWib: string;
  onNavigateMenu: (menu: MenuId) => void;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
  appName?: string;
  compact?: boolean;
}

const URGENCY_META: Record<
  ExpiryUrgency,
  {
    label: string;
    shortLabel: string;
    icon: React.FC<{ className?: string }>;
    iconWell: string;
    text: string;
    bar: string;
    activeSegment: string;
  }
> = {
  lewat: {
    label: 'Lewat Batas',
    shortLabel: 'Lewat',
    icon: AlertTriangle,
    iconWell: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
    text: 'text-rose-700 dark:text-rose-300',
    bar: 'bg-rose-500 dark:bg-rose-400',
    activeSegment: 'bg-rose-50/80 dark:bg-rose-500/15',
  },
  segera: {
    label: 'Hari Ini / H-3',
    shortLabel: 'Segera ≤3h',
    icon: Clock,
    iconWell: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    text: 'text-amber-800 dark:text-amber-300',
    bar: 'bg-amber-500 dark:bg-amber-400',
    activeSegment: 'bg-amber-50/80 dark:bg-amber-500/15',
  },
  mendekati: {
    label: 'H-4 s.d. H-7',
    shortLabel: 'H-4 – H-7',
    icon: BellRing,
    iconWell: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
    text: 'text-sky-800 dark:text-sky-300',
    bar: 'bg-sky-500 dark:bg-sky-400',
    activeSegment: 'bg-sky-50/80 dark:bg-sky-500/15',
  },
};

function formatRelationLabel(rel: MtlRadarItem['unitRelation']): string | null {
  if (rel === 'keduanya') return 'UIC Utama & Pendukung';
  if (rel === 'utama') return 'UIC Utama';
  if (rel === 'pendukung') return 'UIC Pendukung';
  return null;
}

function getProgressBarFill(urgency: ExpiryUrgency, pct: number | null): string {
  const safe = pct ?? 0;
  if (safe >= 80) return 'bg-emerald-500 dark:bg-emerald-400';
  if (urgency === 'lewat') return 'bg-rose-500 dark:bg-rose-400';
  if (urgency === 'segera') return 'bg-amber-500 dark:bg-amber-400';
  return 'bg-sky-500 dark:bg-sky-400';
}

export const ExpiryRadarCard: React.FC<ExpiryRadarCardProps> = ({
  summary,
  todayWib,
  onNavigateMenu,
  onNotify,
  appName = 'PINTU',
  compact = false,
}) => {
  const [selectedUrgency, setSelectedUrgency] = useState<'Semua' | ExpiryUrgency>('Semua');
  const [selectedSource, setSelectedSource] = useState<'Semua' | MtlRadarSource>('Semua');
  const [selectedProgress, setSelectedProgress] = useState<'Semua' | 'belum' | 'proses'>('Semua');
  const [selectedUic, setSelectedUic] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(1);
  const [waCopied, setWaCopied] = useState(false);

  const previewLimit = compact ? 3 : 5;

  const uniqueUics = useMemo(() => {
    const set = new Set<string>();
    for (const item of summary.urgentItems) {
      if (item.uicUtama && item.uicUtama !== '—') set.add(item.uicUtama);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [summary.urgentItems]);

  const hasBothSourcesUrgent = summary.damsUrgent > 0 && summary.dkroUrgent > 0;

  const hasActiveFilter =
    selectedUrgency !== 'Semua' ||
    selectedSource !== 'Semua' ||
    selectedProgress !== 'Semua' ||
    selectedUic !== 'Semua' ||
    searchQuery.trim() !== '';

  const canShowFilterToggle = summary.urgentCount >= 4 || hasActiveFilter;

  const resetFilters = () => {
    setSelectedUrgency('Semua');
    setSelectedSource('Semua');
    setSelectedProgress('Semua');
    setSelectedUic('Semua');
    setSearchQuery('');
    setPage(1);
  };

  const handleToggleUrgency = (urg: ExpiryUrgency) => {
    const count =
      urg === 'lewat'
        ? summary.overdueCount
        : urg === 'segera'
          ? summary.segeraCount
          : summary.mendekatiCount;
    if (count === 0 && selectedUrgency !== urg) return;
    setSelectedUrgency((prev) => (prev === urg ? 'Semua' : urg));
    setPage(1);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.urgentItems.filter((item) => {
      if (selectedUrgency !== 'Semua' && item.urgency !== selectedUrgency) return false;
      if (selectedSource !== 'Semua' && item.source !== selectedSource) return false;
      if (selectedProgress !== 'Semua' && item.progressCategory !== selectedProgress) return false;
      if (selectedUic !== 'Semua' && item.uicUtama !== selectedUic) return false;
      if (q) {
        const hay = `${item.source} ${item.idMtl} ${item.perihalMtl} ${item.sumberMtl} ${item.uicUtama} ${item.uicPendukung} ${item.deadlineLabel} ${item.statusText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [summary.urgentItems, selectedUrgency, selectedSource, selectedProgress, selectedUic, searchQuery]);

  const visibleItems = useMemo(() => {
    if (showAll) {
      return paginateList(filteredItems, page, compact ? 5 : 8);
    }
    return {
      rows: filteredItems.slice(0, previewLimit),
      safePage: 1,
      totalPages: 1,
    };
  }, [filteredItems, showAll, page, compact, previewLimit]);

  const hasMoreItems = filteredItems.length > previewLimit;

  const summaryUrgencyTone: ExpiryUrgency =
    summary.overdueCount > 0 ? 'lewat' : summary.segeraCount > 0 ? 'segera' : 'mendekati';

  const lewatPct = summary.urgentCount > 0 ? (summary.overdueCount / summary.urgentCount) * 100 : 0;
  const segeraPct = summary.urgentCount > 0 ? (summary.segeraCount / summary.urgentCount) * 100 : 0;
  const mendekatiPct = summary.urgentCount > 0 ? (summary.mendekatiCount / summary.urgentCount) * 100 : 0;

  const handleCopyWa = async () => {
    const text = buildMtlWhatsAppReminderText({
      items: summary.urgentItems.map((it) => ({
        source: it.source,
        idMtl: it.idMtl,
        perihalMtl: it.perihalMtl,
        uicUtama: it.uicUtama,
        batasWaktu: it.batasWaktu,
        progress: it.progress,
        daysLeft: it.daysLeft,
        cat: it.progressCategory,
      })),
      todayWib,
      scopeLabel: summary.scopeLabel,
      appName,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setWaCopied(true);
      onNotify?.('success', 'Teks pengingat WA MTL berhasil disalin ke papan klip.');
      setTimeout(() => setWaCopied(false), 2000);
    } else {
      onNotify?.('error', 'Gagal menyalin teks pengingat WA secara otomatis.');
    }
  };

  const canJumpDefault = summary.defaultTargetMenu !== 'dashboard';

  return (
    <section
      aria-label="Radar Pengingat Matriks Tindak Lanjut"
      className="overflow-hidden rounded-2xl border border-[#E5EAF1] bg-white transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              summary.urgentCount === 0
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                : URGENCY_META[summaryUrgencyTone].iconWell
            }`}
          >
            {summary.urgentCount === 0 ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <FileCheck2 className="h-5 w-5" />
            )}
          </span>
          <div className="min-w-0">
            <h2 className="font-display truncate text-base font-semibold leading-tight text-slate-900 dark:text-slate-100">
              Radar Pengingat MTL
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {summary.totalRecords === 0
                ? `Matriks Tindak Lanjut · ${summary.scopeLabel}`
                : summary.urgentCount === 0
                  ? `Tenggat ≤7 hari aman · ${summary.scopeLabel}`
                  : `${summary.urgentCount} perlu atensi · ${summary.scopeLabel}`}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canShowFilterToggle && (
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              aria-label={showFilters ? 'Tutup pencarian dan filter' : 'Buka pencarian dan filter'}
              className={`inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pintu-primary sm:px-3 ${
                showFilters || hasActiveFilter
                  ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                  : 'bg-[#F3F5F9] text-slate-700 hover:bg-slate-200/80 dark:bg-[#152A4A] dark:text-slate-200 dark:hover:bg-[#1B355C]'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" />
              <span className="hidden whitespace-nowrap sm:inline">Filter</span>
            </button>
          )}
        </div>
      </div>

      {summary.totalRecords === 0 ? (
        <div className="px-4 pb-4 sm:px-5 sm:pb-5">
          <div className="border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {summary.isUnitScoped
                ? 'Belum ada data MTL DAMS maupun MTL DKRO yang melibatkan unit Anda sebagai UIC Utama atau Pendukung.'
                : 'Belum ada data MTL DAMS atau MTL DKRO yang tercatat. Pengingat otomatis muncul setelah Pelaksana SDM dan Kinerja menambahkan data.'}
            </p>
            {canJumpDefault && (
              <button
                type="button"
                onClick={() => onNavigateMenu(summary.defaultTargetMenu)}
                className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F3F5F9] px-3.5 text-xs font-semibold text-pintu-ink transition hover:bg-slate-200/80 dark:bg-[#152A4A] dark:text-pintu-accent-dark dark:hover:bg-[#1B355C]"
              >
                Buka Monitoring MTL
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Garis proporsi urgensi */}
          <div
            className="flex h-1 w-full overflow-hidden bg-[#F1F5F9] dark:bg-[#162B4D]"
            aria-hidden="true"
          >
            {summary.urgentCount === 0 ? (
              <div className="h-full w-full bg-emerald-500/80 dark:bg-emerald-400/80" />
            ) : (
              <>
                {lewatPct > 0 && (
                  <div className={URGENCY_META.lewat.bar} style={{ width: `${lewatPct}%` }} />
                )}
                {segeraPct > 0 && (
                  <div className={URGENCY_META.segera.bar} style={{ width: `${segeraPct}%` }} />
                )}
                {mendekatiPct > 0 && (
                  <div className={URGENCY_META.mendekati.bar} style={{ width: `${mendekatiPct}%` }} />
                )}
              </>
            )}
          </div>

          {/* 3 segmen urgensi interaktif */}
          <div
            role="group"
            aria-label="Ringkasan tenggat MTL"
            className="grid grid-cols-3 divide-x divide-[#E5EAF1] border-b border-[#E5EAF1] dark:divide-[#243B61] dark:border-[#243B61]"
          >
            {(['lewat', 'segera', 'mendekati'] as const).map((urg) => {
              const meta = URGENCY_META[urg];
              const count =
                urg === 'lewat'
                  ? summary.overdueCount
                  : urg === 'segera'
                    ? summary.segeraCount
                    : summary.mendekatiCount;
              const active = selectedUrgency === urg;
              const disabled = count === 0 && !active;
              return (
                <button
                  key={urg}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleToggleUrgency(urg)}
                  aria-pressed={active}
                  className={`flex min-h-[60px] flex-col items-center justify-center px-2 py-2.5 text-center transition focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-pintu-primary ${
                    active
                      ? meta.activeSegment
                      : disabled
                        ? 'cursor-default opacity-55'
                        : 'hover:bg-[#F8FAFC] active:bg-[#F1F5F9] dark:hover:bg-[#13294B] dark:active:bg-[#18335D]'
                  }`}
                >
                  <span
                    className={`font-mono-tabular text-lg font-bold leading-none ${
                      count > 0 ? meta.text : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {count}
                  </span>
                  <span
                    className={`mt-1 text-[11px] font-medium whitespace-nowrap ${
                      active
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {compact ? meta.shortLabel : meta.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Ringkasan kesehatan portofolio MTL (insightful bahkan saat 0 urgensi) */}
          <div className="border-b border-[#E5EAF1] bg-[#F8FAFC]/80 px-4 py-3 sm:px-5 dark:border-[#243B61] dark:bg-[#0A162B]/60">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Penyelesaian MTL:{' '}
                <strong className="font-mono-tabular text-slate-900 dark:text-white">
                  {summary.completedCount}/{summary.totalRecords}
                </strong>{' '}
                <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                  ({summary.completionRate}%)
                </span>
              </span>
              <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                {summary.activeCount > 0
                  ? `${summary.activeCount} aktif · rerata ${summary.avgActiveProgress}%`
                  : 'Seluruh MTL selesai'}
              </span>
            </div>
            <div
              className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-[#162B4D]"
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300 dark:bg-emerald-400"
                style={{ width: `${summary.completionRate}%` }}
              />
            </div>
            {(summary.topUnits.length > 0 || summary.noDeadlineActiveCount > 0) && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                {!summary.isUnitScoped && summary.topUnits.length > 0 && (
                  <span className="min-w-0 truncate">
                    Fokus UIC:{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {summary.topUnits
                        .slice(0, compact ? 2 : 3)
                        .map((u) => `${u.uic} (${u.count})`)
                        .join(' · ')}
                    </span>
                  </span>
                )}
                {summary.noDeadlineActiveCount > 0 && (
                  <span className="font-mono-tabular text-amber-800 dark:text-amber-300">
                    {summary.noDeadlineActiveCount} aktif tanpa batas waktu
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Segmented control sumber DAMS / DKRO (hanya tampil jika keduanya memiliki atensi) */}
          {hasBothSourcesUrgent && (
            <div className="border-b border-[#E5EAF1] px-4 py-2.5 sm:px-5 dark:border-[#243B61]">
              <div
                role="tablist"
                aria-label="Filter sumber MTL"
                className="grid grid-cols-3 gap-1 rounded-xl bg-[#F3F5F9] p-1 dark:bg-[#0A162B]"
              >
                {(
                  [
                    { key: 'Semua' as const, label: 'Semua', count: summary.urgentCount },
                    { key: 'DAMS' as const, label: 'DAMS', count: summary.damsUrgent },
                    { key: 'DKRO' as const, label: 'DKRO', count: summary.dkroUrgent },
                  ] as const
                ).map((tab) => {
                  const active = selectedSource === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setSelectedSource(tab.key);
                        setPage(1);
                      }}
                      className={`inline-flex min-h-[36px] items-center justify-center rounded-lg px-2 text-xs font-semibold transition sm:min-h-[32px] ${
                        active
                          ? 'bg-white text-pintu-ink shadow-xs dark:bg-[#173056] dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="font-mono-tabular ml-1.5 opacity-75">{tab.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Panel pencarian & filter lanjutan */}
          {showFilters && (
            <div className="border-b border-[#E5EAF1] bg-[#F8FAFC] px-4 py-3 sm:px-5 dark:border-[#243B61] dark:bg-[#0A162B]">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Cari pengingat MTL"
                    placeholder="Cari ID MTL, perihal, sumber, atau UIC..."
                    className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white py-2 pr-9 pl-9 text-xs text-slate-900 sm:min-h-[36px] dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-100"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setPage(1);
                      }}
                      aria-label="Hapus pencarian"
                      className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-[#173056] dark:hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={selectedProgress}
                  onChange={(e) => {
                    setSelectedProgress(e.target.value as 'Semua' | 'belum' | 'proses');
                    setPage(1);
                  }}
                  aria-label="Filter status progres MTL"
                  className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[36px] sm:w-44 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-100"
                >
                  <option value="Semua">Semua Progres</option>
                  <option value="belum">Belum Mulai (0%)</option>
                  <option value="proses">Dalam Proses</option>
                </select>

                {uniqueUics.length >= 2 && (
                  <select
                    value={selectedUic}
                    onChange={(e) => {
                      setSelectedUic(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Filter UIC Utama"
                    className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[36px] sm:w-44 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-100"
                  >
                    <option value="Semua">Semua UIC ({uniqueUics.length})</option>
                    {uniqueUics.map((uic) => (
                      <option key={uic} value={uic}>
                        {uic}
                      </option>
                    ))}
                  </select>
                )}

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 sm:min-h-[36px] dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-100 dark:hover:bg-[#1B355C]"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                    Reset
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Indikator filter aktif */}
          {hasActiveFilter && filteredItems.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-b border-[#E5EAF1] px-4 py-2 text-[11px] text-slate-600 sm:px-5 dark:border-[#243B61] dark:text-slate-300">
              <span className="font-mono-tabular">
                Menampilkan {filteredItems.length} dari {summary.urgentCount} MTL
              </span>
              <button
                type="button"
                onClick={resetFilters}
                className="font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
              >
                Reset Filter
              </button>
            </div>
          )}

          {/* Konten utama */}
          {summary.urgentCount === 0 ? (
            <div className="px-4 py-4 sm:px-5">
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Tidak ada tindak lanjut MTL yang melewati batas waktu atau jatuh tempo dalam 7 hari ke depan.
              </p>

              {summary.nextUpcoming && (
                <button
                  type="button"
                  onClick={() => onNavigateMenu(summary.nextUpcoming!.targetMenu)}
                  className="group mt-3 flex w-full items-start gap-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 text-left transition hover:border-slate-300 hover:bg-slate-100/70 dark:border-[#243B61] dark:bg-[#0A162B] dark:hover:border-[#365688] dark:hover:bg-[#13294B]"
                >
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <CalendarClock className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        Tenggat Terdekat
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                        {summary.nextUpcoming.source}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{summary.nextUpcoming.idMtl}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
                      {summary.nextUpcoming.perihalMtl}
                    </p>
                    <p className="font-mono-tabular mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {summary.nextUpcoming.uicUtama} · Batas {summary.nextUpcoming.deadlineLabel} (H-{summary.nextUpcoming.daysLeft}) · Progres {summary.nextUpcoming.progress}
                    </p>
                  </div>
                  <ChevronRight
                    className="h-4.5 w-4.5 shrink-0 self-center text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-pintu-ink dark:text-slate-500 dark:group-hover:text-pintu-accent-dark"
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 px-4 py-7 text-center sm:px-5">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Tidak ada MTL yang cocok dengan filter tersebut.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary dark:bg-pintu-accent dark:text-pintu-on-accent"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Tampilkan Semua
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
              {visibleItems.rows.map((item) => {
                const meta = URGENCY_META[item.urgency];
                const UrgencyIcon = meta.icon;
                const relLabel = formatRelationLabel(item.unitRelation);
                const pct = item.progressPercent ?? 0;
                const pctText =
                  item.progressPercent !== null ? `${item.progressPercent}%` : item.progress || '0%';
                const canJump = item.targetMenu !== 'dashboard';

                const inner = (
                  <>
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.iconWell}`}
                    >
                      <UrgencyIcon className="h-4.5 w-4.5" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          MTL {item.source}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular font-medium text-slate-700 dark:text-slate-200">
                          {item.idMtl}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-mono-tabular font-semibold ${meta.text}`}>
                          {item.statusText}
                        </span>
                        {relLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-slate-600 dark:text-slate-300">
                              {relLabel}
                            </span>
                          </>
                        )}
                      </div>

                      <p className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900 sm:text-sm dark:text-slate-100">
                        {item.perihalMtl}
                      </p>

                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {item.uicUtama}
                        </span>
                        <span className="mx-1.5 text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono-tabular">Batas {item.deadlineLabel}</span>
                        {!compact && item.sumberMtl && (
                          <>
                            <span className="mx-1.5 text-slate-400" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {item.sumberMtl}
                            </span>
                          </>
                        )}
                      </p>

                      {/* Progress meter per item */}
                      <div className="mt-2 flex items-center gap-2.5">
                        <div
                          className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-[#162B4D]"
                          aria-hidden="true"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${getProgressBarFill(
                              item.urgency,
                              item.progressPercent,
                            )}`}
                            style={{ width: `${Math.max(item.progressPercent === 0 ? 0 : 4, pct)}%` }}
                          />
                        </div>
                        <span className="font-mono-tabular shrink-0 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          {pctText}
                        </span>
                      </div>
                    </div>

                    {canJump && (
                      <ChevronRight
                        className="h-4.5 w-4.5 shrink-0 self-center text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-pintu-ink dark:text-slate-500 dark:group-hover:text-pintu-accent-dark"
                        aria-hidden="true"
                      />
                    )}
                  </>
                );

                if (canJump) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigateMenu(item.targetMenu)}
                      className="group flex w-full items-start gap-3 px-4 py-3.5 text-left transition hover:bg-[#F8FAFC] active:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-pintu-primary sm:px-5 dark:hover:bg-[#13294B] dark:active:bg-[#18335D]"
                    >
                      {inner}
                    </button>
                  );
                }

                return (
                  <div
                    key={item.id}
                    className="flex w-full items-start gap-3 px-4 py-3.5 text-left sm:px-5"
                  >
                    {inner}
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination ketika "Lihat Semua" dibuka */}
          {showAll && filteredItems.length > (compact ? 5 : 8) && (
            <div className="border-t border-[#E5EAF1] px-4 py-3 sm:px-5 dark:border-[#243B61]">
              <PaginationControls
                compact={compact}
                pageSize={compact ? 5 : 8}
                page={visibleItems.safePage}
                totalPages={visibleItems.totalPages}
                totalItems={filteredItems.length}
                onPageChange={setPage}
              />
            </div>
          )}

          {/* Expand / Collapse penuh lebar */}
          {hasMoreItems && (
            <button
              type="button"
              onClick={() => {
                setShowAll((prev) => !prev);
                setPage(1);
              }}
              className="flex min-h-[44px] w-full items-center justify-center border-t border-[#E5EAF1] bg-[#F8FAFC] px-4 text-xs font-semibold text-pintu-ink transition hover:bg-[#F1F5F9] active:bg-slate-200/70 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:bg-[#13294B]"
            >
              {showAll ? 'Tampilkan Ringkas' : `Lihat Semua (${filteredItems.length})`}
            </button>
          )}

          {/* Footer aksi cepat */}
          {(summary.urgentCount > 0 || canJumpDefault) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EAF1] bg-[#F8FAFC]/60 px-4 py-2.5 sm:px-5 dark:border-[#243B61] dark:bg-[#0A162B]/60">
              {summary.urgentCount > 0 ? (
                <button
                  type="button"
                  onClick={handleCopyWa}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200/70 sm:min-h-[34px] dark:text-slate-200 dark:hover:bg-[#173056]"
                >
                  {waCopied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{waCopied ? 'Teks WA Disalin' : 'Salin Pengingat WA'}</span>
                </button>
              ) : (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {summary.damsTotal} DAMS · {summary.dkroTotal} DKRO
                </span>
              )}

              {canJumpDefault && (
                <button
                  type="button"
                  onClick={() => onNavigateMenu(summary.defaultTargetMenu)}
                  className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-pintu-ink transition hover:bg-slate-200/70 sm:min-h-[34px] dark:text-pintu-accent-dark dark:hover:bg-[#173056]"
                >
                  <span>Buka Monitoring MTL</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
};
