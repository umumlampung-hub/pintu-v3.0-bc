import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  Newspaper,
  Plus,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  KontenChannel,
  KontenRencanaRecord,
  MediaAiNarrativeRecord,
  MediaBeritaRecord,
} from '../types/pintu';
import { formatTanggalIndo, getTodayWib } from '../utils/formatters';
import {
  buildMediaSentimentSynthesis,
  buildMediaWhatsAppSummary,
  computeMediaDashboardStats,
  computeMediaNarrativeFingerprint,
  formatMediaAiNarrativeForCopy,
  formatMediaNarrativeForCopy,
  formatMonthLabelIndo,
  sanitizeMediaHttpUrl,
  shiftMonthKey,
  type MediaContentRecommendation,
} from '../utils/mediaAnalysis';
import { copyTextToClipboard } from '../utils/morningBrief';

function formatGeneratedAtWib(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return `${d.toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
    })} WIB`;
  } catch {
    return iso;
  }
}

export interface StrategyKontenDraft {
  judul: string;
  formatKanal: string;
  kanalUtama?: KontenChannel;
  sudutPesan: string;
  alasanData: string;
  targetWaktu: string;
  pilar: string;
  tujuanKomunikasi?: string;
  audiensSasaran?: string;
  pesanUtama?: string[];
  kpiKeberhasilan?: string;
  relatedBerita?: MediaBeritaRecord;
}

interface MediaExecutiveDashboardProps {
  beritaRecords: MediaBeritaRecord[];
  kontenRecords: KontenRencanaRecord[];
  aiNarratives?: Record<string, MediaAiNarrativeRecord>;
  canGenerateAiNarrative?: boolean;
  onGenerateAiNarrative?: (monthKey: string) => Promise<void>;
  appName?: string;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
  /** Optional hook rendered exclusively for Pelaksana TURT inside Analisis Media view */
  onCreateResponseFromBerita?: (berita: MediaBeritaRecord) => void;
  /** Optional hook to auto-draft an Usulan Konten from any strategic recommendation */
  onCreateDraftFromStrategy?: (draft: StrategyKontenDraft) => void;
  onOpenCalendarTab?: () => void;
  onOpenKlipingTab?: () => void;
  isPreviewInManager?: boolean;
}

export const MediaExecutiveDashboard: React.FC<MediaExecutiveDashboardProps> = ({
  beritaRecords,
  kontenRecords,
  aiNarratives,
  canGenerateAiNarrative = false,
  onGenerateAiNarrative,
  appName = 'PINTU',
  onNotify,
  onCreateResponseFromBerita,
  onCreateDraftFromStrategy,
  onOpenCalendarTab,
  onOpenKlipingTab,
  isPreviewInManager = false,
}) => {
  const todayWib = getTodayWib();
  const [selectedMonth, setSelectedMonth] = useState<string>(todayWib.slice(0, 7));
  const [waCopied, setWaCopied] = useState(false);
  const [narrativeCopied, setNarrativeCopied] = useState(false);
  const [detailTab, setDetailTab] = useState<'ringkasan' | 'risiko' | 'tren' | 'konten'>(
    isPreviewInManager ? 'ringkasan' : 'risiko',
  );
  const [expandedRecId, setExpandedRecId] = useState<string | null>(null);
  const [narrativeMode, setNarrativeMode] = useState<'ai' | 'lokal'>('ai');
  const [generatingAi, setGeneratingAi] = useState(false);

  const stats = useMemo(
    () => computeMediaDashboardStats(beritaRecords, kontenRecords, selectedMonth, todayWib),
    [beritaRecords, kontenRecords, selectedMonth, todayWib],
  );

  const synthesis = useMemo(
    () => buildMediaSentimentSynthesis(beritaRecords, kontenRecords, selectedMonth, todayWib),
    [beritaRecords, kontenRecords, selectedMonth, todayWib],
  );

  const activeAiNarrative = aiNarratives?.[selectedMonth] || null;
  const currentFingerprint = useMemo(
    () => computeMediaNarrativeFingerprint(beritaRecords, kontenRecords, selectedMonth),
    [beritaRecords, kontenRecords, selectedMonth],
  );
  const isAiStale = Boolean(
    activeAiNarrative &&
      activeAiNarrative.dataFingerprint &&
      activeAiNarrative.dataFingerprint !== currentFingerprint,
  );
  const showingAi = Boolean(activeAiNarrative && narrativeMode === 'ai');

  const displayedStrategyOverview = showingAi && activeAiNarrative
    ? {
        modeLabel: activeAiNarrative.modeLabel,
        ringkasanArah: activeAiNarrative.ringkasanArah,
        nadaKomunikasi: activeAiNarrative.nadaKomunikasi,
        ritmeMingguan: activeAiNarrative.ritmeMingguan,
        fokusAudiens: activeAiNarrative.fokusAudiens,
        celahKomunikasi: activeAiNarrative.celahKomunikasi,
      }
    : synthesis.strategiKomunikasi;

  const displayedRecommendations: MediaContentRecommendation[] =
    showingAi && activeAiNarrative && activeAiNarrative.rekomendasiStrategi.length > 0
      ? activeAiNarrative.rekomendasiStrategi
      : synthesis.rekomendasiStrategi;

  const maxTrendTotal = useMemo(
    () => Math.max(1, ...stats.trend6Months.map((t) => t.total)),
    [stats.trend6Months],
  );

  const handleCopyWa = async () => {
    const text = buildMediaWhatsAppSummary({
      stats,
      monthKey: selectedMonth,
      appName,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setWaCopied(true);
      onNotify?.('success', 'Ringkasan analisis media berhasil disalin untuk WhatsApp.');
      setTimeout(() => setWaCopied(false), 2000);
    } else {
      onNotify?.('error', 'Gagal menyalin ringkasan secara otomatis.');
    }
  };

  const handleCopyNarrative = async () => {
    const text =
      showingAi && activeAiNarrative
        ? formatMediaAiNarrativeForCopy(activeAiNarrative, appName)
        : formatMediaNarrativeForCopy(synthesis, appName);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setNarrativeCopied(true);
      onNotify?.(
        'success',
        showingAi
          ? 'Narasi AI dan strategi komunikasi berhasil disalin.'
          : 'Narasi triangulasi dan rekomendasi strategi konten berhasil disalin.',
      );
      setTimeout(() => setNarrativeCopied(false), 2000);
    } else {
      onNotify?.('error', 'Gagal menyalin narasi secara otomatis.');
    }
  };

  const handleTriggerAiNarrative = async () => {
    if (!onGenerateAiNarrative || generatingAi) return;
    if (synthesis.totalBerita === 0) {
      onNotify?.('info', 'Rekam minimal 1 kliping berita terlebih dahulu.');
      return;
    }
    setGeneratingAi(true);
    try {
      await onGenerateAiNarrative(selectedMonth);
      setNarrativeMode('ai');
      setExpandedRecId(null);
    } catch {
      // Error notification already handled by parent handler; keep local view intact
    } finally {
      setGeneratingAi(false);
    }
  };

  const isAllPeriod = selectedMonth === 'ALL';
  const netTone =
    stats.netSentimentScore > 0
      ? 'text-emerald-700 dark:text-emerald-300'
      : stats.netSentimentScore < 0
        ? 'text-rose-700 dark:text-rose-300'
        : 'text-slate-700 dark:text-slate-200';

  return (
    <section
      aria-label="Monitoring Analisis Media dan Kalender Konten"
      className="overflow-hidden rounded-2xl border border-[#E5EAF1] bg-white transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 px-4 pt-4 pb-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:pt-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
            <Newspaper className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display truncate text-base font-semibold leading-tight text-slate-900 dark:text-slate-100">
              {isPreviewInManager ? 'Ringkasan Eksekutif Media' : 'Monitoring Analisis Media & Konten'}
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {isAllPeriod ? 'Seluruh periode tercatat' : formatMonthLabelIndo(selectedMonth)}
              {!isPreviewInManager && ' · Diperbarui oleh Pelaksana TURT'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Period switcher */}
          <div className="inline-flex items-center rounded-xl bg-[#F3F5F9] p-1 dark:bg-[#0A162B]">
            <button
              type="button"
              onClick={() =>
                setSelectedMonth((prev) =>
                  prev === 'ALL' ? todayWib.slice(0, 7) : shiftMonthKey(prev, -1),
                )
              }
              aria-label="Bulan sebelumnya"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#173056] dark:hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                setSelectedMonth((prev) => (prev === 'ALL' ? todayWib.slice(0, 7) : 'ALL'))
              }
              title="Klik untuk beralih antara bulanan dan seluruh periode"
              className="min-w-[102px] rounded-lg px-2 py-1 text-center text-xs font-semibold text-slate-800 transition hover:bg-white dark:text-slate-100 dark:hover:bg-[#173056]"
            >
              {isAllPeriod ? 'Semua' : formatMonthLabelIndo(selectedMonth, true)}
            </button>
            <button
              type="button"
              onClick={() =>
                setSelectedMonth((prev) =>
                  prev === 'ALL' ? todayWib.slice(0, 7) : shiftMonthKey(prev, 1),
                )
              }
              aria-label="Bulan berikutnya"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#173056] dark:hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyWa}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-100 dark:hover:bg-[#1B355C]"
          >
            {waCopied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{waCopied ? 'Tersalin' : 'Salin WA'}</span>
          </button>
        </div>
      </div>

      {/* Garis proporsi sentimen */}
      <div className="flex h-1 w-full overflow-hidden bg-[#F1F5F9] dark:bg-[#162B4D]" aria-hidden="true">
        {stats.totalBerita === 0 ? (
          <div className="h-full w-full bg-slate-200 dark:bg-[#1D355B]" />
        ) : (
          <>
            {stats.positifPct > 0 && (
              <div className="bg-emerald-500 dark:bg-emerald-400" style={{ width: `${stats.positifPct}%` }} />
            )}
            {stats.netralPct > 0 && (
              <div className="bg-slate-400 dark:bg-slate-500" style={{ width: `${stats.netralPct}%` }} />
            )}
            {stats.negatifPct > 0 && (
              <div className="bg-rose-500 dark:bg-rose-400" style={{ width: `${stats.negatifPct}%` }} />
            )}
          </>
        )}
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 divide-x divide-y divide-[#E5EAF1] border-b border-[#E5EAF1] sm:grid-cols-4 sm:divide-y-0 dark:divide-[#243B61] dark:border-[#243B61]">
        <div className="px-4 py-3 sm:px-5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Pemberitaan</p>
          <p className="font-mono-tabular mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {stats.totalBerita}
          </p>
          <p className={`font-mono-tabular mt-0.5 text-[11px] font-medium ${netTone}`}>
            Indeks {stats.netSentimentScore > 0 ? `+${stats.netSentimentScore}` : stats.netSentimentScore}
          </p>
        </div>

        <div className="px-4 py-3 sm:px-5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Sentimen Positif</p>
          <p className="font-mono-tabular mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-300">
            {stats.positifCount}
          </p>
          <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {stats.positifPct}% · Netral {stats.netralCount} ({stats.netralPct}%)
          </p>
        </div>

        <div className="px-4 py-3 sm:px-5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Sentimen Negatif</p>
          <p
            className={`font-mono-tabular mt-1 text-xl font-bold ${
              stats.negatifCount > 0
                ? 'text-rose-700 dark:text-rose-300'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {stats.negatifCount}
          </p>
          <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {stats.negatifPct}%
            {stats.highRiskCount > 0 ? ` · ${stats.highRiskCount} risiko tinggi` : ' · Tidak ada risiko tinggi'}
          </p>
        </div>

        <div className="px-4 py-3 sm:px-5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Konten Tayang</p>
          <p className="font-mono-tabular mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {stats.kontenByStatus.Tayang}
            <span className="text-sm font-normal text-slate-400">/{stats.kontenTotal}</span>
          </p>
          <p className="font-mono-tabular mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {stats.kontenCompletionPct}% selesai
          </p>
        </div>
      </div>

      {/* Strip Tab Detail (ringkas di atas lipatan) */}
      <div
        role="tablist"
        aria-label="Detail Analisis Media"
        className="flex gap-1 overflow-x-auto border-b border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 sm:px-5 dark:border-[#243B61] dark:bg-[#0A162B]"
      >
        {(
          isPreviewInManager
            ? [
                { key: 'ringkasan' as const, label: 'Narasi & Strategi' },
                {
                  key: 'risiko' as const,
                  label:
                    stats.negativeHighlights.length > 0
                      ? `Sorotan Risiko (${stats.negativeHighlights.length})`
                      : 'Sorotan Risiko',
                },
                { key: 'tren' as const, label: 'Tren & Topik' },
                { key: 'konten' as const, label: `Konten (${stats.kontenTotal})` },
              ]
            : [
                {
                  key: 'risiko' as const,
                  label:
                    stats.negativeHighlights.length > 0
                      ? `Sorotan Risiko (${stats.negativeHighlights.length})`
                      : 'Sorotan Risiko',
                },
                { key: 'ringkasan' as const, label: 'Narasi & Strategi' },
                { key: 'tren' as const, label: 'Tren & Topik' },
                { key: 'konten' as const, label: `Konten (${stats.kontenTotal})` },
              ]
        ).map((tab) => {
          const active = detailTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setDetailTab(tab.key)}
              className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition sm:min-h-[32px] ${
                active
                  ? 'bg-white text-pintu-ink shadow-xs dark:bg-[#173056] dark:text-white'
                  : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#13294B] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* PANEL TAB: SOROTAN RISIKO */}
      {detailTab === 'risiko' && (
        <div>
          {stats.negativeHighlights.length === 0 ? (
            <div className="flex flex-col items-start justify-between gap-2 px-4 py-5 sm:flex-row sm:items-center sm:px-5">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {stats.totalBerita === 0
                  ? 'Belum ada kliping berita yang direkam pada periode ini.'
                  : 'Tidak ada berita negatif atau isu berisiko tinggi pada periode ini.'}
              </p>
              {onOpenKlipingTab && stats.totalBerita === 0 && (
                <button
                  type="button"
                  onClick={onOpenKlipingTab}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-pintu-primary px-3.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[34px]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Rekam Berita Pertama
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
              {stats.highRiskCount > 0 && (
                <div className="flex items-center gap-1.5 bg-rose-50/60 px-4 py-2 text-[11px] font-semibold text-rose-800 sm:px-5 dark:bg-rose-500/10 dark:text-rose-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {stats.highRiskCount} berita negatif berisiko tinggi memerlukan atensi pimpinan dan TURT.
                </div>
              )}
              {stats.negativeHighlights.slice(0, 5).map((b) => {
                const safeUrl = sanitizeMediaHttpUrl(b.linkBerita);
                return (
                  <div
                    key={b.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span
                          className={`font-semibold ${
                            b.tingkatRisiko === 'Tinggi'
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          Risiko {b.tingkatRisiko}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {b.sumberMedia}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{formatTanggalIndo(b.tanggal)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{b.topik}</span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
                        {b.judul}
                      </p>
                      {b.catatanAnalisis && (
                        <p className="mt-0.5 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">
                          {b.catatanAnalisis}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#E5EAF1] bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-200 dark:hover:bg-[#1B355C]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Baca
                        </a>
                      )}
                      {onCreateResponseFromBerita && (
                        <button
                          type="button"
                          onClick={() => onCreateResponseFromBerita(b)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-pintu-primary px-3 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary dark:bg-pintu-accent dark:text-pintu-on-accent"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Konten Respons
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PANEL TAB: NARASI ANALISIS SENTIMEN, TRIANGULASI & STRATEGI KONTEN */}
      {detailTab === 'ringkasan' && (
        <div className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
          {/* A. Kompilasi & Narasi Eksekutif */}
          <div className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF2F8] text-pintu-ink dark:bg-[#173056] dark:text-pintu-accent-dark">
                  <FileText className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Narasi Analisis Sentimen &amp; Triangulasi Pemberitaan
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {synthesis.totalBerita === 0
                      ? 'Menunggu perekaman kliping berita'
                      : `Kompilasi seluruh ${synthesis.totalBerita} berita tercatat (${formatTanggalIndo(synthesis.dateFrom)}${synthesis.dateFrom !== synthesis.dateTo ? ` – ${formatTanggalIndo(synthesis.dateTo)}` : ''})`}
                  </p>
                </div>
              </div>

              {synthesis.totalBerita > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {activeAiNarrative && (
                    <div
                      role="tablist"
                      aria-label="Sumber narasi"
                      className="inline-flex rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-0.5 dark:border-[#243B61] dark:bg-[#091830]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={narrativeMode === 'ai'}
                        onClick={() => setNarrativeMode('ai')}
                        className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-semibold transition ${
                          narrativeMode === 'ai'
                            ? 'bg-white text-pintu-ink shadow-xs dark:bg-[#173056] dark:text-pintu-accent-dark'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        Narasi AI
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={narrativeMode === 'lokal'}
                        onClick={() => setNarrativeMode('lokal')}
                        className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-semibold transition ${
                          narrativeMode === 'lokal'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-[#173056] dark:text-white'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        Lokal
                      </button>
                    </div>
                  )}

                  {canGenerateAiNarrative && onGenerateAiNarrative && (
                    <button
                      type="button"
                      onClick={handleTriggerAiNarrative}
                      disabled={generatingAi || synthesis.totalBerita === 0}
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-pintu-primary px-3 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-60 sm:min-h-[34px] dark:bg-pintu-accent dark:text-pintu-on-accent"
                    >
                      {generatingAi ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {generatingAi
                          ? 'Menyusun Narasi...'
                          : activeAiNarrative
                            ? 'Perbarui Narasi AI'
                            : 'Susun Narasi AI'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCopyNarrative}
                    className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-100 dark:hover:bg-[#1B355C]"
                  >
                    {narrativeCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{narrativeCopied ? 'Narasi Tersalin' : 'Salin Narasi'}</span>
                  </button>
                </div>
              )}
            </div>

            {showingAi && activeAiNarrative && (
              <div className="mt-3 flex flex-col gap-1.5 rounded-xl border border-[#DCE4EF] bg-[#F4F7FC] px-3.5 py-2.5 text-[11px] sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61] dark:bg-[#112442]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-700 dark:text-slate-200">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
                  <span className="font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                    Disusun {activeAiNarrative.modelLabel}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="tabular-nums">{formatGeneratedAtWib(activeAiNarrative.generatedAt)}</span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <span>oleh {activeAiNarrative.generatedBy}</span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="tabular-nums">{activeAiNarrative.sourceBeritaCount} berita</span>
                </div>
                {isAiStale && (
                  <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {canGenerateAiNarrative
                      ? 'Ada pembaruan data — disarankan Perbarui Narasi AI.'
                      : 'Ada pembaruan berita sejak narasi disusun.'}
                  </span>
                )}
              </div>
            )}

            {/* Meta ringkas tanpa badge berlebihan */}
            {synthesis.totalBerita > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-y border-[#E5EAF1] py-2 text-[11px] dark:border-[#243B61]">
                <span className="text-slate-500 dark:text-slate-400">
                  Posisi nada:{' '}
                  <strong
                    className={
                      synthesis.dominantTone === 'Sangat Positif' || synthesis.dominantTone === 'Cenderung Positif'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : synthesis.dominantTone === 'Kritis' || synthesis.dominantTone === 'Waspada'
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-slate-800 dark:text-slate-100'
                    }
                  >
                    {synthesis.dominantTone}
                  </strong>
                </span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                  |
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Indeks kompilasi:{' '}
                  <strong className="font-mono-tabular text-slate-800 dark:text-slate-100">
                    {synthesis.netSentimentScore > 0
                      ? `+${synthesis.netSentimentScore}`
                      : synthesis.netSentimentScore}
                  </strong>
                </span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                  |
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Kekuatan triangulasi:{' '}
                  <strong
                    className={
                      synthesis.triangulationStrength === 'Tinggi'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : synthesis.triangulationStrength === 'Sedang'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-slate-700 dark:text-slate-200'
                    }
                  >
                    {synthesis.triangulationStrength}
                  </strong>
                </span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                  |
                </span>
                <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                  Validasi NLP/manual: <strong className="text-slate-800 dark:text-slate-100">{synthesis.verifiedPct}%</strong>
                </span>
              </div>
            )}

            {showingAi && activeAiNarrative ? (
              <div className="mt-3.5 space-y-3">
                <div className="divide-y divide-[#E5EAF1] rounded-xl border border-[#E5EAF1] bg-[#FCFDFE] dark:divide-[#243B61] dark:border-[#243B61] dark:bg-[#0B1930]/60">
                  <div className="flex gap-3 p-3.5 sm:p-4">
                    <span className="font-mono-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#EEF2F8] text-xs font-bold text-pintu-ink dark:bg-[#173056] dark:text-pintu-accent-dark">
                      1
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="font-display text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                          Ringkasan Eksekutif
                        </h4>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Siap paparan pimpinan
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
                        {activeAiNarrative.ringkasanEksekutif}
                      </p>
                    </div>
                  </div>

                  {activeAiNarrative.narasiSentimen && (
                    <div className="flex gap-3 p-3.5 sm:p-4">
                      <span className="font-mono-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#EEF2F8] text-xs font-bold text-pintu-ink dark:bg-[#173056] dark:text-pintu-accent-dark">
                        2
                      </span>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-display text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                          Dinamika Sentimen &amp; Akar Isu
                        </h4>
                        <p className="mt-1 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
                          {activeAiNarrative.narasiSentimen}
                        </p>
                      </div>
                    </div>
                  )}

                  {(activeAiNarrative.catatanTriangulasi ||
                    activeAiNarrative.sorotanLintasMedia.length > 0) && (
                    <div className="flex gap-3 p-3.5 sm:p-4">
                      <span className="font-mono-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#EEF2F8] text-xs font-bold text-pintu-ink dark:bg-[#173056] dark:text-pintu-accent-dark">
                        3
                      </span>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-display text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                          Triangulasi Lintas Media
                        </h4>
                        {activeAiNarrative.catatanTriangulasi && (
                          <p className="mt-1 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
                            {activeAiNarrative.catatanTriangulasi}
                          </p>
                        )}
                        {activeAiNarrative.sorotanLintasMedia.length > 0 && (
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {activeAiNarrative.sorotanLintasMedia.map((s, sIdx) => (
                              <li key={sIdx}>{s}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}

                  {activeAiNarrative.prioritasTujuhHari.length > 0 && (
                    <div className="flex gap-3 p-3.5 sm:p-4">
                      <span className="font-mono-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#EEF2F8] text-xs font-bold text-pintu-ink dark:bg-[#173056] dark:text-pintu-accent-dark">
                        4
                      </span>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-display text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                          Prioritas Aksi 7 Hari ke Depan
                        </h4>
                        <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                          {activeAiNarrative.prioritasTujuhHari.map((p, pIdx) => (
                            <li key={pIdx}>{p}</li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  )}
                </div>

                {activeAiNarrative.holdingStatement && (
                  <div className="rounded-xl border border-amber-200 border-l-4 border-l-amber-500 bg-amber-50/70 p-3.5 sm:p-4 dark:border-amber-900/50 dark:border-l-amber-400 dark:bg-amber-950/30">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                      Draf Holding Statement / Poin Klarifikasi
                    </p>
                    <p className="mt-1.5 text-[13px] italic leading-relaxed text-amber-950 dark:text-amber-100">
                      &ldquo;{activeAiNarrative.holdingStatement}&rdquo;
                    </p>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Catatan: Narasi ini merupakan draf rekomendasi berbasis AI dari data kliping dan kalender konten yang terekam. Harap direviu oleh Pelaksana TURT sebelum rilis resmi.
                </p>
              </div>
            ) : (
              <div className="mt-3.5 divide-y divide-[#E5EAF1] rounded-xl border border-[#E5EAF1] bg-[#FCFDFE] dark:divide-[#243B61] dark:border-[#243B61] dark:bg-[#0B1930]/60">
                {synthesis.narasiAspek.map((aspek) => (
                  <div key={aspek.key} className="flex gap-3 p-3.5 sm:p-4">
                    <span className="font-mono-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#EEF2F8] text-xs font-bold text-pintu-ink dark:bg-[#173056] dark:text-pintu-accent-dark">
                      {aspek.nomor}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <h4 className="font-display text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                          {aspek.judul}
                        </h4>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {aspek.ringkasanLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
                        {aspek.isi}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {synthesis.totalBerita === 0 && onOpenKlipingTab && (
              <div className="mt-3.5">
                <button
                  type="button"
                  onClick={onOpenKlipingTab}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-pintu-primary px-3.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[34px] dark:bg-pintu-accent dark:text-pintu-on-accent"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Rekam Berita atau Tarik RSS
                </button>
              </div>
            )}

            {synthesis.totalBerita > 0 && !isAllPeriod && (
              <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                Catatan cakupan: Kartu KPI di atas menampilkan periode{' '}
                <strong className="text-slate-700 dark:text-slate-200">{formatMonthLabelIndo(selectedMonth)}</strong>{' '}
                ({synthesis.scopedBeritaCount} berita), sedangkan narasi dan triangulasi ini merangkum seluruh{' '}
                <strong className="text-slate-700 dark:text-slate-200">{synthesis.totalBerita} berita</strong> yang telah direkam.
              </p>
            )}
          </div>

          {/* B. Matriks Triangulasi Pemberitaan */}
          {synthesis.totalBerita > 0 && (
            <div className="bg-[#F8FAFC]/70 p-4 sm:p-5 dark:bg-[#0A162B]/60">
              <div className="mb-3 flex items-center gap-2">
                <Layers className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Matriks Triangulasi Lintas Dimensi
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 dark:border-[#243B61] dark:bg-[#0F1F38]">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    1. Sumber Media
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {synthesis.mediaConsensus}
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                    {synthesis.uniqueMediaCount} media ({synthesis.lampungBeritaPct}% konteks Lampung).
                    {synthesis.singleSourceConcentrationWarning
                      ? ` Terkonsentrasi di ${synthesis.sourceBreakdown[0]?.name} (${synthesis.topSourceSharePct}%).`
                      : ` Sumber utama ${synthesis.sourceBreakdown[0]?.name} (${synthesis.topSourceSharePct}%).`}
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 dark:border-[#243B61] dark:bg-[#0F1F38]">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    2. Topik &amp; Risiko
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {synthesis.topTopic ? synthesis.topTopic.topic : '-'}
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                    {synthesis.riskiestTopic
                      ? `Risiko negatif tertinggi di ${synthesis.riskiestTopic.topic} (${synthesis.riskiestTopic.negatif} negatif${synthesis.riskiestTopic.highRisk > 0 ? `, ${synthesis.riskiestTopic.highRisk} tinggi` : ''}).`
                      : 'Tidak ditemukan topik dengan pemberitaan negatif.'}
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 dark:border-[#243B61] dark:bg-[#0F1F38]">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    3. Arah Tren Waktu
                  </p>
                  <p
                    className={`mt-1 inline-flex items-center gap-1.5 text-sm font-semibold ${
                      synthesis.trendDirection === 'Membaik'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : synthesis.trendDirection === 'Menurun'
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {synthesis.trendDirection === 'Membaik' && <TrendingUp className="h-3.5 w-3.5" />}
                    {synthesis.trendDirection === 'Menurun' && <TrendingDown className="h-3.5 w-3.5" />}
                    {synthesis.trendDirection}
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                    {synthesis.trendDetail}
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5EAF1] bg-white p-3.5 dark:border-[#243B61] dark:bg-[#0F1F38]">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    4. Keselarasan Konten
                  </p>
                  <p
                    className={`mt-1 text-sm font-semibold ${
                      synthesis.kontenAlignmentLabel === 'Ada Celah Respons' ||
                      synthesis.kontenAlignmentLabel === 'Perlu Dijadwalkan'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {synthesis.kontenAlignmentLabel}
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                    {synthesis.kontenAlignmentDetail}
                  </p>
                </div>
              </div>
              <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                {synthesis.triangulationNote}
              </p>
            </div>
          )}

          {/* C. Rekomendasi Strategi Konten */}
          <div className="p-4 sm:p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Rekomendasi Strategi Konten
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {onOpenKlipingTab && (
                  <button
                    type="button"
                    onClick={onOpenKlipingTab}
                    className="inline-flex min-h-[34px] items-center gap-1 text-xs font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                  >
                    Buka Kliping
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
                {onOpenCalendarTab && (
                  <button
                    type="button"
                    onClick={onOpenCalendarTab}
                    className="inline-flex min-h-[34px] items-center gap-1 text-xs font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                  >
                    Kelola Kalender
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {displayedStrategyOverview && (
              <div className="mt-3 rounded-xl border border-[#DCE4EF] bg-[#F8FAFC] p-3.5 sm:p-4 dark:border-[#243B61] dark:bg-[#0B1930]/80">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E5EAF1] pb-2 dark:border-[#1E3557]">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Arah Strategi Komunikasi {showingAi ? '(AI)' : ''}
                  </span>
                  <span className="text-xs font-semibold text-pintu-ink dark:text-pintu-accent-dark">
                    {displayedStrategyOverview.modeLabel}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {displayedStrategyOverview.ringkasanArah}
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2.5 text-[11px] sm:grid-cols-3">
                  <div>
                    <span className="block font-semibold text-slate-500 dark:text-slate-400">
                      Nada Komunikasi
                    </span>
                    <span className="mt-0.5 block text-slate-800 dark:text-slate-100">
                      {displayedStrategyOverview.nadaKomunikasi}
                    </span>
                  </div>
                  <div>
                    <span className="block font-semibold text-slate-500 dark:text-slate-400">
                      Ritme Mingguan
                    </span>
                    <span className="mt-0.5 block text-slate-800 dark:text-slate-100">
                      {displayedStrategyOverview.ritmeMingguan}
                    </span>
                  </div>
                  <div>
                    <span className="block font-semibold text-slate-500 dark:text-slate-400">
                      Audiens Utama
                    </span>
                    <span className="mt-0.5 block text-slate-800 dark:text-slate-100">
                      {displayedStrategyOverview.fokusAudiens}
                    </span>
                  </div>
                </div>
                {displayedStrategyOverview.celahKomunikasi.length > 0 && (
                  <div className="mt-3 border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                    <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Celah Komunikasi yang Perlu Ditutup
                    </span>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {displayedStrategyOverview.celahKomunikasi.map((gap, gIdx) => (
                        <li key={gIdx}>{gap}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="mt-3 divide-y divide-[#E5EAF1] rounded-xl border border-[#E5EAF1] bg-white dark:divide-[#243B61] dark:border-[#243B61] dark:bg-[#0B1930]/60">
              {displayedRecommendations.map((rec, idx) => {
                const priorityAccent =
                  rec.prioritas === 'Tinggi'
                    ? 'border-l-rose-500 dark:border-l-rose-400'
                    : rec.prioritas === 'Sedang'
                      ? 'border-l-amber-500 dark:border-l-amber-400'
                      : 'border-l-sky-500 dark:border-l-sky-400';
                const priorityText =
                  rec.prioritas === 'Tinggi'
                    ? 'text-rose-700 dark:text-rose-300'
                    : rec.prioritas === 'Sedang'
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-sky-700 dark:text-sky-300';
                const hasTacticalDetail = Boolean(
                  rec.tujuanKomunikasi ||
                    rec.audiensSasaran ||
                    (rec.pesanUtama && rec.pesanUtama.length > 0) ||
                    rec.kpiKeberhasilan ||
                    rec.risikoJikaDiabaikan ||
                    rec.mitraDisarankan,
                );
                const isExpanded = expandedRecId === rec.id;

                return (
                  <div
                    key={rec.id}
                    className={`flex flex-col gap-2.5 border-l-4 p-3.5 sm:flex-row sm:items-start sm:justify-between sm:p-4 ${priorityAccent}`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                        <span className={`font-semibold ${priorityText}`}>
                          Prioritas {rec.prioritas}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          {rec.pilar}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          Target: {rec.targetWaktu}
                        </span>
                      </div>

                      <p className="text-[13px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
                        {idx + 1}. {rec.judul}
                      </p>

                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {rec.alasanData}
                      </p>

                      <div className="grid grid-cols-1 gap-1.5 pt-1 text-[11px] sm:grid-cols-2">
                        <p className="text-slate-600 dark:text-slate-300">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            Kanal &amp; format:{' '}
                          </span>
                          {rec.formatKanal}
                        </p>
                        <p className="text-slate-600 dark:text-slate-300">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            Sudut pesan:{' '}
                          </span>
                          {rec.sudutPesan}
                        </p>
                      </div>

                      {hasTacticalDetail && (
                        <div className="pt-1.5">
                          <button
                            type="button"
                            onClick={() => setExpandedRecId(isExpanded ? null : rec.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex min-h-[32px] items-center gap-1 text-[11px] font-semibold text-pintu-ink transition hover:underline dark:text-pintu-accent-dark"
                          >
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                            {isExpanded ? 'Tutup Detail Taktis' : 'Detail Taktis'}
                          </button>

                          {isExpanded && (
                            <div className="mt-2 space-y-2.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-3 text-[11px] dark:border-[#1E3557] dark:bg-[#091830]">
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {rec.tujuanKomunikasi && (
                                  <div>
                                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                                      Tujuan komunikasi:{' '}
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-300">
                                      {rec.tujuanKomunikasi}
                                    </span>
                                  </div>
                                )}
                                {rec.audiensSasaran && (
                                  <div>
                                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                                      Audiens sasaran:{' '}
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-300">
                                      {rec.audiensSasaran}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {rec.pesanUtama && rec.pesanUtama.length > 0 && (
                                <div>
                                  <span className="block font-semibold text-slate-800 dark:text-slate-100">
                                    Poin pesan kunci:
                                  </span>
                                  <ul className="mt-1 list-disc space-y-1 pl-4 leading-relaxed text-slate-600 dark:text-slate-300">
                                    {rec.pesanUtama.map((point, pIdx) => (
                                      <li key={pIdx}>{point}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              <div className="grid grid-cols-1 gap-2 border-t border-[#E5EAF1] pt-2 sm:grid-cols-2 dark:border-[#1E3557]">
                                {rec.kpiKeberhasilan && (
                                  <div>
                                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                                      KPI keberhasilan:{' '}
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-300">
                                      {rec.kpiKeberhasilan}
                                    </span>
                                  </div>
                                )}
                                {rec.mitraDisarankan && (
                                  <div>
                                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                                      Mitra / koordinasi:{' '}
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-300">
                                      {rec.mitraDisarankan}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {rec.risikoJikaDiabaikan && (
                                <p className="rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                                  <span className="font-semibold">Risiko jika diabaikan: </span>
                                  {rec.risikoJikaDiabaikan}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {onCreateDraftFromStrategy ? (
                      <button
                        type="button"
                        onClick={() =>
                          onCreateDraftFromStrategy({
                            judul: rec.judul,
                            formatKanal: rec.formatKanal,
                            kanalUtama: rec.kanalUtama,
                            sudutPesan: rec.sudutPesan,
                            alasanData: rec.alasanData,
                            targetWaktu: rec.targetWaktu,
                            pilar: rec.pilar,
                            tujuanKomunikasi: rec.tujuanKomunikasi,
                            audiensSasaran: rec.audiensSasaran,
                            pesanUtama: rec.pesanUtama,
                            kpiKeberhasilan: rec.kpiKeberhasilan,
                            relatedBerita: rec.relatedBerita,
                          })
                        }
                        className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 self-start rounded-xl bg-pintu-primary px-3 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[34px] dark:bg-pintu-accent dark:text-pintu-on-accent"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {rec.relatedBerita ? 'Konten Respons' : 'Draf Konten'}
                      </button>
                    ) : (
                      rec.relatedBerita &&
                      onCreateResponseFromBerita && (
                        <button
                          type="button"
                          onClick={() => onCreateResponseFromBerita(rec.relatedBerita!)}
                          className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 self-start rounded-xl bg-pintu-primary px-3 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[34px] dark:bg-pintu-accent dark:text-pintu-on-accent"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Konten Respons
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* PANEL TAB: TREN & TOPIK */}
      {detailTab === 'tren' && (
        <div className="grid grid-cols-1 divide-y divide-[#E5EAF1] lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-[#243B61]">
          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Tren Sentimen 6 Bulan
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Positif
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  Netral
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  Negatif
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-6 items-end gap-2 sm:gap-3" style={{ minHeight: '116px' }}>
              {stats.trend6Months.map((pt) => {
                const heightPct = pt.total > 0 ? Math.max(12, Math.round((pt.total / maxTrendTotal) * 100)) : 4;
                const pH = pt.total > 0 ? (pt.positif / pt.total) * 100 : 0;
                const ntH = pt.total > 0 ? (pt.netral / pt.total) * 100 : 0;
                const ngH = pt.total > 0 ? (pt.negatif / pt.total) * 100 : 0;
                const activeMonth = pt.monthKey === selectedMonth;
                return (
                  <div
                    key={pt.monthKey}
                    className="flex flex-col items-center gap-1.5"
                    title={`${pt.label}: ${pt.positif} positif, ${pt.netral} netral, ${pt.negatif} negatif`}
                  >
                    <span className="font-mono-tabular text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      {pt.total > 0 ? pt.total : '—'}
                    </span>
                    <div className="flex h-[74px] w-full max-w-[34px] items-end rounded-md bg-slate-100 p-0.5 dark:bg-[#0A162B]">
                      <div
                        className="flex w-full flex-col-reverse overflow-hidden rounded-sm transition-all duration-300"
                        style={{ height: `${heightPct}%` }}
                      >
                        {pt.total === 0 ? (
                          <div className="h-full w-full bg-slate-200 dark:bg-[#1D355B]" />
                        ) : (
                          <>
                            {pH > 0 && <div className="bg-emerald-500 dark:bg-emerald-400" style={{ height: `${pH}%` }} />}
                            {ntH > 0 && <div className="bg-slate-400 dark:bg-slate-500" style={{ height: `${ntH}%` }} />}
                            {ngH > 0 && <div className="bg-rose-500 dark:bg-rose-400" style={{ height: `${ngH}%` }} />}
                          </>
                        )}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-medium ${
                        activeMonth
                          ? 'font-semibold text-pintu-ink dark:text-pintu-accent-dark'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {pt.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            {stats.totalBerita === 0 ? (
              <div className="flex h-full flex-col items-start justify-center gap-2 py-2">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Belum ada distribusi topik dan media pada periode ini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Topik Utama
                  </h3>
                  <div className="mt-2.5 space-y-2">
                    {stats.topTopics.map((tp) => {
                      const pct = Math.round((tp.count / stats.totalBerita) * 100);
                      return (
                        <div key={tp.topic}>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                              {tp.topic}
                            </span>
                            <span className="font-mono-tabular shrink-0 text-slate-500 dark:text-slate-400">
                              {tp.count}
                              {tp.negatifCount > 0 && (
                                <span className="ml-1 text-rose-600 dark:text-rose-400">
                                  ({tp.negatifCount} neg)
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#162B4D]">
                            <div
                              className="h-full rounded-full bg-sky-500 dark:bg-sky-400"
                              style={{ width: `${Math.max(6, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Media Paling Aktif
                  </h3>
                  <div className="mt-2.5 space-y-2">
                    {stats.topMedia.map((md) => {
                      const pct = Math.round((md.count / stats.totalBerita) * 100);
                      return (
                        <div key={md.name}>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                              {md.name}
                            </span>
                            <span className="font-mono-tabular shrink-0 text-slate-500 dark:text-slate-400">
                              {md.count}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#162B4D]">
                            <div
                              className="h-full rounded-full bg-slate-500 dark:bg-slate-400"
                              style={{ width: `${Math.max(6, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PANEL TAB: KONTEN */}
      {detailTab === 'konten' && (
        <div className="bg-[#F8FAFC]/70 px-4 py-3.5 sm:px-5 dark:bg-[#0A162B]/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <CalendarDays className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              <span>Rencana Konten {isAllPeriod ? 'Semua Periode' : formatMonthLabelIndo(selectedMonth)}</span>
            </div>
            {onOpenCalendarTab && (
              <button
                type="button"
                onClick={onOpenCalendarTab}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-pintu-ink transition hover:bg-slate-200/70 dark:text-pintu-accent-dark dark:hover:bg-[#173056]"
              >
                Kelola Kalender
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="mt-2.5 grid grid-cols-4 gap-2 text-center">
            {(
              [
                { key: 'Rencana' as const, cls: 'text-slate-700 dark:text-slate-200' },
                { key: 'Produksi' as const, cls: 'text-sky-700 dark:text-sky-300' },
                { key: 'Review' as const, cls: 'text-amber-700 dark:text-amber-300' },
                { key: 'Tayang' as const, cls: 'text-emerald-700 dark:text-emerald-300' },
              ] as const
            ).map((st) => (
              <div
                key={st.key}
                className="rounded-xl border border-[#E5EAF1] bg-white px-2 py-2 dark:border-[#243B61] dark:bg-[#0F1F38]"
              >
                <p className={`font-mono-tabular text-base font-bold leading-none ${st.cls}`}>
                  {stats.kontenByStatus[st.key]}
                </p>
                <p className="mt-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  {st.key}
                </p>
              </div>
            ))}
          </div>

          {stats.upcomingKonten.length > 0 && (
            <div className="mt-3 space-y-1.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Jadwal Terdekat
              </p>
              {stats.upcomingKonten.slice(0, 3).map((k) => (
                <div
                  key={k.id}
                  className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-200"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-semibold">{k.judul}</span>
                    <span className="mx-1.5 text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {k.kanal} · {k.picNama}
                    </span>
                  </span>
                  <span className="font-mono-tabular shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                    {formatTanggalIndo(k.tanggalRencana)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
