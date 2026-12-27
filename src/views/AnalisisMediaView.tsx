import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LayoutDashboard,
  Link2,
  List,
  Loader2,
  Newspaper,
  Pencil,
  Plus,
  Rss,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ModalShell, PaginationControls } from '../components/CommonUI';
import {
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SELECT_CLASS,
  FORM_TEXTAREA_CLASS,
  FormStepper,
  SegmentedChoice,
} from '../components/FormStepper';
import { GoogleAlertsImportModal } from '../components/GoogleAlertsImportModal';
import { GoogleAlertsRssSettings } from '../components/GoogleAlertsRssSettings';
import { MediaExecutiveDashboard, type StrategyKontenDraft } from '../components/MediaExecutiveDashboard';
import { PegawaiSelectField } from '../components/PegawaiSelectField';
import { usePintu } from '../context/PintuContext';
import {
  analyzeMediaBeritaNlp,
  generateMediaAiNarrativeApi,
  type MediaNlpAnalyzeResponse,
} from '../services/pintuApi';
import type {
  KontenChannel,
  KontenRencanaRecord,
  KontenStatus,
  MediaBeritaRecord,
  MediaRiskLevel,
  MediaSentiment,
  MediaTopic,
  PegawaiRecord,
} from '../types/pintu';
import { addDaysIso, formatTanggalIndo, getTodayWib, paginateList } from '../utils/formatters';
import {
  analyzeMediaSentiment,
  formatMonthLabelIndo,
  KONTEN_CHANNELS,
  KONTEN_STATUSES,
  MEDIA_RISK_LEVELS,
  MEDIA_SENTIMENTS,
  MEDIA_TOPICS,
  sanitizeMediaHttpUrl,
  shiftMonthKey,
} from '../utils/mediaAnalysis';
import { canManageMedia, hasRole } from '../utils/rbac';

type AnalisisMediaTab = 'ringkasan' | 'kliping' | 'kalender';

const SENTIMENT_TEXT_CLASS: Record<MediaSentiment, string> = {
  Positif: 'text-emerald-700 dark:text-emerald-300',
  Netral: 'text-slate-600 dark:text-slate-300',
  Negatif: 'text-rose-700 dark:text-rose-300',
};

const SENTIMENT_DOT_CLASS: Record<MediaSentiment, string> = {
  Positif: 'bg-emerald-500 dark:bg-emerald-400',
  Netral: 'bg-slate-400 dark:bg-slate-500',
  Negatif: 'bg-rose-500 dark:bg-rose-400',
};

const KONTEN_STATUS_TEXT_CLASS: Record<KontenStatus, string> = {
  Usulan: 'text-indigo-700 dark:text-indigo-300',
  'Perlu Revisi': 'text-rose-700 dark:text-rose-300',
  Rencana: 'text-slate-600 dark:text-slate-300',
  Produksi: 'text-sky-700 dark:text-sky-300',
  Review: 'text-amber-700 dark:text-amber-300',
  Tayang: 'text-emerald-700 dark:text-emerald-300',
};

const KONTEN_STATUS_DOT_CLASS: Record<KontenStatus, string> = {
  Usulan: 'bg-indigo-500 dark:bg-indigo-400',
  'Perlu Revisi': 'bg-rose-500 dark:bg-rose-400',
  Rencana: 'bg-slate-400',
  Produksi: 'bg-sky-500',
  Review: 'bg-amber-500',
  Tayang: 'bg-emerald-500',
};

const DAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function buildCalendarDays(monthKey: string): Array<{ dateIso: string; day: number; inMonth: boolean }> {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return [];
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const firstDay = new Date(Date.UTC(year, monthIdx, 1));
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  // Monday-first offset: JS Sun=0..Sat=6 -> Mon=0..Sun=6
  const startOffset = (firstDay.getUTCDay() + 6) % 7;

  const cells: Array<{ dateIso: string; day: number; inMonth: boolean }> = [];
  const prevMonthDays = new Date(Date.UTC(year, monthIdx, 0)).getUTCDate();
  const prevKey = shiftMonthKey(monthKey, -1);
  for (let i = startOffset - 1; i >= 0; i--) {
    const day = prevMonthDays - i;
    cells.push({
      dateIso: `${prevKey}-${String(day).padStart(2, '0')}`,
      day,
      inMonth: false,
    });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      dateIso: `${monthKey}-${String(d).padStart(2, '0')}`,
      day: d,
      inMonth: true,
    });
  }
  const nextKey = shiftMonthKey(monthKey, 1);
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    cells.push({
      dateIso: `${nextKey}-${String(nextDay).padStart(2, '0')}`,
      day: nextDay,
      inMonth: false,
    });
    nextDay += 1;
  }
  return cells;
}

export const AnalisisMediaView: React.FC = () => {
  const { snapshot, currentUser, token, performAction, notify, setActiveMenu } = usePintu();
  const canManage = canManageMedia(currentUser);
  const isAdmin = hasRole(currentUser, 'Admin');
  const canAccessRss = canManage || isAdmin;
  const todayWib = getTodayWib();
  const pegawaiList = useMemo(() => snapshot.dataPegawai || [], [snapshot.dataPegawai]);
  const beritaRecords = useMemo(
    () => snapshot.config.mediaBeritaRecords || [],
    [snapshot.config.mediaBeritaRecords],
  );
  const kontenRecords = useMemo(
    () => snapshot.config.kontenRencanaRecords || [],
    [snapshot.config.kontenRencanaRecords],
  );

  const [activeTab, setActiveTab] = useState<AnalisisMediaTab>('ringkasan');

  // === Kliping & Sentimen state ===
  const [beritaSearch, setBeritaSearch] = useState('');
  const [beritaSentimentFilter, setBeritaSentimentFilter] = useState<'Semua' | MediaSentiment>('Semua');
  const [beritaTopicFilter, setBeritaTopicFilter] = useState<'Semua' | MediaTopic>('Semua');
  const [beritaPage, setBeritaPage] = useState(1);

  const [beritaModalOpen, setBeritaModalOpen] = useState(false);
  const [beritaStep, setBeritaStep] = useState(0);
  const [beritaMaxStep, setBeritaMaxStep] = useState(0);
  const [editingBerita, setEditingBerita] = useState<MediaBeritaRecord | null>(null);
  const [deletingBerita, setDeletingBerita] = useState<MediaBeritaRecord | null>(null);
  const [bJudul, setBJudul] = useState('');
  const [bSumber, setBSumber] = useState('');
  const [bTanggal, setBTanggal] = useState(todayWib);
  const [bLink, setBLink] = useState('');
  const [bCuplikan, setBCuplikan] = useState('');
  const [bTopikOverride, setBTopikOverride] = useState<MediaTopic | ''>('');
  const [bSentimenOverride, setBSentimenOverride] = useState<MediaSentiment | ''>('');
  const [bRisikoOverride, setBRisikoOverride] = useState<MediaRiskLevel | ''>('');
  const [bCatatan, setBCatatan] = useState('');
  const [nlpResult, setNlpResult] = useState<MediaNlpAnalyzeResponse | null>(null);
  const [nlpLoading, setNlpLoading] = useState(false);
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null);
  const [savingBerita, setSavingBerita] = useState(false);
  const [rssModalOpen, setRssModalOpen] = useState(false);
  const [rssSettingsModalOpen, setRssSettingsModalOpen] = useState(false);

  // === Kalender Konten state ===
  const [calendarMonth, setCalendarMonth] = useState(todayWib.slice(0, 7));
  const [calendarDisplayMode, setCalendarDisplayMode] = useState<'grid' | 'list'>('grid');
  const [kontenStatusFilter, setKontenStatusFilter] = useState<'Semua' | KontenStatus>('Semua');
  const [kontenModalOpen, setKontenModalOpen] = useState(false);
  const [editingKonten, setEditingKonten] = useState<KontenRencanaRecord | null>(null);
  const [deletingKonten, setDeletingKonten] = useState<KontenRencanaRecord | null>(null);
  const [kJudul, setKJudul] = useState('');
  const [kKanal, setKKanal] = useState<KontenChannel>('Instagram');
  const [kTanggal, setKTanggal] = useState(todayWib);
  const [kStatus, setKStatus] = useState<KontenStatus>('Rencana');
  const [kPicPegawaiId, setKPicPegawaiId] = useState('');
  const [kPicNama, setKPicNama] = useState('');
  const [kPicNip, setKPicNip] = useState('');
  const [kPicUnit, setKPicUnit] = useState('');
  const [kLinkedBeritaId, setKLinkedBeritaId] = useState('');
  const [kCatatan, setKCatatan] = useState('');
  const [kTautanBahan, setKTautanBahan] = useState('');
  const [kCatatanRevisi, setKCatatanRevisi] = useState('');
  const [kLinkPublikasi, setKLinkPublikasi] = useState('');
  const [revisionKonten, setRevisionKonten] = useState<KontenRencanaRecord | null>(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [savingKonten, setSavingKonten] = useState(false);

  const liveAnalysis = useMemo(
    () => analyzeMediaSentiment(bJudul, bCuplikan),
    [bJudul, bCuplikan],
  );

  const autoSentiment: MediaSentiment = nlpResult ? nlpResult.sentiment : liveAnalysis.sentiment;
  const effectiveSentimen: MediaSentiment = bSentimenOverride || autoSentiment;
  const effectiveTopik: MediaTopic =
    bTopikOverride || (nlpResult ? nlpResult.topic : liveAnalysis.suggestedTopic);
  const effectiveRisiko: MediaRiskLevel =
    bRisikoOverride ||
    (bSentimenOverride
      ? bSentimenOverride === 'Negatif'
        ? 'Sedang'
        : 'Rendah'
      : nlpResult
        ? nlpResult.riskLevel
        : liveAnalysis.riskLevel);
  const isManualOverride = Boolean(bSentimenOverride && bSentimenOverride !== autoSentiment);
  const canRunNlp = Boolean(bJudul.trim() || bCuplikan.trim() || bLink.trim());

  const handleRunModalNlp = async () => {
    if (!canRunNlp) {
      notify('error', 'Isi minimal judul, cuplikan isi, atau link berita untuk analisis NLP.');
      return;
    }
    setNlpLoading(true);
    try {
      const res = await analyzeMediaBeritaNlp(
        {
          judul: bJudul.trim(),
          cuplikan: bCuplikan.trim(),
          sumberMedia: bSumber.trim(),
          linkBerita: bLink.trim(),
        },
        token,
      );
      if (!bJudul.trim() && res.extractedTitle) {
        setBJudul(res.extractedTitle);
      }
      if (!bCuplikan.trim() && res.extractedSnippet) {
        setBCuplikan(res.extractedSnippet);
      }
      setNlpResult(res);
      setBSentimenOverride('');
      setBTopikOverride(res.topic);
      setBRisikoOverride(res.riskLevel);
      if (res.metodeAnalisis === 'NLP') {
        notify('success', `Analisis NLP selesai: ${res.sentiment} (keyakinan ${res.confidence}%).`);
      } else {
        notify('info', res.fallbackReason || 'Menggunakan analisis kata kunci lokal.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menjalankan analisis NLP berita.');
    } finally {
      setNlpLoading(false);
    }
  };

  const handleReanalyzeItemNlp = async (item: MediaBeritaRecord) => {
    setReanalyzingId(item.id);
    try {
      const res = await analyzeMediaBeritaNlp(
        {
          judul: item.judul,
          cuplikan: item.cuplikan || '',
          sumberMedia: item.sumberMedia,
          linkBerita: item.linkBerita || '',
        },
        token,
      );
      const updated: MediaBeritaRecord = {
        ...item,
        ...(!item.cuplikan && res.extractedSnippet ? { cuplikan: res.extractedSnippet } : {}),
        topik: res.topic,
        sentimenOtomatis: res.sentiment,
        sentimenFinal: res.sentiment,
        dikoreksiManual: false,
        tingkatRisiko: res.riskLevel,
        metodeAnalisis: res.metodeAnalisis,
        skorKeyakinan: res.confidence,
        updatedAt: new Date().toISOString(),
      };
      const nextList = beritaRecords.map((r) => (r.id === item.id ? updated : r));
      await performAction('updateConfig', { mediaBeritaRecords: nextList });
      notify(
        res.metodeAnalisis === 'NLP' ? 'success' : 'info',
        res.metodeAnalisis === 'NLP'
          ? `NLP diperbarui: ${res.sentiment} (${res.confidence}%).`
          : res.fallbackReason || 'Analisis lokal diperbarui.',
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menganalisis ulang berita.');
    } finally {
      setReanalyzingId(null);
    }
  };

  const filteredBerita = useMemo(() => {
    const q = beritaSearch.trim().toLowerCase();
    return beritaRecords.filter((b) => {
      if (beritaSentimentFilter !== 'Semua' && b.sentimenFinal !== beritaSentimentFilter) return false;
      if (beritaTopicFilter !== 'Semua' && b.topik !== beritaTopicFilter) return false;
      if (q) {
        const hay = `${b.judul} ${b.sumberMedia} ${b.topik} ${b.cuplikan || ''} ${b.catatanAnalisis || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [beritaRecords, beritaSearch, beritaSentimentFilter, beritaTopicFilter]);

  const pagedBerita = paginateList(filteredBerita, beritaPage, 8);

  const openCreateBerita = () => {
    setEditingBerita(null);
    setBJudul('');
    setBSumber('');
    setBTanggal(todayWib);
    setBLink('');
    setBCuplikan('');
    setBTopikOverride('');
    setBSentimenOverride('');
    setBRisikoOverride('');
    setBCatatan('');
    setNlpResult(null);
    setBeritaStep(0);
    setBeritaMaxStep(0);
    setBeritaModalOpen(true);
  };

  const openEditBerita = (item: MediaBeritaRecord) => {
    setEditingBerita(item);
    setBJudul(item.judul);
    setBSumber(item.sumberMedia);
    setBTanggal(item.tanggal);
    setBLink(item.linkBerita || '');
    setBCuplikan(item.cuplikan || '');
    setBTopikOverride(item.topik);
    setBSentimenOverride(item.dikoreksiManual ? item.sentimenFinal : '');
    setBRisikoOverride(item.tingkatRisiko);
    setBCatatan(item.catatanAnalisis || '');
    setNlpResult(null);
    setBeritaStep(0);
    setBeritaMaxStep(1);
    setBeritaModalOpen(true);
  };

  const handleNextBeritaStep = () => {
    if (!bJudul.trim() || !bSumber.trim() || !bTanggal) {
      notify('error', 'Judul berita, sumber media, dan tanggal terbit wajib diisi.');
      return;
    }
    const rawLink = bLink.trim();
    if (rawLink && !sanitizeMediaHttpUrl(rawLink)) {
      notify('error', 'Link berita harus diawali https:// atau http://.');
      return;
    }
    setBeritaStep(1);
    setBeritaMaxStep(1);
  };

  const handleSaveBerita = async (e: React.FormEvent) => {
    e.preventDefault();
    const judul = bJudul.trim();
    const sumber = bSumber.trim();
    if (!judul || !sumber || !bTanggal) {
      notify('error', 'Judul berita, sumber media, dan tanggal wajib diisi.');
      return;
    }
    const rawLink = bLink.trim();
    const cleanLink = rawLink ? sanitizeMediaHttpUrl(rawLink) : '';
    if (rawLink && !cleanLink) {
      notify('error', 'Link berita harus diawali https:// atau http://.');
      return;
    }

    setSavingBerita(true);
    try {
      const nowIso = new Date().toISOString();
      const metodeAnalisis: 'NLP' | 'Lokal' | undefined = nlpResult
        ? nlpResult.metodeAnalisis
        : editingBerita?.metodeAnalisis || 'Lokal';
      const skorKeyakinan: number | undefined = nlpResult
        ? nlpResult.confidence
        : editingBerita?.skorKeyakinan;
      const record: MediaBeritaRecord = {
        id: editingBerita?.id || `MED-${Date.now()}`,
        judul,
        sumberMedia: sumber,
        tanggal: bTanggal,
        ...(cleanLink ? { linkBerita: cleanLink } : {}),
        ...(bCuplikan.trim() ? { cuplikan: bCuplikan.trim() } : {}),
        topik: effectiveTopik,
        sentimenOtomatis: autoSentiment,
        sentimenFinal: effectiveSentimen,
        dikoreksiManual: effectiveSentimen !== autoSentiment,
        tingkatRisiko: effectiveRisiko,
        ...(bCatatan.trim() ? { catatanAnalisis: bCatatan.trim() } : {}),
        ...(metodeAnalisis ? { metodeAnalisis } : {}),
        ...(skorKeyakinan !== undefined ? { skorKeyakinan } : {}),
        createdBy: editingBerita?.createdBy || currentUser?.nama || 'Pelaksana TURT',
        updatedAt: nowIso,
      };
      const nextList = editingBerita
        ? beritaRecords.map((r) => (r.id === editingBerita.id ? record : r))
        : [record, ...beritaRecords];
      await performAction('updateConfig', { mediaBeritaRecords: nextList });
      notify('success', editingBerita ? 'Data berita berhasil diperbarui.' : 'Berita berhasil direkam dan dianalisis.');
      setBeritaModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data berita.');
    } finally {
      setSavingBerita(false);
    }
  };

  const handleDeleteBerita = async () => {
    if (!deletingBerita) return;
    setSavingBerita(true);
    try {
      const nextList = beritaRecords.filter((r) => r.id !== deletingBerita.id);
      await performAction('updateConfig', { mediaBeritaRecords: nextList });
      notify('success', 'Data berita berhasil dihapus.');
      setDeletingBerita(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus data berita.');
    } finally {
      setSavingBerita(false);
    }
  };

  // === Kalender Konten handlers ===
  const monthKonten = useMemo(() => {
    return kontenRecords
      .filter((k) => {
        if (!k.tanggalRencana.startsWith(`${calendarMonth}-`)) return false;
        if (kontenStatusFilter !== 'Semua' && k.status !== kontenStatusFilter) return false;
        return true;
      })
      .sort((a, b) => a.tanggalRencana.localeCompare(b.tanggalRencana));
  }, [kontenRecords, calendarMonth, kontenStatusFilter]);

  const calendarCells = useMemo(() => buildCalendarDays(calendarMonth), [calendarMonth]);

  const kontenByDate = useMemo(() => {
    const map = new Map<string, KontenRencanaRecord[]>();
    for (const k of monthKonten) {
      const list = map.get(k.tanggalRencana) || [];
      list.push(k);
      map.set(k.tanggalRencana, list);
    }
    return map;
  }, [monthKonten]);

  const beritaById = useMemo(() => {
    const map = new Map<string, MediaBeritaRecord>();
    for (const b of beritaRecords) map.set(b.id, b);
    return map;
  }, [beritaRecords]);

  const pendingUsulanRecords = useMemo(() => {
    return kontenRecords
      .filter((k) => k.status === 'Usulan')
      .sort((a, b) => a.tanggalRencana.localeCompare(b.tanggalRencana));
  }, [kontenRecords]);

  const openCreateKonten = (prefillDate?: string, linkedBerita?: MediaBeritaRecord) => {
    setEditingKonten(null);
    setKJudul(linkedBerita ? `Klarifikasi / Edukasi: ${linkedBerita.topik}` : '');
    setKKanal('Instagram');
    setKTanggal(prefillDate || todayWib);
    setKStatus('Rencana');
    setKPicPegawaiId('');
    setKPicNama('');
    setKPicNip('');
    setKPicUnit('');
    setKLinkedBeritaId(linkedBerita?.id || '');
    setKCatatan(
      linkedBerita ? `Respons terhadap pemberitaan "${linkedBerita.judul}" (${linkedBerita.sumberMedia}).` : '',
    );
    setKTautanBahan('');
    setKCatatanRevisi('');
    setKLinkPublikasi('');
    setActiveTab('kalender');
    setKontenModalOpen(true);
  };

  const openCreateKontenFromStrategy = (draft: StrategyKontenDraft) => {
    const lowerFormat = String(draft.formatKanal || '').toLowerCase();
    let inferredChannel: KontenChannel =
      draft.kanalUtama && KONTEN_CHANNELS.includes(draft.kanalUtama)
        ? draft.kanalUtama
        : 'Instagram';
    if (!draft.kanalUtama || !KONTEN_CHANNELS.includes(draft.kanalUtama)) {
      if (lowerFormat.includes('youtube')) inferredChannel = 'YouTube';
      else if (lowerFormat.includes('tiktok')) inferredChannel = 'TikTok';
      else if (
        lowerFormat.includes('siaran pers') ||
        lowerFormat.includes('press release') ||
        lowerFormat.includes('rilis')
      ) {
        inferredChannel = 'Press Release';
      } else if (lowerFormat.includes('web')) inferredChannel = 'Website';
    }

    const targetLower = String(draft.targetWaktu || '').toLowerCase();
    let offsetDays = 2;
    if (targetLower.includes('24 jam') || targetLower.includes('segera')) offsetDays = 1;
    else if (targetLower.includes('pekan') || targetLower.includes('minggu')) offsetDays = 5;
    else if (targetLower.includes('bulan')) offsetDays = 10;

    setEditingKonten(null);
    setKJudul(draft.judul.slice(0, 220));
    setKKanal(inferredChannel);
    setKTanggal(addDaysIso(todayWib, offsetDays));
    setKStatus('Rencana');
    setKPicPegawaiId('');
    setKPicNama('');
    setKPicNip('');
    setKPicUnit('');
    setKLinkedBeritaId(draft.relatedBerita?.id || '');
    const keyMessagesText =
      draft.pesanUtama && draft.pesanUtama.length > 0
        ? `Pesan utama:\n${draft.pesanUtama.map((p) => `- ${p}`).join('\n')}`
        : '';
    const notesParts = [
      `[${draft.pilar}] Rekomendasi strategi dari analisis narasi media.`,
      draft.tujuanKomunikasi ? `Tujuan: ${draft.tujuanKomunikasi}` : '',
      draft.audiensSasaran ? `Audiens: ${draft.audiensSasaran}` : '',
      `Sudut pesan: ${draft.sudutPesan}`,
      keyMessagesText,
      draft.kpiKeberhasilan ? `KPI: ${draft.kpiKeberhasilan}` : '',
      `Dasar data: ${draft.alasanData}`,
      draft.relatedBerita
        ? `Berita terkait: "${draft.relatedBerita.judul}" (${draft.relatedBerita.sumberMedia}).`
        : '',
    ].filter(Boolean);
    setKCatatan(notesParts.join('\n').slice(0, 1450));
    setKTautanBahan('');
    setKCatatanRevisi('');
    setKLinkPublikasi('');
    setActiveTab('kalender');
    setKontenModalOpen(true);
    notify('info', 'Draf konten otomatis disiapkan dari narasi strategi media. Lengkapi PIC lalu simpan.');
  };

  const handleGenerateAiNarrative = async (monthKey: string) => {
    try {
      const narrative = await generateMediaAiNarrativeApi(
        {
          monthKey,
          beritaRecords,
          kontenRecords,
        },
        token,
      );
      const prevMap = snapshot.config.mediaAiNarratives || {};
      await performAction('updateConfig', {
        mediaAiNarratives: {
          ...prevMap,
          [narrative.monthKey]: narrative,
        },
      });
      notify(
        'success',
        `Narasi AI berhasil disusun (${narrative.sourceBeritaCount} berita) dan disimpan permanen untuk Ruang Pimpinan.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyusun Narasi AI.';
      notify('error', msg);
      throw err;
    }
  };

  const openEditKonten = (item: KontenRencanaRecord) => {
    setEditingKonten(item);
    setKJudul(item.judul);
    setKKanal(item.kanal);
    setKTanggal(item.tanggalRencana);
    setKStatus(item.status);
    setKPicPegawaiId(item.picPegawaiId || '');
    setKPicNama(item.picNama);
    setKPicNip(item.picNip || '');
    setKPicUnit(item.picUnit || '');
    setKLinkedBeritaId(item.linkedBeritaId || '');
    setKCatatan(item.catatan || '');
    setKTautanBahan(item.tautanBahan || '');
    setKCatatanRevisi(item.catatanRevisi || '');
    setKLinkPublikasi(item.tautanPublikasi || '');
    setKontenModalOpen(true);
  };

  const handleScheduleUsulan = async (item: KontenRencanaRecord) => {
    setSavingKonten(true);
    try {
      const updated: KontenRencanaRecord = {
        ...item,
        status: 'Rencana',
        catatanRevisi: undefined,
        updatedAt: new Date().toISOString(),
      };
      const nextList = kontenRecords.map((r) => (r.id === item.id ? updated : r));
      await performAction('updateConfig', { kontenRencanaRecords: nextList });
      setCalendarMonth(item.tanggalRencana.slice(0, 7));
      notify('success', `Usulan "${item.judul}" dijadwalkan ke Kalender Konten.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menjadwalkan usulan konten.');
    } finally {
      setSavingKonten(false);
    }
  };

  const handleRequestRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionKonten) return;
    const note = revisionNote.trim();
    if (!note) {
      notify('error', 'Tuliskan catatan revisi agar pengusul mengetahui perbaikan yang diperlukan.');
      return;
    }
    setSavingKonten(true);
    try {
      const updated: KontenRencanaRecord = {
        ...revisionKonten,
        status: 'Perlu Revisi',
        catatanRevisi: note,
        updatedAt: new Date().toISOString(),
      };
      const nextList = kontenRecords.map((r) => (r.id === revisionKonten.id ? updated : r));
      await performAction('updateConfig', { kontenRencanaRecords: nextList });
      notify('success', 'Permintaan revisi terkirim kepada pengusul konten.');
      setRevisionKonten(null);
      setRevisionNote('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengirim permintaan revisi.');
    } finally {
      setSavingKonten(false);
    }
  };

  const handleSelectPicPegawai = (val: string, matched: PegawaiRecord | null) => {
    setKPicPegawaiId(val);
    if (matched) {
      setKPicNama(matched.nama);
      setKPicNip(matched.nip && matched.nip !== '-' ? matched.nip : '');
      setKPicUnit(matched.unitKerja || matched.jabatan || '');
    } else if (!val) {
      setKPicNama('');
      setKPicNip('');
      setKPicUnit('');
    }
  };

  const handleSaveKonten = async (e: React.FormEvent) => {
    e.preventDefault();
    const judul = kJudul.trim();
    if (!judul || !kTanggal || !kPicNama.trim()) {
      notify('error', 'Judul konten, tanggal rencana, dan PIC dari Data Pegawai wajib diisi.');
      return;
    }
    const rawPub = kLinkPublikasi.trim();
    const cleanPub = rawPub ? sanitizeMediaHttpUrl(rawPub) : '';
    if (rawPub && !cleanPub) {
      notify('error', 'Tautan publikasi harus diawali https:// atau http://.');
      return;
    }
    const rawBahan = kTautanBahan.trim();
    const cleanBahan = rawBahan ? sanitizeMediaHttpUrl(rawBahan) : '';
    if (rawBahan && !cleanBahan) {
      notify('error', 'Tautan bahan konten harus diawali https:// atau http://.');
      return;
    }

    setSavingKonten(true);
    try {
      const record: KontenRencanaRecord = {
        id: editingKonten?.id || `KTN-${Date.now()}`,
        judul,
        kanal: kKanal,
        tanggalRencana: kTanggal,
        status: kStatus,
        ...(kPicPegawaiId ? { picPegawaiId: kPicPegawaiId } : {}),
        picNama: kPicNama.trim(),
        ...(kPicNip ? { picNip: kPicNip } : {}),
        ...(kPicUnit ? { picUnit: kPicUnit } : {}),
        ...(kLinkedBeritaId ? { linkedBeritaId: kLinkedBeritaId } : {}),
        ...(editingKonten?.linkedAgendaId ? { linkedAgendaId: editingKonten.linkedAgendaId } : {}),
        ...(kCatatan.trim() ? { catatan: kCatatan.trim() } : {}),
        ...(cleanBahan ? { tautanBahan: cleanBahan } : {}),
        ...(kStatus === 'Perlu Revisi' && kCatatanRevisi.trim()
          ? { catatanRevisi: kCatatanRevisi.trim() }
          : kStatus !== 'Rencana' && kStatus !== 'Usulan' && kCatatanRevisi.trim()
            ? { catatanRevisi: kCatatanRevisi.trim() }
            : {}),
        ...(cleanPub ? { tautanPublikasi: cleanPub } : {}),
        ...(editingKonten?.pengusulUserId ? { pengusulUserId: editingKonten.pengusulUserId } : {}),
        ...(editingKonten?.pengusulNama ? { pengusulNama: editingKonten.pengusulNama } : {}),
        ...(editingKonten?.pengusulUnit ? { pengusulUnit: editingKonten.pengusulUnit } : {}),
        createdBy: editingKonten?.createdBy || currentUser?.nama || 'Pelaksana TURT',
        updatedAt: new Date().toISOString(),
      };
      const nextList = editingKonten
        ? kontenRecords.map((r) => (r.id === editingKonten.id ? record : r))
        : [...kontenRecords, record];
      await performAction('updateConfig', { kontenRencanaRecords: nextList });
      notify('success', editingKonten ? 'Rencana konten diperbarui.' : 'Rencana konten berhasil ditambahkan.');
      setKontenModalOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan rencana konten.');
    } finally {
      setSavingKonten(false);
    }
  };

  const handleDeleteKonten = async () => {
    if (!deletingKonten) return;
    setSavingKonten(true);
    try {
      const nextList = kontenRecords.filter((r) => r.id !== deletingKonten.id);
      await performAction('updateConfig', { kontenRencanaRecords: nextList });
      notify('success', 'Rencana konten berhasil dihapus.');
      setDeletingKonten(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus rencana konten.');
    } finally {
      setSavingKonten(false);
    }
  };

  if (!canAccessRss) {
    return (
      <div className="rounded-2xl border border-[#E5EAF1] bg-white p-6 text-sm text-slate-600 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-300">
        Menu <strong>Analisis Media</strong> hanya dapat diakses oleh role <strong>Pelaksana TURT</strong> atau <strong>Admin</strong>.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header halaman */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Analisis Media &amp; Kalender Konten
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Input kliping berita hybrid, koreksi sentimen, dan perencanaan konten bulanan berbasis Data Pegawai.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateBerita}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-pintu-primary px-3.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[38px]"
          >
            <Plus className="h-4 w-4" />
            Rekam Berita
          </button>
          <button
            type="button"
            onClick={() => setRssModalOpen(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-100 dark:hover:bg-[#1B355C]"
          >
            <Rss className="h-4 w-4" />
            Tarik RSS
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => openCreateKonten(todayWib)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E5EAF1] bg-white px-3.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-100 dark:hover:bg-[#1B355C]"
            >
              <CalendarDays className="h-4 w-4" />
              Tambah Konten
            </button>
          )}
        </div>
      </div>

      {/* Tab navigasi utama */}
      <div
        role="tablist"
        aria-label="Bagian Analisis Media"
        className={`grid gap-1 rounded-xl border border-[#E5EAF1] bg-[#F3F5F9] p-1 sm:inline-grid sm:w-auto dark:border-[#243B61] dark:bg-[#0A162B] ${
          canManage ? 'grid-cols-3 sm:min-w-[380px]' : 'grid-cols-2 sm:min-w-[260px]'
        }`}
      >
        {(
          [
            { key: 'ringkasan' as const, label: 'Ringkasan', icon: LayoutDashboard },
            { key: 'kliping' as const, label: 'Kliping', icon: Newspaper },
            ...(canManage
              ? [
                  {
                    key: 'kalender' as const,
                    label: pendingUsulanRecords.length > 0 ? `Konten (${pendingUsulanRecords.length})` : 'Konten',
                    icon: CalendarDays,
                  },
                ]
              : []),
          ]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition sm:min-h-[36px] ${
                active
                  ? 'bg-white text-pintu-ink shadow-xs dark:bg-[#173056] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: RINGKASAN EKSEKUTIF (sama seperti yang dilihat Pimpinan di Ruang Pimpinan) */}
      {activeTab === 'ringkasan' && (
        <MediaExecutiveDashboard
          isPreviewInManager
          beritaRecords={beritaRecords}
          kontenRecords={kontenRecords}
          aiNarratives={snapshot.config.mediaAiNarratives}
          canGenerateAiNarrative={canAccessRss}
          onGenerateAiNarrative={canAccessRss ? handleGenerateAiNarrative : undefined}
          appName={snapshot.config.namaAplikasi}
          onNotify={notify}
          onCreateResponseFromBerita={(b) => openCreateKonten(todayWib, b)}
          onCreateDraftFromStrategy={openCreateKontenFromStrategy}
          onOpenCalendarTab={() => setActiveTab('kalender')}
          onOpenKlipingTab={() => setActiveTab('kliping')}
        />
      )}

      {/* TAB 2: KLIPING & ANALISIS SENTIMEN */}
      {activeTab === 'kliping' && (
        <section className="overflow-hidden rounded-2xl border border-[#E5EAF1] bg-white dark:border-[#243B61] dark:bg-[#0F1F38]">
          <div className="flex flex-col gap-2.5 border-b border-[#E5EAF1] p-4 sm:flex-row sm:items-center dark:border-[#243B61]">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={beritaSearch}
                onChange={(e) => {
                  setBeritaSearch(e.target.value);
                  setBeritaPage(1);
                }}
                placeholder="Cari judul, sumber media, topik, atau cuplikan..."
                className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] py-2 pr-3 pl-9 text-xs text-slate-900 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
              <select
                value={beritaSentimentFilter}
                onChange={(e) => {
                  setBeritaSentimentFilter(e.target.value as 'Semua' | MediaSentiment);
                  setBeritaPage(1);
                }}
                aria-label="Filter sentimen"
                className="min-h-[42px] rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              >
                <option value="Semua">Semua Sentimen</option>
                {MEDIA_SENTIMENTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={beritaTopicFilter}
                onChange={(e) => {
                  setBeritaTopicFilter(e.target.value as 'Semua' | MediaTopic);
                  setBeritaPage(1);
                }}
                aria-label="Filter topik"
                className="min-h-[42px] rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              >
                <option value="Semua">Semua Topik</option>
                {MEDIA_TOPICS.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredBerita.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
              <Newspaper className="h-7 w-7 text-slate-300 dark:text-slate-600" />
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {beritaRecords.length === 0
                  ? 'Belum ada kliping berita yang direkam.'
                  : 'Tidak ada berita yang cocok dengan filter pencarian.'}
              </p>
              {beritaRecords.length === 0 && (
                <button
                  type="button"
                  onClick={openCreateBerita}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Rekam Berita Pertama
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
              {pagedBerita.rows.map((b) => {
                const safeUrl = sanitizeMediaHttpUrl(b.linkBerita);
                return (
                  <div
                    key={b.id}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <span className={`h-2 w-2 rounded-full ${SENTIMENT_DOT_CLASS[b.sentimenFinal]}`} />
                          <span className={SENTIMENT_TEXT_CLASS[b.sentimenFinal]}>{b.sentimenFinal}</span>
                        </span>
                        {b.dikoreksiManual && (
                          <span className="text-slate-400 dark:text-slate-500">(koreksi manual)</span>
                        )}
                        {b.metodeAnalisis === 'NLP' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular font-medium text-pintu-ink dark:text-pintu-accent-dark">
                              NLP{b.skorKeyakinan !== undefined ? ` ${b.skorKeyakinan}%` : ''}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>Risiko {b.tingkatRisiko}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700 dark:text-slate-200">{b.sumberMedia}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{formatTanggalIndo(b.tanggal)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{b.topik}</span>
                      </div>

                      <p className="mt-1 text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                        {b.judul}
                      </p>

                      {b.cuplikan && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {b.cuplikan}
                        </p>
                      )}
                      {b.catatanAnalisis && (
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          Catatan: {b.catatanAnalisis}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {canManage && (
                        <button
                          type="button"
                          disabled={reanalyzingId === b.id}
                          onClick={() => handleReanalyzeItemNlp(b)}
                          aria-label="Analisis ulang NLP"
                          title="Analisis ulang sentimen dengan NLP otomatis"
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E5EAF1] bg-white text-pintu-ink transition hover:bg-slate-50 disabled:opacity-60 sm:min-h-[34px] sm:min-w-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-pintu-accent-dark dark:hover:bg-[#1B355C]"
                        >
                          {reanalyzingId === b.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#E5EAF1] bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:min-h-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-200 dark:hover:bg-[#1B355C]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Baca
                        </a>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => openCreateKonten(todayWib, b)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-2.5 text-xs font-medium text-pintu-ink transition hover:bg-slate-100 sm:min-h-[34px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-pintu-accent-dark dark:hover:bg-[#173056]"
                        >
                          <CalendarDays className="h-3.5 w-3.5" />
                          Jadikan Konten
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditBerita(b)}
                        aria-label="Ubah berita"
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E5EAF1] bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 sm:min-h-[34px] sm:min-w-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-300 dark:hover:bg-[#1B355C]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingBerita(b)}
                        aria-label="Hapus berita"
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E5EAF1] bg-white text-rose-600 transition hover:bg-rose-50 sm:min-h-[34px] sm:min-w-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-rose-400 dark:hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {filteredBerita.length > 8 && (
            <div className="border-t border-[#E5EAF1] px-4 py-3 sm:px-5 dark:border-[#243B61]">
              <PaginationControls
                pageSize={8}
                page={pagedBerita.safePage}
                totalPages={pagedBerita.totalPages}
                totalItems={filteredBerita.length}
                onPageChange={setBeritaPage}
              />
            </div>
          )}
        </section>
      )}

      {/* TAB 3: KALENDER KONTEN BULANAN */}
      {canManage && activeTab === 'kalender' && (
        <div className="space-y-4">
          {pendingUsulanRecords.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-indigo-200 bg-indigo-50/70 dark:border-indigo-900/70 dark:bg-indigo-950/30">
              <div className="flex flex-col gap-2 border-b border-indigo-200/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-indigo-900/60">
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <span>
                    {pendingUsulanRecords.length} usulan konten dari Sekretaris Pimpinan menunggu tinjauan
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCalendarMonth(pendingUsulanRecords[0].tanggalRencana.slice(0, 7));
                    setKontenStatusFilter('Usulan');
                    setCalendarDisplayMode('list');
                  }}
                  className="self-start text-xs font-semibold text-indigo-700 hover:underline sm:self-auto dark:text-indigo-300"
                >
                  Filter Usulan
                </button>
              </div>
              <div className="divide-y divide-indigo-200/60 dark:divide-indigo-900/50">
                {pendingUsulanRecords.slice(0, 5).map((u) => {
                  const safeBahan = sanitizeMediaHttpUrl(u.tautanBahan);
                  return (
                    <div
                      key={u.id}
                      className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {u.judul}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {u.pengusulNama || u.createdBy}
                          {u.pengusulUnit ? ` (${u.pengusulUnit})` : ''} · {u.kanal} ·{' '}
                          <span className="font-mono-tabular">{formatTanggalIndo(u.tanggalRencana)}</span>
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {safeBahan && (
                          <a
                            href={safeBahan}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-indigo-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:min-h-[32px] dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-200"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            Bahan
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={savingKonten}
                          onClick={() => handleScheduleUsulan(u)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-pintu-primary px-2.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-60 sm:min-h-[32px]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Jadwalkan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRevisionKonten(u);
                            setRevisionNote(u.catatanRevisi || '');
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 sm:min-h-[32px] dark:border-rose-900/60 dark:bg-[#0F1F38] dark:text-rose-300"
                        >
                          Minta Revisi
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

        <section className="overflow-hidden rounded-2xl border border-[#E5EAF1] bg-white dark:border-[#243B61] dark:bg-[#0F1F38]">
          {/* Toolbar bulan & filter */}
          <div className="flex flex-col gap-3 border-b border-[#E5EAF1] p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61]">
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center rounded-xl bg-[#F3F5F9] p-1 dark:bg-[#0A162B]">
                <button
                  type="button"
                  onClick={() => setCalendarMonth((m) => shiftMonthKey(m, -1))}
                  aria-label="Bulan sebelumnya"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white dark:text-slate-300 dark:hover:bg-[#173056]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[126px] px-2 text-center text-xs font-semibold text-slate-900 dark:text-white">
                  {formatMonthLabelIndo(calendarMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => setCalendarMonth((m) => shiftMonthKey(m, 1))}
                  aria-label="Bulan berikutnya"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white dark:text-slate-300 dark:hover:bg-[#173056]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                {monthKonten.length} konten
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={kontenStatusFilter}
                onChange={(e) => setKontenStatusFilter(e.target.value as 'Semua' | KontenStatus)}
                aria-label="Filter status konten"
                className="min-h-[40px] rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 sm:min-h-[36px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              >
                <option value="Semua">Semua Status</option>
                {KONTEN_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <div className="hidden items-center rounded-xl bg-[#F3F5F9] p-1 md:inline-flex dark:bg-[#0A162B]">
                <button
                  type="button"
                  onClick={() => setCalendarDisplayMode('grid')}
                  aria-label="Tampilan kalender"
                  className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                    calendarDisplayMode === 'grid'
                      ? 'bg-white text-pintu-ink shadow-xs dark:bg-[#173056] dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-300'
                  }`}
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Kalender
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarDisplayMode('list')}
                  aria-label="Tampilan daftar"
                  className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                    calendarDisplayMode === 'list'
                      ? 'bg-white text-pintu-ink shadow-xs dark:bg-[#173056] dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-300'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  Daftar
                </button>
              </div>
            </div>
          </div>

          {/* Desktop Calendar Grid */}
          {calendarDisplayMode === 'grid' && (
            <div className="hidden md:block">
              <div className="grid grid-cols-7 border-b border-[#E5EAF1] bg-[#F8FAFC] dark:border-[#243B61] dark:bg-[#0A162B]">
                {DAY_HEADERS.map((dh) => (
                  <div
                    key={dh}
                    className="py-2 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    {dh}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
                {calendarCells.map((cell) => {
                  const items = kontenByDate.get(cell.dateIso) || [];
                  const isToday = cell.dateIso === todayWib;
                  return (
                    <div
                      key={cell.dateIso}
                      className={`group flex min-h-[112px] flex-col p-1.5 transition ${
                        cell.inMonth
                          ? 'bg-white dark:bg-[#0F1F38]'
                          : 'bg-slate-50/70 opacity-60 dark:bg-[#0A162B]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between px-1">
                        <span
                          className={`font-mono-tabular inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs font-semibold ${
                            isToday
                              ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {cell.day}
                        </span>
                        <button
                          type="button"
                          onClick={() => openCreateKonten(cell.dateIso)}
                          aria-label={`Tambah konten pada ${formatTanggalIndo(cell.dateIso)}`}
                          className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-slate-100 hover:text-pintu-ink dark:hover:bg-[#173056]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-1 space-y-1">
                        {items.slice(0, 3).map((it) => (
                          <button
                            key={it.id}
                            type="button"
                            onClick={() => openEditKonten(it)}
                            className="flex w-full items-start gap-1.5 rounded-lg bg-[#F3F5F9] px-1.5 py-1 text-left transition hover:bg-slate-200/80 dark:bg-[#152A4A] dark:hover:bg-[#1D3860]"
                          >
                            <span
                              className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${KONTEN_STATUS_DOT_CLASS[it.status]}`}
                            />
                            <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-800 dark:text-slate-100">
                              {it.judul}
                            </span>
                          </button>
                        ))}
                        {items.length > 3 && (
                          <button
                            type="button"
                            onClick={() => setCalendarDisplayMode('list')}
                            className="px-1.5 text-[10px] font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                          >
                            +{items.length - 3} lainnya
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chronological List (always on mobile PWA, and toggleable on desktop) */}
          <div className={calendarDisplayMode === 'grid' ? 'md:hidden' : ''}>
            {monthKonten.length === 0 ? (
              <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
                <CalendarDays className="h-7 w-7 text-slate-300 dark:text-slate-600" />
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Belum ada rencana konten pada {formatMonthLabelIndo(calendarMonth)}.
                </p>
                <button
                  type="button"
                  onClick={() => openCreateKonten(`${calendarMonth}-01`)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Rencana Konten
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#E5EAF1] dark:divide-[#243B61]">
                {monthKonten.map((k) => {
                  const linked = k.linkedBeritaId ? beritaById.get(k.linkedBeritaId) : undefined;
                  const safeBahan = sanitizeMediaHttpUrl(k.tautanBahan);
                  const safePub = sanitizeMediaHttpUrl(k.tautanPublikasi);
                  return (
                    <div
                      key={k.id}
                      className="flex flex-col gap-2.5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <span className={`h-2 w-2 rounded-full ${KONTEN_STATUS_DOT_CLASS[k.status]}`} />
                            <span className={KONTEN_STATUS_TEXT_CLASS[k.status]}>{k.status}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{formatTanggalIndo(k.tanggalRencana)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700 dark:text-slate-200">{k.kanal}</span>
                        </div>
                        <p className="mt-0.5 text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                          {k.judul}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                          {k.pengusulNama ? (
                            <>
                              Usulan oleh <span className="font-medium">{k.pengusulNama}</span>
                              {k.pengusulUnit ? ` (${k.pengusulUnit})` : ''} ·{' '}
                            </>
                          ) : null}
                          PIC: <span className="font-medium">{k.picNama}</span>
                          {k.picUnit ? ` (${k.picUnit})` : ''}
                        </p>
                        {linked && (
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                            Terkait berita: {linked.judul}
                          </p>
                        )}
                        {k.catatanRevisi && (
                          <p className="mt-1 text-[11px] text-rose-700 dark:text-rose-300">
                            Catatan revisi: {k.catatanRevisi}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {safeBahan && (
                          <a
                            href={safeBahan}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#E5EAF1] bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:min-h-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-200"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            Bahan
                          </a>
                        )}
                        {k.status === 'Usulan' && (
                          <>
                            <button
                              type="button"
                              disabled={savingKonten}
                              onClick={() => handleScheduleUsulan(k)}
                              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-pintu-primary px-2.5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-60 sm:min-h-[34px]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Jadwalkan
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRevisionKonten(k);
                                setRevisionNote(k.catatanRevisi || '');
                              }}
                              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 sm:min-h-[34px] dark:border-rose-900/60 dark:bg-[#152A4A] dark:text-rose-300"
                            >
                              Minta Revisi
                            </button>
                          </>
                        )}
                        {safePub && (
                          <a
                            href={safePub}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#E5EAF1] bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:min-h-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-200"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Tayang
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditKonten(k)}
                          aria-label="Ubah rencana konten"
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E5EAF1] bg-white text-slate-600 transition hover:bg-slate-50 sm:min-h-[34px] sm:min-w-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-slate-300"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingKonten(k)}
                          aria-label="Hapus rencana konten"
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E5EAF1] bg-white text-rose-600 transition hover:bg-rose-50 sm:min-h-[34px] sm:min-w-[34px] dark:border-[#243B61] dark:bg-[#152A4A] dark:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
        </div>
      )}

      {/* MODAL REKAM / UBAH BERITA HYBRID (2-Langkah Bottom Sheet) */}
      <ModalShell
        open={beritaModalOpen}
        onClose={() => setBeritaModalOpen(false)}
        title={editingBerita ? 'Ubah Kliping Berita' : 'Rekam & Analisis Berita Media'}
        subtitle={
          beritaStep === 0
            ? 'Masukkan identitas dan ringkasan berita terlebih dahulu.'
            : 'Tinjau analisis sentimen otomatis, topik, dan tingkat risiko.'
        }
        maxWidthClass="max-w-2xl"
        stickyHeaderExtra={
          <FormStepper
            steps={[
              { id: 'sumber', label: 'Sumber & Isi Berita', shortLabel: 'Sumber & Isi' },
              { id: 'analisis', label: 'Sentimen & Risiko', shortLabel: 'Analisis' },
            ]}
            currentStep={beritaStep}
            onStepChange={(next) => setBeritaStep(next)}
            allowJump={Boolean(editingBerita)}
            maxUnlockedStep={beritaMaxStep}
          />
        }
        footer={
          <div className="flex items-center justify-between gap-2">
            {beritaStep > 0 ? (
              <button
                type="button"
                onClick={() => setBeritaStep(0)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#DCE3EE] bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#132645]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Kembali
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setBeritaModalOpen(false)}
                className="min-h-[42px] rounded-xl border border-[#DCE3EE] bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:min-h-[38px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#132645]"
              >
                Batal
              </button>
            )}

            <div className="flex items-center gap-2">
              {editingBerita && beritaStep === 0 && (
                <button
                  type="submit"
                  form="form-berita-media"
                  disabled={savingBerita}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-pintu-primary/30 bg-pintu-primary/8 px-3.5 text-xs font-semibold text-pintu-ink transition hover:bg-pintu-primary/15 disabled:opacity-60 sm:min-h-[38px] dark:border-pintu-accent/40 dark:bg-pintu-accent/15 dark:text-pintu-accent-dark"
                >
                  {savingBerita ? 'Menyimpan...' : 'Simpan'}
                </button>
              )}

              {beritaStep === 0 ? (
                <button
                  type="button"
                  onClick={handleNextBeritaStep}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-pintu-primary px-5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[38px]"
                >
                  <span>Lanjut Analisis</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="submit"
                  form="form-berita-media"
                  disabled={savingBerita}
                  className="min-h-[42px] rounded-xl bg-pintu-primary px-5 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-60 sm:min-h-[38px]"
                >
                  {savingBerita
                    ? 'Menyimpan...'
                    : editingBerita
                      ? 'Simpan Perubahan'
                      : 'Simpan Berita'}
                </button>
              )}
            </div>
          </div>
        }
      >
        <form id="form-berita-media" onSubmit={handleSaveBerita} className="space-y-4">
          {beritaStep === 0 && (
            <div className="space-y-4">
              <div>
                <label className={FORM_LABEL_CLASS}>
                  Judul Berita <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={bJudul}
                  onChange={(e) => setBJudul(e.target.value)}
                  placeholder="Contoh: Realisasi APBN Lampung Tumbuh Positif pada Triwulan IV"
                  className={FORM_INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className={FORM_LABEL_CLASS}>
                    Sumber / Nama Media <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={bSumber}
                    onChange={(e) => setBSumber(e.target.value)}
                    placeholder="Contoh: Tribun Lampung, Radar Lampung"
                    className={FORM_INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className={FORM_LABEL_CLASS}>
                    Tanggal Terbit <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={bTanggal}
                    onChange={(e) => setBTanggal(e.target.value)}
                    className={`font-mono-tabular ${FORM_INPUT_CLASS}`}
                  />
                </div>
              </div>

              <div>
                <label className={FORM_LABEL_CLASS}>Link Berita (Opsional)</label>
                <input
                  type="url"
                  value={bLink}
                  onChange={(e) => setBLink(e.target.value)}
                  placeholder="https://..."
                  className={FORM_INPUT_CLASS}
                />
              </div>

              <div>
                <label className={FORM_LABEL_CLASS}>
                  Cuplikan / Ringkasan Isi Berita (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={bCuplikan}
                  onChange={(e) => setBCuplikan(e.target.value)}
                  placeholder="Tempel paragraf inti atau ringkasan berita agar pemetaan sentimen lebih akurat..."
                  className={FORM_TEXTAREA_CLASS}
                />
              </div>
            </div>
          )}

          {beritaStep === 1 && (
            <div className="space-y-4">
              {/* Compact preview of Step 1 */}
              <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-3.5 py-2.5 text-xs dark:border-[#243B61] dark:bg-[#0A162B]">
                <p className="line-clamp-2 font-semibold text-slate-900 dark:text-white">
                  {bJudul || '(Tanpa judul)'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {bSumber || '-'} · <span className="font-mono-tabular">{bTanggal}</span>
                </p>
              </div>

              {/* Panel Pemrosesan NLP Otomatis + Koreksi Manual */}
              <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3.5 dark:border-[#243B61] dark:bg-[#0A162B]">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <Sparkles className="h-3.5 w-3.5 text-pintu-ink dark:text-pintu-accent-dark" />
                      Analisis Sentimen NLP
                    </span>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {isManualOverride
                        ? `Dikoreksi manual (otomatis: ${autoSentiment})`
                        : nlpResult
                          ? `${nlpResult.metodeAnalisis === 'NLP' ? 'NLP Otomatis' : 'Kata Kunci Lokal'} · Keyakinan ${nlpResult.confidence}%`
                          : `Pratinjau lokal: ${liveAnalysis.sentiment}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={nlpLoading || !canRunNlp}
                    onClick={handleRunModalNlp}
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-pintu-primary px-3 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-55 sm:min-h-[34px] dark:bg-pintu-accent dark:text-pintu-on-accent"
                  >
                    {nlpLoading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Menganalisis...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        Analisis NLP Otomatis
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {nlpResult ? nlpResult.reason : liveAnalysis.reason}
                </p>
                {nlpResult?.suggestedAction && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5EAF1] bg-white px-2.5 py-2 text-[11px] dark:border-[#243B61] dark:bg-[#0F1F38]">
                    <span className="min-w-0 flex-1 text-slate-600 dark:text-slate-300">
                      <strong className="font-semibold text-slate-800 dark:text-slate-100">
                        Saran:
                      </strong>{' '}
                      {nlpResult.suggestedAction}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBCatatan(nlpResult.suggestedAction)}
                      className="shrink-0 font-semibold text-pintu-ink hover:underline dark:text-pintu-accent-dark"
                    >
                      Pakai Saran
                    </button>
                  </div>
                )}
                {nlpResult?.fallbackReason && (
                  <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                    {nlpResult.fallbackReason}
                  </p>
                )}

                <div className="mt-3">
                  <span className={FORM_LABEL_CLASS}>Sentimen Akhir</span>
                  <SegmentedChoice<MediaSentiment>
                    ariaLabel="Sentimen Akhir"
                    value={effectiveSentimen}
                    onChange={(val) => setBSentimenOverride(val)}
                    options={MEDIA_SENTIMENTS.map((s) => ({
                      value: s,
                      label: s,
                      dotClass: SENTIMENT_DOT_CLASS[s],
                    }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className={FORM_LABEL_CLASS}>Topik Berita</label>
                  <select
                    value={effectiveTopik}
                    onChange={(e) => setBTopikOverride(e.target.value as MediaTopic)}
                    className={FORM_SELECT_CLASS}
                  >
                    {MEDIA_TOPICS.map((tp) => (
                      <option key={tp} value={tp}>
                        {tp}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className={FORM_LABEL_CLASS}>Tingkat Risiko</span>
                  <SegmentedChoice<MediaRiskLevel>
                    ariaLabel="Tingkat Risiko"
                    value={effectiveRisiko}
                    onChange={(val) => setBRisikoOverride(val)}
                    options={MEDIA_RISK_LEVELS.map((rk) => ({
                      value: rk,
                      label: rk,
                      activeClass:
                        rk === 'Tinggi'
                          ? 'border-rose-600 bg-rose-600 text-white shadow-xs dark:border-rose-500 dark:bg-rose-500'
                          : rk === 'Sedang'
                            ? 'border-amber-500 bg-amber-500 text-white shadow-xs dark:border-amber-400 dark:bg-amber-400 dark:text-slate-950'
                            : 'border-emerald-600 bg-emerald-600 text-white shadow-xs dark:border-emerald-500 dark:bg-emerald-500',
                    }))}
                  />
                </div>
              </div>

              <div>
                <label className={FORM_LABEL_CLASS}>
                  Catatan Analisis / Tindak Lanjut Humas (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={bCatatan}
                  onChange={(e) => setBCatatan(e.target.value)}
                  placeholder="Ringkasan respons atau alasan koreksi sentimen..."
                  className={FORM_TEXTAREA_CLASS}
                />
              </div>
            </div>
          )}
        </form>
      </ModalShell>

      {/* MODAL TAMBAH / UBAH RENCANA KONTEN (terhubung Data Pegawai) */}
      <ModalShell
        open={kontenModalOpen}
        onClose={() => setKontenModalOpen(false)}
        title={editingKonten ? 'Ubah Rencana Konten' : 'Tambah Rencana Konten'}
        subtitle="Rencana pembuatan konten bulanan dengan PIC terhubung langsung ke Data Pegawai."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveKonten} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Judul / Tema Konten <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={kJudul}
              onChange={(e) => setKJudul(e.target.value)}
              placeholder="Contoh: Infografis Realisasi TKD Provinsi Lampung"
              className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-sm text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                Kanal
              </label>
              <select
                value={kKanal}
                onChange={(e) => setKKanal(e.target.value as KontenChannel)}
                className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-sm text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
              >
                {KONTEN_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                Tanggal Rencana <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={kTanggal}
                onChange={(e) => setKTanggal(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-sm text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                Status
              </label>
              <select
                value={kStatus}
                onChange={(e) => setKStatus(e.target.value as KontenStatus)}
                className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-sm text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
              >
                {KONTEN_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <PegawaiSelectField
              label="PIC Pembuatan Konten"
              required
              pegawaiList={pegawaiList}
              value={kPicPegawaiId}
              onChange={handleSelectPicPegawai}
              onEmptyAction={() => setActiveMenu('kehadiran-pegawai')}
              emptyOptionLabel="-- Pilih PIC dari Data Pegawai --"
            />
            {kPicNama && !kPicPegawaiId && (
              <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                PIC sebelumnya: {kPicNama} (belum tertaut Data Pegawai).
              </p>
            )}
          </div>

          {beritaRecords.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                Terkait Kliping Berita (Opsional)
              </label>
              <select
                value={kLinkedBeritaId}
                onChange={(e) => setKLinkedBeritaId(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
              >
                <option value="">-- Tidak terhubung ke berita tertentu --</option>
                {beritaRecords.slice(0, 50).map((b) => (
                  <option key={b.id} value={b.id}>
                    [{b.sentimenFinal}] {b.judul.slice(0, 72)} ({b.sumberMedia})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Catatan / Konsep Konten
            </label>
            <textarea
              rows={2}
              value={kCatatan}
              onChange={(e) => setKCatatan(e.target.value)}
              placeholder="Ringkasan pesan utama, format visual, atau narasi..."
              className="w-full rounded-xl border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Tautan Bahan (Google Drive / SharePoint / Canva)
            </label>
            <input
              type="url"
              value={kTautanBahan}
              onChange={(e) => setKTautanBahan(e.target.value)}
              placeholder="https://drive.google.com/..."
              className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-sm text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
            />
          </div>

          {(kStatus === 'Perlu Revisi' || Boolean(kCatatanRevisi)) && (
            <div>
              <label className="mb-1 block text-xs font-medium text-rose-700 dark:text-rose-300">
                Catatan Revisi untuk Pengusul
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={kCatatanRevisi}
                onChange={(e) => setKCatatanRevisi(e.target.value)}
                placeholder="Jelaskan revisi foto, caption, atau informasi yang dibutuhkan..."
                className="w-full rounded-xl border border-rose-200 bg-rose-50/50 px-3 py-2 text-sm text-slate-900 dark:border-rose-900/60 dark:bg-rose-950/20 dark:text-white"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Tautan Publikasi (jika sudah tayang)
            </label>
            <input
              type="url"
              value={kLinkPublikasi}
              onChange={(e) => setKLinkPublikasi(e.target.value)}
              placeholder="https://..."
              className="min-h-[42px] w-full rounded-xl border border-[#E5EAF1] bg-white px-3 text-sm text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
            <button
              type="button"
              onClick={() => setKontenModalOpen(false)}
              className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingKonten}
              className="min-h-[40px] rounded-xl bg-pintu-primary px-4 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-60"
            >
              {savingKonten ? 'Menyimpan...' : editingKonten ? 'Simpan Perubahan' : 'Simpan Konten'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* KONFIRMASI HAPUS BERITA */}
      <ModalShell
        open={Boolean(deletingBerita)}
        onClose={() => setDeletingBerita(null)}
        title="Hapus Kliping Berita"
        subtitle={deletingBerita?.judul}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Data berita dari <strong>{deletingBerita?.sumberMedia}</strong> akan dihapus permanen dari analisis media.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeletingBerita(null)}
              className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-xs font-semibold text-slate-700 dark:border-[#243B61] dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={savingBerita}
              onClick={handleDeleteBerita}
              className="min-h-[40px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {savingBerita ? 'Menghapus...' : 'Hapus'}
            </button>
          </div>
        </div>
      </ModalShell>

      {/* KONFIRMASI HAPUS KONTEN */}
      <ModalShell
        open={Boolean(deletingKonten)}
        onClose={() => setDeletingKonten(null)}
        title="Hapus Rencana Konten"
        subtitle={deletingKonten?.judul}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Rencana konten pada tanggal <strong>{deletingKonten ? formatTanggalIndo(deletingKonten.tanggalRencana) : ''}</strong> akan dihapus dari kalender.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeletingKonten(null)}
              className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-xs font-semibold text-slate-700 dark:border-[#243B61] dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={savingKonten}
              onClick={handleDeleteKonten}
              className="min-h-[40px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {savingKonten ? 'Menghapus...' : 'Hapus'}
            </button>
          </div>
        </div>
      </ModalShell>

      {/* MODAL MINTA REVISI USULAN KONTEN */}
      <ModalShell
        open={Boolean(revisionKonten)}
        onClose={() => {
          setRevisionKonten(null);
          setRevisionNote('');
        }}
        title="Minta Revisi Usulan Konten"
        subtitle={revisionKonten?.judul}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRequestRevision} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Catatan Revisi untuk {revisionKonten?.pengusulNama || 'Pengusul'}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={3}
              required
              maxLength={1000}
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
              placeholder="Contoh: Mohon lengkapi foto resolusi tinggi dan cantumkan nama narasumber pada caption."
              className="w-full rounded-xl border border-[#E5EAF1] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setRevisionKonten(null);
                setRevisionNote('');
              }}
              className="min-h-[40px] rounded-xl border border-[#E5EAF1] px-4 text-xs font-semibold text-slate-700 dark:border-[#243B61] dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingKonten}
              className="min-h-[40px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {savingKonten ? 'Mengirim...' : 'Kirim Permintaan Revisi'}
            </button>
          </div>
        </form>
      </ModalShell>

      <GoogleAlertsImportModal
        open={rssModalOpen}
        onClose={() => setRssModalOpen(false)}
        feeds={snapshot.config.googleAlertsRssFeeds || []}
        existingRecords={beritaRecords}
        token={token}
        createdBy={currentUser?.nama || (isAdmin ? 'Admin' : 'Pelaksana TURT')}
        canManageKeywords={isAdmin || canManage}
        canRunNlp={canManage}
        onOpenManageKeywords={() => {
          setRssSettingsModalOpen(true);
        }}
        onImport={async (newRecords) => {
          await performAction('updateConfig', {
            mediaBeritaRecords: [...newRecords, ...beritaRecords],
          });
          setActiveTab('kliping');
        }}
        onNotify={notify}
      />

      <ModalShell
        open={rssSettingsModalOpen}
        onClose={() => setRssSettingsModalOpen(false)}
        title="Kelola Kata Kunci Google Alerts RSS"
        maxWidthClass="max-w-5xl"
      >
        <GoogleAlertsRssSettings canManage={isAdmin || canManage} />
      </ModalShell>
    </div>
  );
};
