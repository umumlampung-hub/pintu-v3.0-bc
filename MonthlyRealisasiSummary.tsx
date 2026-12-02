import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Search,
  TrendingUp,
} from 'lucide-react';
import type {
  JenisBelanjaKode,
  PaguBelanjaItem,
  PaguDokumenRecord,
  RealisasiBelanja,
  RencanaBelanja,
  RevisiBelanja,
  UnitKerja,
} from '../types/pintu';
import {
  BULAN_NAMES,
  formatBulanNama,
  JENIS_BELANJA_META,
  TRIWULAN_LIST,
  TRIWULAN_ROMAN,
  type MonthlyBudgetReport,
  type TriwulanNumber,
} from '../utils/budget';
import { formatRupiah, formatRupiahCompact, paginateList } from '../utils/formatters';
import { PaginationControls } from './CommonUI';
import { RencanaVsRealisasiInfographic } from './RencanaVsRealisasiInfographic';

interface MonthlyRealisasiSummaryProps {
  report: MonthlyBudgetReport;
  rencanaBelanja: RencanaBelanja[];
  realisasiBelanja: RealisasiBelanja[];
  paguBelanja?: PaguBelanjaItem[];
  revisiBelanja?: RevisiBelanja[];
  paguDokumen?: PaguDokumenRecord[];
  tahun: number;
  availableYears: number[];
  onChangeTahun: (year: number) => void;
  triwulan: TriwulanNumber;
  onChangeTriwulan: (tw: TriwulanNumber) => void;
  bulan: number;
  onChangeBulan: (bulan: number) => void;
  unitFilter: string;
  unitList: UnitKerja[];
  onChangeUnitFilter: (unitId: string) => void;
}

const RingGauge: React.FC<{
  percent: number;
  size?: number;
  strokeWidth?: number;
}> = ({ percent, size = 76, strokeWidth = 7 }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-slate-200 dark:stroke-slate-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="stroke-pintu-primary transition-all duration-300 dark:stroke-pintu-accent"
        />
      </svg>
      <span className="font-mono-tabular absolute text-sm font-bold text-slate-900 dark:text-white">
        {percent}%
      </span>
    </div>
  );
};

export const MonthlyRealisasiSummary: React.FC<MonthlyRealisasiSummaryProps> = ({
  report,
  rencanaBelanja,
  realisasiBelanja,
  paguBelanja,
  revisiBelanja,
  paguDokumen,
  tahun,
  availableYears,
  onChangeTahun,
  triwulan,
  onChangeTriwulan,
  bulan,
  onChangeBulan,
  unitFilter,
  unitList,
  onChangeUnitFilter,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [detailPage, setDetailPage] = useState(1);

  const selectedStat = report.selectedMonthStat;
  const namaBulan = formatBulanNama(bulan) || selectedStat.namaBulan;
  const namaBulanLalu = bulan > 1 ? formatBulanNama(bulan - 1) : 'Awal Tahun';
  const activeUnitObj = unitList.find((u) => u.unitId === unitFilter);
  const unitLabel = unitFilter === 'ALL' ? 'Semua Unit Kerja Tingkat 2' : activeUnitObj?.namaUnit || unitFilter;

  const idealMonthlyPct = Number(((bulan / 12) * 100).toFixed(1));
  const paceDelta = Number((selectedStat.persen - idealMonthlyPct).toFixed(1));
  const isOnTrack = selectedStat.paguEfektif > 0 && paceDelta >= -5;

  const insights = useMemo(() => {
    const jenisList = JENIS_BELANJA_META.map((meta) => ({
      meta,
      stat: selectedStat.byJenis[meta.kode],
    }));
    const withBudget = jenisList.filter((j) => j.stat.paguEfektif > 0);
    const leader = [...withBudget].sort((a, b) => b.stat.persen - a.stat.persen)[0] || jenisList[0];
    const remainingMonths = Math.max(1, 13 - bulan);
    const neededMonthlyRunRate = Math.round(selectedStat.sisa / remainingMonths);

    const totalPaguEfektif = Math.max(1, selectedStat.paguEfektif);
    const shares = jenisList.map((j) => ({
      ...j,
      sharePct:
        selectedStat.paguEfektif > 0
          ? Number(((j.stat.paguEfektif / totalPaguEfektif) * 100).toFixed(1))
          : 0,
    }));

    return {
      jenisList,
      leader,
      remainingMonths,
      neededMonthlyRunRate,
      shares,
    };
  }, [selectedStat, bulan]);

  const chartGeom = useMemo(() => {
    const W = 720;
    const H = 248;
    const padL = 62;
    const padR = 44;
    const padT = 28;
    const padB = 42;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let maxNominal = 0;
    for (const m of report.months) {
      maxNominal = Math.max(maxNominal, m.paguEfektif, m.akumulasiRealisasi);
    }
    if (maxNominal <= 0) maxNominal = 100_000_000;
    const yMax = maxNominal * 1.12;

    const colW = plotW / 12;
    const barW = Math.min(28, colW * 0.56);

    const nodes = report.months.map((m, idx) => {
      const cx = padL + colW * idx + colW / 2;
      const xBar = cx - barW / 2;

      const s51 = m.byJenis['51'].akumulasiRealisasi;
      const s52 = m.byJenis['52'].akumulasiRealisasi;
      const s53 = m.byJenis['53'].akumulasiRealisasi;

      const h51 = (s51 / yMax) * plotH;
      const h52 = (s52 / yMax) * plotH;
      const h53 = (s53 / yMax) * plotH;
      const hPagu = Math.min(plotH, (m.paguEfektif / yMax) * plotH);

      const yPct = padT + plotH - (Math.min(100, Math.max(0, m.persen)) / 100) * plotH;
      const idealPct = (m.bulan / 12) * 100;
      const yIdeal = padT + plotH - (idealPct / 100) * plotH;

      return {
        m,
        cx,
        xBar,
        barW,
        h51,
        h52,
        h53,
        hPagu,
        yPct,
        yIdeal,
      };
    });

    const linePath = nodes
      .map((n, i) => `${i === 0 ? 'M' : 'L'} ${n.cx.toFixed(1)} ${n.yPct.toFixed(1)}`)
      .join(' ');
    const idealPath = nodes
      .map((n, i) => `${i === 0 ? 'M' : 'L'} ${n.cx.toFixed(1)} ${n.yIdeal.toFixed(1)}`)
      .join(' ');

    return { W, H, padL, padR, padT, padB, plotW, plotH, colW, yMax, nodes, linePath, idealPath };
  }, [report.months]);

  const filteredDetailRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return report.rows;
    return report.rows.filter(
      (r) =>
        r.uraian.toLowerCase().includes(q) ||
        r.akunBelanja.toLowerCase().includes(q) ||
        r.jenisBelanja.toLowerCase().includes(q),
    );
  }, [report.rows, searchTerm]);

  const filteredTotals = useMemo(() => {
    const paguEfektif = filteredDetailRows.reduce((s, r) => s + r.paguEfektif, 0);
    const realisasiAkumulatifLalu = filteredDetailRows.reduce((s, r) => s + r.realisasiAkumulatifLalu, 0);
    const sisaPagu = filteredDetailRows.reduce((s, r) => s + r.sisaPagu, 0);
    const persenPenyerapan =
      paguEfektif > 0 ? Number(((realisasiAkumulatifLalu / paguEfektif) * 100).toFixed(1)) : 0;
    return {
      paguEfektif,
      realisasiAkumulatifLalu,
      persenPenyerapan,
      sisaPagu,
    };
  }, [filteredDetailRows]);

  const pagedRows = paginateList(filteredDetailRows, detailPage, 10);

  const jenisDotClass: Record<JenisBelanjaKode, string> = {
    '51': 'bg-sky-600 dark:bg-sky-400',
    '52': 'bg-pintu-primary dark:bg-pintu-accent',
    '53': 'bg-emerald-600 dark:bg-emerald-400',
  };

  return (
    <div className="space-y-5">
      {/* Infografis Kinerja Penyerapan Anggaran Bulanan */}
      <section className="rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        {/* Header & 4 Filter Controls (Tahun, Triwulan, Bulan, Unit Kerja Pimpinan Tingkat 2) */}
        <div className="flex flex-col gap-3.5 border-b border-[#E5EAF1] pb-4 xl:flex-row xl:items-center xl:justify-between dark:border-[#1E3557]">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
              <h2 className="font-display text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                Ringkasan Akumulatif Pagu, Revisi &amp; Penyerapan Bulanan
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              TA {tahun} · TW {TRIWULAN_ROMAN[triwulan]} · Bulan {namaBulan} · {unitLabel}
            </p>
          </div>

          <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <select
              aria-label="Filter Tahun Anggaran"
              value={tahun}
              onChange={(e) => {
                setDetailPage(1);
                onChangeTahun(Number(e.target.value));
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
              aria-label="Filter Triwulan"
              value={triwulan}
              onChange={(e) => {
                setDetailPage(1);
                onChangeTriwulan(Number(e.target.value) as TriwulanNumber);
              }}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-medium text-slate-900 whitespace-nowrap sm:min-h-0 sm:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              {TRIWULAN_LIST.map((tw) => (
                <option key={tw} value={tw}>
                  Triwulan {TRIWULAN_ROMAN[tw]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Bulan"
              value={bulan}
              onChange={(e) => {
                setDetailPage(1);
                onChangeBulan(Number(e.target.value));
              }}
              className="col-span-2 min-h-[40px] w-full min-w-0 rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-medium text-slate-900 whitespace-nowrap sm:col-span-1 sm:min-h-0 sm:w-auto dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            >
              {BULAN_NAMES.map((blnName, idx) => (
                <option key={blnName} value={idx + 1}>
                  {blnName}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Unit Kerja Pimpinan Tingkat 2"
              value={unitFilter}
              onChange={(e) => {
                setDetailPage(1);
                onChangeUnitFilter(e.target.value);
              }}
              className="col-span-2 min-h-[40px] w-full min-w-0 truncate rounded-lg border border-[#E5EAF1] bg-white px-3 py-1.5 text-xs font-medium text-slate-900 sm:col-span-1 sm:min-h-0 sm:w-auto sm:max-w-[260px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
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

        {/* Band 1: Clean 4-Metric Executive Strip with Hairline Dividers */}
        <div className="mt-4 grid grid-cols-1 divide-y divide-[#E5EAF1] rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4 dark:divide-[#1E3557] dark:border-[#1E3557] dark:bg-[#091830]">
          {/* KPI 1: Absorption Ring + Linear Pace */}
          <div className="flex items-center gap-4 p-4">
            <RingGauge percent={selectedStat.persen} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Penyerapan s.d. {namaBulan}
              </p>
              <p className="font-mono-tabular mt-0.5 truncate text-base font-bold text-slate-900 dark:text-white">
                {formatRupiahCompact(selectedStat.akumulasiRealisasi)}
              </p>
              {selectedStat.paguEfektif > 0 ? (
                <p
                  className={`mt-1 flex items-center gap-1 text-[11px] font-medium ${
                    isOnTrack
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {paceDelta >= 0 ? (
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ArrowDownRight className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>
                    {paceDelta >= 0 ? `+${paceDelta}%` : `${paceDelta}%`} vs laju {idealMonthlyPct}%
                  </span>
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">Belum ada pagu aktif</p>
              )}
            </div>
          </div>

          {/* KPI 2: Pagu Efektif + Revisi & Composition */}
          <div className="flex flex-col justify-between p-4">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Pagu Efektif s.d. {namaBulan}
              </p>
              <p className="font-mono-tabular mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                {formatRupiah(selectedStat.paguEfektif)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Awal <span className="font-mono-tabular">{formatRupiahCompact(selectedStat.paguAwal)}</span>
                {' · '}
                Revisi{' '}
                <span
                  className={`font-mono-tabular font-semibold ${
                    selectedStat.akumulasiRevisi > 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : selectedStat.akumulasiRevisi < 0
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {selectedStat.akumulasiRevisi > 0 ? '+' : selectedStat.akumulasiRevisi < 0 ? '-' : ''}
                  {formatRupiahCompact(Math.abs(selectedStat.akumulasiRevisi))}
                </span>
              </p>
            </div>
            <div className="mt-2.5">
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                {insights.shares.map((item) => (
                  <div
                    key={item.meta.kode}
                    title={`${item.meta.nama}: ${formatRupiah(item.stat.paguEfektif)} (${item.sharePct}%)`}
                    className={item.meta.barClass}
                    style={{ width: `${item.sharePct}%` }}
                  />
                ))}
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                {insights.shares.map((item) => (
                  <span key={item.meta.kode} className="inline-flex items-center gap-1">
                    <span className={`h-2 w-2 rounded-xs ${jenisDotClass[item.meta.kode]}`} />
                    <span className="font-mono-tabular">
                      {item.meta.kode} ({item.sharePct}%)
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* KPI 3: Realisasi Akumulatif s.d. Bulan Lalu vs Bulan Berjalan */}
          <div className="flex flex-col justify-between p-4">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Realisasi s.d. {namaBulanLalu}
              </p>
              <p className="font-mono-tabular mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                {formatRupiah(selectedStat.realisasiAkumulatifLalu)}
              </p>
            </div>
            <div className="mt-2.5 border-t border-[#E5EAF1] pt-2 text-[11px] dark:border-[#1E3557]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Realisasi {namaBulan}</span>
                <span className="font-mono-tabular font-semibold text-sky-700 dark:text-sky-300">
                  {formatRupiah(selectedStat.realisasiBulan)}
                </span>
              </div>
            </div>
          </div>

          {/* KPI 4: Sisa Pagu Tersedia untuk Rencana Bulan Ini & Run-Rate Insight */}
          <div className="flex flex-col justify-between p-4">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Sisa Pagu Efektif ({namaBulan})
              </p>
              <p className="font-mono-tabular mt-0.5 text-base font-bold text-pintu-ink dark:text-pintu-accent-dark">
                {formatRupiah(selectedStat.sisaSiapPakaiBulanIni)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Serapan tertinggi: <span className="font-semibold text-slate-700 dark:text-slate-200">{insights.leader.meta.nama}</span> ({insights.leader.stat.persen}%)
              </p>
            </div>
            <div className="mt-2.5 border-t border-[#E5EAF1] pt-2 text-[11px] dark:border-[#1E3557]">
              {selectedStat.realisasiBulan > 0 ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    Sisa setelah real. {namaBulan}
                  </span>
                  <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                    {formatRupiahCompact(selectedStat.sisa)}
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    Kebutuhan / bln ({insights.remainingMonths} bln sisa)
                  </span>
                  <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                    {formatRupiahCompact(insights.neededMonthlyRunRate)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Band 2: 12-Month Trajectory Chart + Breakdown by Jenis Belanja */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: 12-Month Combo Infographic Chart */}
          <div className="flex flex-col rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-4 lg:col-span-8 dark:border-[#1E3557] dark:bg-[#091830]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                  <TrendingUp className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                  Lintasan Penyerapan Bulanan (Januari s.d. Desember {tahun})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Klik batang bulan pada grafik untuk memfilter kinerja dan rincian hingga bulan tersebut
                </p>
              </div>
              <span className="text-xs font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                Fokus: {namaBulan} ({selectedStat.persen}%)
              </span>
            </div>

            <div className="mt-3 w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`}
                className="h-auto min-w-[560px] w-full select-none"
                role="img"
                aria-label="Grafik Lintasan Akumulasi Realisasi dan Persentase Penyerapan Bulanan Januari hingga Desember"
              >
                {/* Horizontal grid lines + left Rupiah & right % axes */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = chartGeom.padT + chartGeom.plotH * (1 - ratio);
                  const nominalTick = chartGeom.yMax * ratio;
                  const pctTick = Math.round(ratio * 100);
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
                      <text
                        x={chartGeom.W - chartGeom.padR + 8}
                        y={y + 3}
                        textAnchor="start"
                        className="fill-slate-400 font-mono text-[9.5px] dark:fill-slate-500"
                      >
                        {pctTick}%
                      </text>
                    </g>
                  );
                })}

                {/* Quarter dividers (after Mar, Jun, Sep) */}
                {[3, 6, 9].map((qEnd) => {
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

                {/* Ideal Linear Benchmark */}
                <path
                  d={chartGeom.idealPath}
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  opacity={0.75}
                />

                {/* 12 Monthly Stacked Bars */}
                {chartGeom.nodes.map((node) => {
                  const isSelected = node.m.bulan === bulan;
                  const isInSelectedTw = node.m.triwulan === triwulan;
                  const baseY = chartGeom.padT + chartGeom.plotH;
                  const y51 = baseY - node.h51;
                  const y52 = y51 - node.h52;
                  const y53 = y52 - node.h53;
                  const yPagu = baseY - node.hPagu;

                  return (
                    <g
                      key={node.m.bulan}
                      onClick={() => onChangeBulan(node.m.bulan)}
                      className="cursor-pointer"
                    >
                      <title>
                        {`${node.m.namaBulan} ${tahun} (TW ${TRIWULAN_ROMAN[node.m.triwulan]})\nPagu Efektif: ${formatRupiah(node.m.paguEfektif)}\nRealisasi Bulan Ini: ${formatRupiah(node.m.realisasiBulan)}\nAkumulasi s.d. ${node.m.namaBulan}: ${formatRupiah(node.m.akumulasiRealisasi)} (${node.m.persen}%)\nSisa: ${formatRupiah(node.m.sisa)}`}
                      </title>

                      {isSelected && (
                        <rect
                          x={node.xBar - 7}
                          y={chartGeom.padT - 6}
                          width={node.barW + 14}
                          height={chartGeom.plotH + 12}
                          rx={7}
                          className="fill-pintu-primary/[0.08] dark:fill-pintu-accent/[0.12]"
                        />
                      )}

                      {/* Pagu Efektif backdrop */}
                      <rect
                        x={node.xBar - 2}
                        y={yPagu}
                        width={node.barW + 4}
                        height={Math.max(0, node.hPagu)}
                        rx={4}
                        className="fill-slate-200/65 stroke-slate-300/80 dark:fill-slate-800/65 dark:stroke-slate-700"
                        strokeWidth={0.8}
                      />

                      {/* Stacked cumulative realization */}
                      {node.h51 > 0 && (
                        <rect
                          x={node.xBar}
                          y={y51}
                          width={node.barW}
                          height={node.h51}
                          className="fill-sky-600 transition-opacity dark:fill-sky-400"
                          opacity={isSelected ? 1 : isInSelectedTw ? 0.88 : 0.72}
                        />
                      )}
                      {node.h52 > 0 && (
                        <rect
                          x={node.xBar}
                          y={y52}
                          width={node.barW}
                          height={node.h52}
                          className="fill-pintu-primary transition-opacity dark:fill-pintu-accent"
                          opacity={isSelected ? 1 : isInSelectedTw ? 0.92 : 0.76}
                        />
                      )}
                      {node.h53 > 0 && (
                        <rect
                          x={node.xBar}
                          y={y53}
                          width={node.barW}
                          height={node.h53}
                          rx={2}
                          className="fill-emerald-600 transition-opacity dark:fill-emerald-400"
                          opacity={isSelected ? 1 : isInSelectedTw ? 0.9 : 0.74}
                        />
                      )}

                      {/* Month label */}
                      <text
                        x={node.cx}
                        y={chartGeom.H - 22}
                        textAnchor="middle"
                        className={
                          isSelected
                            ? 'fill-pintu-primary text-[10.5px] font-bold dark:fill-pintu-accent'
                            : isInSelectedTw
                              ? 'fill-slate-700 text-[10px] font-semibold dark:fill-slate-200'
                              : 'fill-slate-500 text-[10px] font-medium dark:fill-slate-400'
                        }
                      >
                        {node.m.shortNama}
                      </text>
                    </g>
                  );
                })}

                {/* Quarter Sub-labels */}
                {TRIWULAN_LIST.map((tw, idx) => {
                  const qCenter = chartGeom.padL + chartGeom.colW * (idx * 3 + 1.5);
                  const activeTw = tw === triwulan;
                  return (
                    <text
                      key={tw}
                      x={qCenter}
                      y={chartGeom.H - 6}
                      textAnchor="middle"
                      className={
                        activeTw
                          ? 'fill-pintu-ink text-[9.5px] font-bold dark:fill-pintu-accent-dark'
                          : 'fill-slate-400 text-[9px] font-medium dark:fill-slate-500'
                      }
                    >
                      TW {TRIWULAN_ROMAN[tw]}
                    </text>
                  );
                })}

                {/* Cumulative % Line */}
                <path
                  d={chartGeom.linePath}
                  fill="none"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-amber-500 dark:stroke-amber-300"
                />

                {/* Line Points + Active Month Callout */}
                {chartGeom.nodes.map((node) => {
                  const isSelected = node.m.bulan === bulan;
                  return (
                    <g
                      key={`pt-${node.m.bulan}`}
                      onClick={() => onChangeBulan(node.m.bulan)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={node.cx}
                        cy={node.yPct}
                        r={isSelected ? 5.5 : 3.5}
                        className="fill-white stroke-amber-500 dark:fill-[#091830] dark:stroke-amber-300"
                        strokeWidth={isSelected ? 2.8 : 1.8}
                      />
                      {isSelected && (
                        <text
                          x={node.cx}
                          y={Math.max(12, node.yPct - 10)}
                          textAnchor="middle"
                          className="fill-amber-700 font-mono text-[10px] font-bold dark:fill-amber-300"
                        >
                          {node.m.persen}%
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Chart Legend */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EAF1] pt-3 text-[11px] text-slate-600 dark:border-[#1E3557] dark:text-slate-300">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-sky-600 dark:bg-sky-400" />
                  51 Pegawai
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-pintu-primary dark:bg-pintu-accent" />
                  52 Barang
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-400" />
                  53 Modal
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs border border-slate-300 bg-slate-200 dark:border-slate-600 dark:bg-slate-700" />
                  Pagu Efektif
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3.5 bg-amber-500 dark:bg-amber-300" />
                  Serapan %
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3.5 border-t border-dashed border-slate-400" />
                  Laju Ideal
                </span>
              </div>
            </div>
          </div>

          {/* Right: Clean Per-Jenis Breakdown */}
          <div className="flex flex-col justify-between rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-4 lg:col-span-4 dark:border-[#1E3557] dark:bg-[#091830]">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Penyerapan per Jenis Belanja
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Posisi akumulatif s.d. {namaBulan} {tahun}
              </p>
            </div>

            <div className="mt-3 divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
              {insights.jenisList.map(({ meta, stat }) => (
                <div key={meta.kode} className="py-3 first:pt-1 last:pb-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {meta.kode} · {meta.nama}
                      </p>
                      <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {formatRupiahCompact(stat.akumulasiRealisasi)} / {formatRupiahCompact(stat.paguEfektif)}
                      </p>
                    </div>
                    <span className="font-mono-tabular shrink-0 text-sm font-bold text-slate-900 dark:text-white">
                      {stat.persen}%
                    </span>
                  </div>

                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${meta.barClass}`}
                      style={{ width: `${Math.min(100, stat.persen)}%` }}
                    />
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      s.d. {namaBulanLalu}:{' '}
                      <strong className="font-mono-tabular text-slate-700 dark:text-slate-200">
                        {formatRupiahCompact(stat.realisasiAkumulatifLalu)}
                      </strong>
                    </span>
                    <span>
                      Sisa:{' '}
                      <strong className="font-mono-tabular text-slate-800 dark:text-slate-100">
                        {formatRupiahCompact(stat.sisa)}
                      </strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <RencanaVsRealisasiInfographic
        rencanaBelanja={rencanaBelanja}
        realisasiBelanja={realisasiBelanja}
        paguBelanja={paguBelanja}
        revisiBelanja={revisiBelanja}
        paguDokumen={paguDokumen}
        unitList={unitList}
        tahun={tahun}
        availableYears={availableYears}
        onChangeTahun={(yr) => {
          setDetailPage(1);
          onChangeTahun(yr);
        }}
        bulan={bulan}
        onChangeBulan={(bln) => {
          setDetailPage(1);
          onChangeBulan(bln);
        }}
        triwulan={triwulan}
        onChangeTriwulan={(tw) => {
          setDetailPage(1);
          onChangeTriwulan(tw);
        }}
        unitFilter={unitFilter}
        onChangeUnitFilter={(uid) => {
          setDetailPage(1);
          onChangeUnitFilter(uid);
        }}
      />

      {/* Tabel Rincian Sisa Pagu Efektif dan Realisasi */}
      <section className="rounded-xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557]">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Rincian Sisa Pagu Efektif dan Realisasi
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Dasar perencanaan belanja {namaBulan} {tahun} · {filteredDetailRows.length} uraian kegiatan/output · Realisasi s.d. {namaBulanLalu} ({unitLabel})
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setDetailPage(1);
              }}
              placeholder="Cari uraian atau akun..."
              className="min-h-[40px] w-full rounded-lg border border-[#E5EAF1] bg-[#FAFBFD] py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-pintu-primary focus:outline-none sm:min-h-0 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white"
            />
          </div>
        </div>

        {/* Mobile Cards for Rincian Sisa Pagu */}
        <div className="mt-4 space-y-3 md:hidden">
          {pagedRows.rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DFE4EC] px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
              Tidak ada rincian kegiatan/output dan pagu pada filter tahun, triwulan, bulan, dan unit kerja yang dipilih.
            </div>
          ) : (
            <>
              {pagedRows.rows.map((row) => {
                const unitObj = unitList.find((u) => u.unitId === row.unitId);
                const jenisMeta = JENIS_BELANJA_META.find((j) => j.kode === row.jenisBelanja);
                const pctBarClass =
                  row.persenPenyerapan >= 75
                    ? 'bg-emerald-600 dark:bg-emerald-400'
                    : row.persenPenyerapan >= 40
                      ? 'bg-pintu-primary dark:bg-pintu-accent'
                      : 'bg-amber-500 dark:bg-amber-400';

                return (
                  <div
                    key={row.key}
                    className="rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-3.5 dark:border-[#1E3557] dark:bg-[#091830]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {unitObj?.kodeUnit || row.unitId} · {jenisMeta?.nama || `Jenis ${row.jenisBelanja}`}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">
                          {row.uraian}
                        </p>
                        <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {row.akunBelanja}
                        </p>
                      </div>
                      <span className="font-mono-tabular shrink-0 text-xs font-bold text-slate-900 dark:text-white">
                        {row.persenPenyerapan}%
                      </span>
                    </div>

                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${pctBarClass}`}
                        style={{ width: `${Math.min(100, row.persenPenyerapan)}%` }}
                      />
                    </div>

                    <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-[#E5EAF1] pt-2.5 text-[11px] dark:border-[#1E3557]">
                      <div className="min-w-0">
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">Pagu Efektif</p>
                        <p className="font-mono-tabular truncate font-semibold text-slate-900 dark:text-white">
                          {formatRupiahCompact(row.paguEfektif)}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">Real. s.d. {namaBulanLalu}</p>
                        <p className="font-mono-tabular truncate font-semibold text-slate-700 dark:text-slate-200">
                          {formatRupiahCompact(row.realisasiAkumulatifLalu)}
                        </p>
                      </div>
                      <div className="min-w-0 text-right">
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">Sisa ({namaBulan})</p>
                        <p className="font-mono-tabular truncate font-bold text-pintu-ink dark:text-pintu-accent-dark">
                          {formatRupiahCompact(row.sisaPagu)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredDetailRows.length > 0 && (
                <div className="rounded-xl border border-pintu-primary/20 bg-pintu-primary/5 p-3.5 dark:border-pintu-accent/30 dark:bg-[#091830]">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <span>Total ({filteredDetailRows.length} Output)</span>
                    <span className="font-mono-tabular">{filteredTotals.persenPenyerapan}%</span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                    <div className="min-w-0">
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">Pagu Efektif</p>
                      <p className="font-mono-tabular truncate font-semibold text-slate-900 dark:text-white">
                        {formatRupiahCompact(filteredTotals.paguEfektif)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">Realisasi</p>
                      <p className="font-mono-tabular truncate font-semibold text-slate-800 dark:text-slate-200">
                        {formatRupiahCompact(filteredTotals.realisasiAkumulatifLalu)}
                      </p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">Sisa Pagu</p>
                      <p className="font-mono-tabular truncate font-bold text-pintu-ink dark:text-pintu-accent-dark">
                        {formatRupiahCompact(filteredTotals.sisaPagu)}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="mt-4 hidden overflow-x-auto md:block">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5EAF1] text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
                <th className="py-2.5 pr-4 font-semibold">Uraian Kegiatan/Output</th>
                <th className="py-2.5 pr-4 font-semibold">Akun Belanja</th>
                <th className="py-2.5 pr-4 text-right font-semibold">Pagu Efektif</th>
                <th className="py-2.5 pr-4 text-right font-semibold">
                  Realisasi Akumulatif s.d. Bulan Lalu
                  <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-500">
                    s.d. {namaBulanLalu} {bulan > 1 ? tahun : ''}
                  </span>
                </th>
                <th className="py-2.5 pr-4 text-right font-semibold">Persentase Penyerapan</th>
                <th className="py-2.5 text-right font-semibold">
                  Sisa Pagu
                  <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-500">
                    Tersedia untuk {namaBulan}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF1] dark:divide-[#1E3557]">
              {pagedRows.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Tidak ada rincian kegiatan/output dan pagu pada filter tahun, triwulan, bulan, dan unit kerja yang dipilih.
                  </td>
                </tr>
              ) : (
                pagedRows.rows.map((row) => {
                  const unitObj = unitList.find((u) => u.unitId === row.unitId);
                  const jenisMeta = JENIS_BELANJA_META.find((j) => j.kode === row.jenisBelanja);
                  const pctBarClass =
                    row.persenPenyerapan >= 75
                      ? 'bg-emerald-600 dark:bg-emerald-400'
                      : row.persenPenyerapan >= 40
                        ? 'bg-pintu-primary dark:bg-pintu-accent'
                        : 'bg-amber-500 dark:bg-amber-400';

                  return (
                    <tr key={row.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35">
                      <td className="py-3 pr-4 align-top">
                        <p className="font-medium text-slate-900 dark:text-white">{row.uraian}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {unitObj?.kodeUnit || row.unitId} · {jenisMeta?.nama || `Jenis ${row.jenisBelanja}`}
                        </p>
                      </td>
                      <td className="font-mono-tabular py-3 pr-4 align-top text-slate-700 dark:text-slate-200">
                        {row.akunBelanja}
                      </td>
                      <td className="font-mono-tabular py-3 pr-4 text-right align-top">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {formatRupiah(row.paguEfektif)}
                        </span>
                        {row.akumulasiRevisi !== 0 && (
                          <p
                            className={`mt-0.5 text-[10px] ${
                              row.akumulasiRevisi > 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            Rev {row.akumulasiRevisi > 0 ? '+' : '-'}
                            {formatRupiahCompact(Math.abs(row.akumulasiRevisi))}
                          </p>
                        )}
                      </td>
                      <td className="font-mono-tabular py-3 pr-4 text-right align-top font-medium text-slate-800 dark:text-slate-100">
                        {formatRupiah(row.realisasiAkumulatifLalu)}
                      </td>
                      <td className="py-3 pr-4 text-right align-top">
                        <div className="ml-auto w-28">
                          <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                            {row.persenPenyerapan}%
                          </span>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full ${pctBarClass}`}
                              style={{ width: `${Math.min(100, row.persenPenyerapan)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="font-mono-tabular py-3 text-right align-top font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                        {formatRupiah(row.sisaPagu)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredDetailRows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-[#E5EAF1] bg-[#FAFBFD] font-semibold dark:border-[#1E3557] dark:bg-[#091830]">
                  <td colSpan={2} className="py-3 pr-4 text-slate-900 dark:text-white">
                    Total Keseluruhan ({filteredDetailRows.length} Kegiatan/Output)
                  </td>
                  <td className="font-mono-tabular py-3 pr-4 text-right text-slate-900 dark:text-white">
                    {formatRupiah(filteredTotals.paguEfektif)}
                  </td>
                  <td className="font-mono-tabular py-3 pr-4 text-right text-slate-900 dark:text-white">
                    {formatRupiah(filteredTotals.realisasiAkumulatifLalu)}
                  </td>
                  <td className="font-mono-tabular py-3 pr-4 text-right text-slate-900 dark:text-white">
                    {filteredTotals.persenPenyerapan}%
                  </td>
                  <td className="font-mono-tabular py-3 text-right text-pintu-ink dark:text-pintu-accent-dark">
                    {formatRupiah(filteredTotals.sisaPagu)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <PaginationControls
          page={pagedRows.safePage}
          totalPages={pagedRows.totalPages}
          totalItems={filteredDetailRows.length}
          onPageChange={setDetailPage}
        />
      </section>
    </div>
  );
};
