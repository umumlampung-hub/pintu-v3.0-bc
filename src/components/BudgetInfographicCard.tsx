import React, { useMemo } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  BarChart3,
  Layers,
  TrendingUp,
} from 'lucide-react';
import type { JenisBelanjaKode } from '../types/pintu';
import {
  JENIS_BELANJA_META,
  TRIWULAN_LIST,
  TRIWULAN_ROMAN,
  type JenisBelanjaTriwulanSummary,
  type TriwulanNumber,
} from '../utils/budget';
import { formatRupiah, formatRupiahCompact } from '../utils/formatters';

interface BudgetInfographicCardProps {
  summary: JenisBelanjaTriwulanSummary;
  activeYear: number;
  availableYears: number[];
  onChangeYear: (year: number) => void;
  selectedTw: TriwulanNumber;
  onSelectTw: (tw: TriwulanNumber) => void;
}

const JENIS_VISUAL_THEME: Record<
  JenisBelanjaKode,
  {
    strokeClass: string;
    fillHexLight: string;
    fillHexDark: string;
    dotClass: string;
    softBgClass: string;
  }
> = {
  '51': {
    strokeClass: 'stroke-sky-600 dark:stroke-sky-400',
    fillHexLight: '#0284C7',
    fillHexDark: '#38BDF8',
    dotClass: 'bg-sky-600 dark:bg-sky-400',
    softBgClass: 'bg-sky-50/80 border-sky-200/80 dark:bg-[#132949] dark:border-sky-500/35',
  },
  '52': {
    strokeClass: 'stroke-pintu-primary dark:stroke-pintu-accent',
    fillHexLight: '#092653',
    fillHexDark: '#D9AA43',
    dotClass: 'bg-pintu-primary dark:bg-pintu-accent',
    softBgClass: 'bg-slate-50/90 border-slate-200/90 dark:bg-[#152A4A] dark:border-[#29436E]',
  },
  '53': {
    strokeClass: 'stroke-emerald-600 dark:stroke-emerald-400',
    fillHexLight: '#059669',
    fillHexDark: '#34D399',
    dotClass: 'bg-emerald-600 dark:bg-emerald-400',
    softBgClass: 'bg-emerald-50/75 border-emerald-200/80 dark:bg-[#102F3F] dark:border-emerald-500/35',
  },
};

const RingGauge: React.FC<{
  percent: number;
  size?: number;
  strokeWidth?: number;
  strokeClass: string;
  labelSizeClass?: string;
}> = ({
  percent,
  size = 64,
  strokeWidth = 7,
  strokeClass,
  labelSizeClass = 'text-xs',
}) => {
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
          className="stroke-slate-200 dark:stroke-[#1E365C]"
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
          className={`${strokeClass} transition-all duration-500`}
        />
      </svg>
      <span className={`font-mono-tabular absolute font-bold text-slate-900 dark:text-slate-100 ${labelSizeClass}`}>
        {percent}%
      </span>
    </div>
  );
};

export const BudgetInfographicCard: React.FC<BudgetInfographicCardProps> = ({
  summary,
  activeYear,
  availableYears,
  onChangeYear,
  selectedTw,
  onSelectTw,
}) => {
  const activeTotal = summary.totalByTw[selectedTw];
  const idealPace = selectedTw * 25;
  const paceDelta = Number((activeTotal.persen - idealPace).toFixed(1));
  const isOnTrack = activeTotal.paguEfektif > 0 && paceDelta >= -5;

  const insights = useMemo(() => {
    const jenisStats = JENIS_BELANJA_META.map((meta) => ({
      meta,
      stat: summary.byJenisAndTw[meta.kode][selectedTw],
    }));
    const withBudget = jenisStats.filter((j) => j.stat.paguEfektif > 0);
    const leader = [...withBudget].sort((a, b) => b.stat.persen - a.stat.persen)[0] || jenisStats[0];
    const laggard = [...withBudget].sort((a, b) => a.stat.persen - b.stat.persen)[0] || jenisStats[0];
    const totalPaguEfektif = Math.max(1, activeTotal.paguEfektif);

    const allocationShares = jenisStats.map((j) => ({
      ...j,
      sharePct:
        activeTotal.paguEfektif > 0
          ? Number(((j.stat.paguEfektif / totalPaguEfektif) * 100).toFixed(1))
          : 0,
    }));

    const twContributionPct =
      activeTotal.akumulasiRealisasi > 0
        ? Number(((activeTotal.realisasiTriwulan / activeTotal.akumulasiRealisasi) * 100).toFixed(1))
        : 0;

    return {
      jenisStats,
      leader,
      laggard,
      allocationShares,
      twContributionPct,
    };
  }, [summary, selectedTw, activeTotal]);

  // SVG Combo Trajectory Chart Geometry
  const chartGeom = useMemo(() => {
    const W = 560;
    const H = 235;
    const padL = 62;
    const padR = 44;
    const padT = 26;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let maxNominal = 0;
    for (const tw of TRIWULAN_LIST) {
      const t = summary.totalByTw[tw];
      maxNominal = Math.max(maxNominal, t.paguEfektif, t.pagu, t.akumulasiRealisasi);
    }
    if (maxNominal <= 0) maxNominal = 100_000_000;
    // Add 12% headroom
    const yMax = maxNominal * 1.12;

    const colWidth = plotW / 4;
    const barW = 46;

    const nodes = TRIWULAN_LIST.map((tw, idx) => {
      const cell = summary.totalByTw[tw];
      const cx = padL + colWidth * idx + colWidth / 2;
      const xBar = cx - barW / 2;

      const s51 = summary.byJenisAndTw['51'][tw].akumulasiRealisasi;
      const s52 = summary.byJenisAndTw['52'][tw].akumulasiRealisasi;
      const s53 = summary.byJenisAndTw['53'][tw].akumulasiRealisasi;

      const h51 = (s51 / yMax) * plotH;
      const h52 = (s52 / yMax) * plotH;
      const h53 = (s53 / yMax) * plotH;
      const hAkum = h51 + h52 + h53;
      const hPaguBerjalan = Math.min(plotH, (cell.pagu / yMax) * plotH);

      const yPct = padT + plotH - (Math.min(100, Math.max(0, cell.persen)) / 100) * plotH;
      const idealPct = tw * 25;
      const yIdeal = padT + plotH - (idealPct / 100) * plotH;

      return {
        tw,
        cell,
        cx,
        xBar,
        barW,
        h51,
        h52,
        h53,
        hAkum,
        hPaguBerjalan,
        yPct,
        yIdeal,
      };
    });

    const linePath = nodes.map((n, i) => `${i === 0 ? 'M' : 'L'} ${n.cx.toFixed(1)} ${n.yPct.toFixed(1)}`).join(' ');
    const idealPath = nodes.map((n, i) => `${i === 0 ? 'M' : 'L'} ${n.cx.toFixed(1)} ${n.yIdeal.toFixed(1)}`).join(' ');

    return { W, H, padL, padR, padT, padB, plotW, plotH, yMax, nodes, linePath, idealPath };
  }, [summary]);

  return (
    <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
      {/* Header + Filter Controls */}
      <div className="flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#243B61]">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Pagu, Realisasi &amp; Penyerapan per Jenis Belanja (Akumulatif Triwulanan)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Infografis kinerja anggaran s.d. TW {TRIWULAN_ROMAN[selectedTw]} TA {activeYear} · Realisasi{' '}
            <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
              {formatRupiah(activeTotal.akumulasiRealisasi)}
            </span>{' '}
            dari Pagu Efektif{' '}
            <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
              {formatRupiah(activeTotal.paguEfektif)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Tahun Anggaran Jenis Belanja"
            value={activeYear}
            onChange={(e) => onChangeYear(Number(e.target.value))}
            className="rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
          >
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                TA {yr}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-[#E5EAF1] bg-[#F3F5F9] p-0.5 dark:border-[#243B61] dark:bg-[#0A162B]">
            {TRIWULAN_LIST.map((tw) => {
              const active = selectedTw === tw;
              return (
                <button
                  key={tw}
                  type="button"
                  onClick={() => onSelectTw(tw)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                  }`}
                >
                  TW {TRIWULAN_ROMAN[tw]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Band 1: Executive Infographic Highlights */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Ring Gauge + Benchmark Pace */}
        <div className="flex items-center gap-4 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 lg:col-span-4 dark:border-[#29436E] dark:bg-[#152A4A]">
          <RingGauge
            percent={activeTotal.persen}
            size={84}
            strokeWidth={8}
            strokeClass="stroke-pintu-primary dark:stroke-pintu-accent"
            labelSizeClass="text-sm"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Serapan s.d. TW {TRIWULAN_ROMAN[selectedTw]}
            </p>
            <p className="font-mono-tabular mt-0.5 truncate text-base font-bold text-slate-900 dark:text-slate-100">
              {formatRupiahCompact(activeTotal.akumulasiRealisasi)}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-300">
              Sisa: <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">{formatRupiahCompact(activeTotal.sisa)}</span>
            </p>
            {activeTotal.paguEfektif > 0 && (
              <div
                className={`mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  isOnTrack
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                }`}
              >
                {paceDelta >= 0 ? (
                  <ArrowUpRight className="h-3 w-3" />
                ) : (
                  <ArrowDownRight className="h-3 w-3" />
                )}
                {paceDelta >= 0 ? `+${paceDelta}%` : `${paceDelta}%`} vs target {idealPace}%
              </div>
            )}
          </div>
        </div>

        {/* Postur Pagu Awal -> Revisi -> Efektif + Komposisi 51/52/53 */}
        <div className="flex flex-col justify-between rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 lg:col-span-4 dark:border-[#29436E] dark:bg-[#152A4A]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                <Layers className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                Postur &amp; Komposisi Pagu
              </p>
              <p className="font-mono-tabular mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                {formatRupiah(activeTotal.paguEfektif)}
              </p>
            </div>
            <span
              className={`font-mono-tabular rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                activeTotal.akumulasiRevisi > 0
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                  : activeTotal.akumulasiRevisi < 0
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                    : 'bg-slate-200/70 text-slate-600 dark:bg-[#0F1F38] dark:text-slate-300'
              }`}
            >
              Rev: {activeTotal.akumulasiRevisi > 0 ? '+' : activeTotal.akumulasiRevisi < 0 ? '-' : ''}
              {formatRupiahCompact(Math.abs(activeTotal.akumulasiRevisi))}
            </span>
          </div>

          {/* Stacked allocation proportion bar */}
          <div className="mt-3">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E365C]">
              {insights.allocationShares.map((item) => (
                <div
                  key={item.meta.kode}
                  title={`${item.meta.nama}: ${formatRupiah(item.stat.paguEfektif)} (${item.sharePct}%)`}
                  className={`${item.meta.barClass} transition-all duration-500`}
                  style={{ width: `${item.sharePct}%` }}
                />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
              {insights.allocationShares.map((item) => (
                <span key={item.meta.kode} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-200">
                  <span className={`h-2 w-2 rounded-full ${JENIS_VISUAL_THEME[item.meta.kode].dotClass}`} />
                  <span className="font-medium">{item.meta.kode}:</span>
                  <span className="font-mono-tabular font-semibold">{item.sharePct}%</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Highlight Triwulan Berjalan + Pemimpin Penyerapan */}
        <div className="flex flex-col justify-between rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 lg:col-span-4 dark:border-[#29436E] dark:bg-[#152A4A]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                <TrendingUp className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Dinamika TW {TRIWULAN_ROMAN[selectedTw]}
              </p>
              <p className="font-mono-tabular mt-1 text-base font-bold text-sky-700 dark:text-sky-300">
                {formatRupiah(activeTotal.realisasiTriwulan)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-300">
                Pagu berjalan: <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">{formatRupiahCompact(activeTotal.pagu)}</span>{' '}
                ({insights.twContributionPct}% dr akumulasi)
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-1.5 text-[11px] dark:border-[#243B61] dark:bg-[#0F1F38]">
            <span className="flex items-center gap-1.5 truncate text-slate-600 dark:text-slate-300">
              <Award className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
              Serapan tertinggi:
              <strong className="truncate text-slate-900 dark:text-slate-100">{insights.leader.meta.nama}</strong>
            </span>
            <span className="font-mono-tabular shrink-0 font-bold text-pintu-ink dark:text-pintu-accent-dark">
              {insights.leader.stat.persen}%
            </span>
          </div>
        </div>
      </div>

      {/* Band 2: Main Infographic Visuals — Trajectory Chart + Per-Jenis Radial Cards */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: SVG Trajectory & Stacked Accumulation Combo Chart */}
        <div className="flex flex-col rounded-xl border border-[#E5EAF1] bg-[#FAFBFD] p-4 lg:col-span-7 dark:border-[#243B61] dark:bg-[#0B192E]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Grafik Akumulasi Realisasi vs Pagu Berjalan &amp; Kurva Penyerapan
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Klik batang triwulan pada grafik untuk menyorot rincian periode tersebut
              </p>
            </div>
            <span className="rounded-full border border-[#E5EAF1] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-pintu-ink dark:border-[#29436E] dark:bg-[#152A4A] dark:text-pintu-accent-dark">
              Fokus: TW {TRIWULAN_ROMAN[selectedTw]}
            </span>
          </div>

          <div className="mt-3 w-full">
            <svg
              viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`}
              className="h-auto w-full select-none"
              role="img"
              aria-label="Grafik Akumulasi Realisasi dan Persentase Penyerapan TW I hingga TW IV"
            >
              {/* Grid lines + left Rupiah & right % axes */}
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
                          ? 'text-slate-300 dark:text-[#29436E]'
                          : 'text-slate-200 dark:text-[#1D3254]'
                      }
                    />
                    <text
                      x={chartGeom.padL - 8}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 font-mono text-[9.5px] dark:fill-slate-400"
                    >
                      {ratio === 0 ? 'Rp 0' : formatRupiahCompact(nominalTick)}
                    </text>
                    <text
                      x={chartGeom.W - chartGeom.padR + 8}
                      y={y + 3}
                      textAnchor="start"
                      className="fill-slate-400 font-mono text-[9.5px] dark:fill-slate-400"
                    >
                      {pctTick}%
                    </text>
                  </g>
                );
              })}

              {/* Ideal Linear Pace Benchmark (25% / 50% / 75% / 100%) */}
              <path
                d={chartGeom.idealPath}
                fill="none"
                stroke="#94A3B8"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                opacity={0.75}
              />

              {/* Bars per Quarter */}
              {chartGeom.nodes.map((node) => {
                const isSelected = selectedTw === node.tw;
                const baseY = chartGeom.padT + chartGeom.plotH;
                const y51 = baseY - node.h51;
                const y52 = y51 - node.h52;
                const y53 = y52 - node.h53;
                const yPaguBar = baseY - node.hPaguBerjalan;

                return (
                  <g
                    key={node.tw}
                    onClick={() => onSelectTw(node.tw)}
                    className="cursor-pointer"
                  >
                    {/* Active quarter column highlight */}
                    {isSelected && (
                      <rect
                        x={node.xBar - 16}
                        y={chartGeom.padT - 8}
                        width={node.barW + 32}
                        height={chartGeom.plotH + 14}
                        rx={10}
                        className="fill-pintu-primary/[0.06] dark:fill-pintu-accent/[0.11]"
                      />
                    )}

                    {/* Ghost Bar: Pagu Berjalan TW n */}
                    <rect
                      x={node.xBar - 6}
                      y={yPaguBar}
                      width={node.barW + 12}
                      height={Math.max(0, node.hPaguBerjalan)}
                      rx={6}
                      className="fill-slate-200/70 stroke-slate-300/90 dark:fill-[#1A3054]/70 dark:stroke-[#2E4B7A]"
                      strokeWidth={1}
                    />

                    {/* Stacked Akumulasi Realisasi: 51 (sky), 52 (navy/gold), 53 (emerald) */}
                    {node.h51 > 0 && (
                      <rect
                        x={node.xBar}
                        y={y51}
                        width={node.barW}
                        height={node.h51}
                        rx={node.h52 === 0 && node.h53 === 0 ? 4 : 0}
                        className="fill-sky-600 transition-opacity dark:fill-sky-400"
                        opacity={isSelected ? 1 : 0.85}
                      />
                    )}
                    {node.h52 > 0 && (
                      <rect
                        x={node.xBar}
                        y={y52}
                        width={node.barW}
                        height={node.h52}
                        rx={node.h53 === 0 ? 4 : 0}
                        className="fill-pintu-primary transition-opacity dark:fill-pintu-accent"
                        opacity={isSelected ? 1 : 0.88}
                      />
                    )}
                    {node.h53 > 0 && (
                      <rect
                        x={node.xBar}
                        y={y53}
                        width={node.barW}
                        height={node.h53}
                        rx={4}
                        className="fill-emerald-600 transition-opacity dark:fill-emerald-400"
                        opacity={isSelected ? 1 : 0.85}
                      />
                    )}

                    {/* X-axis Quarter Label */}
                    <text
                      x={node.cx}
                      y={chartGeom.H - 12}
                      textAnchor="middle"
                      className={
                        isSelected
                          ? 'fill-pintu-primary text-[11px] font-bold dark:fill-pintu-accent'
                          : 'fill-slate-500 text-[11px] font-medium dark:fill-slate-300'
                      }
                    >
                      TW {TRIWULAN_ROMAN[node.tw]}
                    </text>
                  </g>
                );
              })}

              {/* Cumulative Absorption % Line */}
              <path
                d={chartGeom.linePath}
                fill="none"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="stroke-amber-500 dark:stroke-amber-300"
              />

              {/* Line Nodes + % Labels */}
              {chartGeom.nodes.map((node) => {
                const isSelected = selectedTw === node.tw;
                return (
                  <g
                    key={`node-${node.tw}`}
                    onClick={() => onSelectTw(node.tw)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={node.cx}
                      cy={node.yPct}
                      r={isSelected ? 6.5 : 4.5}
                      className="fill-white stroke-amber-500 dark:fill-[#0B192E] dark:stroke-amber-300"
                      strokeWidth={isSelected ? 3 : 2}
                    />
                    <rect
                      x={node.cx - 20}
                      y={Math.max(2, node.yPct - 24)}
                      width={40}
                      height={16}
                      rx={8}
                      className={
                        isSelected
                          ? 'fill-amber-500 dark:fill-amber-400'
                          : 'fill-white/95 stroke-amber-300 dark:fill-[#152A4A] dark:stroke-amber-400/60'
                      }
                      strokeWidth={isSelected ? 0 : 1}
                    />
                    <text
                      x={node.cx}
                      y={Math.max(13, node.yPct - 13)}
                      textAnchor="middle"
                      className={`font-mono text-[9.5px] font-bold ${
                        isSelected
                          ? 'fill-slate-950'
                          : 'fill-amber-700 dark:fill-amber-200'
                      }`}
                    >
                      {node.cell.persen}%
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Chart Legend */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EAF1] pt-3 text-[11px] text-slate-600 dark:border-[#243B61] dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-600 dark:bg-sky-400" />
                51 Pegawai
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-pintu-primary dark:bg-pintu-accent" />
                52 Barang
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600 dark:bg-emerald-400" />
                53 Modal
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-slate-300 bg-slate-200 dark:border-[#2E4B7A] dark:bg-[#1A3054]" />
                Pagu Berjalan
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3.5 bg-amber-500 dark:bg-amber-300" />
                Serapan %
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3.5 border-t border-dashed border-slate-400" />
                Target Linear
              </span>
            </div>
          </div>
        </div>

        {/* Right: 3 Per-Jenis Infographic Cards with Ring Gauges & Mini Quarterly Sparks */}
        <div className="flex flex-col justify-between gap-3 lg:col-span-5">
          {insights.jenisStats.map(({ meta, stat }) => {
            const theme = JENIS_VISUAL_THEME[meta.kode];
            const twSeries = TRIWULAN_LIST.map((tw) => ({
              tw,
              cell: summary.byJenisAndTw[meta.kode][tw],
            }));

            return (
              <div
                key={meta.kode}
                className={`rounded-xl border p-3.5 transition ${theme.softBgClass}`}
              >
                <div className="flex items-center gap-3.5">
                  <RingGauge
                    percent={stat.persen}
                    size={62}
                    strokeWidth={6}
                    strokeClass={theme.strokeClass}
                    labelSizeClass="text-xs"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5">
                        <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                          {meta.kode}
                        </span>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">{meta.nama}</h4>
                      </div>
                      {stat.akumulasiRevisi !== 0 && (
                        <span
                          className={`font-mono-tabular rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            stat.akumulasiRevisi > 0
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                          }`}
                        >
                          Rev {stat.akumulasiRevisi > 0 ? '+' : '-'}
                          {formatRupiahCompact(Math.abs(stat.akumulasiRevisi))}
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 text-[11px]">
                      <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-100">
                        {formatRupiah(stat.akumulasiRealisasi)}
                      </span>
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-300">
                        / {formatRupiahCompact(stat.paguEfektif)}
                      </span>
                    </div>

                    {/* Visual ratio progress */}
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-[#1E365C]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${meta.barClass}`}
                        style={{ width: `${Math.min(100, stat.persen)}%` }}
                      />
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-300">
                      <span>
                        TW {TRIWULAN_ROMAN[selectedTw]}:{' '}
                        <strong className="font-mono-tabular text-sky-700 dark:text-sky-300">
                          {formatRupiahCompact(stat.realisasiTriwulan)}
                        </strong>
                      </span>
                      <span>
                        Sisa:{' '}
                        <strong className="font-mono-tabular text-slate-700 dark:text-slate-200">
                          {formatRupiahCompact(stat.sisa)}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Mini 4-quarter visual spark-bars */}
                <div className="mt-2.5 grid grid-cols-4 gap-1.5 border-t border-slate-200/70 pt-2 dark:border-[#29436E]">
                  {twSeries.map(({ tw, cell }) => {
                    const active = tw === selectedTw;
                    return (
                      <button
                        key={tw}
                        type="button"
                        onClick={() => onSelectTw(tw)}
                        className={`rounded-md px-1.5 py-1 text-left transition ${
                          active
                            ? 'bg-white shadow-xs ring-1 ring-pintu-primary/30 dark:bg-[#0F1F38] dark:ring-pintu-accent/50'
                            : 'hover:bg-white/60 dark:hover:bg-[#0F1F38]/75'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={active ? 'font-bold text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-300'}>
                            TW {TRIWULAN_ROMAN[tw]}
                          </span>
                          <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                            {cell.persen}%
                          </span>
                        </div>
                        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E365C]">
                          <div
                            className={`h-full rounded-full ${meta.barClass}`}
                            style={{ width: `${Math.min(100, cell.persen)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Band 3: Visual Cascading Flow TW I -> TW II -> TW III -> TW IV (Replaces dense table) */}
      <div className="mt-5 border-t border-[#E5EAF1] pt-4 dark:border-[#243B61]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Aliran Cascading Pagu &amp; Akumulasi Realisasi (TW I → TW IV)
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-300">
            Sisa pagu tiap triwulan mengalir menjadi pagu awal triwulan berikutnya (+/- revisi)
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {TRIWULAN_LIST.map((tw, idx) => {
            const cell = summary.totalByTw[tw];
            const isSelected = selectedTw === tw;
            const realizedInTwPct =
              cell.pagu > 0 ? Math.min(100, Math.round((cell.realisasiTriwulan / cell.pagu) * 100)) : 0;

            return (
              <div key={tw} className="relative flex items-stretch gap-2">
                <button
                  type="button"
                  onClick={() => onSelectTw(tw)}
                  className={`flex w-full flex-col justify-between rounded-xl border p-3.5 text-left transition-colors duration-200 ${
                    isSelected
                      ? 'border-pintu-primary bg-pintu-primary/[0.04] ring-1 ring-pintu-primary/30 dark:border-pintu-accent dark:bg-[#19335A] dark:ring-pintu-accent/45'
                      : 'border-[#E5EAF1] bg-[#F8FAFC] hover:border-slate-300 dark:border-[#29436E] dark:bg-[#152A4A] dark:hover:border-[#36568A]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isSelected
                            ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                            : 'bg-slate-200/80 text-slate-700 dark:bg-[#0F1F38] dark:text-slate-200'
                        }`}
                      >
                        TW {TRIWULAN_ROMAN[tw]}
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-pintu-ink dark:text-pintu-accent-dark">
                        {cell.persen}% serap
                      </span>
                    </div>

                    {/* Visual split bar: Realisasi TW ini vs Sisa Pagu Berjalan */}
                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E365C]">
                      <div
                        className="h-full rounded-full bg-sky-600 transition-all duration-500 dark:bg-sky-400"
                        style={{ width: `${realizedInTwPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-300">Pagu Berjalan</span>
                      <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-100">
                        {formatRupiahCompact(cell.pagu)}
                      </span>
                    </div>
                    {cell.revisiTriwulan !== 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-300">Revisi TW</span>
                        <span
                          className={`font-mono-tabular font-semibold ${
                            cell.revisiTriwulan > 0
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {cell.revisiTriwulan > 0 ? '+' : '-'}
                          {formatRupiahCompact(Math.abs(cell.revisiTriwulan))}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-300">Realisasi TW</span>
                      <span className="font-mono-tabular font-medium text-sky-700 dark:text-sky-300">
                        {formatRupiahCompact(cell.realisasiTriwulan)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-300">Akumulasi</span>
                      <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300">
                        {formatRupiahCompact(cell.akumulasiRealisasi)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[#E5EAF1] pt-1 dark:border-[#29436E]">
                      <span className="text-slate-500 dark:text-slate-300">Sisa Diteruskan</span>
                      <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-100">
                        {formatRupiahCompact(cell.sisa)}
                      </span>
                    </div>
                  </div>
                </button>

                {idx < 3 && (
                  <div className="hidden items-center justify-center text-slate-300 xl:flex dark:text-slate-400">
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
