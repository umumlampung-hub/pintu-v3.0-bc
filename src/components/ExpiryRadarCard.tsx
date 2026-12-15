import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
} from 'lucide-react';
import type { MenuId } from '../types/pintu';
import type { ExpiryAlertItem, ExpiryCategory, ExpiryUrgency } from '../utils/expiryRadar';
import { paginateList } from '../utils/formatters';
import { PaginationControls } from './CommonUI';

interface ExpiryRadarCardProps {
  alerts: ExpiryAlertItem[];
  onNavigateMenu: (menu: MenuId) => void;
  compact?: boolean;
}

const URGENCY_BADGE_MAP: Record<
  ExpiryUrgency,
  { label: string; className: string; icon: React.FC<{ className?: string }> }
> = {
  lewat: {
    label: 'Lewat Batas',
    className:
      'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
    icon: AlertTriangle,
  },
  segera: {
    label: 'Segera',
    className:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    icon: Clock,
  },
  mendekati: {
    label: 'Mendekati',
    className:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
    icon: BellRing,
  },
};

export const ExpiryRadarCard: React.FC<ExpiryRadarCardProps> = ({
  alerts,
  onNavigateMenu,
  compact = false,
}) => {
  const counts = useMemo(() => {
    let lewat = 0;
    let segera = 0;
    let mendekati = 0;
    for (const a of alerts) {
      if (a.urgency === 'lewat') lewat += 1;
      else if (a.urgency === 'segera') segera += 1;
      else mendekati += 1;
    }
    return { lewat, segera, mendekati, total: alerts.length };
  }, [alerts]);

  const userToggledRef = useRef(false);
  const [expanded, setExpanded] = useState(() => !compact && (counts.lewat > 0 || counts.segera > 0));
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | ExpiryCategory>('Semua');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!compact && !userToggledRef.current && (counts.lewat > 0 || counts.segera > 0)) {
      setExpanded(true);
    }
  }, [compact, counts.lewat, counts.segera]);

  const availableCategories = useMemo(() => {
    const cats = new Set<ExpiryCategory>();
    for (const a of alerts) cats.add(a.category);
    return Array.from(cats);
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    if (selectedCategory === 'Semua') return alerts;
    return alerts.filter((a) => a.category === selectedCategory);
  }, [alerts, selectedCategory]);

  const paged = paginateList(filteredAlerts, page, compact ? 4 : 5);

  return (
    <section
      aria-label="Pengingat Masa Berlaku Aset dan Penugasan"
      className="rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              counts.lewat > 0
                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                : counts.segera > 0
                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  : counts.total > 0
                    ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
            }`}
          >
            {counts.total === 0 ? (
              <CheckCircle2 className="h-4.5 w-4.5" />
            ) : (
              <BellRing className="h-4.5 w-4.5" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
              Pengingat Masa Berlaku Dokumen &amp; Kendaraan
            </h2>
            {counts.total === 0 ? (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Seluruh masa berlaku SIP Laptop, Rumah Dinas, Kendaraan Dinas, dan Plh/Plt dalam kondisi aman.
              </p>
            ) : (
              <p className="font-mono-tabular mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {counts.total} item perlu perhatian
                {counts.lewat > 0 ? ` · ${counts.lewat} lewat batas` : ''}
                {counts.segera > 0 ? ` · ${counts.segera} segera (≤7 hari)` : ''}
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
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 sm:min-h-0 sm:self-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-[#102648]"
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

      {expanded && counts.total > 0 && (
        <div className="mt-4 space-y-3 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]">
          {availableCategories.length > 1 && (
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F3F5F9] p-1 dark:bg-[#091830]">
              {(['Semua', ...availableCategories] as const).map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      setPage(1);
                    }}
                    className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition sm:min-h-0 ${
                      active
                        ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          )}

          <div className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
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
                        {item.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{item.deadlineLabel}</span>
                    </div>
                    <p className="truncate text-xs font-semibold text-slate-900 sm:text-sm dark:text-white">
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
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-50 sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-[#102648]"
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
