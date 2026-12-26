import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Rss,
  Square,
} from 'lucide-react';
import { ModalShell } from './CommonUI';
import {
  analyzeMediaBeritaNlp,
  fetchGoogleAlertsRss,
  type RssFeedArticleItem,
} from '../services/pintuApi';
import type { GoogleAlertsRssFeed, MediaBeritaRecord } from '../types/pintu';
import { formatTanggalIndo, getTodayWib } from '../utils/formatters';
import {
  analyzeMediaSentiment,
  getRssFeedKeywords,
  sanitizeMediaHttpUrl,
  shiftIsoDateDays,
} from '../utils/mediaAnalysis';

interface GoogleAlertsImportModalProps {
  open: boolean;
  onClose: () => void;
  feeds: GoogleAlertsRssFeed[];
  existingRecords: MediaBeritaRecord[];
  token: string | null;
  createdBy: string;
  canManageKeywords: boolean;
  canRunNlp?: boolean;
  onOpenManageKeywords: () => void;
  onImport: (newRecords: MediaBeritaRecord[]) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

function normKey(s?: string): string {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export const GoogleAlertsImportModal: React.FC<GoogleAlertsImportModalProps> = ({
  open,
  onClose,
  feeds,
  existingRecords,
  token,
  createdBy,
  canManageKeywords,
  canRunNlp = true,
  onOpenManageKeywords,
  onImport,
  onNotify,
}) => {
  const activeFeeds = useMemo(() => feeds.filter((f) => f.aktif), [feeds]);
  const todayWib = useMemo(() => getTodayWib(), []);
  const [selectedFeedId, setSelectedFeedId] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>(() => shiftIsoDateDays(getTodayWib(), -6));
  const [dateTo, setDateTo] = useState<string>(() => getTodayWib());
  const [lampungOnly, setLampungOnly] = useState<boolean>(true);
  const [filteredOutCount, setFilteredOutCount] = useState<number>(0);
  const [fetching, setFetching] = useState(false);
  const [importing, setImporting] = useState(false);
  const [articles, setArticles] = useState<RssFeedArticleItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [runNlpOnImport, setRunNlpOnImport] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const [fetchError, setFetchError] = useState('');

  const applyPresetRange = (preset: '7d' | '30d' | 'month' | 'all') => {
    setFetchError('');
    if (preset === 'all') {
      setDateFrom('');
      setDateTo('');
      return;
    }
    if (preset === '7d') {
      setDateFrom(shiftIsoDateDays(todayWib, -6));
      setDateTo(todayWib);
      return;
    }
    if (preset === '30d') {
      setDateFrom(shiftIsoDateDays(todayWib, -29));
      setDateTo(todayWib);
      return;
    }
    setDateFrom(`${todayWib.slice(0, 7)}-01`);
    setDateTo(todayWib);
  };

  useEffect(() => {
    if (selectedFeedId !== 'ALL' && !activeFeeds.some((f) => f.id === selectedFeedId)) {
      setSelectedFeedId('ALL');
    }
  }, [activeFeeds, selectedFeedId]);

  const existingLinkSet = useMemo(() => {
    const s = new Set<string>();
    for (const r of existingRecords) {
      if (r.linkBerita) s.add(normKey(r.linkBerita));
    }
    return s;
  }, [existingRecords]);

  const existingTitleSet = useMemo(() => {
    const s = new Set<string>();
    for (const r of existingRecords) {
      if (r.judul) s.add(normKey(r.judul));
    }
    return s;
  }, [existingRecords]);

  const isDuplicate = (item: RssFeedArticleItem): boolean => {
    if (item.linkBerita && existingLinkSet.has(normKey(item.linkBerita))) return true;
    if (item.judul && existingTitleSet.has(normKey(item.judul))) return true;
    return false;
  };

  const handleFetch = async () => {
    const targets =
      selectedFeedId === 'ALL'
        ? activeFeeds
        : activeFeeds.filter((f) => f.id === selectedFeedId);
    if (targets.length === 0) {
      onNotify('error', 'Belum ada feed Google Alerts RSS aktif yang dipilih.');
      return;
    }
    if (dateFrom && dateTo && dateFrom > dateTo) {
      const msg = 'Tanggal mulai tidak boleh melebihi tanggal selesai.';
      setFetchError(msg);
      onNotify('error', msg);
      return;
    }

    setFetching(true);
    setHasFetched(true);
    setFetchError('');
    setFilteredOutCount(0);
    try {
      const merged: RssFeedArticleItem[] = [];
      const seenKeys = new Set<string>();
      const failedLabels: string[] = [];
      const failedReasons: string[] = [];
      let totalFilteredOut = 0;

      for (const feed of targets) {
        try {
          const keywords = getRssFeedKeywords(feed);
          const res = await fetchGoogleAlertsRss(
            {
              feedId: feed.id,
              feedNama: feed.nama,
              kataKunci: feed.kataKunci,
              kataKunciList: keywords,
              rssUrl: feed.rssUrl,
              ...(dateFrom ? { dateFrom } : {}),
              ...(dateTo ? { dateTo } : {}),
              lampungOnly,
              limit: targets.length > 1 ? 10 : 20,
            },
            token,
          );
          totalFilteredOut += Number(res.filteredOutRegionCount || 0);
          for (const it of res.items) {
            const dk = normKey(it.linkBerita) || normKey(it.judul);
            if (dk && seenKeys.has(dk)) continue;
            if (dk) seenKeys.add(dk);
            merged.push(it);
          }
        } catch (err) {
          failedLabels.push(feed.nama);
          const reason = err instanceof Error ? err.message.trim() : '';
          if (reason && !failedReasons.includes(reason)) {
            failedReasons.push(reason);
          }
        }
      }

      setFilteredOutCount(totalFilteredOut);
      merged.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      setArticles(merged);

      const initialSelected: Record<string, boolean> = {};
      for (const it of merged) {
        if (!isDuplicate(it)) {
          initialSelected[it.id] = true;
        }
      }
      setSelectedIds(initialSelected);

      if (failedLabels.length > 0 && merged.length === 0) {
        const detail = failedReasons.length > 0 ? ` (${failedReasons[0]})` : '';
        const msg = `Gagal menarik feed: ${failedLabels.join(', ')}${detail}`;
        setFetchError(msg);
        onNotify('error', msg);
      } else if (failedLabels.length > 0) {
        const detail = failedReasons.length > 0 ? ` Alasan: ${failedReasons[0]}` : '';
        const msg = `Berhasil memuat ${merged.length} berita. Sebagian feed gagal: ${failedLabels.join(', ')}.${detail}`;
        setFetchError(msg);
        onNotify('info', msg);
      } else if (merged.length === 0) {
        onNotify('info', 'Belum ada berita terbaru dari feed yang dipilih.');
      } else {
        onNotify('success', `Berhasil memuat ${merged.length} berita dari feed RSS.`);
      }
    } finally {
      setFetching(false);
    }
  };

  const chosenArticles = useMemo(
    () => articles.filter((a) => selectedIds[a.id] && !isDuplicate(a)),
    [articles, selectedIds, existingLinkSet, existingTitleSet],
  );

  const toggleAllNew = () => {
    const newItems = articles.filter((a) => !isDuplicate(a));
    if (newItems.length === 0) return;
    const allChecked = newItems.every((a) => selectedIds[a.id]);
    const next: Record<string, boolean> = {};
    if (!allChecked) {
      for (const a of newItems) next[a.id] = true;
    }
    setSelectedIds(next);
  };

  const handleImportSelected = async () => {
    if (chosenArticles.length === 0) {
      onNotify('error', 'Pilih minimal 1 berita baru untuk diimpor.');
      return;
    }
    setImporting(true);
    try {
      const nowIso = new Date().toISOString();
      const built: MediaBeritaRecord[] = [];
      let nlpCount = 0;

      for (let i = 0; i < chosenArticles.length; i++) {
        const it = chosenArticles[i];
        const local = analyzeMediaSentiment(it.judul, it.cuplikan);
        let sentiment = local.sentiment;
        let riskLevel = local.riskLevel;
        let topic = local.suggestedTopic;
        let metodeAnalisis: 'NLP' | 'Lokal' = 'Lokal';
        let skorKeyakinan: number | undefined;
        let catatanAnalisis = `Diimpor dari ${it.sourceType === 'google-alerts' ? 'Google Alerts RSS' : 'Google News RSS'} (${it.feedNama}).`;

        if (canRunNlp && runNlpOnImport && i < 5) {
          try {
            const nlp = await analyzeMediaBeritaNlp(
              {
                judul: it.judul,
                cuplikan: it.cuplikan,
                sumberMedia: it.sumberMedia,
                linkBerita: it.linkBerita,
              },
              token,
            );
            sentiment = nlp.sentiment;
            riskLevel = nlp.riskLevel;
            topic = nlp.topic;
            metodeAnalisis = nlp.metodeAnalisis;
            skorKeyakinan = nlp.confidence;
            if (nlp.reason) {
              catatanAnalisis = `${catatanAnalisis} ${nlp.reason}`;
            }
            if (nlp.metodeAnalisis === 'NLP') nlpCount += 1;
          } catch {
            // Fall back cleanly to local keyword analysis
          }
        }

        built.push({
          id: `MED-${Date.now()}-${i + 1}`,
          judul: it.judul.slice(0, 280),
          sumberMedia: it.sumberMedia.slice(0, 120),
          tanggal: it.tanggal,
          ...(it.linkBerita ? { linkBerita: it.linkBerita } : {}),
          ...(it.cuplikan ? { cuplikan: it.cuplikan.slice(0, 2000) } : {}),
          topik: topic,
          sentimenOtomatis: sentiment,
          sentimenFinal: sentiment,
          dikoreksiManual: false,
          tingkatRisiko: riskLevel,
          catatanAnalisis: catatanAnalisis.slice(0, 1000),
          metodeAnalisis,
          ...(skorKeyakinan !== undefined ? { skorKeyakinan } : {}),
          createdBy,
          updatedAt: nowIso,
        });
      }

      await onImport(built);
      onNotify(
        'success',
        runNlpOnImport && nlpCount > 0
          ? `${built.length} berita berhasil diimpor (${nlpCount} dianalisis NLP otomatis).`
          : `${built.length} berita berhasil diimpor ke kliping Analisis Media.`,
      );
      setArticles([]);
      setSelectedIds({});
      setHasFetched(false);
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengimpor berita RSS.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Tarik Berita Google Alerts RSS"
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {activeFeeds.length === 0 ? (
          <div className="space-y-3 rounded-xl border border-dashed border-[#D5DCE6] bg-[#F8FAFC] p-6 text-center dark:border-[#243B61] dark:bg-[#091830]">
            <Rss className="mx-auto h-7 w-7 text-slate-400" />
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
              Belum ada kata kunci Google Alerts RSS aktif.
            </p>
            <p className="mx-auto max-w-md text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Tambahkan kata kunci pantauan berita (Admin atau Pelaksana TURT) agar artikel dapat ditarik langsung dari Google Alerts / Google News RSS.
            </p>
            {canManageKeywords && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenManageKeywords();
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
              >
                <Rss className="h-3.5 w-3.5" />
                Kelola Kata Kunci RSS
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="space-y-3 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#243B61] dark:bg-[#091830]">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1 space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Pilih Label / Feed Kata Kunci
                  </label>
                  <select
                    value={selectedFeedId}
                    onChange={(e) => setSelectedFeedId(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
                  >
                    <option value="ALL">Semua label aktif ({activeFeeds.length})</option>
                    {activeFeeds.map((f) => {
                      const kwCount = getRssFeedKeywords(f).length;
                      return (
                        <option key={f.id} value={f.id}>
                          {f.nama} ({kwCount} kata kunci)
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {canManageKeywords && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenManageKeywords();
                      }}
                      className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#13294B]"
                    >
                      Kelola Kata Kunci
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleFetch}
                    disabled={fetching || importing}
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-60 sm:min-h-[38px]"
                  >
                    {fetching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {fetching ? 'Menarik...' : 'Muat Berita'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 border-t border-[#E5EAF1] pt-3 sm:grid-cols-12 sm:items-end dark:border-[#243B61]">
                <div className="space-y-1 sm:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Dari Tanggal
                  </label>
                  <input
                    type="date"
                    value={dateFrom}
                    max={dateTo || undefined}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[36px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1 sm:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Sampai Tanggal
                  </label>
                  <input
                    type="date"
                    value={dateTo}
                    min={dateFrom || undefined}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[36px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 sm:col-span-4 sm:justify-end">
                  {(
                    [
                      { key: '7d' as const, label: '7 Hari' },
                      { key: '30d' as const, label: '30 Hari' },
                      { key: 'month' as const, label: 'Bulan Ini' },
                      { key: 'all' as const, label: 'Semua' },
                    ]
                  ).map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => applyPresetRange(p.key)}
                      className="inline-flex min-h-[34px] items-center rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#13294B]"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex min-h-[34px] cursor-pointer items-center gap-2 border-t border-[#E5EAF1] pt-2.5 text-xs text-slate-700 dark:border-[#243B61] dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={lampungOnly}
                  onChange={(e) => setLampungOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-pintu-primary focus:ring-pintu-primary"
                />
                <span>
                  Batasi hanya berita dari wilayah <strong>Provinsi Lampung</strong>
                  {filteredOutCount > 0 && lampungOnly && (
                    <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      ({filteredOutCount} berita luar Lampung disaring)
                    </span>
                  )}
                </span>
              </label>
            </div>

            {articles.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-2 dark:border-[#243B61]">
                  <button
                    type="button"
                    onClick={toggleAllNew}
                    className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                  >
                    <CheckSquare className="h-3.5 w-3.5" />
                    Pilih / batal semua berita baru
                  </button>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {chosenArticles.length} dipilih dari {articles.length} berita
                  </span>
                </div>

                <div className="max-h-[320px] divide-y divide-[#E5EAF1] overflow-y-auto rounded-xl border border-[#E5EAF1] bg-white dark:divide-[#243B61] dark:border-[#243B61] dark:bg-[#0A162B]">
                  {articles.map((item) => {
                    const dup = isDuplicate(item);
                    const checked = Boolean(selectedIds[item.id]) && !dup;
                    const safeHref = sanitizeMediaHttpUrl(item.linkBerita);
                    return (
                      <div
                        key={item.id}
                        className={`flex items-start gap-2.5 p-3 text-xs ${
                          dup ? 'opacity-60' : ''
                        }`}
                      >
                        <button
                          type="button"
                          disabled={dup}
                          onClick={() =>
                            setSelectedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          aria-label={`Pilih berita ${item.judul}`}
                          className="mt-0.5 shrink-0 text-pintu-primary disabled:cursor-not-allowed dark:text-pintu-accent-dark"
                        >
                          {checked ? (
                            <CheckSquare className="h-4 w-4" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-400" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {item.judul}
                            </span>
                            {safeHref && (
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Buka artikel"
                                className="text-slate-400 hover:text-pintu-primary dark:hover:text-pintu-accent-dark"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.sumberMedia} · {formatTanggalIndo(item.tanggal)} · {item.feedNama}
                            {dup && ' · Sudah tercatat'}
                          </p>
                          {item.cuplikan && (
                            <p className="line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                              {item.cuplikan}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {canRunNlp && (
                  <label className="flex min-h-[38px] cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={runNlpOnImport}
                      onChange={(e) => setRunNlpOnImport(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-pintu-primary focus:ring-pintu-primary"
                    />
                    Jalankan analisis NLP otomatis saat impor (maks. 5 berita pertama; sisanya pakai analisis lokal dan bisa dianalisis ulang per baris)
                  </label>
                )}
              </div>
            )}

            {fetchError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-relaxed text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                {fetchError}
              </div>
            )}

            {hasFetched && !fetching && !fetchError && articles.length === 0 && (
              <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-5 text-center text-xs text-slate-500 dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-400">
                Belum ditemukan berita pada feed yang dipilih
                {dateFrom || dateTo
                  ? ` untuk periode ${dateFrom ? formatTanggalIndo(dateFrom) : 'awal'} s.d. ${dateTo ? formatTanggalIndo(dateTo) : 'sekarang'}.`
                  : '.'}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-xl border border-[#E5EAF1] bg-white px-4 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#13294B]"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleImportSelected}
                disabled={importing || chosenArticles.length === 0}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-60"
              >
                {importing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {importing
                  ? 'Mengimpor...'
                  : `Impor Berita (${chosenArticles.length})`}
              </button>
            </div>
          </>
        )}
      </div>
    </ModalShell>
  );
};
