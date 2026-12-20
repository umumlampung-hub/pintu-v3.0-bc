import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Car,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCheck2,
  Home,
  Laptop,
  RotateCcw,
  Search,
  SlidersHorizontal,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import type { MenuId } from '../types/pintu';
import type {
  ExpiryAlertItem,
  ExpiryCategory,
  ExpiryDocumentType,
  ExpiryUrgency,
} from '../utils/expiryRadar';
import { paginateList } from '../utils/formatters';
import { PaginationControls } from './CommonUI';

interface ExpiryRadarCardProps {
  alerts: ExpiryAlertItem[];
  onNavigateMenu: (menu: MenuId) => void;
  compact?: boolean;
  allowedCategories?: ExpiryCategory[];
}

const ALL_CATEGORIES: ExpiryCategory[] = [
  'SIP Laptop',
  'Rumah Dinas',
  'Kendaraan',
  'Plh/Plt',
  'MTL DAMS',
  'MTL DKRO',
  'Kinerja NKO',
];

const DOC_TYPE_TO_CATEGORY: Record<ExpiryDocumentType, ExpiryCategory> = {
  'SIP Laptop': 'SIP Laptop',
  'SIP Rumah Dinas': 'Rumah Dinas',
  'Pajak / KIR Kendaraan': 'Kendaraan',
  'Servis Kendaraan': 'Kendaraan',
  'Surat Plh/Plt': 'Plh/Plt',
  'MTL DAMS': 'MTL DAMS',
  'MTL DKRO': 'MTL DKRO',
  'Sorotan NKO': 'Kinerja NKO',
};

const ALL_DOC_TYPES: ExpiryDocumentType[] = [
  'SIP Laptop',
  'SIP Rumah Dinas',
  'Pajak / KIR Kendaraan',
  'Servis Kendaraan',
  'Surat Plh/Plt',
  'MTL DAMS',
  'MTL DKRO',
  'Sorotan NKO',
];

const CATEGORY_ICON_MAP: Record<ExpiryCategory, React.FC<{ className?: string }>> = {
  'SIP Laptop': Laptop,
  'Rumah Dinas': Home,
  Kendaraan: Car,
  'Plh/Plt': UserCheck,
  'MTL DAMS': FileCheck2,
  'MTL DKRO': FileCheck2,
  'Kinerja NKO': TrendingUp,
};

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
    label: 'Segera',
    shortLabel: 'Segera',
    icon: Clock,
    iconWell: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    text: 'text-amber-800 dark:text-amber-300',
    bar: 'bg-amber-500 dark:bg-amber-400',
    activeSegment: 'bg-amber-50/80 dark:bg-amber-500/15',
  },
  mendekati: {
    label: 'Mendekati',
    shortLabel: 'Mendekati',
    icon: BellRing,
    iconWell: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
    text: 'text-sky-800 dark:text-sky-300',
    bar: 'bg-sky-500 dark:bg-sky-400',
    activeSegment: 'bg-sky-50/80 dark:bg-sky-500/15',
  },
};

export const ExpiryRadarCard: React.FC<ExpiryRadarCardProps> = ({
  alerts,
  onNavigateMenu,
  compact = false,
  allowedCategories,
}) => {
  const visibleCategories = useMemo(
    () =>
      allowedCategories && allowedCategories.length > 0
        ? ALL_CATEGORIES.filter((c) => allowedCategories.includes(c))
        : ALL_CATEGORIES,
    [allowedCategories],
  );

  const hasAssets = visibleCategories.some(
    (c) => c === 'SIP Laptop' || c === 'Rumah Dinas' || c === 'Kendaraan' || c === 'Plh/Plt',
  );
  const hasPerf = visibleCategories.some(
    (c) => c === 'MTL DAMS' || c === 'MTL DKRO' || c === 'Kinerja NKO',
  );

  const cardTitle = 'Radar Pengingat';
  const cardScopeSubtitle =
    hasAssets && hasPerf
      ? 'Aset, dokumen & kinerja'
      : hasPerf
        ? 'MTL DAMS/DKRO & NKO'
        : 'SIP, kendaraan & Plh/Plt';

  const emptyText =
    hasAssets && hasPerf
      ? 'Seluruh masa berlaku aset, tenggat MTL, dan capaian NKO dalam kondisi aman.'
      : hasPerf
        ? 'Tidak ada tenggat MTL (≤7 hari/lewat batas) maupun sorotan NKO saat ini.'
        : 'Seluruh masa berlaku SIP Laptop, Rumah Dinas, Kendaraan, dan Plh/Plt aman.';

  const counts = useMemo(() => {
    let lewat = 0;
    let segera = 0;
    let mendekati = 0;
    const byCategory: Record<ExpiryCategory, number> = {
      'SIP Laptop': 0,
      'Rumah Dinas': 0,
      Kendaraan: 0,
      'Plh/Plt': 0,
      'MTL DAMS': 0,
      'MTL DKRO': 0,
      'Kinerja NKO': 0,
    };
    const byDocType: Record<ExpiryDocumentType, number> = {
      'SIP Laptop': 0,
      'SIP Rumah Dinas': 0,
      'Pajak / KIR Kendaraan': 0,
      'Servis Kendaraan': 0,
      'Surat Plh/Plt': 0,
      'MTL DAMS': 0,
      'MTL DKRO': 0,
      'Sorotan NKO': 0,
    };

    for (const a of alerts) {
      if (a.urgency === 'lewat') lewat += 1;
      else if (a.urgency === 'segera') segera += 1;
      else mendekati += 1;
      byCategory[a.category] = (byCategory[a.category] || 0) + 1;
      byDocType[a.documentType] = (byDocType[a.documentType] || 0) + 1;
    }
    return { lewat, segera, mendekati, total: alerts.length, byCategory, byDocType };
  }, [alerts]);

  // Only show categories that actually have active alerts (prevents dead "(0)" clutter)
  const activeCategories = useMemo(
    () => visibleCategories.filter((c) => (counts.byCategory[c] || 0) > 0),
    [visibleCategories, counts.byCategory],
  );

  const [selectedUrgency, setSelectedUrgency] = useState<'Semua' | ExpiryUrgency>('Semua');
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | ExpiryCategory>('Semua');
  const [selectedDocType, setSelectedDocType] = useState<'Semua' | ExpiryDocumentType>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(1);

  const previewLimit = compact ? 3 : 5;

  const hasActiveFilter =
    selectedUrgency !== 'Semua' ||
    selectedCategory !== 'Semua' ||
    selectedDocType !== 'Semua' ||
    searchQuery.trim() !== '';

  const canShowFilterToggle = counts.total >= 4 || hasActiveFilter;

  const resetFilters = () => {
    setSelectedUrgency('Semua');
    setSelectedCategory('Semua');
    setSelectedDocType('Semua');
    setSearchQuery('');
    setPage(1);
  };

  const handleToggleUrgency = (urg: ExpiryUrgency) => {
    if ((counts[urg] || 0) === 0 && selectedUrgency !== urg) return;
    setSelectedUrgency((prev) => (prev === urg ? 'Semua' : urg));
    setPage(1);
  };

  const handleSelectCategory = (cat: 'Semua' | ExpiryCategory) => {
    setSelectedCategory(cat);
    if (cat === 'Semua') {
      setSelectedDocType('Semua');
    } else if (selectedDocType !== 'Semua' && DOC_TYPE_TO_CATEGORY[selectedDocType] !== cat) {
      setSelectedDocType('Semua');
    }
    setPage(1);
  };

  const handleSelectDocType = (docType: 'Semua' | ExpiryDocumentType) => {
    setSelectedDocType(docType);
    if (docType !== 'Semua') {
      setSelectedCategory(DOC_TYPE_TO_CATEGORY[docType]);
    }
    setPage(1);
  };

  const filteredAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return alerts.filter((a) => {
      if (selectedUrgency !== 'Semua' && a.urgency !== selectedUrgency) return false;
      if (selectedCategory !== 'Semua' && a.category !== selectedCategory) return false;
      if (selectedDocType !== 'Semua' && a.documentType !== selectedDocType) return false;
      if (q) {
        const hay = `${a.category} ${a.documentType} ${a.title} ${a.subtitle} ${a.deadlineLabel} ${a.statusText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [alerts, selectedUrgency, selectedCategory, selectedDocType, searchQuery]);

  const docTypeOptions = useMemo(() => {
    const allowedDocTypes = ALL_DOC_TYPES.filter(
      (dt) =>
        visibleCategories.includes(DOC_TYPE_TO_CATEGORY[dt]) &&
        (counts.byDocType[dt] || 0) > 0,
    );
    if (selectedCategory === 'Semua') return allowedDocTypes;
    return allowedDocTypes.filter((dt) => DOC_TYPE_TO_CATEGORY[dt] === selectedCategory);
  }, [selectedCategory, visibleCategories, counts.byDocType]);

  const visibleItems = useMemo(() => {
    if (showAll) {
      return paginateList(filteredAlerts, page, compact ? 5 : 8);
    }
    return {
      rows: filteredAlerts.slice(0, previewLimit),
      safePage: 1,
      totalPages: 1,
    };
  }, [filteredAlerts, showAll, page, compact, previewLimit]);

  const hasMoreItems = filteredAlerts.length > previewLimit;

  const summaryUrgencyTone =
    counts.lewat > 0 ? 'lewat' : counts.segera > 0 ? 'segera' : 'mendekati';

  const lewatPct = counts.total > 0 ? (counts.lewat / counts.total) * 100 : 0;
  const segeraPct = counts.total > 0 ? (counts.segera / counts.total) * 100 : 0;
  const mendekatiPct = counts.total > 0 ? (counts.mendekati / counts.total) * 100 : 0;

  return (
    <section
      aria-label="Radar Pengingat Aset, Dokumen dan Kinerja"
      className="overflow-hidden rounded-2xl border border-[#E5EAF1] bg-white transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]"
    >
      {/* Header: Ringkas, satu baris rapi tanpa kata yatim */}
      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              counts.total === 0
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                : URGENCY_META[summaryUrgencyTone].iconWell
            }`}
          >
            {counts.total === 0 ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <BellRing className="h-5 w-5" />
            )}
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold leading-tight text-slate-900 dark:text-slate-100">
              {cardTitle}
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {counts.total === 0
                ? cardScopeSubtitle
                : `${counts.total} perhatian aktif · ${cardScopeSubtitle}`}
            </p>
          </div>
        </div>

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
            <span className="hidden sm:inline whitespace-nowrap">Filter</span>
          </button>
        )}
      </div>

      {counts.total === 0 ? (
        <div className="px-4 pb-4 sm:px-5 sm:pb-5">
          <p className="border-t border-[#E5EAF1] pt-3 text-xs leading-relaxed text-slate-600 dark:border-[#243B61] dark:text-slate-300">
            {emptyText}
          </p>
        </div>
      ) : (
        <>
          {/* Garis proporsi urgensi tipis */}
          <div
            className="flex h-1 w-full overflow-hidden bg-[#F1F5F9] dark:bg-[#162B4D]"
            aria-hidden="true"
          >
            {lewatPct > 0 && (
              <div className={URGENCY_META.lewat.bar} style={{ width: `${lewatPct}%` }} />
            )}
            {segeraPct > 0 && (
              <div className={URGENCY_META.segera.bar} style={{ width: `${segeraPct}%` }} />
            )}
            {mendekatiPct > 0 && (
              <div className={URGENCY_META.mendekati.bar} style={{ width: `${mendekatiPct}%` }} />
            )}
          </div>

          {/* 3 segmen ringkasan urgensi interaktif (ketuk untuk filter cepat) */}
          <div
            role="group"
            aria-label="Ringkasan tingkat urgensi pengingat"
            className="grid grid-cols-3 divide-x divide-[#E5EAF1] border-b border-[#E5EAF1] dark:divide-[#243B61] dark:border-[#243B61]"
          >
            {(['lewat', 'segera', 'mendekati'] as const).map((urg) => {
              const meta = URGENCY_META[urg];
              const count = counts[urg];
              const active = selectedUrgency === urg;
              const disabled = count === 0 && !active;
              return (
                <button
                  key={urg}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleToggleUrgency(urg)}
                  aria-pressed={active}
                  className={`flex min-h-[58px] flex-col items-center justify-center px-2 py-2.5 text-center transition focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-pintu-primary ${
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

          {/* Filter kategori satu baris (hanya kategori aktif, tidak ada "(0)" yang mengganggu) */}
          {activeCategories.length >= 2 && (
            <div
              role="tablist"
              aria-label="Filter kategori pengingat"
              className="flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-[#E5EAF1] px-4 py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-5 dark:border-[#243B61]"
            >
              {(['Semua', ...activeCategories] as const).map((cat) => {
                const active = selectedCategory === cat;
                const catCount = cat === 'Semua' ? counts.total : counts.byCategory[cat] || 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectCategory(cat)}
                    className={`inline-flex min-h-[36px] shrink-0 items-center rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition sm:min-h-[32px] ${
                      active
                        ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'bg-[#F3F5F9] text-slate-700 hover:bg-slate-200/80 dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#173056]'
                    }`}
                  >
                    {cat}
                    <span className="font-mono-tabular ml-1.5 opacity-80">{catCount}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Panel pencarian & filter jenis dokumen (hanya dibuka saat dibutuhkan) */}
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
                    aria-label="Cari pengingat"
                    placeholder="Cari unit, ID MTL, nopol, atau perihal..."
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

                {docTypeOptions.length >= 2 && (
                  <select
                    value={selectedDocType}
                    onChange={(e) =>
                      handleSelectDocType(e.target.value as 'Semua' | ExpiryDocumentType)
                    }
                    aria-label="Filter jenis pengingat"
                    className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[36px] sm:w-52 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-100"
                  >
                    <option value="Semua">Semua Jenis ({filteredAlerts.length})</option>
                    {docTypeOptions.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt} ({counts.byDocType[dt] || 0})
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

          {/* Status filter aktif ringkas */}
          {hasActiveFilter && filteredAlerts.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-b border-[#E5EAF1] px-4 py-2 text-[11px] text-slate-600 sm:px-5 dark:border-[#243B61] dark:text-slate-300">
              <span className="font-mono-tabular">
                Menampilkan {filteredAlerts.length} dari {counts.total} pengingat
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

          {/* Daftar item pengingat — langsung terbaca tanpa klik "Lihat Rincian" */}
          {filteredAlerts.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 px-4 py-7 text-center sm:px-5">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Tidak ada pengingat untuk filter tersebut.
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
                const CategoryIcon = CATEGORY_ICON_MAP[item.category];
                const canJump = item.targetMenu !== 'dashboard';

                const rowInner = (
                  <>
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.iconWell}`}
                    >
                      <CategoryIcon className="h-4.5 w-4.5" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          {item.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-mono-tabular inline-flex items-center gap-1 font-semibold ${meta.text}`}>
                          <UrgencyIcon className="h-3 w-3 shrink-0" />
                          {item.statusText}
                        </span>
                      </div>

                      <p className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900 sm:text-sm dark:text-slate-100">
                        {item.title}
                      </p>

                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {item.subtitle}
                      </p>

                      <p className="font-mono-tabular mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {item.deadlineLabel}
                      </p>
                    </div>

                    {canJump && (
                      <ChevronRight
                        className="mt-1 h-4.5 w-4.5 shrink-0 self-center text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-pintu-ink dark:text-slate-500 dark:group-hover:text-pintu-accent-dark"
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
                      {rowInner}
                    </button>
                  );
                }

                return (
                  <div
                    key={item.id}
                    className="flex w-full items-start gap-3 px-4 py-3.5 text-left sm:px-5"
                  >
                    {rowInner}
                  </div>
                );
              })}
            </div>
          )}

          {/* Footer pagination / toggle penuh lebar yang rapi */}
          {showAll && filteredAlerts.length > (compact ? 5 : 8) && (
            <div className="border-t border-[#E5EAF1] px-4 py-3 sm:px-5 dark:border-[#243B61]">
              <PaginationControls
                page={visibleItems.safePage}
                totalPages={visibleItems.totalPages}
                totalItems={filteredAlerts.length}
                onPageChange={setPage}
              />
            </div>
          )}

          {hasMoreItems && (
            <button
              type="button"
              onClick={() => {
                setShowAll((prev) => !prev);
                setPage(1);
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 border-t border-[#E5EAF1] bg-[#F8FAFC] px-4 text-xs font-semibold text-pintu-ink transition hover:bg-[#F1F5F9] active:bg-slate-200/70 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:bg-[#13294B]"
            >
              {showAll
                ? 'Tampilkan Ringkas'
                : `Lihat Semua (${filteredAlerts.length})`}
            </button>
          )}
        </>
      )}
    </section>
  );
};
