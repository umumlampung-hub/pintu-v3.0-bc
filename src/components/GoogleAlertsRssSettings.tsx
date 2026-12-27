import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Rss,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { ModalShell } from './CommonUI';
import { usePintu } from '../context/PintuContext';
import {
  fetchGoogleAlertsRss,
  triggerAutoRssSync,
  type RssFeedArticleItem,
} from '../services/pintuApi';
import type {
  GoogleAlertsRssFeed,
  MediaRssSyncIntervalHours,
} from '../types/pintu';
import { formatTanggalIndo } from '../utils/formatters';
import {
  getRssFeedKeywords,
  parseRssKeywordsInput,
  sanitizeGoogleAlertsRssUrl,
  sanitizeMediaHttpUrl,
  sanitizeMediaRssAutoSyncConfig,
} from '../utils/mediaAnalysis';

const RSS_SYNC_INTERVAL_OPTIONS: Array<{ value: MediaRssSyncIntervalHours; label: string }> = [
  { value: 1, label: 'Setiap 1 jam' },
  { value: 3, label: 'Setiap 3 jam' },
  { value: 6, label: 'Setiap 6 jam' },
  { value: 12, label: 'Setiap 12 jam' },
  { value: 24, label: 'Setiap 24 jam (harian)' },
];

function formatSyncTimestampWib(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return `${date.toLocaleString('id-ID', {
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

interface GoogleAlertsRssSettingsProps {
  canManage: boolean;
}

export const GoogleAlertsRssSettings: React.FC<GoogleAlertsRssSettingsProps> = ({
  canManage,
}) => {
  const { snapshot, token, performAction, notify, refreshData } = usePintu();
  const feeds = useMemo(
    () => snapshot.config.googleAlertsRssFeeds || [],
    [snapshot.config.googleAlertsRssFeeds],
  );
  const activeFeedCount = useMemo(() => feeds.filter((f) => f.aktif).length, [feeds]);
  const savedAutoSync = useMemo(
    () => sanitizeMediaRssAutoSyncConfig(snapshot.config.mediaRssAutoSync),
    [snapshot.config.mediaRssAutoSync],
  );

  const [autoEnabled, setAutoEnabled] = useState(savedAutoSync.enabled);
  const [intervalHours, setIntervalHours] = useState<MediaRssSyncIntervalHours>(
    savedAutoSync.intervalHours,
  );
  const [lampungOnly, setLampungOnly] = useState(savedAutoSync.lampungOnly);
  const [autoAnalyzeNlp, setAutoAnalyzeNlp] = useState(savedAutoSync.autoAnalyzeNlp);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);

  useEffect(() => {
    setAutoEnabled(savedAutoSync.enabled);
    setIntervalHours(savedAutoSync.intervalHours);
    setLampungOnly(savedAutoSync.lampungOnly);
    setAutoAnalyzeNlp(savedAutoSync.autoAnalyzeNlp);
  }, [
    savedAutoSync.enabled,
    savedAutoSync.intervalHours,
    savedAutoSync.lampungOnly,
    savedAutoSync.autoAnalyzeNlp,
  ]);

  const scheduleDirty =
    autoEnabled !== savedAutoSync.enabled ||
    intervalHours !== savedAutoSync.intervalHours ||
    lampungOnly !== savedAutoSync.lampungOnly ||
    autoAnalyzeNlp !== savedAutoSync.autoAnalyzeNlp;

  const [editingFeed, setEditingFeed] = useState<GoogleAlertsRssFeed | null>(null);
  const [deletingFeed, setDeletingFeed] = useState<GoogleAlertsRssFeed | null>(null);
  const [nama, setNama] = useState('');
  const [kataKunciInput, setKataKunciInput] = useState('');
  const [kataKunciList, setKataKunciList] = useState<string[]>([]);
  const [rssUrl, setRssUrl] = useState('');
  const [aktif, setAktif] = useState(true);
  const [saving, setSaving] = useState(false);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [previewById, setPreviewById] = useState<Record<string, RssFeedArticleItem[]>>({});
  const [errorById, setErrorById] = useState<Record<string, string>>({});

  const handleSaveSchedule = async () => {
    setSavingSchedule(true);
    try {
      await performAction('updateConfig', {
        mediaRssAutoSync: {
          enabled: autoEnabled,
          intervalHours,
          lampungOnly,
          autoAnalyzeNlp,
        },
      });
      notify(
        'success',
        autoEnabled
          ? `Jadwal penarikan RSS otomatis diaktifkan (${intervalHours} jam sekali).`
          : 'Penarikan RSS otomatis dinonaktifkan.',
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan jadwal penarikan RSS.',
      );
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleSyncAllNow = async () => {
    if (activeFeedCount === 0) {
      notify('info', 'Aktifkan minimal 1 feed kata kunci sebelum menarik berita.');
      return;
    }
    setSyncingAll(true);
    try {
      const res = await triggerAutoRssSync(token);
      await refreshData(true);
      if (res.skipped) {
        notify('info', res.reason || 'Sinkronisasi RSS sedang berjalan.');
      } else if (res.status === 'error') {
        notify('error', `Penarikan RSS gagal pada ${res.feedsFailed} feed.`);
      } else if (res.status === 'partial') {
        notify(
          'info',
          `Selesai sebagian: +${res.addedCount} berita baru, ${res.duplicateCount} duplikat, ${res.feedsFailed} feed gagal.`,
        );
      } else {
        notify(
          'success',
          `Sinkronisasi selesai: +${res.addedCount} berita baru (${res.duplicateCount} duplikat dilewati, ${res.filteredOutCount} luar filter).`,
        );
      }
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal menjalankan penarikan RSS otomatis.',
      );
    } finally {
      setSyncingAll(false);
    }
  };

  const addKeywordsFromText = (raw: string) => {
    const parsed = parseRssKeywordsInput(raw);
    if (parsed.length === 0) return;
    setKataKunciList((prev) => parseRssKeywordsInput([...prev, ...parsed]));
    setKataKunciInput('');
  };

  const removeKeyword = (kwToRemove: string) => {
    setKataKunciList((prev) => prev.filter((k) => k !== kwToRemove));
  };

  const resetForm = () => {
    setEditingFeed(null);
    setNama('');
    setKataKunciInput('');
    setKataKunciList([]);
    setRssUrl('');
    setAktif(true);
  };

  const handleEdit = (item: GoogleAlertsRssFeed) => {
    setEditingFeed(item);
    setNama(item.nama);
    setKataKunciInput('');
    setKataKunciList(getRssFeedKeywords(item));
    setRssUrl(item.rssUrl || '');
    setAktif(item.aktif);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const mergedKeywords = parseRssKeywordsInput([
      ...kataKunciList,
      ...(kataKunciInput.trim() ? [kataKunciInput] : []),
    ]);
    const cleanNama = nama.trim() || mergedKeywords[0] || '';
    const rawUrl = rssUrl.trim();

    if (mergedKeywords.length === 0) {
      notify('error', 'Tambahkan minimal 1 kata kunci pantauan berita.');
      return;
    }

    let validatedRssUrl = '';
    if (rawUrl) {
      validatedRssUrl = sanitizeGoogleAlertsRssUrl(rawUrl);
      if (!validatedRssUrl) {
        notify(
          'error',
          'URL RSS harus diawali https://www.google.com/alerts/feeds/... atau https://news.google.com/rss/...',
        );
        return;
      }
    }

    if (!editingFeed && feeds.length >= 20) {
      notify('error', 'Maksimal 20 label feed Google Alerts RSS yang dapat dikonfigurasi.');
      return;
    }

    setSaving(true);
    try {
      const entry: GoogleAlertsRssFeed = {
        id: editingFeed ? editingFeed.id : `RSS-${Date.now()}`,
        nama: cleanNama.slice(0, 120),
        kataKunci: mergedKeywords.join(', ').slice(0, 400),
        kataKunciList: mergedKeywords,
        ...(validatedRssUrl ? { rssUrl: validatedRssUrl } : {}),
        aktif,
        updatedAt: new Date().toISOString(),
      };
      const nextList = editingFeed
        ? feeds.map((f) => (f.id === editingFeed.id ? entry : f))
        : [entry, ...feeds];
      await performAction('updateConfig', { googleAlertsRssFeeds: nextList });
      notify(
        'success',
        editingFeed
          ? `Label "${entry.nama}" diperbarui (${mergedKeywords.length} kata kunci).`
          : `Label "${entry.nama}" ditambahkan (${mergedKeywords.length} kata kunci).`,
      );
      resetForm();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan feed Google Alerts RSS.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAktif = async (item: GoogleAlertsRssFeed) => {
    setSaving(true);
    try {
      const nextList = feeds.map((f) =>
        f.id === item.id ? { ...f, aktif: !f.aktif, updatedAt: new Date().toISOString() } : f,
      );
      await performAction('updateConfig', { googleAlertsRssFeeds: nextList });
      notify('success', `Feed "${item.nama}" ${!item.aktif ? 'diaktifkan' : 'dinonaktifkan'}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengubah status feed.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingFeed) return;
    setSaving(true);
    try {
      const nextList = feeds.filter((f) => f.id !== deletingFeed.id);
      await performAction('updateConfig', { googleAlertsRssFeeds: nextList });
      if (editingFeed?.id === deletingFeed.id) resetForm();
      notify('success', `Feed "${deletingFeed.nama}" berhasil dihapus.`);
      setDeletingFeed(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus feed.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestFeed = async (item: GoogleAlertsRssFeed) => {
    setTestingId(item.id);
    setErrorById((prev) => ({ ...prev, [item.id]: '' }));
    try {
      const kws = getRssFeedKeywords(item);
      const res = await fetchGoogleAlertsRss(
        {
          feedId: item.id,
          feedNama: item.nama,
          kataKunci: item.kataKunci,
          kataKunciList: kws,
          rssUrl: item.rssUrl,
          lampungOnly: true,
          limit: 3,
        },
        token,
      );
      setPreviewById((prev) => ({ ...prev, [item.id]: res.items }));
      const filteredNote =
        res.filteredOutRegionCount && res.filteredOutRegionCount > 0
          ? ` (${res.filteredOutRegionCount} berita luar Lampung disaring)`
          : '';
      if (res.items.length === 0) {
        notify('info', `Belum ditemukan berita wilayah Lampung terbaru untuk "${item.nama}"${filteredNote}.`);
      } else {
        notify('success', `Berhasil menarik ${res.items.length} contoh berita wilayah Lampung${filteredNote}.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menguji feed RSS.';
      setErrorById((prev) => ({ ...prev, [item.id]: msg }));
      notify('error', msg);
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Penarikan RSS Otomatis & Berkala */}
      <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-[#1E3557]">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
              <Clock className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              Penarikan RSS Otomatis &amp; Berkala
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Menarik berita baru secara berkala dari{' '}
              <strong className="font-semibold text-slate-700 dark:text-slate-200">
                {activeFeedCount} feed kata kunci aktif
              </strong>{' '}
              dengan deteksi duplikat dan penilaian sentimen otomatis.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={handleSyncAllNow}
              disabled={syncingAll || activeFeedCount === 0}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 text-xs font-semibold text-pintu-ink transition hover:bg-slate-100 disabled:opacity-50 sm:min-h-[36px] dark:border-[#243B61] dark:bg-[#091830] dark:text-pintu-accent-dark dark:hover:bg-[#13294B]"
            >
              {syncingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {syncingAll ? 'Menarik Berita...' : 'Tarik Semua Sekarang'}
            </button>
          )}
        </div>

        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="flex min-h-[42px] cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2 dark:border-[#243B61] dark:bg-[#091830]">
                <span className="text-xs font-medium text-slate-800 dark:text-slate-100">
                  Aktifkan penarikan RSS otomatis
                </span>
                <input
                  type="checkbox"
                  checked={autoEnabled}
                  disabled={!canManage || savingSchedule}
                  onChange={(e) => setAutoEnabled(e.target.checked)}
                  className="h-4 w-4 shrink-0 rounded border-slate-300 text-pintu-primary focus:ring-pintu-primary disabled:opacity-50"
                />
              </label>
            </div>

            <div className="space-y-1 lg:col-span-3">
              <label
                htmlFor="rss-sync-interval"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
              >
                Interval Penarikan
              </label>
              <select
                id="rss-sync-interval"
                value={intervalHours}
                disabled={!canManage || savingSchedule}
                onChange={(e) =>
                  setIntervalHours(Number(e.target.value) as MediaRssSyncIntervalHours)
                }
                className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none disabled:opacity-60 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-100"
              >
                {RSS_SYNC_INTERVAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2 lg:col-span-3">
              <label className="flex min-h-[20px] cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={lampungOnly}
                  disabled={!canManage || savingSchedule}
                  onChange={(e) => setLampungOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-pintu-primary focus:ring-pintu-primary disabled:opacity-50"
                />
                Batasi wilayah Lampung
              </label>
              <label className="flex min-h-[20px] cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={autoAnalyzeNlp}
                  disabled={!canManage || savingSchedule}
                  onChange={(e) => setAutoAnalyzeNlp(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-pintu-primary focus:ring-pintu-primary disabled:opacity-50"
                />
                Analisis NLP lanjutan otomatis
              </label>
            </div>

            {canManage && (
              <div className="lg:col-span-2">
                <button
                  type="button"
                  onClick={handleSaveSchedule}
                  disabled={savingSchedule || !scheduleDirty}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50 sm:min-h-[38px]"
                >
                  {savingSchedule ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Simpan Jadwal
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2.5 text-[11px] sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557] dark:bg-[#091830]">
            <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-200">
              {savedAutoSync.lastRunStatus === 'success' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : savedAutoSync.lastRunStatus === 'partial' || savedAutoSync.lastRunStatus === 'error' ? (
                <AlertTriangle
                  className={`h-3.5 w-3.5 shrink-0 ${
                    savedAutoSync.lastRunStatus === 'error'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
              ) : (
                <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              )}
              <span>
                {savedAutoSync.lastRunSummary
                  ? savedAutoSync.lastRunSummary
                  : 'Belum ada riwayat penarikan otomatis. Gunakan tombol Tarik Semua Sekarang untuk uji perdana.'}
              </span>
            </div>
            {savedAutoSync.lastRunAt && (
              <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                Terakhir: {formatSyncTimestampWib(savedAutoSync.lastRunAt)}
              </span>
            )}
          </div>

          {savedAutoSync.lastError && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              Catatan kendala terakhir: {savedAutoSync.lastError}
            </p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[#E5EAF1] bg-white p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
        <div className="flex flex-col gap-2 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1E3557]">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
              <Rss className="h-4 w-4 text-pintu-ink dark:text-pintu-accent-dark" />
              Google Alerts RSS &amp; Kata Kunci Berita
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Atur kata kunci pantauan media secara manual. Jika URL Google Alerts RSS dikosongkan, sistem otomatis menarik berita berbahasa Indonesia dari Google News RSS sesuai kata kunci.
            </p>
          </div>
          <a
            href="https://www.google.com/alerts"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-[#13294B]"
          >
            Buka Google Alerts
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {!canManage ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            Hanya akun dengan peran <strong>Admin</strong> atau <strong>Pelaksana TURT</strong> yang dapat menambah, mengubah, atau menghapus konfigurasi kata kunci Google Alerts RSS.
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Formulir Tambah / Ubah */}
            <form
              onSubmit={handleSave}
              className="space-y-4 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-4 lg:col-span-5 dark:border-[#1E3557] dark:bg-[#091830]"
            >
              <div className="flex items-center justify-between border-b border-[#E5EAF1] pb-2.5 dark:border-[#1E3557]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {editingFeed ? 'Ubah Kata Kunci RSS' : 'Tambah Kata Kunci Baru'}
                </h3>
                {editingFeed && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Batal ubah
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Label / Nama Pantauan
                </label>
                <input
                  type="text"
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: Kanwil DJPb Lampung"
                  maxLength={120}
                  className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-100"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Daftar Kata Kunci <span className="text-rose-600">*</span>
                  </label>
                  <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {kataKunciList.length}/15 kata kunci
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={kataKunciInput}
                    onChange={(e) => setKataKunciInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addKeywordsFromText(kataKunciInput);
                      }
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text');
                      if (pasted && /[\r\n,;]/.test(pasted)) {
                        e.preventDefault();
                        addKeywordsFromText(`${kataKunciInput}\n${pasted}`);
                      }
                    }}
                    placeholder="Ketik kata kunci, mis. APBN Lampung"
                    maxLength={200}
                    className="min-h-[42px] min-w-0 flex-1 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => addKeywordsFromText(kataKunciInput)}
                    disabled={!kataKunciInput.trim() || kataKunciList.length >= 15}
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-semibold text-pintu-ink transition hover:bg-slate-50 disabled:opacity-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-pintu-accent-dark dark:hover:bg-[#13294B]"
                  >
                    + Tambah
                  </button>
                </div>

                {kataKunciList.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#E5EAF1] bg-white p-2.5 dark:border-[#243B61] dark:bg-[#0C1E3A]">
                    {kataKunciList.map((kw) => (
                      <span
                        key={kw}
                        className="inline-flex max-w-full items-center gap-1 rounded-md border border-[#DCE4EF] bg-[#F3F5F9] px-2 py-1 text-[11px] font-medium text-slate-800 dark:border-[#2A436D] dark:bg-[#152A4A] dark:text-slate-100"
                      >
                        <span className="truncate">{kw}</span>
                        <button
                          type="button"
                          onClick={() => removeKeyword(kw)}
                          aria-label={`Hapus kata kunci ${kw}`}
                          className="shrink-0 rounded text-slate-400 transition hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Tekan <strong>Enter</strong>, <strong>koma</strong>, atau tempel beberapa baris sekaligus untuk merekam banyak kata kunci dalam 1 label.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  URL RSS Google Alerts <span className="font-normal text-slate-400">(opsional)</span>
                </label>
                <input
                  type="url"
                  value={rssUrl}
                  onChange={(e) => setRssUrl(e.target.value)}
                  placeholder="https://www.google.com/alerts/feeds/..."
                  className="min-h-[42px] w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 focus:border-pintu-primary focus:outline-none sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-100"
                />
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Kosongkan agar otomatis memakai Google News RSS Indonesia berdasarkan kata kunci di atas.
                </p>
              </div>

              <label className="flex min-h-[38px] cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={aktif}
                  onChange={(e) => setAktif(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-pintu-primary focus:ring-pintu-primary"
                />
                Aktifkan pantauan ini di menu Analisis Media
              </label>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-60 sm:min-h-[38px]"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {editingFeed ? 'Simpan Perubahan Label' : 'Simpan Label & Kata Kunci'}
              </button>
            </form>

            {/* Daftar Feed Terkonfigurasi */}
            <div className="space-y-3 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Daftar Feed Terkonfigurasi ({feeds.length}/20)
                </h3>
              </div>

              {feeds.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#D5DCE6] bg-[#F8FAFC] px-4 py-10 text-center dark:border-[#243B61] dark:bg-[#091830]">
                  <Rss className="h-6 w-6 text-slate-400" />
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Belum ada kata kunci Google Alerts RSS yang diatur.
                  </p>
                  <p className="max-w-sm text-[11px] text-slate-500 dark:text-slate-400">
                    Tambahkan kata kunci seperti <strong>DJPb Lampung</strong> atau <strong>APBN Lampung</strong> di formulir agar Pelaksana TURT dapat menarik berita langsung di menu Analisis Media.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E5EAF1] overflow-hidden rounded-xl border border-[#E5EAF1] bg-white dark:divide-[#1E3557] dark:border-[#1E3557] dark:bg-[#091830]">
                  {feeds.map((item) => {
                    const isTesting = testingId === item.id;
                    const previewItems = previewById[item.id];
                    const errText = errorById[item.id];
                    return (
                      <div key={item.id} className="space-y-2.5 p-4">
                        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  item.aktif ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {item.nama}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {item.rssUrl ? 'Google Alerts RSS' : 'Google News RSS'}
                                {' · '}
                                {item.aktif ? 'Aktif' : 'Nonaktif'}
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {getRssFeedKeywords(item).length} kata kunci tergabung:
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {getRssFeedKeywords(item).map((kw) => (
                                  <span
                                    key={kw}
                                    className="inline-flex items-center rounded-md border border-[#E5EAF1] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-200"
                                  >
                                    {kw}
                                  </span>
                                ))}
                              </div>
                            </div>
                            {item.rssUrl && (
                              <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {item.rssUrl}
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleTestFeed(item)}
                              disabled={isTesting}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 sm:min-h-[32px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-[#13294B]"
                            >
                              {isTesting ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5" />
                              )}
                              Uji Tarik
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleAktif(item)}
                              disabled={saving}
                              className="inline-flex min-h-[38px] items-center rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 sm:min-h-[32px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-[#13294B]"
                            >
                              {item.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEdit(item)}
                              aria-label={`Ubah ${item.nama}`}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 sm:min-h-[32px] sm:min-w-[32px] dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-300 dark:hover:bg-[#13294B]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingFeed(item)}
                              aria-label={`Hapus ${item.nama}`}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-rose-200 bg-rose-50/70 text-rose-700 transition hover:bg-rose-100 sm:min-h-[32px] sm:min-w-[32px] dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {errText && (
                          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                            {errText}
                          </p>
                        )}

                        {previewItems && (
                          <div className="rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
                            <p className="mb-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                              Pratinjau berita ({previewItems.length})
                            </p>
                            {previewItems.length === 0 ? (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Tidak ada berita terbaru untuk kata kunci ini.
                              </p>
                            ) : (
                              <ul className="space-y-1.5">
                                {previewItems.map((p) => {
                                  const safeHref = sanitizeMediaHttpUrl(p.linkBerita);
                                  return (
                                    <li
                                      key={p.id}
                                      className="flex items-start justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-300"
                                    >
                                      <div className="min-w-0">
                                        {safeHref ? (
                                          <a
                                            href={safeHref}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="font-medium text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                                          >
                                            {p.judul}
                                          </a>
                                        ) : (
                                          <span className="font-medium">{p.judul}</span>
                                        )}
                                        <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                                          {p.sumberMedia} · {formatTanggalIndo(p.tanggal)}
                                        </span>
                                      </div>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Konfirmasi Hapus Feed */}
      <ModalShell
        open={Boolean(deletingFeed)}
        onClose={() => setDeletingFeed(null)}
        title="Hapus Feed Google Alerts RSS"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Hapus pantauan <strong>{deletingFeed?.nama}</strong> ({deletingFeed?.kataKunci}) dari daftar konfigurasi? Kliping berita yang sudah pernah diimpor tetap aman tersimpan di Analisis Media.
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeletingFeed(null)}
              className="min-h-[40px] rounded-lg border border-[#E5EAF1] bg-white px-4 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-[#13294B]"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={saving}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Hapus
            </button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
};
