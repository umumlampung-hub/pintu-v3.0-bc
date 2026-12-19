import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Building2,
  Compass,
  Minus,
  Settings2,
  TrendingUp,
} from 'lucide-react';
import type { NkoRecord, NkoTriwulan } from '../types/pintu';
import {
  computeNkoPredikat,
  formatNkoScore,
  getTriwulanOrder,
  NKO_TRIWULAN_OPTIONS,
  sortNkoRecords,
} from '../utils/nkoExcel';

interface NkoInfographicCardProps {
  records: NkoRecord[];
  canManage?: boolean;
  compact?: boolean;
  onOpenManager?: () => void;
}

const PERSPECTIVE_META: Array<{
  key: keyof NkoRecord['perspektif'];
  label: string;
  barClass: string;
}> = [
  {
    key: 'stakeholder',
    label: 'Stakeholder',
    barClass: 'bg-pintu-primary dark:bg-pintu-accent',
  },
  {
    key: 'customer',
    label: 'Customer',
    barClass: 'bg-sky-600 dark:bg-sky-400',
  },
  {
    key: 'internalProcess',
    label: 'Internal Process',
    barClass: 'bg-indigo-600 dark:bg-indigo-400',
  },
  {
    key: 'learningGrowth',
    label: 'Learning and Growth',
    barClass: 'bg-emerald-600 dark:bg-emerald-400',
  },
];

export const NkoInfographicCard: React.FC<NkoInfographicCardProps> = ({
  records,
  canManage = false,
  compact = false,
  onOpenManager,
}) => {
  const sortedRecords = useMemo(() => sortNkoRecords(records), [records]);

  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const r of sortedRecords) yrs.add(r.tahun);
    return Array.from(yrs).sort((a, b) => b - a);
  }, [sortedRecords]);

  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedTw, setSelectedTw] = useState<NkoTriwulan | null>(null);
  const [perspectiveScope, setPerspectiveScope] = useState<'Kanwil' | 'KPPN'>('Kanwil');

  const activeYear = useMemo(() => {
    if (selectedYear && availableYears.includes(selectedYear)) return selectedYear;
    return availableYears[0] ?? new Date().getFullYear();
  }, [selectedYear, availableYears]);

  const yearRecords = useMemo(
    () => sortedRecords.filter((r) => r.tahun === activeYear),
    [sortedRecords, activeYear],
  );

  const availableTws = useMemo(() => {
    const set = new Set<NkoTriwulan>();
    for (const r of yearRecords) set.add(r.triwulan);
    return NKO_TRIWULAN_OPTIONS.filter((tw) => set.has(tw));
  }, [yearRecords]);

  const activeTw = useMemo<NkoTriwulan>(() => {
    if (selectedTw && availableTws.includes(selectedTw)) return selectedTw;
    return availableTws[availableTws.length - 1] ?? 'TW I';
  }, [selectedTw, availableTws]);

  const twRecords = useMemo(
    () => yearRecords.filter((r) => r.triwulan === activeTw),
    [yearRecords, activeTw],
  );

  const kanwilRecord = useMemo(
    () => twRecords.find((r) => r.jenisUnit === 'Kanwil') || null,
    [twRecords],
  );

  const kppnRecords = useMemo(
    () =>
      twRecords
        .filter((r) => r.jenisUnit === 'KPPN')
        .sort((a, b) => b.skorNko - a.skorNko),
    [twRecords],
  );

  const prevKanwilRecord = useMemo(() => {
    const curOrder = getTriwulanOrder(activeTw);
    const candidates = sortedRecords
      .filter((r) => r.jenisUnit === 'Kanwil')
      .filter((r) => r.tahun < activeYear || (r.tahun === activeYear && getTriwulanOrder(r.triwulan) < curOrder));
    return candidates[0] || null;
  }, [sortedRecords, activeYear, activeTw]);

  const kanwilDelta = useMemo(() => {
    if (!kanwilRecord || !prevKanwilRecord) return null;
    return Math.round((kanwilRecord.skorNko - prevKanwilRecord.skorNko) * 100) / 100;
  }, [kanwilRecord, prevKanwilRecord]);

  const kppnAvg = useMemo(() => {
    if (kppnRecords.length === 0) return null;
    const sum = kppnRecords.reduce((acc, r) => acc + r.skorNko, 0);
    return Math.round((sum / kppnRecords.length) * 100) / 100;
  }, [kppnRecords]);

  const effectiveScope: 'Kanwil' | 'KPPN' =
    perspectiveScope === 'KPPN' && kppnRecords.length > 0
      ? 'KPPN'
      : kanwilRecord
        ? 'Kanwil'
        : kppnRecords.length > 0
          ? 'KPPN'
          : 'Kanwil';

  const perspectiveScores = useMemo(() => {
    return PERSPECTIVE_META.map((meta) => {
      if (effectiveScope === 'Kanwil') {
        return {
          ...meta,
          score: kanwilRecord ? kanwilRecord.perspektif[meta.key] : null,
        };
      }
      const vals = kppnRecords
        .map((r) => r.perspektif[meta.key])
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      const avg =
        vals.length > 0
          ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100
          : null;
      return { ...meta, score: avg };
    });
  }, [effectiveScope, kanwilRecord, kppnRecords]);

  const hasAnyPerspectiveScore = perspectiveScores.some((p) => p.score !== null);

  const trendPoints = useMemo(() => {
    return NKO_TRIWULAN_OPTIONS.map((tw) => {
      const kw = yearRecords.find((r) => r.triwulan === tw && r.jenisUnit === 'Kanwil') || null;
      const kpList = yearRecords.filter((r) => r.triwulan === tw && r.jenisUnit === 'KPPN');
      const kpAvg =
        kpList.length > 0
          ? Math.round((kpList.reduce((a, b) => a + b.skorNko, 0) / kpList.length) * 100) / 100
          : null;
      return {
        tw,
        kanwilScore: kw ? kw.skorNko : null,
        kppnAvg: kpAvg,
      };
    });
  }, [yearRecords]);

  const maxBarScale = 120;
  const toBarPct = (score: number | null): number => {
    if (score === null || !Number.isFinite(score)) return 0;
    return Math.max(4, Math.min(100, (score / maxBarScale) * 100));
  };

  const headlineRecord = kanwilRecord || kppnRecords[0] || null;
  const headlinePredikat = headlineRecord ? computeNkoPredikat(headlineRecord.skorNko) : null;

  return (
    <section
      aria-label="Infografis Nilai Kinerja Organisasi (NKO)"
      className="min-w-0 overflow-hidden rounded-2xl border border-[#E5EAF1] bg-white p-3.5 transition-colors duration-200 sm:rounded-xl sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-[#E5EAF1] pb-3.5 sm:pb-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#243B61]">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Nilai Kinerja Organisasi (NKO)
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-300">
            Capaian triwulanan Kanwil &amp; KPPN beserta rincian 4 perspektif kinerja
            {sortedRecords.length > 0 ? ` · ${activeTw} ${activeYear}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableYears.length > 1 && (
            <select
              value={activeYear}
              onChange={(e) => {
                setSelectedYear(Number(e.target.value));
                setSelectedTw(null);
              }}
              aria-label="Pilih tahun NKO"
              className="min-h-[36px] rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:focus:border-pintu-accent"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          )}

          {availableTws.length > 1 && (
            <div
              role="group"
              aria-label="Filter Triwulan NKO"
              className="inline-flex items-center gap-1 rounded-lg bg-[#F3F5F9] p-1 dark:bg-[#0A162B]"
            >
              {availableTws.map((tw) => {
                const active = tw === activeTw;
                return (
                  <button
                    key={tw}
                    type="button"
                    onClick={() => setSelectedTw(tw)}
                    className={`min-h-[28px] rounded-md px-2.5 text-[11px] font-semibold transition whitespace-nowrap ${
                      active
                        ? 'bg-pintu-primary text-pintu-on-primary shadow-xs dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {tw}
                  </button>
                );
              })}
            </div>
          )}

          {canManage && onOpenManager && (
            <button
              type="button"
              onClick={onOpenManager}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#152A4A]"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Kelola Data
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {sortedRecords.length === 0 ? (
        <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-8 text-center dark:border-[#2A456F] dark:bg-[#0A162B]">
          <Award className="h-8 w-8 text-slate-400 dark:text-slate-500" />
          <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            Belum ada data NKO yang ditampilkan
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            {canManage
              ? 'Input capaian NKO triwulanan Kanwil & KPPN beserta rincian perspektif melalui form atau impor template Excel di menu Manajemen Kinerja.'
              : 'Data NKO triwulanan akan muncul di sini setelah diperbarui oleh Pelaksana SDM dan Kinerja atau Admin.'}
          </p>
          {canManage && onOpenManager && (
            <button
              type="button"
              onClick={onOpenManager}
              className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
            >
              <Settings2 className="h-3.5 w-3.5 text-pintu-accent" />
              Kelola Data NKO
            </button>
          )}
        </div>
      ) : (
        <div className={`mt-4 grid gap-4 ${compact ? 'grid-cols-1' : 'lg:grid-cols-12'}`}>
          {/* Kolom Kiri: Sorotan Skor Kanwil + Tren Triwulanan */}
          <div className={`flex flex-col gap-4 ${compact ? '' : 'lg:col-span-5'}`}>
            {/* Sorotan Utama */}
            <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 dark:border-[#243B61] dark:bg-[#0A162B]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {kanwilRecord
                      ? `NKO ${kanwilRecord.namaUnit}`
                      : headlineRecord
                        ? `NKO Tertinggi (${headlineRecord.namaUnit})`
                        : 'NKO Kanwil'}
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                    <span className="font-mono-tabular text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {headlineRecord ? formatNkoScore(headlineRecord.skorNko) : '—'}
                    </span>
                    {headlinePredikat && (
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${headlinePredikat.badgeClass}`}
                      >
                        {headlinePredikat.label}
                      </span>
                    )}
                  </div>
                </div>

                {kanwilDelta !== null && (
                  <div
                    className={`inline-flex shrink-0 items-center gap-0.5 rounded-md px-2 py-1 font-mono-tabular text-[11px] font-semibold ${
                      kanwilDelta > 0
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : kanwilDelta < 0
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-[#152A4A] dark:text-slate-300'
                    }`}
                    title={`Dibanding ${prevKanwilRecord?.triwulan} ${prevKanwilRecord?.tahun}`}
                  >
                    {kanwilDelta > 0 ? (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    ) : kanwilDelta < 0 ? (
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    ) : (
                      <Minus className="h-3.5 w-3.5" />
                    )}
                    {kanwilDelta > 0 ? '+' : ''}
                    {formatNkoScore(kanwilDelta)}
                  </div>
                )}
              </div>

              {headlineRecord && (
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                    <span>
                      Target:{' '}
                      <strong className="font-mono-tabular">
                        {formatNkoScore(headlineRecord.target)}
                      </strong>
                    </span>
                    <span className="font-mono-tabular font-semibold">
                      {((headlineRecord.skorNko / Math.max(1, headlineRecord.target)) * 100).toFixed(
                        1,
                      )}
                      % capaian
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1B3156]">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${headlinePredikat?.barClass || 'bg-pintu-primary'}`}
                      style={{ width: `${toBarPct(headlineRecord.skorNko)}%` }}
                    />
                  </div>
                  {headlineRecord.catatan && (
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {headlineRecord.catatan}
                    </p>
                  )}
                </div>
              )}

              {kppnAvg !== null && (
                <div className="mt-3 flex items-center justify-between border-t border-[#E5EAF1] pt-2.5 text-xs dark:border-[#243B61]">
                  <span className="text-slate-600 dark:text-slate-300">
                    Rata-rata {kppnRecords.length} KPPN
                  </span>
                  <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                    {formatNkoScore(kppnAvg)}
                  </span>
                </div>
              )}
            </div>

            {/* Tren NKO Triwulanan */}
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]/60">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Tren Triwulanan {activeYear}
                  </h3>
                </div>
                <div className="flex items-center gap-2.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-xs bg-pintu-primary dark:bg-pintu-accent" />
                    Kanwil
                  </span>
                  {kppnRecords.length > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-xs bg-sky-500 dark:bg-sky-400" />
                      KPPN
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {trendPoints.map((pt) => {
                  const isCurrent = pt.tw === activeTw;
                  const hasData = pt.kanwilScore !== null || pt.kppnAvg !== null;
                  return (
                    <button
                      key={pt.tw}
                      type="button"
                      disabled={!hasData}
                      onClick={() => hasData && setSelectedTw(pt.tw)}
                      className={`flex flex-col items-center rounded-lg p-2 text-center transition ${
                        isCurrent
                          ? 'bg-[#EEF2F8] ring-1 ring-pintu-primary/30 dark:bg-[#152A4A] dark:ring-pintu-accent/40'
                          : hasData
                            ? 'hover:bg-[#F8FAFC] dark:hover:bg-[#152A4A]/50'
                            : 'opacity-50'
                      }`}
                    >
                      <div className="flex h-20 w-full items-end justify-center gap-1.5">
                        <div className="flex h-full w-4 flex-col justify-end rounded-xs bg-slate-100 dark:bg-[#132544]">
                          {pt.kanwilScore !== null && (
                            <div
                              className="w-full rounded-t-xs bg-pintu-primary transition-all duration-300 dark:bg-pintu-accent"
                              style={{ height: `${toBarPct(pt.kanwilScore)}%` }}
                              title={`Kanwil ${pt.tw}: ${formatNkoScore(pt.kanwilScore)}`}
                            />
                          )}
                        </div>
                        <div className="flex h-full w-4 flex-col justify-end rounded-xs bg-slate-100 dark:bg-[#132544]">
                          {pt.kppnAvg !== null && (
                            <div
                              className="w-full rounded-t-xs bg-sky-500 transition-all duration-300 dark:bg-sky-400"
                              style={{ height: `${toBarPct(pt.kppnAvg)}%` }}
                              title={`Rata-rata KPPN ${pt.tw}: ${formatNkoScore(pt.kppnAvg)}`}
                            />
                          )}
                        </div>
                      </div>
                      <span className="mt-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        {pt.tw}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                        {pt.kanwilScore !== null
                          ? pt.kanwilScore.toFixed(1)
                          : pt.kppnAvg !== null
                            ? pt.kppnAvg.toFixed(1)
                            : '—'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Kolom Kanan: 4 Perspektif BSC + Peringkat KPPN */}
          <div className={`flex flex-col gap-4 ${compact ? '' : 'lg:col-span-7'}`}>
            {/* Rincian 4 Perspektif */}
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]/60">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Compass className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    NKO per Perspektif ({effectiveScope === 'Kanwil' ? 'Kanwil' : 'Rata-rata KPPN'})
                  </h3>
                </div>
                {kanwilRecord && kppnRecords.length > 0 && (
                  <div className="inline-flex rounded-lg bg-[#F3F5F9] p-0.5 dark:bg-[#0F1F38]">
                    {(['Kanwil', 'KPPN'] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setPerspectiveScope(sc)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                          effectiveScope === sc
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E355B] dark:text-white'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        {sc}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!hasAnyPerspectiveScore ? (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Rincian skor 4 perspektif belum diisi untuk periode {activeTw} {activeYear}.
                </p>
              ) : (
                <div className="space-y-3">
                  {perspectiveScores.map((item) => (
                    <div key={item.key}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {item.label}
                        </span>
                        <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {formatNkoScore(item.score)}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#132544]">
                        {item.score !== null && (
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${item.barClass}`}
                            style={{ width: `${toBarPct(item.score)}%` }}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Perbandingan / Peringkat KPPN */}
            {kppnRecords.length > 0 && (
              <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]/60">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Capaian KPPN ({activeTw} {activeYear})
                    </h3>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                    {kppnRecords.length} unit
                  </span>
                </div>

                <div className="space-y-2">
                  {kppnRecords.map((rec, idx) => {
                    const pred = computeNkoPredikat(rec.skorNko);
                    return (
                      <div
                        key={rec.id}
                        className="flex flex-col gap-1.5 rounded-lg bg-[#F8FAFC] px-3 py-2 sm:flex-row sm:items-center sm:gap-3 dark:bg-[#0F1F38]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-200/80 font-mono-tabular text-[11px] font-bold text-slate-700 dark:bg-[#1B3156] dark:text-slate-200">
                            {idx + 1}
                          </span>
                          <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {rec.namaUnit}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 sm:w-52 sm:shrink-0">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1B3156]">
                            <div
                              className={`h-full rounded-full ${pred.barClass}`}
                              style={{ width: `${toBarPct(rec.skorNko)}%` }}
                            />
                          </div>
                          <span className="w-14 text-right font-mono-tabular text-xs font-bold text-slate-900 dark:text-white">
                            {formatNkoScore(rec.skorNko)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
