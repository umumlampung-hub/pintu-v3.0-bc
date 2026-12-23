import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Newspaper,
  Plus,
} from 'lucide-react';
import type { KontenRencanaRecord, MediaBeritaRecord } from '../types/pintu';
import { formatTanggalIndo, getTodayWib } from '../utils/formatters';
import {
  buildMediaWhatsAppSummary,
  computeMediaDashboardStats,
  formatMonthLabelIndo,
  sanitizeMediaHttpUrl,
  shiftMonthKey,
} from '../utils/mediaAnalysis';
import { copyTextToClipboard } from '../utils/morningBrief';

interface MediaExecutiveDashboardProps {
  beritaRecords: MediaBeritaRecord[];
  kontenRecords: KontenRencanaRecord[];
  appName?: string;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
  /** Optional hook rendered exclusively for Pelaksana TURT inside Analisis Media view */
  onCreateResponseFromBerita?: (berita: MediaBeritaRecord) => void;
  onOpenCalendarTab?: () => void;
  onOpenKlipingTab?: () => void;
  isPreviewInManager?: boolean;
}

export const MediaExecutiveDashboard: React.FC<MediaExecutiveDashboardProps> = ({
  beritaRecords,
  kontenRecords,
  appName = 'PINTU',
  onNotify,
  onCreateResponseFromBerita,
  onOpenCalendarTab,
  onOpenKlipingTab,
  isPreviewInManager = false,
}) => {
  const todayWib = getTodayWib();
  const [selectedMonth, setSelectedMonth] = useState<string>(todayWib.slice(0, 7));
  const [waCopied, setWaCopied] = useState(false);

  const stats = useMemo(
    () => computeMediaDashboardStats(beritaRecords, kontenRecords, selectedMonth, todayWib),
    [beritaRecords, kontenRecords, selectedMonth, todayWib],
  );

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

      {/* Insight Panel */}
      <div className="grid grid-cols-1 divide-y divide-[#E5EAF1] lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-[#243B61]">
        {/* Tren 6 Bulan */}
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
                        ? 'text-pintu-ink font-semibold dark:text-pintu-accent-dark'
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

        {/* Top Media & Topik */}
        <div className="p-4 sm:p-5">
          {stats.totalBerita === 0 ? (
            <div className="flex h-full flex-col items-start justify-center gap-2 py-2">
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Belum ada kliping berita yang direkam pada periode ini.
              </p>
              {onOpenKlipingTab && (
                <button
                  type="button"
                  onClick={onOpenKlipingTab}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-pintu-primary px-3.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[36px]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Rekam Berita Pertama
                </button>
              )}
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

      {/* Sorotan Berita Negatif */}
      {stats.negativeHighlights.length > 0 && (
        <div className="border-t border-[#E5EAF1] dark:border-[#243B61]">
          <div className="flex items-center justify-between gap-2 bg-rose-50/50 px-4 py-2.5 sm:px-5 dark:bg-rose-500/10">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-800 dark:text-rose-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Sorotan Berita Negatif Perlu Atensi ({stats.negativeHighlights.length})
            </span>
          </div>
          <div className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
            {stats.negativeHighlights.map((b) => {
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
        </div>
      )}

      {/* Ringkasan Kalender Konten Bulanan */}
      <div className="border-t border-[#E5EAF1] bg-[#F8FAFC]/70 px-4 py-3.5 sm:px-5 dark:border-[#243B61] dark:bg-[#0A162B]/60">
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
    </section>
  );
};
