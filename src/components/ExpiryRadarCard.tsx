import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  RotateCcw,
  Search,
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

const URGENCY_BADGE_MAP: Record<
  ExpiryUrgency,
  { label: string; className: string; icon: React.FC<{ className?: string }> }
> = {
  lewat: {
    label: 'Lewat Batas',
    className:
      'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200',
    icon: AlertTriangle,
  },
  segera: {
    label: 'Segera',
    className:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200',
    icon: Clock,
  },
  mendekati: {
    label: 'Mendekati',
    className:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-950/60 dark:text-sky-200',
    icon: BellRing,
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
  const hasAssets = visibleCategories.some((c) =>
    c === 'SIP Laptop' || c === 'Rumah Dinas' || c === 'Kendaraan' || c === 'Plh/Plt',
  );
  const hasPerf = visibleCategories.some((c) =>
    c === 'MTL DAMS' || c === 'MTL DKRO' || c === 'Kinerja NKO',
  );
  const cardTitle =
    hasAssets && hasPerf
      ? 'Radar Pengingat Dokumen, Kendaraan & Kinerja'
      : hasPerf
        ? 'Radar Pengingat MTL & Kinerja NKO'
        : 'Pengingat Masa Berlaku Dokumen & Kendaraan';
  const emptyText =
    hasAssets && hasPerf
      ? 'Seluruh masa berlaku aset, tenggat MTL DAMS/DKRO, dan sorotan NKO dalam kondisi aman.'
      : hasPerf
        ? 'Tidak ada tenggat MTL DAMS/DKRO (≤7 hari/lewat batas) maupun sorotan NKO yang memerlukan perhatian.'
        : 'Seluruh masa berlaku SIP Laptop, Rumah Dinas, Kendaraan Dinas, dan Plh/Plt dalam kondisi aman.';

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

  const userToggledRef = useRef(false);
  const [expanded, setExpanded] = useState(() => !compact && (counts.lewat > 0 || counts.segera > 0));
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | ExpiryCategory>('Semua');
  const [selectedDocType, setSelectedDocType] = useState<'Semua' | ExpiryDocumentType>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!compact && !userToggledRef.current && (counts.lewat > 0 || counts.segera > 0)) {
      setExpanded(true);
    }
  }, [compact, counts.lewat, counts.segera]);

  const hasActiveFilter =
    selectedCategory !== 'Semua' || selectedDocType !== 'Semua' || searchQuery.trim() !== '';

  const resetFilters = () => {
    setSelectedCategory('Semua');
    setSelectedDocType('Semua');
    setSearchQuery('');
    setPage(1);
  };

  const handleSelectCategory = (cat: 'Semua' | ExpiryCategory) => {
    userToggledRef.current = true;
    setSelectedCategory(cat);
    if (cat === 'Semua') {
      setSelectedDocType('Semua');
    } else if (selectedDocType !== 'Semua' && DOC_TYPE_TO_CATEGORY[selectedDocType] !== cat) {
      setSelectedDocType('Semua');
    }
    setPage(1);
    setExpanded(true);
  };

  const handleSelectDocType = (docType: 'Semua' | ExpiryDocumentType) => {
    userToggledRef.current = true;
    setSelectedDocType(docType);
    if (docType !== 'Semua') {
      setSelectedCategory(DOC_TYPE_TO_CATEGORY[docType]);
    }
    setPage(1);
    setExpanded(true);
  };

  const filteredAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return alerts.filter((a) => {
      if (selectedCategory !== 'Semua' && a.category !== selectedCategory) return false;
      if (selectedDocType !== 'Semua' && a.documentType !== selectedDocType) return false;
      if (q) {
        const hay = `${a.category} ${a.documentType} ${a.title} ${a.subtitle} ${a.deadlineLabel} ${a.statusText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [alerts, selectedCategory, selectedDocType, searchQuery]);

  const docTypeOptions = useMemo(() => {
    const allowedDocTypes = ALL_DOC_TYPES.filter((dt) =>
      visibleCategories.includes(DOC_TYPE_TO_CATEGORY[dt]),
    );
    if (selectedCategory === 'Semua') return allowedDocTypes;
    return allowedDocTypes.filter((dt) => DOC_TYPE_TO_CATEGORY[dt] === selectedCategory);
  }, [selectedCategory, visibleCategories]);

  const paged = paginateList(filteredAlerts, page, compact ? 4 : 5);

  return (
    <section
      aria-label="Pengingat Masa Berlaku Aset dan Penugasan"
      className="rounded-xl border border-[#E5EAF1] bg-white p-4 transition-colors duration-200 sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              counts.lewat > 0
                ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200'
                : counts.segera > 0
                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/20 dark:text-amber-200'
                  : counts.total > 0
                    ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/20 dark:text-sky-200'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200'
            }`}
          >
            {counts.total === 0 ? (
              <CheckCircle2 className="h-4.5 w-4.5" />
            ) : (
              <BellRing className="h-4.5 w-4.5" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
              {cardTitle}
            </h2>
            {counts.total === 0 ? (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{emptyText}</p>
            ) : (
              <p className="font-mono-tabular mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {counts.total} item perlu perhatian
                {counts.lewat > 0 ? ` · ${counts.lewat} lewat batas` : ''}
                {counts.segera > 0 ? ` · ${counts.segera} segera` : ''}
                {counts.mendekati > 0 ? ` · ${counts.mendekati} mendekati` : ''}
              </p>
            )}
          </div>
        </div>

        {counts.total > 0 && (
          <button
            type="button"
            onClick={() => {
              userToggledRef.current = true;
              setExpanded((prev) => !prev);
            }}
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 sm:min-h-0 sm:self-auto dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-100 dark:hover:bg-[#1B355C]"
          >
            {expanded ? (
              <>
                Ciutkan
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Lihat Rincian ({counts.total})
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        )}
      </div>

      {counts.total > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1 rounded-lg border border-transparent bg-[#F3F5F9] p-1 dark:border-[#243B61] dark:bg-[#0A162B]">
          {(['Semua', ...visibleCategories] as const).map((cat) => {
            const active = selectedCategory === cat;
            const catCount = cat === 'Semua' ? counts.total : counts.byCategory[cat] || 0;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => handleSelectCategory(cat)}
                className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition sm:min-h-0 ${
                  active
                    ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                    : catCount === 0
                      ? 'text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-200 dark:hover:text-slate-100'
                }`}
              >
                {cat}
                <span className="font-mono-tabular ml-1 opacity-80">({catCount})</span>
              </button>
            );
          })}
        </div>
      )}

      {expanded && counts.total > 0 && (
        <div className="mt-3 space-y-3 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                aria-label="Cari pengingat masa berlaku"
                placeholder="Cari nomor SIP, nopol, perangkat, unit, atau nama..."
                className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] py-1.5 pr-8 pl-8 text-xs text-slate-900 sm:min-h-0 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setPage(1);
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedDocType}
                onChange={(e) => handleSelectDocType(e.target.value as 'Semua' | ExpiryDocumentType)}
                aria-label="Filter jenis dokumen atau pengingat"
                className="min-h-[38px] w-full rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:min-h-0 sm:w-52 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              >
                <option value="Semua">
                  Semua Jenis Dokumen ({selectedCategory === 'Semua' ? counts.total : counts.byCategory[selectedCategory] || 0})
                </option>
                {docTypeOptions.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt} ({counts.byDocType[dt] || 0})
                  </option>
                ))}
              </select>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition hover:bg-slate-100 sm:min-h-0 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-100 dark:hover:bg-[#1B355C]"
                >
                  <RotateCcw className="h-3 w-3 shrink-0" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {hasActiveFilter && filteredAlerts.length > 0 && (
            <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
              Menampilkan {filteredAlerts.length} dari {counts.total} pengingat
            </p>
          )}

          {filteredAlerts.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 rounded-xl border border-dashed border-[#E5EAF1] bg-[#F8FAFC] px-4 py-6 text-center dark:border-[#243B61] dark:bg-[#0A162B]">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Tidak ada pengingat masa berlaku untuk jenis atau kata kunci tersebut.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-pintu-primary px-3 py-1.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-0 dark:bg-pintu-accent dark:text-pintu-on-accent"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Tampilkan Semua Pengingat
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
              {paged.rows.map((item) => {
                const badge = URGENCY_BADGE_MAP[item.urgency];
                const UrgencyIcon = badge.icon;
                const canJump = item.targetMenu !== 'dashboard';
                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-2.5 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                          {item.documentType}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{item.deadlineLabel}</span>
                      </div>
                      <p className="truncate text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-100">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                        {item.subtitle}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
                      <span
                        className={`font-mono-tabular inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${badge.className}`}
                      >
                        <UrgencyIcon className="h-3 w-3 shrink-0" />
                        {item.statusText}
                      </span>
                      {canJump && (
                        <button
                          type="button"
                          onClick={() => onNavigateMenu(item.targetMenu)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-50 sm:min-h-0 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-slate-100 dark:hover:bg-[#1B355C]"
                        >
                          Tindak Lanjuti
                          <ChevronRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {filteredAlerts.length > (compact ? 4 : 5) && (
            <PaginationControls
              page={paged.safePage}
              totalPages={paged.totalPages}
              totalItems={filteredAlerts.length}
              onPageChange={setPage}
            />
          )}
        </div>
      )}
    </section>
  );
};
