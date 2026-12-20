import type { NkoPerspectiveScores, NkoRecord, NkoTriwulan } from '../types/pintu';
import {
  formatNkoScore,
  getTriwulanOrder,
  NKO_MAX_SCORE,
  NKO_PERSPECTIVE_MAX,
  NKO_TRIWULAN_OPTIONS,
} from './nkoExcel';

export type NkoTrendScope = 'ALL' | 'Kanwil' | 'KPPN';

export type NkoInsightTone = 'positive' | 'warning' | 'neutral' | 'attention';

export interface NkoInsightItem {
  id: string;
  tone: NkoInsightTone;
  label: string;
  text: string;
}

export interface NkoTrendPoint {
  tw: NkoTriwulan;
  kanwilScore: number | null;
  kanwilTarget: number | null;
  kppnScore: number | null;
  kppnTarget: number | null;
  kppnCount: number;
}

const PERSPECTIVE_LABELS: Array<{ key: keyof NkoPerspectiveScores; label: string; max: number }> = [
  { key: 'stakeholder', label: 'Stakeholder', max: NKO_PERSPECTIVE_MAX.stakeholder },
  { key: 'customer', label: 'Customer', max: NKO_PERSPECTIVE_MAX.customer },
  { key: 'internalProcess', label: 'Internal Process', max: NKO_PERSPECTIVE_MAX.internalProcess },
  { key: 'learningGrowth', label: 'Learning and Growth', max: NKO_PERSPECTIVE_MAX.learningGrowth },
];

export function avgNumbers(values: Array<number | null | undefined>): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / valid.length) * 100) / 100;
}

export function buildNkoTrendPoints(
  yearRecords: NkoRecord[],
  selectedKppnName: string,
): NkoTrendPoint[] {
  return NKO_TRIWULAN_OPTIONS.map((tw) => {
    const kw = yearRecords.find((r) => r.triwulan === tw && r.jenisUnit === 'Kanwil') || null;
    const kpList = yearRecords.filter((r) => {
      if (r.triwulan !== tw || r.jenisUnit !== 'KPPN') return false;
      if (selectedKppnName !== 'ALL') return r.namaUnit === selectedKppnName;
      return true;
    });
    return {
      tw,
      kanwilScore: kw ? kw.skorNko : null,
      kanwilTarget: kw ? kw.target : null,
      kppnScore: avgNumbers(kpList.map((r) => r.skorNko)),
      kppnTarget: avgNumbers(kpList.map((r) => r.target)),
      kppnCount: kpList.length,
    };
  });
}

function resolvePerspectivesForQuarter(
  yearRecords: NkoRecord[],
  tw: NkoTriwulan,
  scope: 'Kanwil' | 'KPPN',
  selectedKppnName: string,
): NkoPerspectiveScores {
  if (scope === 'Kanwil') {
    const kw = yearRecords.find((r) => r.triwulan === tw && r.jenisUnit === 'Kanwil');
    return kw
      ? kw.perspektif
      : { stakeholder: null, customer: null, internalProcess: null, learningGrowth: null };
  }
  const kpList = yearRecords.filter((r) => {
    if (r.triwulan !== tw || r.jenisUnit !== 'KPPN') return false;
    if (selectedKppnName !== 'ALL') return r.namaUnit === selectedKppnName;
    return true;
  });
  return {
    stakeholder: avgNumbers(kpList.map((r) => r.perspektif.stakeholder)),
    customer: avgNumbers(kpList.map((r) => r.perspektif.customer)),
    internalProcess: avgNumbers(kpList.map((r) => r.perspektif.internalProcess)),
    learningGrowth: avgNumbers(kpList.map((r) => r.perspektif.learningGrowth)),
  };
}

export function generateNkoInsights(params: {
  allRecords: NkoRecord[];
  activeYear: number;
  activeTw: NkoTriwulan;
  trendScope: NkoTrendScope;
  selectedKppnName: string;
  perspectiveScope: 'Kanwil' | 'KPPN';
}): NkoInsightItem[] {
  const { allRecords, activeYear, activeTw, trendScope, selectedKppnName, perspectiveScope } =
    params;

  const yearRecords = allRecords.filter((r) => r.tahun === activeYear);
  const trendPoints = buildNkoTrendPoints(yearRecords, selectedKppnName);
  const focusKind: 'Kanwil' | 'KPPN' =
    trendScope === 'KPPN' ? 'KPPN' : trendScope === 'Kanwil' ? 'Kanwil' : perspectiveScope;

  const focusLabel =
    focusKind === 'Kanwil'
      ? 'Kanwil'
      : selectedKppnName !== 'ALL'
        ? selectedKppnName
        : 'rata-rata KPPN';

  const items: NkoInsightItem[] = [];

  // 1. Insight Tren & Target (dalam tahun berjalan)
  const series = trendPoints
    .map((pt) => ({
      tw: pt.tw,
      score: focusKind === 'Kanwil' ? pt.kanwilScore : pt.kppnScore,
      target: (focusKind === 'Kanwil' ? pt.kanwilTarget : pt.kppnTarget) ?? 100,
    }))
    .filter((pt): pt is { tw: NkoTriwulan; score: number; target: number } => pt.score !== null);

  if (series.length >= 2) {
    const first = series[0];
    const last = series[series.length - 1];
    const ytdDiff = Math.round((last.score - first.score) * 100) / 100;
    const prev = series[series.length - 2];
    const qoqDiff = Math.round((last.score - prev.score) * 100) / 100;
    const aboveTargetCount = series.filter((s) => s.score >= s.target).length;

    const direction =
      ytdDiff > 0 ? 'meningkat' : ytdDiff < 0 ? 'menurun' : 'stabil';
    const qoqNote =
      series.length > 2
        ? ` (${prev.tw} ke ${last.tw}: ${qoqDiff > 0 ? '+' : ''}${formatNkoScore(qoqDiff)} poin)`
        : '';

    items.push({
      id: 'trend-momentum',
      tone: ytdDiff > 0 ? 'positive' : ytdDiff < 0 ? 'warning' : 'neutral',
      label: `Tren ${focusLabel}`,
      text: `Sepanjang ${first.tw}–${last.tw} ${activeYear}, NKO ${focusLabel} ${direction} ${ytdDiff > 0 ? '+' : ''}${formatNkoScore(ytdDiff)} poin (${formatNkoScore(first.score)} menjadi ${formatNkoScore(last.score)})${qoqNote}. Target tercapai pada ${aboveTargetCount} dari ${series.length} triwulan.`,
    });
  } else if (series.length === 1) {
    const only = series[0];
    const gap = Math.round((only.score - only.target) * 100) / 100;
    items.push({
      id: 'trend-single',
      tone: gap >= 0 ? 'positive' : 'warning',
      label: `Capaian ${focusLabel}`,
      text: `Pada ${only.tw} ${activeYear}, NKO ${focusLabel} tercatat ${formatNkoScore(only.score)} (${gap >= 0 ? 'melampaui target' : 'di bawah target'} ${formatNkoScore(Math.abs(gap))} poin dari ${formatNkoScore(only.target)}). Tambahkan data triwulan berikutnya untuk membaca arah tren.`,
    });
  }

  // 2. Insight 4 Perspektif pada triwulan aktif
  const activePersp = resolvePerspectivesForQuarter(
    yearRecords,
    activeTw,
    focusKind,
    selectedKppnName,
  );
  const scoredPersp = PERSPECTIVE_LABELS.map((m) => {
    const score = activePersp[m.key];
    if (score === null || !Number.isFinite(score)) return null;
    const pct = Math.round((score / m.max) * 1000) / 10;
    return { ...m, score, pct };
  }).filter(
    (
      p,
    ): p is {
      key: keyof NkoPerspectiveScores;
      label: string;
      max: number;
      score: number;
      pct: number;
    } => p !== null,
  );

  if (scoredPersp.length > 0) {
    const sorted = [...scoredPersp].sort((a, b) => b.pct - a.pct);
    const strongest = sorted[0];
    const weakest = sorted[sorted.length - 1];
    const spreadPct = Math.round((strongest.pct - weakest.pct) * 10) / 10;
    const benchmarkPct = Math.round((100 / NKO_MAX_SCORE) * 1000) / 10; // 83,3%

    items.push({
      id: 'persp-strongest',
      tone: 'positive',
      label: 'Perspektif Terkuat',
      text: `${strongest.label} mencatat capaian proporsional tertinggi ${focusLabel} pada ${activeTw} (${formatNkoScore(strongest.score)}/${strongest.max} · ${strongest.pct.toFixed(1).replace('.', ',')}%).`,
    });

    if (scoredPersp.length >= 2) {
      const belowBenchmark = weakest.pct < benchmarkPct;
      items.push({
        id: 'persp-focus',
        tone: belowBenchmark || spreadPct >= 8 ? 'warning' : 'neutral',
        label: 'Fokus Perbaikan',
        text: `${weakest.label} memiliki capaian terendah (${formatNkoScore(weakest.score)}/${weakest.max} · ${weakest.pct.toFixed(1).replace('.', ',')}%, selisih ${spreadPct.toFixed(1).replace('.', ',')} poin % dari ${strongest.label})${belowBenchmark ? ` dan masih di bawah acuan ${benchmarkPct.toFixed(1).replace('.', ',')}% (setara NKO 100/${NKO_MAX_SCORE}).` : ` namun tetap melampaui acuan ${benchmarkPct.toFixed(1).replace('.', ',')}% (setara NKO 100/${NKO_MAX_SCORE}).`}`,
      });
    }

    // 3. Dinamika perspektif dibanding triwulan sebelumnya
    const activeTwOrder = getTriwulanOrder(activeTw);
    const prevTwCandidates = NKO_TRIWULAN_OPTIONS.filter(
      (tw) => getTriwulanOrder(tw) < activeTwOrder,
    ).reverse();
    for (const prevTw of prevTwCandidates) {
      const prevPersp = resolvePerspectivesForQuarter(
        yearRecords,
        prevTw,
        focusKind,
        selectedKppnName,
      );
      const deltas = scoredPersp
        .map((p) => {
          const prevVal = prevPersp[p.key];
          if (prevVal === null || !Number.isFinite(prevVal)) return null;
          return { label: p.label, delta: Math.round((p.score - prevVal) * 100) / 100 };
        })
        .filter((d): d is { label: string; delta: number } => d !== null);

      if (deltas.length > 0) {
        const bestMove = [...deltas].sort((a, b) => b.delta - a.delta)[0];
        const worstMove = [...deltas].sort((a, b) => a.delta - b.delta)[0];
        if (bestMove.delta > 0 && worstMove.delta < 0) {
          items.push({
            id: 'persp-qoq',
            tone: 'attention',
            label: `Perubahan ${prevTw}→${activeTw}`,
            text: `Peningkatan terbesar terjadi pada ${bestMove.label} (+${formatNkoScore(bestMove.delta)}), sementara ${worstMove.label} mengalami koreksi (${formatNkoScore(worstMove.delta)}).`,
          });
        } else if (bestMove.delta > 0) {
          items.push({
            id: 'persp-qoq',
            tone: 'positive',
            label: `Perubahan ${prevTw}→${activeTw}`,
            text: `Seluruh perspektif menguat atau stabil dibanding ${prevTw}, dipimpin ${bestMove.label} (+${formatNkoScore(bestMove.delta)} poin).`,
          });
        } else if (worstMove.delta < 0) {
          items.push({
            id: 'persp-qoq',
            tone: 'warning',
            label: `Perubahan ${prevTw}→${activeTw}`,
            text: `Perlu atensi: beberapa perspektif melemah dibanding ${prevTw}, terdalam pada ${worstMove.label} (${formatNkoScore(worstMove.delta)} poin).`,
          });
        }
        break;
      }
    }
  }

  // 4. Insight sebaran KPPN pada triwulan aktif (jika ≥ 2 KPPN)
  const kppnTw = yearRecords
    .filter((r) => r.triwulan === activeTw && r.jenisUnit === 'KPPN')
    .sort((a, b) => b.skorNko - a.skorNko);
  if (kppnTw.length >= 2 && (trendScope === 'ALL' || trendScope === 'KPPN')) {
    const top = kppnTw[0];
    const bottom = kppnTw[kppnTw.length - 1];
    const spread = Math.round((top.skorNko - bottom.skorNko) * 100) / 100;
    const metTarget = kppnTw.filter((r) => r.skorNko >= r.target).length;
    items.push({
      id: 'kppn-spread',
      tone: spread <= 3 ? 'positive' : 'attention',
      label: 'Sebaran KPPN',
      text: `${metTarget} dari ${kppnTw.length} KPPN mencapai target pada ${activeTw}. Tertinggi ${top.namaUnit} (${formatNkoScore(top.skorNko)}) dan terendah ${bottom.namaUnit} (${formatNkoScore(bottom.skorNko)}, selisih ${formatNkoScore(spread)} poin).`,
    });
  }

  return items.slice(0, 5);
}
