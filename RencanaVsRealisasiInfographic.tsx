import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  GitCompareArrows,
  Minus,
} from 'lucide-react';
import type {
  PaguBelanjaItem,
  PaguDokumenRecord,
  RealisasiBelanja,
  RencanaBelanja,
  RevisiBelanja,
  UnitKerja,
} from '../types/pintu';
import {
  BULAN_NAMES,
  computeRencanaVsRealisasiReport,
  TRIWULAN_LIST,
  TRIWULAN_ROMAN,
  type ComparisonPeriodMode,
  type SemesterNumber,
  type TriwulanNumber,
} from '../utils/budget';
import { formatRupiah, formatRupiahCompact } from '../utils/formatters';

interface RencanaVsRealisasiInfographicProps {
  rencanaBelanja: RencanaBelanja[];
  realisasiBelanja: RealisasiBelanja[];
  paguBelanja?: PaguBelanjaItem[];
  revisiBelanja?: RevisiBelanja[];
  paguDokumen?: PaguDokumenRecord[];
  unitList: UnitKerja[];
  tahun: number;
  availableYears: number[];
  onChangeTahun: (year: number) => void;
  bulan: number;
  onChangeBulan: (bulan: number) => void;
  triwulan: TriwulanNumber;
  onChangeTriwulan: (tw: TriwulanNumber) => void;
  unitFilter: string;
  onChangeUnitFilter: (unitId: string) => void;
}

const PERIOD_TABS: ReadonlyArray<{ id: ComparisonPeriodMode; label: string }> = [
  { id: 'bulanan', label: 'Bulanan' },
  { id: 'triwulan', label: 'Triwulan' },
  { id: 'semester', label: 'Semester' },
  { id: 'tahunan', label: 'Tahunan' },
];

export const RencanaVsRealisasiInfographic: React.FC<RencanaVsRealisasiInfographicProps> = ({
  rencanaBelanja,
  realisasiBelanja,
  paguBelanja,
  revisiBelanja,
  paguDokumen,
  unitList,
  tahun,
  availableYears,
  onChangeTahun,
  bulan,
  onChangeBulan,
  triwulan,
  onChangeTriwulan,
  unitFilter,
  onChangeUnitFilter,
}) => {
  const [periodeMode, setPeriodeMode] = useState<ComparisonPeriodMode>('triwulan');
  const [semester, setSemester] = useState<SemesterNumber>(() => (bulan <= 6 ? 1 : 2));
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(null);

  const report = useMemo(
    () =>
      computeRencanaVsRealisasiReport({
        rencanaBelanja,
        realisasiBelanja,
        paguBelanja,
        revisiBelanja,
        paguDokumen,
        unitKerja: unitList,
        tahun,
        periodeMode,
        bulan,
        triwulan,
        semester,
        unitId: unitFilter,
      }),
    [
      rencanaBelanja,
      realisasiBelanja,
      paguBelanja,
      revisiBelanja,
      paguDokumen,
      unitList,
      tahun,
      periodeMode,
      bulan,
      triwulan,
      semester,
      unitFilter,
    ],
  );

  const activeUnitObj = unitList.find((u) => u.unitId === unitFilter);
  const unitLabel =
    unitFilter === 'ALL' ? 'Semua Unit Kerja Tingkat 2' : activeUnitObj?.namaUnit || unitFilter;

  const focusedBucket = useMemo(() => {
    if (report.buckets.length === 0) return null;
    if (selectedBucketKey) {
      const matched = report.buckets.find((b) => b.key === selectedBucketKey);
      if (matched) return matched;
    }
    const nonZero = report.buckets.find((b) => b.rencana > 0 || b.realisasi > 0);
    return nonZero || report.buckets[0];
  }, [report.buckets, selectedBucketKey]);

  const chartGeom = useMemo(() => {
    const count = Math.max(1, report.buckets.length);
    const W = 720;
    const H = 248;
    const padL = 62;
    const padR = 20;
    const padT = 28;
    const padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let maxNominal = 0;
    for (const b of report.buckets) {
      maxNominal = Math.max(maxNominal, b.rencana, b.realisasi);
    }
    if (maxNominal <= 0) maxNominal = 100_000_000;
    const yMax = maxNominal * 1.15;

    const colW = plotW / count;
    const pairGap = count <= 4 ? 6 : count <= 7 ? 4 : 3;
    const maxSingleBarW = count <= 3 ? 34 : count <= 6 ? 24 : 16;
    const singleBarW = Math.max(6, Math.min(maxSingleBarW, (colW * 0.68 - pairGap) / 2));
    const pairTotalW = singleBarW * 2 + pairGap;

    const nodes = report.buckets.map((b, idx) => {
      const cx = padL + colW * idx + colW / 2;
      const xRencana = cx - pairTotalW / 2;
      const xRealisasi = xRencana + singleBarW + pairGap;
      const hRencana = Math.min(plotH, (b.rencana / yMax) * plotH);
      const hRealisasi = Math.min(plotH, (b.realisasi / yMax) * plotH);
      return {
        b,
        cx,
        xRencana,
        xRealisasi,
        singleBarW,
        pairTotalW,
        hRencana,
        hRealisasi,
      };
    });

    return { W, H, padL, padR, padT, padB, plotW, plotH, colW, yMax, nodes };
  }, [report.buckets]);

  const { summary } = report;
  const hasAnyData = summary.totalRencana > 0 || summary.totalRealisasi > 0;
  const isPositiveDelta = summary.selisih >= 0;

  return (
    <section className="rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
      {/* Header & Filter Controls */}
      <div className="flex flex-col gap-3.5 border-b border-[#E5EAF1] pb-4 xl:flex-row xl:items-center xl:justify-between dark:border-[#1E3557]">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <GitCompareArrows className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            <h2 className="font-display text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
              Komparasi Rencana vs Realisasi Belanja
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {report.periodeLabel} · {unitLabel}
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {/* Segmented Period Selector */}
          <div
            role="tablist"
            aria-label="Filter Periode Komparasi"
            className="grid w-full grid-cols-4 gap-1 rounded-lg bg-[#F3F5F9] p-1 sm:inline-flex sm:w-auto dark:bg-[#091830]"
          >
            {PERIOD_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={periodeMode === tab.id}
                onClick={() => {
                  setPeriodeMode(tab.id);
                  setSelectedBucketKey(null);
                }}
                className={`min-h-[36px] rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition sm:min-h-0 sm:px-3 ${
                  periodeMode === tab.id
                    ? 'bg-pintu-primary text-pintu-on-primary shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            {periodeMode === 'bulanan' && (
              <select
                aria-label="Pilih Bulan Komparasi"
                value={bulan}
                onChange={(e) => {
                  onChangeBulan(Number(e.target.value));
                  setSelectedBucketKey(null);
                }}
                className="min-h-[40px] w-full min-w-0 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-medium text-slate-900 whitespace-nowrap sm:min-h-0 sm:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {BULAN_NAMES.map((blnName, idx) => (
                  <option key={blnName} value={idx + 1}>
                    {blnName}
                  </option>
                ))}
              </select>
            )}

            {periodeMode === 'triwulan' && (
              <select
                aria-label="Pilih Triwulan Komparasi"
                value={triwulan}
                onChange={(e) => {
                  onChangeTriwulan(Number(e.target.value) as TriwulanNumber);
                  setSelectedBucketKey(null);
                }}
                className="min-h-[40px] w-full min-w-0 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-medium text-slate-900 whitespace-nowrap sm:min-h-0 sm:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                {TRIWULAN_LIST.map((tw) => (
                  <option key={tw} value={tw}>
                    Triwulan {TRIWULAN_ROMAN[tw]}
                  </option>
                ))}
              </select>
            )}

            {periodeMode === 'semester' && (
              <select
                aria-label="Pilih Semester Komparasi"
                value={semester}
                onChange={(e) => {
                  setSemester(Number(e.target.value) as SemesterNumber);
                  setSelectedBucketKey(null);
                }}
                className="min-h-[40px] w-full min-w-0 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-medium text-slate-900 whitespace-nowrap sm:min-h-0 sm:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
              >
                <option value={1}>Semester I (Jan–Jun)</option>
                <option value={2}>Semester II (Jul–Des)</option>
              </select>
            )}

            <select
              aria-label="Tahun Anggaran Komparasi"
              value={tahun}
              onChange={(e) => {
                onChangeTahun(Number(e.target.value));
                setSelectedBucketKey(null);
              }}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-medium text-slate-900 whitespace-nowrap sm:min-h-0 sm:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  TA {yr}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Unit Kerja Komparasi"
              value={unitFilter}
              onChange={(e) => {
                onChangeUnitFilter(e.target.value);
                setSelectedBucketKey(null);
              }}
              className="col-span-2 min-h-[40px] w-full min-w-0 truncate rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-medium text-slate-900 sm:col-span-1 sm:min-h-0 sm:w-auto sm:max-w-[240px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              <option value="ALL">Semua Unit Kerja Tingkat 2</option>
              {unitList.map((u) => (
                <option key={u.unitId} value={u.unitId}>
                  {u.namaUnit}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 4-Metric Comparison Strip */}
      <div className="mt-4 grid grid-cols-1 divide-y divide-[#E5EAF1] rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4 dark:divide-[#1E3557] dark:border-[#1E3557] dark:bg-[#091830]">
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Target Rencana Belanja</p>
          <p className="font-mono-tabular mt-1 text-base font-bold text-sky-700 dark:text-sky-300">
            {formatRupiah(summary.totalRencana)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {summary.rencanaCount} rencana bulanan tercatat
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Realisasi Belanja Aktual</p>
          <p className="font-mono-tabular mt-1 text-base font-bold text-emerald-700 dark:text-emerald-400">
            {formatRupiah(summary.totalRealisasi)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {summary.realisasiCount} transaksi realisasi tercatat
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Selisih (Realisasi − Rencana)</p>
          <p
            className={`font-mono-tabular mt-1 text-base font-bold ${
              summary.selisih === 0
                ? 'text-slate-700 dark:text-slate-200'
                : isPositiveDelta
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {summary.selisih > 0 ? '+' : summary.selisih < 0 ? '−' : ''}
            {formatRupiah(Math.abs(summary.selisih))}
          </p>
          <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            {summary.selisih > 0 ? (
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : summary.selisih < 0 ? (
              <ArrowDownRight className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
            ) : (
              <Minus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}
            <span>
              {summary.selisih > 0
                ? 'Realisasi melampaui rencana'
                : summary.selisih < 0
                  ? 'Belum terealisasi dari rencana'
                  : 'Seimbang dengan rencana'}
            </span>
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Capaian Terhadap Rencana</p>
          <p className="font-mono-tabular mt-1 text-base font-bold text-slate-900 dark:text-white">
            {summary.totalRencana > 0 ? `${summary.capaianPersen}%` : '—'}
          </p>
          <p
            className={`mt-1 text-[11px] font-semibold ${
              summary.totalRencana <= 0
                ? 'text-slate-500 dark:text-slate-400'
                : summary.capaianPersen >= 100
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : summary.capaianPersen >= 85
                    ? 'text-sky-700 dark:text-sky-300'
                    : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {summary.statusLabel}
          </p>
        </div>
      </div>

      {/* Main Chart + Breakdown */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Grouped Bar Chart */}
        <div className="flex flex-col rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-4 lg:col-span-8 dark:border-[#1E3557] dark:bg-[#091830]">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{report.chartTitle}</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{report.chartSubtitle}</p>
            </div>
            {focusedBucket && (
              <span className="font-mono-tabular text-xs font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                Fokus: {focusedBucket.shortLabel} ({focusedBucket.rencana > 0 ? `${focusedBucket.capaianPersen}%` : '—'})
              </span>
            )}
          </div>

          {!hasAnyData ? (
            <div className="mt-4 flex min-h-[210px] items-center justify-center rounded-lg border border-dashed border-[#DFE4EC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              Belum ada data target rencana maupun realisasi belanja pada {report.periodeLabel} ({unitLabel}).
            </div>
          ) : (
            <div className="mt-3 w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`}
                className="h-auto min-w-[520px] w-full select-none"
                role="img"
                aria-label={report.chartTitle}
              >
                {/* Horizontal grid lines + Rupiah axis */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = chartGeom.padT + chartGeom.plotH * (1 - ratio);
                  const nominalTick = chartGeom.yMax * ratio;
                  return (
                    <g key={ratio}>
                      <line
                        x1={chartGeom.padL}
                        y1={y}
                        x2={chartGeom.W - chartGeom.padR}
                        y2={y}
                        stroke="currentColor"
                        strokeDasharray={ratio === 0 ? undefined : '3 4'}
                        className={
                          ratio === 0
                            ? 'text-slate-300 dark:text-slate-700'
                            : 'text-slate-200 dark:text-slate-800'
                        }
                      />
                      <text
                        x={chartGeom.padL - 8}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-400 font-mono text-[9.5px] dark:fill-slate-500"
                      >
                        {ratio === 0 ? 'Rp 0' : formatRupiahCompact(nominalTick)}
                      </text>
                    </g>
                  );
                })}

                {/* Quarter dividers for annual view */}
                {periodeMode === 'tahunan' &&
                  [3, 6, 9].map((qEnd) => {
                    const xSep = chartGeom.padL + chartGeom.colW * qEnd;
                    return (
                      <line
                        key={qEnd}
                        x1={xSep}
                        y1={chartGeom.padT}
                        x2={xSep}
                        y2={chartGeom.padT + chartGeom.plotH + 18}
                        stroke="currentColor"
                        strokeDasharray="2 3"
                        className="text-slate-200 dark:text-slate-800"
                      />
                    );
                  })}

                {/* Paired Rencana vs Realisasi Bars */}
                {chartGeom.nodes.map((node) => {
                  const baseY = chartGeom.padT + chartGeom.plotH;
                  const yRencana = baseY - node.hRencana;
                  const yRealisasi = baseY - node.hRealisasi;
                  const isFocused = focusedBucket?.key === node.b.key;

                  return (
                    <g
                      key={node.b.key}
                      onClick={() => setSelectedBucketKey(node.b.key)}
                      className="cursor-pointer"
                    >
                      <title>
                        {`${node.b.label}\nTarget Rencana: ${formatRupiah(node.b.rencana)}\nRealisasi Aktual: ${formatRupiah(node.b.realisasi)}\nSelisih: ${node.b.selisih >= 0 ? '+' : '-'}${formatRupiah(Math.abs(node.b.selisih))}\nCapaian: ${node.b.rencana > 0 ? `${node.b.capaianPersen}%` : '-'}`}
                      </title>

                      {isFocused && (
                        <rect
                          x={node.xRencana - 6}
                          y={chartGeom.padT - 6}
                          width={node.pairTotalW + 12}
                          height={chartGeom.plotH + 12}
                          rx={6}
                          className="fill-pintu-primary/[0.06] dark:fill-pintu-accent/[0.1]"
                        />
                      )}

                      {/* Target Rencana Bar */}
                      <rect
                        x={node.xRencana}
                        y={node.hRencana > 0 ? yRencana : baseY - 2}
                        width={node.singleBarW}
                        height={node.hRencana > 0 ? node.hRencana : 2}
                        rx={3}
                        className="fill-sky-600/80 transition-opacity dark:fill-sky-400/80"
                        opacity={node.hRencana > 0 ? (isFocused ? 1 : 0.85) : 0.25}
                      />

                      {/* Realisasi Aktual Bar */}
                      <rect
                        x={node.xRealisasi}
                        y={node.hRealisasi > 0 ? yRealisasi : baseY - 2}
                        width={node.singleBarW}
                        height={node.hRealisasi > 0 ? node.hRealisasi : 2}
                        rx={3}
                        className="fill-emerald-600 transition-opacity dark:fill-emerald-400"
                        opacity={node.hRealisasi > 0 ? (isFocused ? 1 : 0.88) : 0.25}
                      />

                      {/* Percentage Callout above bars when focused and value exists */}
                      {isFocused && node.b.rencana > 0 && (
                        <text
                          x={node.cx}
                          y={Math.max(12, Math.min(yRencana, yRealisasi) - 8)}
                          textAnchor="middle"
                          className="fill-slate-700 font-mono text-[9.5px] font-bold dark:fill-slate-200"
                        >
                          {node.b.capaianPersen}%
                        </text>
                      )}

                      {/* X-axis label */}
                      <text
                        x={node.cx}
                        y={chartGeom.H - 22}
                        textAnchor="middle"
                        className={
                          isFocused
                            ? 'fill-pintu-primary text-[10.5px] font-bold dark:fill-pintu-accent'
                            : 'fill-slate-500 text-[10px] font-medium dark:fill-slate-400'
                        }
                      >
                        {node.b.shortLabel}
                      </text>

                      {/* Sub-label for Triwulan/Semester */}
                      {periodeMode !== 'tahunan' && node.b.subLabel && periodeMode !== 'bulanan' && (
                        <text
                          x={node.cx}
                          y={chartGeom.H - 7}
                          textAnchor="middle"
                          className="fill-slate-400 text-[9px] dark:fill-slate-500"
                        >
                          {node.b.subLabel}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Quarter Sub-labels in Annual view */}
                {periodeMode === 'tahunan' &&
                  TRIWULAN_LIST.map((tw, idx) => {
                    const qCenter = chartGeom.padL + chartGeom.colW * (idx * 3 + 1.5);
                    return (
                      <text
                        key={tw}
                        x={qCenter}
                        y={chartGeom.H - 7}
                        textAnchor="middle"
                        className="fill-slate-400 text-[9px] font-medium dark:fill-slate-500"
                      >
                        TW {TRIWULAN_ROMAN[tw]}
                      </text>
                    );
                  })}
              </svg>
            </div>
          )}

          {/* Selected Bucket Readout + Legend */}
          <div className="mt-2 flex flex-col gap-2 border-t border-[#E5EAF1] pt-3 text-[11px] text-slate-600 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557] dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-600/80 dark:bg-sky-400/80" />
                Target Rencana
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-400" />
                Realisasi Aktual
              </span>
            </div>
            {focusedBucket && hasAnyData && (
              <div className="font-mono-tabular flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {focusedBucket.label}:
                </span>
                <span>Rencana {formatRupiahCompact(focusedBucket.rencana)}</span>
                <span>Realisasi {formatRupiahCompact(focusedBucket.realisasi)}</span>
                <span
                  className={
                    focusedBucket.selisih >= 0
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'font-semibold text-amber-700 dark:text-amber-300'
                  }
                >
                  {focusedBucket.selisih >= 0 ? '+' : '−'}
                  {formatRupiahCompact(Math.abs(focusedBucket.selisih))}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Breakdown by Jenis Belanja */}
        <div className="flex flex-col justify-between rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-4 lg:col-span-4 dark:border-[#1E3557] dark:bg-[#091830]">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Komparasi per Jenis Belanja
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {report.periodeLabel}
            </p>
          </div>

          <div className="mt-3 divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
            {report.byJenis.map((item) => {
              const maxScale = Math.max(1, item.rencana, item.realisasi);
              const wRencana = item.rencana > 0 ? Math.round((item.rencana / maxScale) * 100) : 0;
              const wRealisasi = item.realisasi > 0 ? Math.round((item.realisasi / maxScale) * 100) : 0;

              return (
                <div key={item.kode} className="py-3 first:pt-1 last:pb-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                      {item.kode} · {item.nama}
                    </p>
                    <span className="font-mono-tabular shrink-0 text-xs font-bold text-slate-900 dark:text-white">
                      {item.rencana > 0 ? `${item.capaianPersen}%` : '—'}
                    </span>
                  </div>

                  {/* Dual Proportional Bars */}
                  <div className="mt-2 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="w-14 shrink-0 text-[10px] text-slate-500 dark:text-slate-400">Rencana</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-sky-600/80 dark:bg-sky-400/80"
                          style={{ width: `${wRencana}%` }}
                        />
                      </div>
                      <span className="font-mono-tabular w-20 shrink-0 text-right text-[10px] font-medium text-slate-700 dark:text-slate-200">
                        {formatRupiahCompact(item.rencana)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-14 shrink-0 text-[10px] text-slate-500 dark:text-slate-400">Realisasi</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
                          style={{ width: `${wRealisasi}%` }}
                        />
                      </div>
                      <span className="font-mono-tabular w-20 shrink-0 text-right text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatRupiahCompact(item.realisasi)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                    <span>Selisih</span>
                    <span
                      className={`font-mono-tabular font-semibold ${
                        item.selisih === 0
                          ? 'text-slate-600 dark:text-slate-300'
                          : item.selisih > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {item.selisih > 0 ? '+' : item.selisih < 0 ? '−' : ''}
                      {formatRupiahCompact(Math.abs(item.selisih))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Unit Kerja Comparison Breakdown */}
      {report.byUnit.length > 0 && (
        <div className="mt-5 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 sm:text-sm dark:text-white">
                Pencapaian Rencana per Unit Kerja Tingkat 2
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Klik unit kerja untuk memfokuskan filter, atau pilih kembali unit aktif untuk melihat seluruh unit
              </p>
            </div>
            {unitFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => {
                  onChangeUnitFilter('ALL');
                  setSelectedBucketKey(null);
                }}
                className="text-xs font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
              >
                Tampilkan Semua Unit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {report.byUnit.map((u) => {
              const isSelected = unitFilter === u.unitId;
              const barPct = u.rencana > 0 ? Math.min(100, u.capaianPersen) : 0;

              return (
                <button
                  key={u.unitId}
                  type="button"
                  onClick={() => {
                    onChangeUnitFilter(isSelected ? 'ALL' : u.unitId);
                    setSelectedBucketKey(null);
                  }}
                  className={`flex flex-col rounded-lg border p-3 text-left transition ${
                    isSelected
                      ? 'border-pintu-primary bg-pintu-primary/5 dark:border-pintu-accent dark:bg-pintu-accent/10'
                      : 'border-[#E5EAF1] bg-[#FAFBFD] hover:border-slate-300 dark:border-[#1E3557] dark:bg-[#091830] dark:hover:border-[#2A4A77]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                      {u.kodeUnit} · {u.namaUnit}
                    </span>
                    <span className="font-mono-tabular shrink-0 text-xs font-bold text-slate-900 dark:text-white">
                      {u.rencana > 0 ? `${u.capaianPersen}%` : '—'}
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        u.capaianPersen >= 100
                          ? 'bg-emerald-600 dark:bg-emerald-400'
                          : u.capaianPersen >= 85
                            ? 'bg-sky-600 dark:bg-sky-400'
                            : 'bg-amber-500 dark:bg-amber-400'
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>

                  <div className="font-mono-tabular mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Rnc: {formatRupiahCompact(u.rencana)}</span>
                    <span>Rls: {formatRupiahCompact(u.realisasi)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
