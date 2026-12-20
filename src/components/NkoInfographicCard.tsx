import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Building2,
  CheckCircle2,
  Compass,
  Info,
  Lightbulb,
  Minus,
  Settings2,
  TrendingUp,
} from 'lucide-react';
import type { NkoRecord, NkoTriwulan } from '../types/pintu';
import {
  computeNkoPredikat,
  formatNkoScore,
  getTriwulanOrder,
  NKO_MAX_SCORE,
  NKO_PERSPECTIVE_MAX,
  NKO_TRIWULAN_OPTIONS,
  sortNkoRecords,
} from '../utils/nkoExcel';
import {
  buildNkoTrendPoints,
  generateNkoInsights,
  type NkoInsightTone,
  type NkoTrendPoint,
  type NkoTrendScope,
} from '../utils/nkoInsights';

interface NkoInfographicCardProps {
  records: NkoRecord[];
  canManage?: boolean;
  compact?: boolean;
  onOpenManager?: () => void;
}

const PERSPECTIVE_META: Array<{
  key: keyof NkoRecord['perspektif'];
  label: string;
  max: number;
  barClass: string;
}> = [
  {
    key: 'stakeholder',
    label: 'Stakeholder',
    max: NKO_PERSPECTIVE_MAX.stakeholder,
    barClass: 'bg-pintu-primary dark:bg-pintu-accent',
  },
  {
    key: 'customer',
    label: 'Customer',
    max: NKO_PERSPECTIVE_MAX.customer,
    barClass: 'bg-sky-600 dark:bg-sky-400',
  },
  {
    key: 'internalProcess',
    label: 'Internal Process',
    max: NKO_PERSPECTIVE_MAX.internalProcess,
    barClass: 'bg-indigo-600 dark:bg-indigo-400',
  },
  {
    key: 'learningGrowth',
    label: 'Learning and Growth',
    max: NKO_PERSPECTIVE_MAX.learningGrowth,
    barClass: 'bg-emerald-600 dark:bg-emerald-400',
  },
];

const INSIGHT_TONE_META: Record<
  NkoInsightTone,
  { boxClass: string; iconClass: string; labelClass: string }
> = {
  positive: {
    boxClass:
      'border-emerald-200/80 bg-emerald-50/70 dark:border-emerald-800/50 dark:bg-emerald-950/30',
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    labelClass: 'text-emerald-800 dark:text-emerald-200',
  },
  warning: {
    boxClass:
      'border-amber-200/90 bg-amber-50/75 dark:border-amber-800/50 dark:bg-amber-950/30',
    iconClass: 'text-amber-600 dark:text-amber-400',
    labelClass: 'text-amber-800 dark:text-amber-200',
  },
  attention: {
    boxClass:
      'border-sky-200/80 bg-sky-50/70 dark:border-sky-800/50 dark:bg-sky-950/30',
    iconClass: 'text-sky-600 dark:text-sky-400',
    labelClass: 'text-sky-800 dark:text-sky-200',
  },
  neutral: {
    boxClass:
      'border-[#E5EAF1] bg-[#F8FAFC] dark:border-[#243B61] dark:bg-[#0F1F38]',
    iconClass: 'text-slate-500 dark:text-slate-400',
    labelClass: 'text-slate-700 dark:text-slate-200',
  },
};

function InsightToneIcon({ tone }: { tone: NkoInsightTone }) {
  const cls = `mt-0.5 h-3.5 w-3.5 shrink-0 ${INSIGHT_TONE_META[tone].iconClass}`;
  if (tone === 'positive') return <CheckCircle2 className={cls} />;
  if (tone === 'warning') return <AlertTriangle className={cls} />;
  if (tone === 'attention') return <TrendingUp className={cls} />;
  return <Info className={cls} />;
}

interface TrendChartProps {
  points: NkoTrendPoint[];
  scope: NkoTrendScope;
  activeTw: NkoTriwulan;
  onSelectTw: (tw: NkoTriwulan) => void;
  kppnSeriesLabel: string;
}

const NkoQuarterlyTrendChart: React.FC<TrendChartProps> = ({
  points,
  scope,
  activeTw,
  onSelectTw,
  kppnSeriesLabel,
}) => {
  const showKanwil = scope === 'ALL' || scope === 'Kanwil';
  const showKppn = scope === 'ALL' || scope === 'KPPN';

  const { minVal, maxVal, targetLine, gridTicks } = useMemo(() => {
    const vals: number[] = [];
    const targets: number[] = [];
    for (const pt of points) {
      if (showKanwil && pt.kanwilScore !== null) vals.push(pt.kanwilScore);
      if (showKppn && pt.kppnScore !== null) vals.push(pt.kppnScore);
      if (showKanwil && pt.kanwilTarget !== null) targets.push(pt.kanwilTarget);
      if (showKppn && pt.kppnTarget !== null) targets.push(pt.kppnTarget);
    }
    const target = targets.length > 0 ? Math.round(targets[0] * 100) / 100 : 100;
    const refVals = vals.length > 0 ? [...vals, target] : [target - 10, target + 10];
    const rawMin = Math.min(...refVals);
    const rawMax = Math.max(...refVals);
    const pad = Math.max(3, (rawMax - rawMin) * 0.25);
    const lo = Math.max(0, Math.floor((rawMin - pad) / 2) * 2);
    const hi = Math.min(NKO_MAX_SCORE, Math.ceil((rawMax + pad) / 2) * 2);
    const finalHi = hi <= lo ? Math.min(NKO_MAX_SCORE, lo + 10) : hi;
    const mid = Math.round(((lo + finalHi) / 2) * 10) / 10;
    return {
      minVal: lo,
      maxVal: finalHi,
      targetLine: target,
      gridTicks: [finalHi, mid, lo],
    };
  }, [points, showKanwil, showKppn]);

  const width = 420;
  const height = 168;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getX = (idx: number) => padLeft + (plotW / 3) * idx;
  const getY = (val: number) => {
    const ratio = (val - minVal) / Math.max(1, maxVal - minVal);
    return padTop + plotH - ratio * plotH;
  };

  const kanwilCoords = points
    .map((pt, i) => (pt.kanwilScore !== null ? { x: getX(i), y: getY(pt.kanwilScore), val: pt.kanwilScore, tw: pt.tw } : null))
    .filter((c): c is { x: number; y: number; val: number; tw: NkoTriwulan } => c !== null);

  const kppnCoords = points
    .map((pt, i) => (pt.kppnScore !== null ? { x: getX(i), y: getY(pt.kppnScore), val: pt.kppnScore, tw: pt.tw } : null))
    .filter((c): c is { x: number; y: number; val: number; tw: NkoTriwulan } => c !== null);

  const toLinePath = (coords: Array<{ x: number; y: number }>) => {
    const n = coords.length;
    if (n === 0) return '';
    if (n === 1) return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    if (n === 2) {
      const midX = (coords[0].x + coords[1].x) / 2;
      return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)} C ${midX.toFixed(1)} ${coords[0].y.toFixed(1)}, ${midX.toFixed(1)} ${coords[1].y.toFixed(1)}, ${coords[1].x.toFixed(1)} ${coords[1].y.toFixed(1)}`;
    }

    // Fritsch–Carlson monotone cubic spline (smooth, zero overshoot on peaks/valleys)
    const dx: number[] = [];
    const dy: number[] = [];
    const slopes: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      dx[i] = coords[i + 1].x - coords[i].x;
      dy[i] = coords[i + 1].y - coords[i].y;
      slopes[i] = dx[i] !== 0 ? dy[i] / dx[i] : 0;
    }

    const tangents: number[] = new Array(n).fill(0);
    tangents[0] = slopes[0];
    tangents[n - 1] = slopes[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (slopes[i - 1] * slopes[i] <= 0) {
        tangents[i] = 0;
      } else {
        tangents[i] = (slopes[i - 1] + slopes[i]) / 2;
      }
    }

    for (let i = 0; i < n - 1; i++) {
      if (slopes[i] === 0) {
        tangents[i] = 0;
        tangents[i + 1] = 0;
      } else {
        const a = tangents[i] / slopes[i];
        const b = tangents[i + 1] / slopes[i];
        const hypot = Math.hypot(a, b);
        if (hypot > 3) {
          const factor = 3 / hypot;
          tangents[i] = factor * a * slopes[i];
          tangents[i + 1] = factor * b * slopes[i];
        }
      }
    }

    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
      const segDx = dx[i] / 3;
      const cp1x = coords[i].x + segDx;
      const cp1y = coords[i].y + tangents[i] * segDx;
      const cp2x = coords[i + 1].x - segDx;
      const cp2y = coords[i + 1].y - tangents[i + 1] * segDx;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${coords[i + 1].x.toFixed(1)} ${coords[i + 1].y.toFixed(1)}`;
    }
    return d;
  };

  const toAreaPath = (coords: Array<{ x: number; y: number }>) => {
    if (coords.length < 2) return '';
    const baseY = padTop + plotH;
    return `${toLinePath(coords)} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;
  };

  const hasAnyPoint = (showKanwil && kanwilCoords.length > 0) || (showKppn && kppnCoords.length > 0);
  const targetY = getY(targetLine);
  const targetInRange = targetLine >= minVal && targetLine <= maxVal;

  if (!hasAnyPoint) {
    return (
      <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 text-center text-xs text-slate-500 dark:border-[#2A456F] dark:bg-[#0F1F38] dark:text-slate-400">
        Belum ada data tren untuk filter unit yang dipilih pada tahun ini.
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-44 w-full min-w-[280px] select-none"
        role="img"
        aria-label={`Grafik tren NKO triwulanan (${scope === 'ALL' ? 'Kanwil dan KPPN' : scope})`}
      >
        <defs>
          <linearGradient id="nkoKanwilArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.18" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="nkoKppnArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0284c7" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal Gridlines & Y-Axis Ticks */}
        {gridTicks.map((tick) => {
          const y = getY(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                className="stroke-slate-200 dark:stroke-[#1E3557]"
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-500 text-[9.5px] font-mono-tabular dark:fill-slate-400"
              >
                {tick.toFixed(0)}
              </text>
            </g>
          );
        })}

        {/* Target Reference Line */}
        {targetInRange && (
          <g>
            <line
              x1={padLeft}
              y1={targetY}
              x2={width - padRight}
              y2={targetY}
              stroke="#d97706"
              strokeWidth="1.2"
              strokeDasharray="4 3"
              opacity="0.85"
            />
            <text
              x={width - padRight}
              y={targetY - 4}
              textAnchor="end"
              className="fill-amber-700 text-[8.5px] font-semibold dark:fill-amber-300"
            >
              Target {targetLine.toFixed(0)}
            </text>
          </g>
        )}

        {/* Active Quarter Highlight Band */}
        {points.map((pt, idx) => {
          if (pt.tw !== activeTw) return null;
          const x = getX(idx);
          return (
            <rect
              key={`hl-${pt.tw}`}
              x={x - 24}
              y={padTop - 6}
              width={48}
              height={plotH + 10}
              rx={8}
              className="fill-slate-100/80 dark:fill-[#162C4E]/60"
            />
          );
        })}

        {/* KPPN Series */}
        {showKppn && kppnCoords.length >= 2 && (
          <>
            <path d={toAreaPath(kppnCoords)} fill="url(#nkoKppnArea)" />
            <path
              d={toLinePath(kppnCoords)}
              fill="none"
              stroke="#0284c7"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={scope === 'ALL' ? '5 3' : undefined}
              className="dark:stroke-sky-400"
            />
          </>
        )}

        {/* Kanwil Series */}
        {showKanwil && kanwilCoords.length >= 2 && (
          <g className="text-pintu-primary dark:text-pintu-accent">
            <path d={toAreaPath(kanwilCoords)} fill="url(#nkoKanwilArea)" />
            <path
              d={toLinePath(kanwilCoords)}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* KPPN Data Points */}
        {showKppn &&
          kppnCoords.map((c) => {
            const isActive = c.tw === activeTw;
            return (
              <g
                key={`kp-${c.tw}`}
                className="cursor-pointer"
                onClick={() => onSelectTw(c.tw)}
              >
                <title>{`${kppnSeriesLabel} ${c.tw}: ${formatNkoScore(c.val)}`}</title>
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isActive ? 5.5 : 4}
                  className="fill-sky-600 stroke-white dark:fill-sky-400 dark:stroke-[#0A162B]"
                  strokeWidth="2"
                />
                {(scope === 'KPPN' || isActive) && (
                  <text
                    x={c.x}
                    y={
                      scope === 'ALL' &&
                      kanwilCoords.some((kw) => kw.tw === c.tw && Math.abs(kw.y - c.y) < 16 && kw.y <= c.y)
                        ? c.y + 14
                        : c.y - 9
                    }
                    textAnchor="middle"
                    className="fill-sky-700 text-[9.5px] font-bold font-mono-tabular dark:fill-sky-300"
                  >
                    {c.val.toFixed(1)}
                  </text>
                )}
              </g>
            );
          })}

        {/* Kanwil Data Points */}
        {showKanwil &&
          kanwilCoords.map((c) => {
            const isActive = c.tw === activeTw;
            return (
              <g
                key={`kw-${c.tw}`}
                className="cursor-pointer text-pintu-primary dark:text-pintu-accent"
                onClick={() => onSelectTw(c.tw)}
              >
                <title>{`Kanwil ${c.tw}: ${formatNkoScore(c.val)}`}</title>
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isActive ? 6 : 4.2}
                  fill="currentColor"
                  className="stroke-white dark:stroke-[#0A162B]"
                  strokeWidth="2"
                />
                <text
                  x={c.x}
                  y={c.y - 9}
                  textAnchor="middle"
                  className="fill-slate-800 text-[9.5px] font-bold font-mono-tabular dark:fill-slate-100"
                >
                  {c.val.toFixed(1)}
                </text>
              </g>
            );
          })}

        {/* X-Axis Labels (Clickable) */}
        {points.map((pt, idx) => {
          const x = getX(idx);
          const hasData = (showKanwil && pt.kanwilScore !== null) || (showKppn && pt.kppnScore !== null);
          const isActive = pt.tw === activeTw;
          return (
            <g
              key={`x-${pt.tw}`}
              className={hasData ? 'cursor-pointer' : 'opacity-45'}
              onClick={() => hasData && onSelectTw(pt.tw)}
            >
              <rect x={x - 24} y={height - 24} width={48} height={22} fill="transparent" />
              <text
                x={x}
                y={height - 9}
                textAnchor="middle"
                className={`text-[10.5px] ${
                  isActive
                    ? 'fill-slate-900 font-bold dark:fill-white'
                    : 'fill-slate-500 font-semibold dark:fill-slate-400'
                }`}
              >
                {pt.tw}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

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
  const [trendScope, setTrendScope] = useState<NkoTrendScope>('ALL');
  const [selectedKppnName, setSelectedKppnName] = useState<string>('ALL');

  const activeYear = useMemo(() => {
    if (selectedYear && availableYears.includes(selectedYear)) return selectedYear;
    return availableYears[0] ?? new Date().getFullYear();
  }, [selectedYear, availableYears]);

  const yearRecords = useMemo(
    () => sortedRecords.filter((r) => r.tahun === activeYear),
    [sortedRecords, activeYear],
  );

  const hasKanwilInYear = useMemo(
    () => yearRecords.some((r) => r.jenisUnit === 'Kanwil'),
    [yearRecords],
  );

  const kppnNamesInYear = useMemo(() => {
    const names = new Set<string>();
    for (const r of yearRecords) {
      if (r.jenisUnit === 'KPPN') names.add(r.namaUnit);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'id'));
  }, [yearRecords]);

  const effectiveKppnFilter =
    selectedKppnName !== 'ALL' && kppnNamesInYear.includes(selectedKppnName)
      ? selectedKppnName
      : 'ALL';

  const effectiveTrendScope: NkoTrendScope = useMemo(() => {
    if (hasKanwilInYear && kppnNamesInYear.length > 0) return trendScope;
    if (hasKanwilInYear) return 'Kanwil';
    if (kppnNamesInYear.length > 0) return 'KPPN';
    return 'Kanwil';
  }, [hasKanwilInYear, kppnNamesInYear.length, trendScope]);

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
      .filter(
        (r) =>
          r.tahun < activeYear ||
          (r.tahun === activeYear && getTriwulanOrder(r.triwulan) < curOrder),
      );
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
      const filteredKppn =
        effectiveKppnFilter !== 'ALL'
          ? kppnRecords.filter((r) => r.namaUnit === effectiveKppnFilter)
          : kppnRecords;
      const vals = filteredKppn
        .map((r) => r.perspektif[meta.key])
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      const avg =
        vals.length > 0
          ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100
          : null;
      return { ...meta, score: avg };
    });
  }, [effectiveScope, kanwilRecord, kppnRecords, effectiveKppnFilter]);

  const hasAnyPerspectiveScore = perspectiveScores.some((p) => p.score !== null);

  const trendPoints = useMemo(
    () => buildNkoTrendPoints(yearRecords, effectiveKppnFilter),
    [yearRecords, effectiveKppnFilter],
  );

  const insights = useMemo(
    () =>
      generateNkoInsights({
        allRecords: sortedRecords,
        activeYear,
        activeTw,
        trendScope: effectiveTrendScope,
        selectedKppnName: effectiveKppnFilter,
        perspectiveScope: effectiveScope,
      }),
    [
      sortedRecords,
      activeYear,
      activeTw,
      effectiveTrendScope,
      effectiveKppnFilter,
      effectiveScope,
    ],
  );

  const toBarPct = (score: number | null, max = NKO_MAX_SCORE): number => {
    if (score === null || !Number.isFinite(score) || score <= 0) return 0;
    return Math.max(2, Math.min(100, (score / max) * 100));
  };

  const headlineRecord = kanwilRecord || kppnRecords[0] || null;
  const headlinePredikat = headlineRecord ? computeNkoPredikat(headlineRecord.skorNko) : null;
  const kppnSeriesLabel =
    effectiveKppnFilter !== 'ALL' ? effectiveKppnFilter : 'Rata-rata KPPN';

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
            Capaian triwulanan Kanwil &amp; KPPN, tren per triwulan, dan rincian 4 perspektif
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
        <div className="mt-4 space-y-4">
          <div className={`grid gap-4 ${compact ? 'grid-cols-1' : 'lg:grid-cols-12'}`}>
            {/* Kolom Kiri: Sorotan Skor Kanwil + Grafik Tren Triwulanan */}
            <div className={`flex flex-col gap-4 ${compact ? '' : 'lg:col-span-6'}`}>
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
                    <div className="mt-1 flex flex-wrap items-baseline gap-2">
                      <span className="font-mono-tabular text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {headlineRecord ? formatNkoScore(headlineRecord.skorNko) : '—'}
                      </span>
                      {headlineRecord && (
                        <span className="font-mono-tabular text-xs font-semibold text-slate-500 dark:text-slate-400">
                          / {NKO_MAX_SCORE}
                        </span>
                      )}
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

              {/* Grafik Tren NKO per Triwulan dengan Filter Kanwil / KPPN */}
              <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]/60">
                <div className="mb-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-1.5">
                    <TrendingUp className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Grafik Tren NKO {activeYear}
                    </h3>
                  </div>

                  {hasKanwilInYear && kppnNamesInYear.length > 0 && (
                    <div
                      role="group"
                      aria-label="Filter grafik tren Kanwil atau KPPN"
                      className="inline-flex self-start rounded-lg bg-[#F3F5F9] p-0.5 sm:self-auto dark:bg-[#0F1F38]"
                    >
                      {(
                        [
                          { id: 'ALL', label: 'Semua' },
                          { id: 'Kanwil', label: 'Kanwil' },
                          { id: 'KPPN', label: 'KPPN' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setTrendScope(opt.id);
                            if (opt.id === 'Kanwil') setPerspectiveScope('Kanwil');
                            if (opt.id === 'KPPN') setPerspectiveScope('KPPN');
                          }}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap ${
                            effectiveTrendScope === opt.id
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E355B] dark:text-white'
                              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Pilihan Unit KPPN Spesifik saat filter KPPN/Semua aktif */}
                {(effectiveTrendScope === 'KPPN' || effectiveTrendScope === 'ALL') &&
                  kppnNamesInYear.length > 1 && (
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-3 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                        {effectiveTrendScope === 'ALL' && (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-0.5 w-3.5 rounded-full bg-pintu-primary dark:bg-pintu-accent" />
                            Kanwil
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-0.5 w-3.5 rounded-full bg-sky-600 dark:bg-sky-400" />
                          {kppnSeriesLabel}
                        </span>
                      </div>
                      <select
                        value={effectiveKppnFilter}
                        onChange={(e) => setSelectedKppnName(e.target.value)}
                        aria-label="Pilih unit KPPN untuk grafik tren"
                        className="min-h-[30px] rounded-md border border-[#E5EAF1] bg-[#F8FAFC] px-2 text-[11px] font-semibold text-slate-700 outline-none focus:border-pintu-primary dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200 dark:focus:border-pintu-accent"
                      >
                        <option value="ALL">Rata-rata Semua KPPN</option>
                        {kppnNamesInYear.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                <NkoQuarterlyTrendChart
                  points={trendPoints}
                  scope={effectiveTrendScope}
                  activeTw={activeTw}
                  onSelectTw={setSelectedTw}
                  kppnSeriesLabel={kppnSeriesLabel}
                />
                <p className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                  Klik label triwulan pada grafik untuk menampilkan rincian perspektif &amp; peringkat KPPN periode tersebut.
                </p>
              </div>
            </div>

            {/* Kolom Kanan: 4 Perspektif BSC + Peringkat KPPN */}
            <div className={`flex flex-col gap-4 ${compact ? '' : 'lg:col-span-6'}`}>
              {/* Rincian 4 Perspektif */}
              <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]/60">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      NKO per Perspektif (
                      {effectiveScope === 'Kanwil' ? 'Kanwil' : kppnSeriesLabel})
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
                    {perspectiveScores.map((item) => {
                      const pctVal =
                        item.score !== null && Number.isFinite(item.score)
                          ? Math.min(100, (item.score / item.max) * 100)
                          : null;
                      return (
                        <div key={item.key}>
                          <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {item.label}
                            </span>
                            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                              {formatNkoScore(item.score)}{' '}
                              <span className="font-normal text-slate-500 dark:text-slate-400">
                                / {item.max}
                                {pctVal !== null ? ` (${pctVal.toFixed(1).replace('.', ',')}%)` : ''}
                              </span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#132544]">
                            {item.score !== null && (
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${item.barClass}`}
                                style={{ width: `${toBarPct(item.score, item.max)}%` }}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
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
                      const isSelected = effectiveKppnFilter === rec.namaUnit;
                      return (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setSelectedKppnName('ALL');
                            } else {
                              setSelectedKppnName(rec.namaUnit);
                              setTrendScope('KPPN');
                              setPerspectiveScope('KPPN');
                            }
                          }}
                          className={`flex w-full flex-col gap-1.5 rounded-lg px-3 py-2 text-left transition sm:flex-row sm:items-center sm:gap-3 ${
                            isSelected
                              ? 'bg-[#EEF2F8] ring-1 ring-sky-500/40 dark:bg-[#152A4A] dark:ring-sky-400/50'
                              : 'bg-[#F8FAFC] hover:bg-[#EEF2F8]/70 dark:bg-[#0F1F38] dark:hover:bg-[#152A4A]/60'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-200/80 font-mono-tabular text-[11px] font-bold text-slate-700 dark:bg-[#1B3156] dark:text-slate-200">
                              {idx + 1}
                            </span>
                            <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                              {rec.namaUnit}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 sm:w-48 sm:shrink-0">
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
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Insight Kinerja Otomatis (berdasarkan tren NKO & 4 perspektif) */}
          {insights.length > 0 && (
            <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 sm:p-4 dark:border-[#243B61] dark:bg-[#0A162B]/60">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Lightbulb className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Insight Kinerja ({effectiveTrendScope === 'Kanwil'
                      ? 'Kanwil'
                      : effectiveTrendScope === 'KPPN'
                        ? kppnSeriesLabel
                        : effectiveScope === 'Kanwil'
                          ? 'Kanwil & Sebaran KPPN'
                          : kppnSeriesLabel})
                  </h3>
                </div>
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  Dihitung otomatis dari tren {activeYear} &amp; 4 perspektif {activeTw}
                </span>
              </div>

              <div className={`grid gap-2.5 ${compact ? 'grid-cols-1' : 'sm:grid-cols-2'}`}>
                {insights.map((ins, idx) => {
                  const meta = INSIGHT_TONE_META[ins.tone];
                  const spanFull = !compact && insights.length % 2 === 1 && idx === insights.length - 1;
                  return (
                    <div
                      key={ins.id}
                      className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs leading-relaxed ${meta.boxClass} ${spanFull ? 'sm:col-span-2' : ''}`}
                    >
                      <InsightToneIcon tone={ins.tone} />
                      <div className="min-w-0 flex-1">
                        <p className={`text-[11px] font-semibold ${meta.labelClass}`}>
                          {ins.label}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-slate-700 dark:text-slate-200">
                          {ins.text}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
