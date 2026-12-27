import type {
  GoogleAlertsRssFeed,
  KontenChannel,
  KontenRencanaRecord,
  KontenStatus,
  MediaAiNarrativeRecommendation,
  MediaAiNarrativeRecord,
  MediaBeritaRecord,
  MediaRiskLevel,
  MediaRssAutoSyncConfig,
  MediaRssSyncIntervalHours,
  MediaSentiment,
  MediaTopic,
} from '../types/pintu.ts';

export const MEDIA_SENTIMENTS: MediaSentiment[] = ['Positif', 'Netral', 'Negatif'];
export const MEDIA_RISK_LEVELS: MediaRiskLevel[] = ['Rendah', 'Sedang', 'Tinggi'];
export const MEDIA_TOPICS: MediaTopic[] = [
  'APBN & TKD',
  'KUR & UMi',
  'Kinerja Layanan',
  'Opini & RCE',
  'Isu & Keluhan',
  'Lainnya',
];
export const KONTEN_CHANNELS: KontenChannel[] = [
  'Instagram',
  'TikTok',
  'YouTube',
  'Website',
  'Press Release',
  'Lainnya',
];
export const KONTEN_STATUSES: KontenStatus[] = [
  'Usulan',
  'Perlu Revisi',
  'Rencana',
  'Produksi',
  'Review',
  'Tayang',
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const POSITIVE_KEYWORDS = [
  'apresiasi',
  'berhasil',
  'capai',
  'capaian',
  'cepat',
  'cair',
  'dukung',
  'efektif',
  'efisien',
  'inovasi',
  'kinerja baik',
  'komitmen',
  'kuat',
  'lancar',
  'maju',
  'maksimal',
  'membantu',
  'meningkat',
  'naik',
  'optimal',
  'penghargaan',
  'positif',
  'prestasi',
  'prima',
  'pulih',
  'realisasi tinggi',
  'rekor',
  'sehat',
  'sinergi',
  'solid',
  'sukses',
  'surplus',
  'terbaik',
  'terjaga',
  'transparan',
  'tumbuh',
  'unggul',
  'wajar tanpa pengecualian',
  'wtp',
  'zona integritas',
  'wbk',
  'wbbm',
];

const NEGATIVE_KEYWORDS = [
  'antre',
  'bocor',
  'defisit',
  'dugaan',
  'gagal',
  'gangguan',
  'gratifikasi',
  'hambat',
  'isu miring',
  'kecam',
  'kecewa',
  'keluhan',
  'keterlambatan',
  'komplain',
  'korupsi',
  'kritis',
  'lambat',
  'lesu',
  'macet',
  'mandek',
  'masalah',
  'menurun',
  'merugi',
  'molor',
  'negatif',
  'penurunan',
  'peringatan',
  'polemik',
  'protes',
  'pungli',
  'rendah',
  'risiko tinggi',
  'rugi',
  'sanksi',
  'seret',
  'sulit',
  'teguran',
  'temuan',
  'terhambat',
  'terlambat',
  'terpangkas',
  'terkendala',
  'turun',
  'tidak transparan',
];

const TOPIC_RULES: Array<{ topic: MediaTopic; keywords: string[] }> = [
  {
    topic: 'Isu & Keluhan',
    keywords: ['keluhan', 'protes', 'komplain', 'pungli', 'dugaan', 'gratifikasi', 'korupsi', 'polemik', 'teguran', 'sanksi'],
  },
  {
    topic: 'KUR & UMi',
    keywords: ['kur', 'umi', 'ultra mikro', 'umkm', 'pembiayaan', 'debitur', 'kredit usaha'],
  },
  {
    topic: 'APBN & TKD',
    keywords: ['apbn', 'tkd', 'dana desa', 'dak', 'dau', 'dbh', 'dipa', 'belanja negara', 'transfer ke daerah', 'realisasi anggaran', 'pendapatan negara'],
  },
  {
    topic: 'Opini & RCE',
    keywords: ['rce', 'alco', 'kfr', 'fiskal regional', 'opini', 'inflasi', 'ekonomi lampung', 'pertumbuhan ekonomi', 'pdrb'],
  },
  {
    topic: 'Kinerja Layanan',
    keywords: ['layanan', 'ikpa', 'kppn', 'djpb', 'penghargaan', 'wtp', 'wbk', 'wbbm', 'zona integritas', 'asistensi', 'bimtek', 'sosialisasi'],
  },
];

export interface SentimentSuggestion {
  sentiment: MediaSentiment;
  riskLevel: MediaRiskLevel;
  suggestedTopic: MediaTopic;
  score: number;
  positiveHits: string[];
  negativeHits: string[];
  reason: string;
}

export function sanitizeMediaHttpUrl(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s || s === '-') return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function normalizeIsoDate(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (ISO_DATE_RE.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return s.slice(0, 10);
  return '';
}

function escapeRx(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findKeywordHits(text: string, list: string[]): string[] {
  const hits: string[] = [];
  for (const kw of list) {
    const rx = new RegExp(`(^|[^a-z0-9])${escapeRx(kw)}([^a-z0-9]|$)`, 'i');
    if (rx.test(text)) hits.push(kw);
  }
  return hits;
}

/**
 * Analisis sentimen hybrid deterministik untuk teks berita Bahasa Indonesia
 * (judul diberi bobot 2x dibanding cuplikan isi berita).
 * Hasil ini berupa rekomendasi awal yang tetap dapat dikoreksi oleh Pelaksana TURT.
 */
export function analyzeMediaSentiment(judul: string, cuplikan = ''): SentimentSuggestion {
  const cleanTitle = String(judul || '').toLowerCase();
  const cleanSnippet = String(cuplikan || '').toLowerCase();
  const combined = `${cleanTitle} ${cleanSnippet}`.trim();

  if (!combined) {
    return {
      sentiment: 'Netral',
      riskLevel: 'Rendah',
      suggestedTopic: 'Lainnya',
      score: 0,
      positiveHits: [],
      negativeHits: [],
      reason: 'Masukkan judul atau cuplikan berita untuk rekomendasi otomatis.',
    };
  }

  const posTitle = findKeywordHits(cleanTitle, POSITIVE_KEYWORDS);
  const posBody = findKeywordHits(cleanSnippet, POSITIVE_KEYWORDS);
  const negTitle = findKeywordHits(cleanTitle, NEGATIVE_KEYWORDS);
  const negBody = findKeywordHits(cleanSnippet, NEGATIVE_KEYWORDS);

  const positiveHits = Array.from(new Set([...posTitle, ...posBody]));
  const negativeHits = Array.from(new Set([...negTitle, ...negBody]));

  const score = posTitle.length * 2 + posBody.length - (negTitle.length * 2 + negBody.length);

  let sentiment: MediaSentiment = 'Netral';
  if (score >= 1) sentiment = 'Positif';
  else if (score <= -1) sentiment = 'Negatif';

  let riskLevel: MediaRiskLevel = 'Rendah';
  if (sentiment === 'Negatif') {
    const severeTerms = ['pungli', 'korupsi', 'gratifikasi', 'dugaan', 'protes', 'kecam', 'teguran', 'sanksi'];
    const hasSevere = negativeHits.some((h) => severeTerms.includes(h));
    if (hasSevere || negTitle.length >= 2 || score <= -3) riskLevel = 'Tinggi';
    else riskLevel = 'Sedang';
  } else if (sentiment === 'Netral' && negativeHits.length > 0) {
    riskLevel = 'Sedang';
  }

  let suggestedTopic: MediaTopic = 'Lainnya';
  let bestTopicHits = 0;
  for (const rule of TOPIC_RULES) {
    const count = findKeywordHits(combined, rule.keywords).length;
    if (count > bestTopicHits) {
      bestTopicHits = count;
      suggestedTopic = rule.topic;
    }
  }

  let reason = 'Tidak ditemukan kata kunci sentimen kuat; disarankan Netral.';
  if (sentiment === 'Positif') {
    reason = `Terdeteksi sinyal positif (${positiveHits.slice(0, 4).join(', ')}).`;
  } else if (sentiment === 'Negatif') {
    reason = `Terdeteksi sinyal negatif (${negativeHits.slice(0, 4).join(', ')}).`;
  } else if (positiveHits.length > 0 && negativeHits.length > 0) {
    reason = `Nada berimbang antara positif (${positiveHits.slice(0, 2).join(', ')}) dan negatif (${negativeHits.slice(0, 2).join(', ')}).`;
  }

  return {
    sentiment,
    riskLevel,
    suggestedTopic,
    score,
    positiveHits,
    negativeHits,
    reason,
  };
}

export function sanitizeMediaBeritaRecords(raw: unknown): MediaBeritaRecord[] {
  if (!Array.isArray(raw)) return [];
  const map = new Map<string, MediaBeritaRecord>();
  for (let i = 0; i < raw.length; i++) {
    const it = raw[i];
    if (!it || typeof it !== 'object') continue;
    const obj = it as Partial<MediaBeritaRecord>;
    const judul = String(obj.judul || '').trim().slice(0, 280);
    const sumberMedia = String(obj.sumberMedia || '').trim().slice(0, 120);
    const tanggal = normalizeIsoDate(obj.tanggal);
    if (!judul || !sumberMedia || !tanggal) continue;
    const id = String(obj.id || `MED-${i + 1}`).trim().slice(0, 80);
    const linkBerita = sanitizeMediaHttpUrl(obj.linkBerita);
    const cuplikan = String(obj.cuplikan || '').trim().slice(0, 2000);
    const topik: MediaTopic = MEDIA_TOPICS.includes(obj.topik as MediaTopic)
      ? (obj.topik as MediaTopic)
      : 'Lainnya';
    const sentimenOtomatis: MediaSentiment = MEDIA_SENTIMENTS.includes(obj.sentimenOtomatis as MediaSentiment)
      ? (obj.sentimenOtomatis as MediaSentiment)
      : analyzeMediaSentiment(judul, cuplikan).sentiment;
    const sentimenFinal: MediaSentiment = MEDIA_SENTIMENTS.includes(obj.sentimenFinal as MediaSentiment)
      ? (obj.sentimenFinal as MediaSentiment)
      : sentimenOtomatis;
    const tingkatRisiko: MediaRiskLevel = MEDIA_RISK_LEVELS.includes(obj.tingkatRisiko as MediaRiskLevel)
      ? (obj.tingkatRisiko as MediaRiskLevel)
      : sentimenFinal === 'Negatif'
        ? 'Sedang'
        : 'Rendah';
    const catatanAnalisis = String(obj.catatanAnalisis || '').trim().slice(0, 1000);
    const createdBy = String(obj.createdBy || '').trim().slice(0, 120);
    const metodeAnalisis: 'NLP' | 'Lokal' | undefined =
      obj.metodeAnalisis === 'NLP' || obj.metodeAnalisis === 'Lokal' ? obj.metodeAnalisis : undefined;
    const rawConf = Number(obj.skorKeyakinan);
    const skorKeyakinan =
      obj.skorKeyakinan !== undefined && Number.isFinite(rawConf)
        ? Math.max(0, Math.min(100, Math.round(rawConf)))
        : undefined;

    map.set(id, {
      id,
      judul,
      sumberMedia,
      tanggal,
      ...(linkBerita ? { linkBerita } : {}),
      ...(cuplikan ? { cuplikan } : {}),
      topik,
      sentimenOtomatis,
      sentimenFinal,
      dikoreksiManual: Boolean(obj.dikoreksiManual) || sentimenFinal !== sentimenOtomatis,
      tingkatRisiko,
      ...(catatanAnalisis ? { catatanAnalisis } : {}),
      ...(metodeAnalisis ? { metodeAnalisis } : {}),
      ...(skorKeyakinan !== undefined ? { skorKeyakinan } : {}),
      ...(createdBy ? { createdBy } : {}),
      updatedAt: String(obj.updatedAt || new Date().toISOString()),
    });
  }
  return Array.from(map.values()).sort(
    (a, b) => b.tanggal.localeCompare(a.tanggal) || b.updatedAt.localeCompare(a.updatedAt),
  );
}

export function sanitizeKontenRencanaRecords(raw: unknown): KontenRencanaRecord[] {
  if (!Array.isArray(raw)) return [];
  const map = new Map<string, KontenRencanaRecord>();
  for (let i = 0; i < raw.length; i++) {
    const it = raw[i];
    if (!it || typeof it !== 'object') continue;
    const obj = it as Partial<KontenRencanaRecord>;
    const judul = String(obj.judul || '').trim().slice(0, 240);
    const tanggalRencana = normalizeIsoDate(obj.tanggalRencana);
    const picNama = String(obj.picNama || '').trim().slice(0, 140);
    if (!judul || !tanggalRencana || !picNama) continue;
    const id = String(obj.id || `KTN-${i + 1}`).trim().slice(0, 80);
    const kanal: KontenChannel = KONTEN_CHANNELS.includes(obj.kanal as KontenChannel)
      ? (obj.kanal as KontenChannel)
      : 'Instagram';
    const status: KontenStatus = KONTEN_STATUSES.includes(obj.status as KontenStatus)
      ? (obj.status as KontenStatus)
      : 'Rencana';
    const picPegawaiId = String(obj.picPegawaiId || '').trim().slice(0, 80);
    const picNip = String(obj.picNip || '').trim().slice(0, 40);
    const picUnit = String(obj.picUnit || '').trim().slice(0, 160);
    const linkedBeritaId = String(obj.linkedBeritaId || '').trim().slice(0, 80);
    const linkedAgendaId = String(obj.linkedAgendaId || '').trim().slice(0, 80);
    const tautanBahan = sanitizeMediaHttpUrl(obj.tautanBahan);
    const catatan = String(obj.catatan || '').trim().slice(0, 1500);
    const catatanRevisi = String(obj.catatanRevisi || '').trim().slice(0, 1000);
    const pengusulUserId = String(obj.pengusulUserId || '').trim().slice(0, 80);
    const pengusulNama = String(obj.pengusulNama || '').trim().slice(0, 140);
    const pengusulUnit = String(obj.pengusulUnit || '').trim().slice(0, 160);
    const tautanPublikasi = sanitizeMediaHttpUrl(obj.tautanPublikasi);
    const createdBy = String(obj.createdBy || '').trim().slice(0, 120);

    map.set(id, {
      id,
      judul,
      kanal,
      tanggalRencana,
      status,
      ...(picPegawaiId ? { picPegawaiId } : {}),
      picNama,
      ...(picNip ? { picNip } : {}),
      ...(picUnit ? { picUnit } : {}),
      ...(linkedBeritaId ? { linkedBeritaId } : {}),
      ...(linkedAgendaId ? { linkedAgendaId } : {}),
      ...(tautanBahan ? { tautanBahan } : {}),
      ...(catatan ? { catatan } : {}),
      ...(catatanRevisi ? { catatanRevisi } : {}),
      ...(pengusulUserId ? { pengusulUserId } : {}),
      ...(pengusulNama ? { pengusulNama } : {}),
      ...(pengusulUnit ? { pengusulUnit } : {}),
      ...(tautanPublikasi ? { tautanPublikasi } : {}),
      ...(createdBy ? { createdBy } : {}),
      updatedAt: String(obj.updatedAt || new Date().toISOString()),
    });
  }
  return Array.from(map.values()).sort(
    (a, b) => a.tanggalRencana.localeCompare(b.tanggalRencana) || a.judul.localeCompare(b.judul, 'id'),
  );
}

const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTH_FULL_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatMonthLabelIndo(monthKey: string, short = false): string {
  const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return 'Semua Periode';
  const year = m[1];
  const idx = Number(m[2]) - 1;
  if (idx < 0 || idx > 11) return monthKey;
  return `${short ? MONTH_SHORT_ID[idx] : MONTH_FULL_ID[idx]} ${year}`;
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export interface MediaMonthlyTrendPoint {
  monthKey: string;
  label: string;
  positif: number;
  netral: number;
  negatif: number;
  total: number;
}

export interface MediaDashboardStats {
  totalBerita: number;
  positifCount: number;
  netralCount: number;
  negatifCount: number;
  positifPct: number;
  netralPct: number;
  negatifPct: number;
  netSentimentScore: number; // -100..+100
  highRiskCount: number;
  correctedCount: number;
  topMedia: Array<{ name: string; count: number }>;
  topTopics: Array<{ topic: MediaTopic; count: number; negatifCount: number }>;
  negativeHighlights: MediaBeritaRecord[];
  trend6Months: MediaMonthlyTrendPoint[];
  kontenTotal: number;
  kontenByStatus: Record<KontenStatus, number>;
  kontenByChannel: Array<{ kanal: KontenChannel; count: number }>;
  kontenCompletionPct: number;
  upcomingKonten: KontenRencanaRecord[];
}

export function computeMediaDashboardStats(
  allBerita: MediaBeritaRecord[],
  allKonten: KontenRencanaRecord[],
  monthKey: string, // 'ALL' or 'YYYY-MM'
  todayWib: string,
): MediaDashboardStats {
  const scopedBerita =
    monthKey === 'ALL'
      ? allBerita
      : allBerita.filter((b) => b.tanggal.startsWith(`${monthKey}-`));
  const scopedKonten =
    monthKey === 'ALL'
      ? allKonten
      : allKonten.filter((k) => k.tanggalRencana.startsWith(`${monthKey}-`));

  let positifCount = 0;
  let netralCount = 0;
  let negatifCount = 0;
  let highRiskCount = 0;
  let correctedCount = 0;
  const mediaMap = new Map<string, number>();
  const topicMap = new Map<MediaTopic, { count: number; negatifCount: number }>();

  for (const b of scopedBerita) {
    if (b.sentimenFinal === 'Positif') positifCount += 1;
    else if (b.sentimenFinal === 'Negatif') negatifCount += 1;
    else netralCount += 1;
    if (b.tingkatRisiko === 'Tinggi') highRiskCount += 1;
    if (b.dikoreksiManual) correctedCount += 1;

    mediaMap.set(b.sumberMedia, (mediaMap.get(b.sumberMedia) || 0) + 1);
    const prevT = topicMap.get(b.topik) || { count: 0, negatifCount: 0 };
    prevT.count += 1;
    if (b.sentimenFinal === 'Negatif') prevT.negatifCount += 1;
    topicMap.set(b.topik, prevT);
  }

  const totalBerita = scopedBerita.length;
  const positifPct = totalBerita > 0 ? Math.round((positifCount / totalBerita) * 100) : 0;
  const netralPct = totalBerita > 0 ? Math.round((netralCount / totalBerita) * 100) : 0;
  const negatifPct = totalBerita > 0 ? Math.round((negatifCount / totalBerita) * 100) : 0;
  const netSentimentScore =
    totalBerita > 0 ? Math.round(((positifCount - negatifCount) / totalBerita) * 100) : 0;

  const topMedia = Array.from(mediaMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'id'))
    .slice(0, 5);

  const topTopics = Array.from(topicMap.entries())
    .map(([topic, st]) => ({ topic, count: st.count, negatifCount: st.negatifCount }))
    .sort((a, b) => b.count - a.count || b.negatifCount - a.negatifCount)
    .slice(0, 5);

  const riskWeight: Record<MediaRiskLevel, number> = { Tinggi: 0, Sedang: 1, Rendah: 2 };
  const negativeHighlights = scopedBerita
    .filter((b) => b.sentimenFinal === 'Negatif')
    .sort(
      (a, b) =>
        riskWeight[a.tingkatRisiko] - riskWeight[b.tingkatRisiko] ||
        b.tanggal.localeCompare(a.tanggal),
    )
    .slice(0, 5);

  // 6-month sentiment trend anchored to selected month or current month
  const anchorMonth = monthKey === 'ALL' ? todayWib.slice(0, 7) : monthKey;
  const trend6Months: MediaMonthlyTrendPoint[] = [];
  for (let delta = -5; delta <= 0; delta++) {
    const mk = shiftMonthKey(anchorMonth, delta);
    let p = 0;
    let nt = 0;
    let ng = 0;
    for (const b of allBerita) {
      if (!b.tanggal.startsWith(`${mk}-`)) continue;
      if (b.sentimenFinal === 'Positif') p += 1;
      else if (b.sentimenFinal === 'Negatif') ng += 1;
      else nt += 1;
    }
    trend6Months.push({
      monthKey: mk,
      label: formatMonthLabelIndo(mk, true).split(' ')[0] || mk,
      positif: p,
      netral: nt,
      negatif: ng,
      total: p + nt + ng,
    });
  }

  const kontenByStatus: Record<KontenStatus, number> = {
    Usulan: 0,
    'Perlu Revisi': 0,
    Rencana: 0,
    Produksi: 0,
    Review: 0,
    Tayang: 0,
  };
  const channelMap = new Map<KontenChannel, number>();
  for (const k of scopedKonten) {
    kontenByStatus[k.status] = (kontenByStatus[k.status] || 0) + 1;
    channelMap.set(k.kanal, (channelMap.get(k.kanal) || 0) + 1);
  }
  const kontenByChannel = Array.from(channelMap.entries())
    .map(([kanal, count]) => ({ kanal, count }))
    .sort((a, b) => b.count - a.count || a.kanal.localeCompare(b.kanal, 'id'));
  const scheduledTotal =
    kontenByStatus.Rencana + kontenByStatus.Produksi + kontenByStatus.Review + kontenByStatus.Tayang;
  const kontenTotal = scheduledTotal;
  const kontenCompletionPct =
    scheduledTotal > 0 ? Math.round((kontenByStatus.Tayang / scheduledTotal) * 100) : 0;

  const upcomingKonten = allKonten
    .filter(
      (k) =>
        k.status !== 'Tayang' &&
        k.status !== 'Usulan' &&
        k.status !== 'Perlu Revisi' &&
        k.tanggalRencana >= todayWib,
    )
    .sort((a, b) => a.tanggalRencana.localeCompare(b.tanggalRencana))
    .slice(0, 4);

  return {
    totalBerita,
    positifCount,
    netralCount,
    negatifCount,
    positifPct,
    netralPct,
    negatifPct,
    netSentimentScore,
    highRiskCount,
    correctedCount,
    topMedia,
    topTopics,
    negativeHighlights,
    trend6Months,
    kontenTotal,
    kontenByStatus,
    kontenByChannel,
    kontenCompletionPct,
    upcomingKonten,
  };
}

export function buildMediaWhatsAppSummary(params: {
  stats: MediaDashboardStats;
  monthKey: string;
  appName?: string;
}): string {
  const { stats, monthKey, appName = 'PINTU' } = params;
  const periodLabel = monthKey === 'ALL' ? 'Seluruh Periode' : formatMonthLabelIndo(monthKey);
  const lines: string[] = [
    `*RINGKASAN ANALISIS MEDIA & KONTEN*`,
    `Periode: ${periodLabel}`,
    '',
  ];

  if (stats.totalBerita === 0) {
    lines.push('- Belum ada kliping berita tercatat pada periode ini.');
  } else {
    lines.push(
      `Total Berita: *${stats.totalBerita}* (Positif ${stats.positifCount} / ${stats.positifPct}% · Netral ${stats.netralCount} / ${stats.netralPct}% · Negatif ${stats.negatifCount} / ${stats.negatifPct}%)`,
    );
    lines.push(`Indeks Sentimen Bersih: *${stats.netSentimentScore > 0 ? '+' : ''}${stats.netSentimentScore}*`);
    if (stats.negativeHighlights.length > 0) {
      lines.push('');
      lines.push(`*Sorotan Berita Negatif (${stats.negativeHighlights.length}):*`);
      stats.negativeHighlights.slice(0, 5).forEach((b, idx) => {
        lines.push(`${idx + 1}. [${b.tingkatRisiko}] ${b.judul} — ${b.sumberMedia} (${b.tanggal})`);
      });
    }
  }

  lines.push('');
  lines.push(
    `*Kalender Konten:* ${stats.kontenTotal} rencana (${stats.kontenByStatus.Tayang} tayang · ${stats.kontenByStatus.Review} review · ${stats.kontenByStatus.Produksi} produksi · ${stats.kontenByStatus.Rencana} rencana)`,
  );
  lines.push('');
  lines.push(`_Sumber: Pelaksana TURT · Portal ${appName}_`);
  return lines.join('\n');
}

export type TriangulationStrength = 'Rendah' | 'Sedang' | 'Tinggi';
export type OverallSentimentTone =
  | 'Sangat Positif'
  | 'Cenderung Positif'
  | 'Berimbang / Netral'
  | 'Waspada'
  | 'Kritis';
export type MediaConsensusLabel =
  | 'Konsensus Positif'
  | 'Konsensus Negatif'
  | 'Beragam Nada'
  | 'Terbatas';
export type TrendDirectionLabel = 'Membaik' | 'Menurun' | 'Stabil' | 'Data Awal';
export type RecommendationPriority = 'Tinggi' | 'Sedang' | 'Rendah';

export interface MediaSourceBreakdown {
  name: string;
  count: number;
  positif: number;
  netral: number;
  negatif: number;
  sharePct: number;
  isLampung: boolean;
}

export interface MediaTopicBreakdown {
  topic: MediaTopic;
  count: number;
  positif: number;
  netral: number;
  negatif: number;
  highRisk: number;
  linkedKontenCount: number;
}

export type MediaNarrativeAspectKey =
  | 'sentimen'
  | 'ikhtisar'
  | 'pergerakan'
  | 'framing'
  | 'simpulan';

export interface MediaNarrativeAspect {
  nomor: 1 | 2 | 3 | 4 | 5;
  key: MediaNarrativeAspectKey;
  judul: string;
  ringkasanLabel: string;
  isi: string;
}

export interface MediaContentRecommendation {
  id: string;
  prioritas: RecommendationPriority;
  pilar: string;
  judul: string;
  alasanData: string;
  formatKanal: string;
  kanalUtama?: KontenChannel;
  sudutPesan: string;
  targetWaktu: string;
  tujuanKomunikasi?: string;
  audiensSasaran?: string;
  pesanUtama?: string[];
  kpiKeberhasilan?: string;
  risikoJikaDiabaikan?: string;
  mitraDisarankan?: string;
  relatedBerita?: MediaBeritaRecord;
}

export interface MediaCommunicationStrategyOverview {
  modeLabel: string;
  ringkasanArah: string;
  fokusAudiens: string;
  nadaKomunikasi: string;
  ritmeMingguan: string;
  celahKomunikasi: string[];
}

export interface MediaSentimentSynthesis {
  totalBerita: number;
  dateFrom: string;
  dateTo: string;
  scopedMonthKey: string;
  scopedBeritaCount: number;
  positifCount: number;
  netralCount: number;
  negatifCount: number;
  positifPct: number;
  netralPct: number;
  negatifPct: number;
  netSentimentScore: number;
  highRiskCount: number;
  verifiedCount: number;
  verifiedPct: number;
  dominantTone: OverallSentimentTone;
  triangulationStrength: TriangulationStrength;
  triangulationNote: string;
  uniqueMediaCount: number;
  lampungMediaCount: number;
  lampungBeritaPct: number;
  topSourceSharePct: number;
  singleSourceConcentrationWarning: boolean;
  mediaConsensus: MediaConsensusLabel;
  mediaConsensusDetail: string;
  sourceBreakdown: MediaSourceBreakdown[];
  topicBreakdown: MediaTopicBreakdown[];
  topTopic: MediaTopicBreakdown | null;
  riskiestTopic: MediaTopicBreakdown | null;
  bestPositiveTopic: MediaTopicBreakdown | null;
  unaddressedNegativeTopics: MediaTopicBreakdown[];
  unaddressedHighRiskBerita: MediaBeritaRecord[];
  trendDirection: TrendDirectionLabel;
  trendDeltaScore: number;
  trendDetail: string;
  kontenTotalAll: number;
  kontenScheduledAll: number;
  kontenTayangAll: number;
  kontenCompletionPctAll: number;
  kontenPendingQueueCount: number;
  kontenLinkedToNegatifCount: number;
  kontenAlignmentLabel: string;
  kontenAlignmentDetail: string;
  framingDominan: string;
  narasiAspek: MediaNarrativeAspect[];
  narasiParagraf: string[];
  strategiKomunikasi?: MediaCommunicationStrategyOverview;
  rekomendasiStrategi: MediaContentRecommendation[];
}

const FRAMING_PATTERNS: Array<{ label: string; keywords: string[] }> = [
  {
    label: 'Capaian & Kinerja Positif',
    keywords: ['capai', 'capaian', 'realisasi', 'tumbuh', 'meningkat', 'naik', 'optimal', 'penghargaan', 'prestasi', 'surplus', 'wtp', 'wbk', 'wbbm', 'sukses', 'berhasil'],
  },
  {
    label: 'Risiko, Keluhan & Evaluasi',
    keywords: ['keluhan', 'protes', 'lambat', 'terlambat', 'hambat', 'terhambat', 'masalah', 'kendala', 'turun', 'defisit', 'pungli', 'dugaan', 'korupsi', 'sanksi', 'teguran', 'polemik', 'kritik'],
  },
  {
    label: 'Layanan, Sinergi & Pendampingan',
    keywords: ['layanan', 'sinergi', 'asistensi', 'bimtek', 'sosialisasi', 'edukasi', 'digitalisasi', 'inovasi', 'dukungan', 'pendampingan', 'kerja sama', 'kolaborasi'],
  },
  {
    label: 'Analisis Fiskal & Kebijakan Ekonomi',
    keywords: ['apbn', 'tkd', 'alco', 'kfr', 'rce', 'inflasi', 'fiskal', 'ekonomi', 'pdrb', 'dipa', 'dana desa', 'anggaran', 'transfer'],
  },
  {
    label: 'Akses Pembiayaan & Pemberdayaan UMKM',
    keywords: ['kur', 'umi', 'ultra mikro', 'umkm', 'pembiayaan', 'debitur', 'kredit usaha', 'pelaku usaha'],
  },
];

function detectFramingSummary(records: MediaBeritaRecord[]): {
  dominantLabel: string;
  counts: Array<{ label: string; count: number; pct: number }>;
} {
  if (records.length === 0) {
    return { dominantLabel: 'Belum Terpetakan', counts: [] };
  }
  const map = new Map<string, number>();
  for (const r of records) {
    const text = `${r.judul} ${r.cuplikan || ''}`.toLowerCase();
    let matchedAny = false;
    for (const pat of FRAMING_PATTERNS) {
      if (pat.keywords.some((kw) => text.includes(kw))) {
        map.set(pat.label, (map.get(pat.label) || 0) + 1);
        matchedAny = true;
      }
    }
    if (!matchedAny) {
      map.set('Informasi Umum & Faktual', (map.get('Informasi Umum & Faktual') || 0) + 1);
    }
  }
  const counts = Array.from(map.entries())
    .map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / records.length) * 100),
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'id'));
  return {
    dominantLabel: counts[0]?.label || 'Informasi Umum & Faktual',
    counts,
  };
}

function shortenHeadline(judul: string, maxLen = 78): string {
  const clean = judul.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen).trim()}…`;
}

const TOPIC_MATCH_KEYWORDS: Record<MediaTopic, string[]> = {
  'APBN & TKD': ['apbn', 'tkd', 'dana desa', 'dak', 'dau', 'dbh', 'dipa', 'anggaran', 'transfer ke daerah', 'belanja negara'],
  'KUR & UMi': ['kur', 'umi', 'ultra mikro', 'umkm', 'pembiayaan', 'kredit usaha', 'debitur'],
  'Kinerja Layanan': ['layanan', 'ikpa', 'kppn', 'penghargaan', 'wtp', 'wbk', 'wbbm', 'zona integritas', 'bimtek', 'sosialisasi', 'asistensi'],
  'Opini & RCE': ['rce', 'alco', 'kfr', 'fiskal', 'opini', 'inflasi', 'ekonomi', 'pdrb', 'literasi'],
  'Isu & Keluhan': ['klarifikasi', 'tanggapan', 'keluhan', 'respons', 'pengaduan', 'isu', 'integritas', 'pungli', 'gratifikasi'],
  Lainnya: [],
};

function matchesKontenToTopic(konten: KontenRencanaRecord, topic: MediaTopic, beritaById: Map<string, MediaBeritaRecord>): boolean {
  if (konten.linkedBeritaId) {
    const linked = beritaById.get(konten.linkedBeritaId);
    if (linked && linked.topik === topic) return true;
  }
  const kwList = TOPIC_MATCH_KEYWORDS[topic] || [];
  if (kwList.length === 0) return false;
  const hay = `${konten.judul} ${konten.catatan || ''}`.toLowerCase();
  return kwList.some((kw) => hay.includes(kw));
}

function getTopicContentGuidance(topic: MediaTopic): {
  format: string;
  primaryChannel: KontenChannel;
  angle: string;
  audience: string;
  collaborators: string;
  talkingPoints: string[];
  kpi: string;
  riskIfIgnored: string;
} {
  switch (topic) {
    case 'APBN & TKD':
      return {
        format: 'Infografis carousel Instagram, rilis data Website & Press Release',
        primaryChannel: 'Instagram',
        angle: 'Sajikan data realisasi APBN/TKD Lampung secara transparan lengkap dengan dampak nyata ke daerah dan penjelasan kendala teknis bila ada.',
        audience: 'Pemerintah daerah, bendahara satker, jurnalis ekonomi, dan masyarakat umum Lampung',
        collaborators: 'Bidang PPA I/II, Bidang SKKI, serta KPPN terkait di wilayah Lampung',
        talkingPoints: [
          'Tampilkan angka realisasi terbaru dibanding pagu/periode sama tahun lalu dalam format mudah dibaca.',
          'Terjemahkan nilai transfer ke manfaat konkret (dana desa, pendidikan, infrastruktur, layanan publik).',
          'Sertakan langkah percepatan yang sedang dilakukan Kanwil dan KPPN bersama Pemda.',
        ],
        kpi: 'Min. 1 infografis + 1 rilis data tayang pekan ini; rasio berita netral/positif topik APBN & TKD terjaga ≥ 75%.',
        riskIfIgnored: 'Data fiskal tanpa konteks mudah ditafsirkan sebagai penyerapan lambat atau kurang berpihak pada daerah.',
      };
    case 'KUR & UMi':
      return {
        format: 'Video pendek TikTok/Instagram Reels & panduan ringkas Website',
        primaryChannel: 'TikTok',
        angle: 'Soroti kemudahan akses, kisah penerima manfaat UMKM lokal Lampung, dan kanal pengaduan resmi bagi pelaku usaha.',
        audience: 'Pelaku UMKM, penyalur pembiayaan, pendamping koperasi, dan komunitas usaha lokal',
        collaborators: 'Bidang PPA II (seksi pembiayaan/UMKM) serta penyalur KUR/UMi wilayah Lampung',
        talkingPoints: [
          'Jelaskan syarat akses pembiayaan dan plafon dalam 3 poin visual ringkas tanpa jargon birokrasi.',
          'Angkat kisah nyata debitur/UMKM lokal Lampung yang usahanya bertumbuh berkat KUR/UMi.',
          'Cantumkan kanal layanan konsultasi dan pengaduan resmi apabila muncul kendala penyaluran.',
        ],
        kpi: '1 video Reels/TikTok + 1 panduan ringkas tayang; peningkatan interaksi pertanyaan layanan UMKM yang terjawab ≤ 1 hari.',
        riskIfIgnored: 'Masyarakat dapat salah persepsi terkait akses kredit murah atau termakan informasi tidak resmi.',
      };
    case 'Kinerja Layanan':
      return {
        format: 'Infografis capaian Instagram, berita Website & testimoni mitra kerja',
        primaryChannel: 'Instagram',
        angle: 'Tampilkan standar SLA layanan, inovasi digital perbendaharaan, dan penguatan komitmen Zona Integritas bebas biaya.',
        audience: 'Mitra satker K/L, pengelola keuangan daerah, dan pemangku kepentingan layanan perbendaharaan',
        collaborators: 'Bagian Umum, Bidang SKKI, Agen Perubahan/ZI, dan pengelola layanan satker',
        talkingPoints: [
          'Tegaskan komitmen layanan cepat, transparan, dan nol rupiah (anti-gratifikasi) pada setiap produk layanan.',
          'Bagikan bukti nyata capaian SLA atau testimoni langsung dari mitra satker Lampung.',
          'Arahkan pengguna ke kanal bantuan digital resmi untuk penyelesaian kendala operasional.',
        ],
        kpi: '1 konten capaian SLA/testimoni tayang; keluhan layanan publik di media tetap rendah dan terespons cepat.',
        riskIfIgnored: 'Keberhasilan inovasi layanan tidak terkapitalisasi menjadi modal kepercayaan publik dan mitra kerja.',
      };
    case 'Opini & RCE':
      return {
        format: 'Artikel opini Website, ringkasan eksekutif Instagram & video explainer YouTube',
        primaryChannel: 'Website',
        angle: 'Terjemahkan temuan fiskal regional (ALCo/KFR/RCE) ke bahasa populer yang mudah dipahami masyarakat dan pelaku usaha Lampung.',
        audience: 'Akademisi, pengamat ekonomi daerah, pimpinan daerah, media lokal, dan komunitas bisnis Lampung',
        collaborators: 'Tim ALCo/RCE, Bidang PPA I/II, dan Juru Bicara/Pimpinan Kanwil DJPb Lampung',
        talkingPoints: [
          'Mulai dari temuan ekonomi paling dekat dengan keseharian warga Lampung (inflasi pangan, daya beli, ekspor daerah).',
          'Bandingkan tren triwulanan/tahunan secara singkat dan sajikan 2 rekomendasi kebijakan praktis.',
          'Tutup dengan kutipan pimpinan atau catatan optimisme berbasis data fiskal regional.',
        ],
        kpi: '1 artikel opini/explainer terbit per bulan dan dikutip ulang minimal 1 media lokal atau kanal mitra.',
        riskIfIgnored: 'Ruang opini publik mengenai arah ekonomi regional diisi pihak luar tanpa rujukan data resmi perbendaharaan.',
      };
    case 'Isu & Keluhan':
      return {
        format: 'Press Release resmi, klarifikasi tertulis Website & FAQ carousel Instagram',
        primaryChannel: 'Press Release',
        angle: 'Buka dengan fakta terverifikasi, jawab poin keluhan secara empatik tanpa defensif, dan sertakan kanal resmi tindak lanjut/pengaduan.',
        audience: 'Pihak terdampak langsung, wartawan lokal Lampung, pimpinan daerah, dan publik luas',
        collaborators: 'Pimpinan Kanwil, Kepatuhan Internal, Bidang Teknis terkait, dan Tim Humas/TURT',
        talkingPoints: [
          'Akui perhatian publik dengan nada empatik dan sampaikan posisi resmi berbasis fakta terverifikasi.',
          'Rinci kronologi singkat, tindakan korektif yang sudah berjalan, serta jadwal penyelesaian yang terukur.',
          'Sediakan tautan/kontak layanan pengaduan dan pembaruan berkala agar informasi tidak simpang siur.',
        ],
        kpi: 'Klarifikasi resmi rilis ≤ 24 jam (risiko tinggi) atau ≤ 3 hari kerja; tidak ada eskalasi pemberitaan negatif lanjutan.',
        riskIfIgnored: 'Kekosongan informasi resmi memperbesar spekulasi negatif dan menurunkan tingkat kepercayaan publik.',
      };
    default:
      return {
        format: 'Artikel Website & infografis edukasi Instagram',
        primaryChannel: 'Instagram',
        angle: 'Berikan informasi berbasis data yang akurat, ringkas, dan relevan dengan kepentingan publik Provinsi Lampung.',
        audience: 'Masyarakat umum, mitra kerja, dan media massa lokal Provinsi Lampung',
        collaborators: 'Bagian Umum/Humas dan unit teknis pemilik materi terkait',
        talkingPoints: [
          'Sampaikan satu pesan inti yang jelas pada judul dan paragraf pembuka.',
          'Dukung narasi dengan data terverifikasi atau ilustrasi dampak langsung bagi masyarakat Lampung.',
          'Arahkan pembaca ke kanal resmi untuk informasi lanjutan dan klarifikasi.',
        ],
        kpi: 'Minimal 1 konten edukasi/informasi tayang sesuai jadwal mingguan dan terdokumentasi di Kalender Konten.',
        riskIfIgnored: 'Momentum pemberitaan positif maupun netral berlalu tanpa penguatan citra lembaga.',
      };
  }
}

/**
 * Kompilasi & triangulasi deterministik dari seluruh berita yang telah direkam
 * terhadap sumber media, topik, tren waktu, dan kalender konten.
 * Menghasilkan narasi eksekutif dan rekomendasi strategi konten tanpa memanggil LLM.
 */
export function buildMediaSentimentSynthesis(
  allBerita: MediaBeritaRecord[],
  allKonten: KontenRencanaRecord[],
  scopedMonthKey: string,
  todayWib: string,
): MediaSentimentSynthesis {
  const totalBerita = allBerita.length;
  const scopedBeritaCount =
    scopedMonthKey === 'ALL'
      ? totalBerita
      : allBerita.filter((b) => b.tanggal.startsWith(`${scopedMonthKey}-`)).length;

  const kontenTotalAll = allKonten.length;
  const kontenTayangAll = allKonten.filter((k) => k.status === 'Tayang').length;
  const kontenScheduledAll = allKonten.filter(
    (k) => k.status === 'Rencana' || k.status === 'Produksi' || k.status === 'Review' || k.status === 'Tayang',
  ).length;
  const kontenCompletionPctAll =
    kontenScheduledAll > 0 ? Math.round((kontenTayangAll / kontenScheduledAll) * 100) : 0;
  const kontenPendingQueueCount = allKonten.filter(
    (k) => k.status === 'Usulan' || k.status === 'Perlu Revisi' || k.status === 'Review',
  ).length;

  if (totalBerita === 0) {
    const rekomendasiStrategi: MediaContentRecommendation[] = [
      {
        id: 'rec-seed-data',
        prioritas: 'Tinggi',
        pilar: 'Fondasi Monitoring',
        judul: 'Bangun basis data kliping dan aktifkan penarikan RSS Lampung',
        alasanData: 'Belum ada kliping berita yang direkam sehingga triangulasi sentimen lintas media belum dapat dilakukan.',
        formatKanal: 'Alert RSS Google News & Input Kliping Manual',
        sudutPesan: 'Rekam minimal 5–10 berita dari sedikitnya 3 media berbeda (lokal Lampung dan nasional) pada topik APBN, TKD, KUR/UMi, serta layanan DJPb.',
        targetWaktu: 'Minggu ini',
      },
      {
        id: 'rec-base-calendar',
        prioritas: kontenTotalAll === 0 ? 'Sedang' : 'Rendah',
        pilar: 'Perencanaan Konten',
        judul: 'Siapkan jadwal konten edukasi rutin selama data media terkumpul',
        alasanData:
          kontenTotalAll === 0
            ? 'Kalender konten juga belum memiliki jadwal aktif.'
            : `Saat ini tercatat ${kontenTotalAll} rencana konten (${kontenTayangAll} tayang) yang perlu dijaga kesinambungannya.`,
        formatKanal: 'Instagram Carousel, TikTok/Reels & Website',
        sudutPesan: 'Fokus pada literasi APBN/TKD Lampung dan pengenalan layanan perbendaharaan sembari memetakan respons publik.',
        targetWaktu: '2 minggu ke depan',
      },
    ];

    return {
      totalBerita: 0,
      dateFrom: '',
      dateTo: '',
      scopedMonthKey,
      scopedBeritaCount: 0,
      positifCount: 0,
      netralCount: 0,
      negatifCount: 0,
      positifPct: 0,
      netralPct: 0,
      negatifPct: 0,
      netSentimentScore: 0,
      highRiskCount: 0,
      verifiedCount: 0,
      verifiedPct: 0,
      dominantTone: 'Berimbang / Netral',
      triangulationStrength: 'Rendah',
      triangulationNote: 'Belum tersedia berita tercatat untuk ditriangulasi.',
      uniqueMediaCount: 0,
      lampungMediaCount: 0,
      lampungBeritaPct: 0,
      topSourceSharePct: 0,
      singleSourceConcentrationWarning: false,
      mediaConsensus: 'Terbatas',
      mediaConsensusDetail: 'Belum ada sumber media yang tercatat.',
      sourceBreakdown: [],
      topicBreakdown: [],
      topTopic: null,
      riskiestTopic: null,
      bestPositiveTopic: null,
      unaddressedNegativeTopics: [],
      unaddressedHighRiskBerita: [],
      trendDirection: 'Data Awal',
      trendDeltaScore: 0,
      trendDetail: 'Diperlukan minimal 2 bulan pemberitaan untuk membaca arah tren.',
      kontenTotalAll,
      kontenScheduledAll,
      kontenTayangAll,
      kontenCompletionPctAll,
      kontenPendingQueueCount,
      kontenLinkedToNegatifCount: 0,
      kontenAlignmentLabel: kontenTotalAll === 0 ? 'Belum Terjadwal' : 'Menunggu Data Media',
      kontenAlignmentDetail:
        kontenTotalAll === 0
          ? 'Belum ada berita maupun rencana konten yang direkam.'
          : `${kontenTotalAll} konten tercatat, menunggu kliping berita sebagai acuan penyelarasan.`,
      framingDominan: 'Belum Terpetakan',
      narasiAspek: [
        {
          nomor: 1,
          key: 'sentimen',
          judul: 'Sentimen',
          ringkasanLabel: 'Belum Ada Data',
          isi: 'Belum ada kliping berita yang direkam sehingga komposisi sentimen positif, netral, dan negatif maupun indeks sentimen bersih belum dapat dihitung.',
        },
        {
          nomor: 2,
          key: 'ikhtisar',
          judul: 'Ikhtisar Berita / Isu',
          ringkasanLabel: '0 Berita',
          isi: 'Rekam kliping berita atau tarik feed Alert RSS wilayah Lampung agar pemetaan topik dan isu utama dapat ditampilkan.',
        },
        {
          nomor: 3,
          key: 'pergerakan',
          judul: 'Pergerakan Isu',
          ringkasanLabel: 'Data Awal',
          isi: 'Arah pergerakan dan tren sentimen antarperiode akan muncul otomatis setelah terdapat kliping berita pada beberapa tanggal atau bulan.',
        },
        {
          nomor: 4,
          key: 'framing',
          judul: 'Framing Isu',
          ringkasanLabel: 'Belum Terpetakan',
          isi: 'Belum tersedia variasi sumber media maupun isi berita untuk membandingkan sudut pandang dan bingkai pemberitaan.',
        },
        {
          nomor: 5,
          key: 'simpulan',
          judul: 'Simpulan',
          ringkasanLabel: 'Menunggu Data',
          isi: 'Silakan mulai perekaman berita dari minimal 3 media berbeda agar narasi triangulasi dan rekomendasi strategi konten dapat tersusun secara utuh.',
        },
      ],
      narasiParagraf: [
        'Belum ada berita yang direkam dalam basis data Analisis Media sehingga narasi hasil analisis sentimen dan triangulasi lintas sumber belum dapat disusun. Silakan lakukan perekaman kliping berita atau tarik feed Alert RSS wilayah Lampung terlebih dahulu.',
      ],
      rekomendasiStrategi,
    };
  }

  // 1. Volume, tanggal, dan polaritas keseluruhan
  const sortedDates = allBerita.map((b) => b.tanggal).filter(Boolean).sort();
  const dateFrom = sortedDates[0] || todayWib;
  const dateTo = sortedDates[sortedDates.length - 1] || todayWib;

  let positifCount = 0;
  let netralCount = 0;
  let negatifCount = 0;
  let highRiskCount = 0;
  let verifiedCount = 0;
  let lampungBeritaCount = 0;

  const beritaById = new Map<string, MediaBeritaRecord>();
  const sourceMap = new Map<string, { count: number; positif: number; netral: number; negatif: number; isLampung: boolean }>();
  const topicMap = new Map<MediaTopic, { count: number; positif: number; netral: number; negatif: number; highRisk: number }>();

  for (const b of allBerita) {
    beritaById.set(b.id, b);
    if (b.sentimenFinal === 'Positif') positifCount += 1;
    else if (b.sentimenFinal === 'Negatif') negatifCount += 1;
    else netralCount += 1;

    if (b.tingkatRisiko === 'Tinggi') highRiskCount += 1;
    if (b.dikoreksiManual || b.metodeAnalisis === 'NLP') verifiedCount += 1;

    const isLampungArticle = matchesLampungRegion(b);
    if (isLampungArticle) lampungBeritaCount += 1;

    const isLampungOutlet = matchesLampungRegion({
      sumberMedia: b.sumberMedia,
      linkBerita: b.linkBerita,
    });
    const srcKey = b.sumberMedia.trim() || 'Tidak Diketahui';
    const src = sourceMap.get(srcKey) || { count: 0, positif: 0, netral: 0, negatif: 0, isLampung: false };
    src.count += 1;
    if (isLampungOutlet) src.isLampung = true;
    if (b.sentimenFinal === 'Positif') src.positif += 1;
    else if (b.sentimenFinal === 'Negatif') src.negatif += 1;
    else src.netral += 1;
    sourceMap.set(srcKey, src);

    const tp = topicMap.get(b.topik) || { count: 0, positif: 0, netral: 0, negatif: 0, highRisk: 0 };
    tp.count += 1;
    if (b.sentimenFinal === 'Positif') tp.positif += 1;
    else if (b.sentimenFinal === 'Negatif') tp.negatif += 1;
    else tp.netral += 1;
    if (b.tingkatRisiko === 'Tinggi') tp.highRisk += 1;
    topicMap.set(b.topik, tp);
  }

  const positifPct = Math.round((positifCount / totalBerita) * 100);
  const netralPct = Math.round((netralCount / totalBerita) * 100);
  const negatifPct = Math.round((negatifCount / totalBerita) * 100);
  const netSentimentScore = Math.round(((positifCount - negatifCount) / totalBerita) * 100);
  const verifiedPct = Math.round((verifiedCount / totalBerita) * 100);
  const lampungBeritaPct = Math.round((lampungBeritaCount / totalBerita) * 100);

  let dominantTone: OverallSentimentTone = 'Berimbang / Netral';
  if (netSentimentScore >= 40 && highRiskCount === 0) dominantTone = 'Sangat Positif';
  else if (netSentimentScore >= 15) dominantTone = 'Cenderung Positif';
  else if (netSentimentScore <= -30 || highRiskCount >= 3 || (negatifPct >= 50 && totalBerita >= 2)) dominantTone = 'Kritis';
  else if (netSentimentScore < -10 || highRiskCount >= 1) dominantTone = 'Waspada';

  // 2. Triangulasi sumber media
  const sourceBreakdown: MediaSourceBreakdown[] = Array.from(sourceMap.entries())
    .map(([name, st]) => ({
      name,
      count: st.count,
      positif: st.positif,
      netral: st.netral,
      negatif: st.negatif,
      sharePct: Math.round((st.count / totalBerita) * 100),
      isLampung: st.isLampung,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'id'));

  const uniqueMediaCount = sourceBreakdown.length;
  const lampungMediaCount = sourceBreakdown.filter((s) => s.isLampung).length;
  const topSourceSharePct = sourceBreakdown[0]?.sharePct || 0;
  const singleSourceConcentrationWarning =
    totalBerita >= 2 && (uniqueMediaCount <= 1 || (uniqueMediaCount >= 2 && topSourceSharePct >= 55));

  let mediaWithPos = 0;
  let mediaWithNeg = 0;
  for (const s of sourceBreakdown) {
    if (s.positif > 0) mediaWithPos += 1;
    if (s.negatif > 0) mediaWithNeg += 1;
  }

  let mediaConsensus: MediaConsensusLabel = 'Terbatas';
  let mediaConsensusDetail = '';
  if (uniqueMediaCount < 2) {
    mediaConsensus = 'Terbatas';
    mediaConsensusDetail = `Pemberitaan baru bersumber dari ${uniqueMediaCount} media (${sourceBreakdown[0]?.name || '-'}), sehingga belum terverifikasi lintas outlet.`;
  } else if (mediaWithNeg > 0 && mediaWithPos === 0 && mediaWithNeg / uniqueMediaCount >= 0.5) {
    mediaConsensus = 'Konsensus Negatif';
    mediaConsensusDetail = `${mediaWithNeg} dari ${uniqueMediaCount} media memuat nada negatif tanpa penyeimbang positif.`;
  } else if (mediaWithPos > 0 && mediaWithNeg === 0 && mediaWithPos / uniqueMediaCount >= 0.5) {
    mediaConsensus = 'Konsensus Positif';
    mediaConsensusDetail = `${mediaWithPos} dari ${uniqueMediaCount} media serempak memberitakan sentimen positif.`;
  } else if (mediaWithPos > 0 && mediaWithNeg > 0) {
    mediaConsensus = 'Beragam Nada';
    mediaConsensusDetail = `${mediaWithPos} media memuat berita positif dan ${mediaWithNeg} media memuat kritik/risiko; perlu pemetaan sudut pandang.`;
  } else {
    mediaConsensus = 'Beragam Nada';
    mediaConsensusDetail = `Mayoritas dari ${uniqueMediaCount} media memberitakan secara informatif/netral.`;
  }

  // 3. Triangulasi topik & keselarasan konten
  const topicBreakdown: MediaTopicBreakdown[] = Array.from(topicMap.entries())
    .map(([topic, st]) => ({
      topic,
      count: st.count,
      positif: st.positif,
      netral: st.netral,
      negatif: st.negatif,
      highRisk: st.highRisk,
      linkedKontenCount: allKonten.filter((k) => matchesKontenToTopic(k, topic, beritaById)).length,
    }))
    .sort((a, b) => b.count - a.count || b.negatif - a.negatif || a.topic.localeCompare(b.topic, 'id'));

  const topTopic = topicBreakdown[0] || null;
  const riskiestTopic =
    [...topicBreakdown]
      .filter((t) => t.negatif > 0 || t.highRisk > 0)
      .sort((a, b) => b.highRisk - a.highRisk || b.negatif - a.negatif || b.count - a.count)[0] || null;
  const bestPositiveTopic =
    [...topicBreakdown]
      .filter((t) => t.positif > 0)
      .sort((a, b) => b.positif - a.positif || a.negatif - b.negatif)[0] || null;

  const negativeBeritaIds = new Set(allBerita.filter((b) => b.sentimenFinal === 'Negatif').map((b) => b.id));
  const linkedNegBeritaIds = new Set(
    allKonten
      .filter((k) => k.linkedBeritaId && negativeBeritaIds.has(k.linkedBeritaId))
      .map((k) => k.linkedBeritaId as string),
  );
  const kontenLinkedToNegatifCount = linkedNegBeritaIds.size;

  const unaddressedNegativeTopics = topicBreakdown.filter((t) => t.negatif > 0 && t.linkedKontenCount === 0);
  const riskWeight: Record<MediaRiskLevel, number> = { Tinggi: 0, Sedang: 1, Rendah: 2 };
  const unaddressedHighRiskBerita = allBerita
    .filter((b) => b.sentimenFinal === 'Negatif' && !linkedNegBeritaIds.has(b.id))
    .sort((a, b) => riskWeight[a.tingkatRisiko] - riskWeight[b.tingkatRisiko] || b.tanggal.localeCompare(a.tanggal));

  let kontenAlignmentLabel = 'Selaras';
  let kontenAlignmentDetail = '';
  if (negatifCount > 0 && kontenLinkedToNegatifCount === 0 && unaddressedNegativeTopics.length > 0) {
    kontenAlignmentLabel = 'Ada Celah Respons';
    kontenAlignmentDetail = `${unaddressedNegativeTopics.length} topik negatif belum memiliki konten respons atau jadwal terkait.`;
  } else if (negatifCount > 0 && kontenLinkedToNegatifCount < negatifCount) {
    kontenAlignmentLabel = 'Sebagian Tertangani';
    kontenAlignmentDetail = `${kontenLinkedToNegatifCount} dari ${negatifCount} berita negatif sudah tertaut ke rencana konten respons.`;
  } else if (negatifCount > 0 && kontenLinkedToNegatifCount >= negatifCount) {
    kontenAlignmentLabel = 'Terrespons Penuh';
    kontenAlignmentDetail = `Seluruh ${negatifCount} berita negatif telah ditindaklanjuti dengan rencana konten.`;
  } else if (kontenScheduledAll === 0) {
    kontenAlignmentLabel = 'Perlu Dijadwalkan';
    kontenAlignmentDetail = 'Belum ada konten terjadwal untuk memperkuat momentum sentimen saat ini.';
  } else {
    kontenAlignmentLabel = 'Selaras';
    kontenAlignmentDetail = `${kontenTayangAll} dari ${kontenScheduledAll} konten terjadwal telah tayang (${kontenCompletionPctAll}%).`;
  }

  // 4. Triangulasi tren waktu (bandingkan bulan dengan data terbaru vs bulan berdata sebelumnya)
  const monthStatsMap = new Map<string, { pos: number; neg: number; total: number }>();
  for (const b of allBerita) {
    const mk = b.tanggal.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(mk)) continue;
    const ms = monthStatsMap.get(mk) || { pos: 0, neg: 0, total: 0 };
    ms.total += 1;
    if (b.sentimenFinal === 'Positif') ms.pos += 1;
    else if (b.sentimenFinal === 'Negatif') ms.neg += 1;
    monthStatsMap.set(mk, ms);
  }
  const activeMonths = Array.from(monthStatsMap.keys()).sort();
  let trendDirection: TrendDirectionLabel = 'Data Awal';
  let trendDeltaScore = 0;
  let trendDetail = '';

  if (activeMonths.length >= 2) {
    const latestMk = activeMonths[activeMonths.length - 1];
    const prevMk = activeMonths[activeMonths.length - 2];
    const latest = monthStatsMap.get(latestMk)!;
    const prev = monthStatsMap.get(prevMk)!;
    const latestScore = Math.round(((latest.pos - latest.neg) / latest.total) * 100);
    const prevScore = Math.round(((prev.pos - prev.neg) / prev.total) * 100);
    trendDeltaScore = latestScore - prevScore;
    if (trendDeltaScore >= 10) trendDirection = 'Membaik';
    else if (trendDeltaScore <= -10) trendDirection = 'Menurun';
    else trendDirection = 'Stabil';
    const sign = trendDeltaScore > 0 ? '+' : '';
    trendDetail = `Indeks ${formatMonthLabelIndo(latestMk, true)} (${latestScore > 0 ? `+${latestScore}` : latestScore}) dibanding ${formatMonthLabelIndo(prevMk, true)} (${prevScore > 0 ? `+${prevScore}` : prevScore}) bergeser ${sign}${trendDeltaScore} poin.`;
  } else if (activeMonths.length === 1) {
    trendDirection = 'Data Awal';
    trendDetail = `Seluruh kliping saat ini terkumpul pada ${formatMonthLabelIndo(activeMonths[0])}; tren antarbulan muncul setelah ada data bulan lain.`;
  } else {
    trendDetail = 'Belum cukup variasi tanggal untuk menghitung arah tren antarbulan.';
  }

  // 5. Kekuatan triangulasi data
  let strengthScore = 0;
  if (totalBerita >= 10) strengthScore += 2;
  else if (totalBerita >= 5) strengthScore += 1;
  if (uniqueMediaCount >= 4) strengthScore += 2;
  else if (uniqueMediaCount >= 2) strengthScore += 1;
  if (verifiedPct >= 50) strengthScore += 1;

  let triangulationStrength: TriangulationStrength = 'Rendah';
  let triangulationNote = '';
  if (strengthScore >= 4) {
    triangulationStrength = 'Tinggi';
    triangulationNote = `Kompilasi kuat: ${totalBerita} berita dari ${uniqueMediaCount} media berbeda (${verifiedPct}% tervalidasi NLP/koreksi manual).`;
  } else if (strengthScore >= 2) {
    triangulationStrength = 'Sedang';
    triangulationNote = `Kompilasi memadai (${totalBerita} berita, ${uniqueMediaCount} media), namun disarankan memperluas sumber atau verifikasi manual.`;
  } else {
    triangulationStrength = 'Rendah';
    triangulationNote = `Sampel masih terbatas (${totalBerita} berita, ${uniqueMediaCount} media); interpretasi perlu dilengkapi pemantauan lanjutan.`;
  }

  // 6. Susun Narasi Ringkasan dalam 5 Aspek Terstruktur
  const periodRangeText =
    dateFrom === dateTo
      ? `pada tanggal ${dateFrom}`
      : `dalam rentang ${dateFrom} hingga ${dateTo}`;
  const scoreFormatted = netSentimentScore > 0 ? `+${netSentimentScore}` : `${netSentimentScore}`;

  // Aspek 1: Sentimen
  const sentimenIsi = `Dari kompilasi seluruh ${totalBerita} berita yang telah direkam ${periodRangeText}, sentimen pemberitaan berada pada posisi ${dominantTone} dengan indeks sentimen bersih ${scoreFormatted}. Proporsinya terdiri atas ${positifCount} berita positif (${positifPct}%), ${netralCount} berita netral (${netralPct}%), dan ${negatifCount} berita negatif (${negatifPct}%)${highRiskCount > 0 ? `, dengan ${highRiskCount} berita berkategori risiko tinggi` : ' tanpa temuan risiko tinggi'}. Tingkat validasi analisis (NLP atau koreksi manual) mencapai ${verifiedPct}% (${verifiedCount}/${totalBerita} berita)${unaddressedHighRiskBerita.length > 0 ? `; terdapat ${unaddressedHighRiskBerita.length} berita negatif yang belum tertaut ke konten respons.` : '.'}`;

  // Aspek 2: Ikhtisar Berita / Isu
  const top3TopicsText = topicBreakdown
    .slice(0, 3)
    .map(
      (tp) =>
        `${tp.topic} (${tp.count} berita${tp.negatif > 0 ? `, ${tp.negatif} negatif` : tp.positif > 0 ? `, ${tp.positif} positif` : ''})`,
    )
    .join(', ');
  const leadNegativeBerita = allBerita
    .filter((b) => b.sentimenFinal === 'Negatif')
    .sort((a, b) => riskWeight[a.tingkatRisiko] - riskWeight[b.tingkatRisiko] || b.tanggal.localeCompare(a.tanggal))[0];
  const leadPositiveBerita = allBerita
    .filter((b) => b.sentimenFinal === 'Positif')
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))[0];
  const latestNeutralBerita = allBerita
    .filter((b) => b.sentimenFinal === 'Netral')
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))[0];

  const highlightParts: string[] = [];
  if (leadNegativeBerita) {
    highlightParts.push(
      `isu kritis utama adalah "${shortenHeadline(leadNegativeBerita.judul)}" (${leadNegativeBerita.sumberMedia}, risiko ${leadNegativeBerita.tingkatRisiko})`,
    );
  }
  if (leadPositiveBerita) {
    highlightParts.push(
      `sorotan positif terbaru adalah "${shortenHeadline(leadPositiveBerita.judul)}" (${leadPositiveBerita.sumberMedia})`,
    );
  } else if (!leadNegativeBerita && latestNeutralBerita) {
    highlightParts.push(
      `berita terbaru adalah "${shortenHeadline(latestNeutralBerita.judul)}" (${latestNeutralBerita.sumberMedia})`,
    );
  }
  const lampungContextText =
    lampungBeritaPct >= 80
      ? `Mayoritas pemberitaan (${lampungBeritaPct}%) terkonfirmasi relevan dengan konteks wilayah Provinsi Lampung.`
      : `Sebanyak ${lampungBeritaPct}% berita secara eksplisit memuat konteks Provinsi Lampung, sedangkan sisanya bersifat umum/nasional.`;
  const ikhtisarIsi = `Peta isu yang terekam didominasi oleh topik ${top3TopicsText || '-'}. ${lampungContextText}${highlightParts.length > 0 ? ` Secara spesifik, ${highlightParts.join('; ')}.` : ''}`;

  // Aspek 3: Pergerakan Isu
  let pergerakanExtra = '';
  const sortedByDateAsc = [...allBerita].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  const latestTopics = Array.from(
    new Set(
      sortedByDateAsc
        .slice(Math.max(0, sortedByDateAsc.length - Math.min(3, sortedByDateAsc.length)))
        .map((b) => b.topik),
    ),
  );
  if (activeMonths.length === 1 && totalBerita >= 4) {
    const mid = Math.floor(sortedByDateAsc.length / 2);
    const earlyHalf = sortedByDateAsc.slice(0, mid);
    const lateHalf = sortedByDateAsc.slice(mid);
    const calcScore = (arr: MediaBeritaRecord[]) => {
      let p = 0;
      let n = 0;
      for (const it of arr) {
        if (it.sentimenFinal === 'Positif') p += 1;
        else if (it.sentimenFinal === 'Negatif') n += 1;
      }
      return Math.round(((p - n) / arr.length) * 100);
    };
    const earlyScore = calcScore(earlyHalf);
    const lateScore = calcScore(lateHalf);
    const diff = lateScore - earlyScore;
    pergerakanExtra = ` Di dalam bulan berjalan, paruh akhir (${lateHalf[0]?.tanggal} s.d. ${lateHalf[lateHalf.length - 1]?.tanggal}) mencatat indeks ${lateScore > 0 ? `+${lateScore}` : lateScore} dibanding paruh awal (${earlyScore > 0 ? `+${earlyScore}` : earlyScore}), atau bergeser ${diff > 0 ? `+${diff}` : diff} poin.`;
  } else if (activeMonths.length >= 2) {
    const latestMk = activeMonths[activeMonths.length - 1];
    const prevMk = activeMonths[activeMonths.length - 2];
    const latestVol = monthStatsMap.get(latestMk)?.total || 0;
    const prevVol = monthStatsMap.get(prevMk)?.total || 0;
    const volText =
      latestVol > prevVol
        ? `naik dari ${prevVol} menjadi ${latestVol} berita`
        : latestVol < prevVol
          ? `turun dari ${prevVol} menjadi ${latestVol} berita`
          : `stabil pada ${latestVol} berita`;
    pergerakanExtra = ` Dari sisi intensitas liputan, volume pemberitaan ${volText}.`;
  }
  const pergerakanIsi = `${trendDetail}${pergerakanExtra}${latestTopics.length > 0 ? ` Topik yang paling aktif muncul pada rekaman terbaru meliputi ${latestTopics.join(', ')}.` : ''}`;

  // Aspek 4: Framing Isu
  const framingStats = detectFramingSummary(allBerita);
  const framingTopText = framingStats.counts
    .slice(0, 2)
    .map((f) => `${f.label} (${f.pct}%)`)
    .join(' dan ');
  const topSourceText = sourceBreakdown[0]
    ? `${sourceBreakdown[0].name} menjadi kontributor terbesar (${sourceBreakdown[0].count} berita / ${sourceBreakdown[0].sharePct}%)`
    : '';
  const biasClause = singleSourceConcentrationWarning
    ? ` Konsentrasi pemberitaan pada satu sumber masih tinggi sehingga perlu kewaspadaan terhadap potensi bias sudut pandang.`
    : '';
  const lampungSources = sourceBreakdown.filter((s) => s.isLampung);
  const nonLampungSources = sourceBreakdown.filter((s) => !s.isLampung);
  let regionalFramingClause = '';
  if (lampungSources.length > 0 && nonLampungSources.length > 0) {
    const lNeg = lampungSources.reduce((acc, s) => acc + s.negatif, 0);
    const lPos = lampungSources.reduce((acc, s) => acc + s.positif, 0);
    const nNeg = nonLampungSources.reduce((acc, s) => acc + s.negatif, 0);
    const nPos = nonLampungSources.reduce((acc, s) => acc + s.positif, 0);
    regionalFramingClause = ` Perbandingan lintas cakupan menunjukkan media berciri Lampung (${lampungSources.length} sumber) memuat ${lPos} positif / ${lNeg} negatif, sedangkan media umum/nasional (${nonLampungSources.length} sumber) memuat ${nPos} positif / ${nNeg} negatif.`;
  }
  const framingIsi = `Triangulasi lintas ${uniqueMediaCount} sumber media menunjukkan status ${mediaConsensus}: ${mediaConsensusDetail}${topSourceText ? ` ${topSourceText}.` : ''}${biasClause} Berdasarkan pola diksi judul dan cuplikan, bingkai (framing) pemberitaan paling menonjol adalah ${framingTopText || 'Informasi Umum & Faktual'}.${regionalFramingClause}`;

  // Aspek 5: Simpulan
  const nextFocusText =
    unaddressedHighRiskBerita.length > 0 && riskiestTopic
      ? `Prioritas jangka pendek adalah segera menutup celah respons pada topik ${riskiestTopic.topic} melalui klarifikasi berbasis data sekaligus menjaga eksposur positif di topik unggulan.`
      : positifCount > negatifCount
        ? `Posisi reputasi saat ini kondusif; fokus berikutnya adalah mempertahankan momentum positif, memperluas edukasi pada berita netral, dan menuntaskan jadwal konten rutin.`
        : `Fokus utama adalah mengubah persepsi publik melalui edukasi faktual lintas kanal, penguatan kualitas data kliping, dan koordinasi cepat antarunit terkait.`;
  const simpulanIsi = `Secara keseluruhan, triangulasi seluruh ${totalBerita} berita menunjukkan kekuatan data tingkat ${triangulationStrength} dengan posisi nada ${dominantTone} (indeks ${scoreFormatted}). Pada sisi tindak lanjut, tercatat ${kontenScheduledAll} rencana konten terjadwal (${kontenTayangAll} tayang / ${kontenCompletionPctAll}%)${kontenPendingQueueCount > 0 ? ` dan ${kontenPendingQueueCount} item dalam antrean usulan/revisi/review` : ''} dengan status keselarasan ${kontenAlignmentLabel}. ${nextFocusText}`;

  const narasiAspek: MediaNarrativeAspect[] = [
    {
      nomor: 1,
      key: 'sentimen',
      judul: 'Sentimen',
      ringkasanLabel: `${dominantTone} (${scoreFormatted})`,
      isi: sentimenIsi,
    },
    {
      nomor: 2,
      key: 'ikhtisar',
      judul: 'Ikhtisar Berita / Isu',
      ringkasanLabel: topTopic ? `${topTopic.topic} · ${totalBerita} berita` : `${totalBerita} berita`,
      isi: ikhtisarIsi,
    },
    {
      nomor: 3,
      key: 'pergerakan',
      judul: 'Pergerakan Isu',
      ringkasanLabel:
        trendDirection === 'Membaik' || trendDirection === 'Menurun'
          ? `${trendDirection} (${trendDeltaScore > 0 ? `+${trendDeltaScore}` : trendDeltaScore} poin)`
          : trendDirection,
      isi: pergerakanIsi,
    },
    {
      nomor: 4,
      key: 'framing',
      judul: 'Framing Isu',
      ringkasanLabel: framingStats.dominantLabel,
      isi: framingIsi,
    },
    {
      nomor: 5,
      key: 'simpulan',
      judul: 'Simpulan',
      ringkasanLabel: `Triangulasi ${triangulationStrength} · ${kontenAlignmentLabel}`,
      isi: simpulanIsi,
    },
  ];

  const narasiParagraf = narasiAspek.map((aspek) => `${aspek.nomor}. ${aspek.judul}: ${aspek.isi}`);

  // 7. Arah Strategi Komunikasi & Rekomendasi Konten (mendalam, taktis & berbasis data)
  const celahKomunikasi: string[] = [];
  if (unaddressedHighRiskBerita.length > 0) {
    celahKomunikasi.push(
      `${unaddressedHighRiskBerita.length} berita negatif${highRiskCount > 0 ? ` (${highRiskCount} risiko tinggi)` : ''} belum tertaut ke rencana konten respons.`,
    );
  }
  if (unaddressedNegativeTopics.length > 0) {
    celahKomunikasi.push(
      `Topik bernada negatif tanpa pendamping konten: ${unaddressedNegativeTopics.slice(0, 3).map((t) => t.topic).join(', ')}.`,
    );
  }
  if (netralPct >= 40) {
    celahKomunikasi.push(
      `${netralPct}% berita masih netral/deskriptif — ruang framing edukasi publik belum dimaksimalkan.`,
    );
  }
  if (singleSourceConcentrationWarning) {
    celahKomunikasi.push(
      `Konsentrasi sumber tinggi: ${sourceBreakdown[0]?.name || 'media utama'} mendominasi ${topSourceSharePct}% kliping.`,
    );
  }
  if (kontenScheduledAll === 0) {
    celahKomunikasi.push('Belum ada jadwal publikasi rutin yang terhubung ke hasil pantauan media.');
  } else if (kontenPendingQueueCount >= 3 || kontenCompletionPctAll < 50) {
    celahKomunikasi.push(
      `Eksekusi konten melambat (${kontenCompletionPctAll}% tayang; ${kontenPendingQueueCount} antrean belum tuntas).`,
    );
  }
  if (celahKomunikasi.length === 0) {
    celahKomunikasi.push('Seluruh isu kritis saat ini sudah terpantau dan memiliki dukungan jadwal konten yang seimbang.');
  }

  let modeLabel = 'Mode Edukasi Proaktif';
  let ringkasanArah = `Pertahankan narasi informatif berbasis data regional dan arahkan porsi berita netral (${netralPct}%) menjadi literasi fiskal yang mudah dicerna warga Lampung.`;
  let nadaKomunikasi = 'Informatif, hangat, berbasis data, dan mudah dipahami';
  let ritmeMingguan = '2 konten edukasi/capaian + 1 konten cerita dampak lokal per minggu';

  if (unaddressedHighRiskBerita.length > 0 && highRiskCount > 0) {
    modeLabel = 'Mode Tanggap Cepat';
    ringkasanArah = `Prioritaskan klarifikasi resmi berbasis fakta dalam 24 jam pada topik ${riskiestTopic?.topic || 'utama'} sebelum isu meluas ke media lain.`;
    nadaKomunikasi = 'Empatik, tenang, tegas pada fakta terverifikasi, tanpa defensif';
    ritmeMingguan = '1 rilis/klarifikasi cepat + pemantauan harian + 2 konten penyeimbang positif per minggu';
  } else if (negatifCount > 0 && (trendDirection === 'Menurun' || unaddressedNegativeTopics.length > 0)) {
    modeLabel = 'Mode Pengawalan & Mitigasi';
    ringkasanArah = `Kawali isu yang muncul di topik ${riskiestTopic?.topic || 'sensitif'} sambil memperbanyak konten bukti perbaikan dan layanan resmi.`;
    nadaKomunikasi = 'Solutif, transparan, dan berorientasi tindak lanjut nyata';
    ritmeMingguan = '1 FAQ/mitigasi isu + 2 konten capaian/edukasi per minggu';
  } else if (positifPct >= 50 && negatifCount === 0) {
    modeLabel = 'Mode Penguatan Reputasi';
    ringkasanArah = `Momentum pemberitaan sangat kondusif (${positifPct}% positif); gandakan amplifikasi capaian topik ${bestPositiveTopic?.topic || 'unggulan'} untuk memperkuat modal kepercayaan publik.`;
    nadaKomunikasi = 'Apresiatif, kolaboratif, menonjolkan manfaat nyata bagi masyarakat Lampung';
    ritmeMingguan = '2 konten amplifikasi capaian + 1 opini/explainer mendalam per minggu';
  } else if (triangulationStrength === 'Rendah') {
    modeLabel = 'Mode Konsolidasi Data';
    ringkasanArah = `Lengkapi variasi sumber media lokal dan validasi manual sentimen agar rekomendasi komunikasi berikutnya berdiri di atas basis triangulasi yang lebih kuat.`;
    nadaKomunikasi = 'Terukur, hati-hati dalam klaim, mengutamakan verifikasi fakta internal';
    ritmeMingguan = '2 konten rutin literasi + evaluasi daftar kata kunci RSS tiap akhir pekan';
  }

  const primaryGuidance = getTopicContentGuidance(
    (unaddressedHighRiskBerita.length > 0 && riskiestTopic
      ? riskiestTopic.topic
      : topTopic?.topic || bestPositiveTopic?.topic || 'APBN & TKD') as MediaTopic,
  );
  const strategiKomunikasi: MediaCommunicationStrategyOverview = {
    modeLabel,
    ringkasanArah,
    fokusAudiens: primaryGuidance.audience,
    nadaKomunikasi,
    ritmeMingguan,
    celahKomunikasi: celahKomunikasi.slice(0, 4),
  };

  const rekomendasi: MediaContentRecommendation[] = [];

  if (unaddressedHighRiskBerita.length > 0 && riskiestTopic) {
    const leadBerita = unaddressedHighRiskBerita[0];
    const guidance = getTopicContentGuidance(riskiestTopic.topic);
    rekomendasi.push({
      id: 'rec-crisis-response',
      prioritas: 'Tinggi',
      pilar: 'Respons Cepat & Klarifikasi',
      judul: `Terbitkan konten klarifikasi terukur untuk topik ${riskiestTopic.topic}`,
      alasanData: `Terdapat ${unaddressedHighRiskBerita.length} berita negatif belum tertaut ke konten respons${highRiskCount > 0 ? ` (${highRiskCount} risiko tinggi)` : ''}, termasuk "${leadBerita.judul.slice(0, 72)}${leadBerita.judul.length > 72 ? '…' : ''}".`,
      formatKanal: guidance.format,
      kanalUtama: guidance.primaryChannel,
      sudutPesan: guidance.angle,
      targetWaktu: highRiskCount > 0 ? 'Dalam 24 jam' : '1–3 hari kerja',
      tujuanKomunikasi: 'Mitigasi Risiko & Pemulihan Persepsi',
      audiensSasaran: guidance.audience,
      pesanUtama: guidance.talkingPoints,
      kpiKeberhasilan: guidance.kpi,
      risikoJikaDiabaikan: guidance.riskIfIgnored,
      mitraDisarankan: guidance.collaborators,
      relatedBerita: leadBerita,
    });
  } else if (negatifCount > 0 && riskiestTopic) {
    const guidance = getTopicContentGuidance(riskiestTopic.topic);
    rekomendasi.push({
      id: 'rec-monitor-response',
      prioritas: 'Sedang',
      pilar: 'Mitigasi & Pengawalan Isu',
      judul: `Kawal penayangan dan tindak lanjut isu pada topik ${riskiestTopic.topic}`,
      alasanData: `Seluruh ${negatifCount} berita negatif sudah tertaut ke rencana konten; pastikan eksekusi tepat waktu agar isu tidak kembali mencuat.`,
      formatKanal: guidance.format,
      kanalUtama: guidance.primaryChannel,
      sudutPesan: guidance.angle,
      targetWaktu: 'Pekan ini',
      tujuanKomunikasi: 'Stabilisasi Sentimen & Tindak Lanjut',
      audiensSasaran: guidance.audience,
      pesanUtama: guidance.talkingPoints,
      kpiKeberhasilan: guidance.kpi,
      risikoJikaDiabaikan: guidance.riskIfIgnored,
      mitraDisarankan: guidance.collaborators,
    });
  }

  if (bestPositiveTopic && positifCount > 0) {
    const guidance = getTopicContentGuidance(bestPositiveTopic.topic);
    rekomendasi.push({
      id: 'rec-amplify-positive',
      prioritas: negatifCount === 0 ? 'Tinggi' : 'Sedang',
      pilar: 'Amplifikasi Capaian',
      judul: `Gandakan jangkauan sentimen positif pada topik ${bestPositiveTopic.topic}`,
      alasanData: `Tercatat ${bestPositiveTopic.positif} berita positif di topik ${bestPositiveTopic.topic} (${positifPct}% dari seluruh kliping bernada positif).`,
      formatKanal: guidance.format,
      kanalUtama: guidance.primaryChannel,
      sudutPesan: `Kemas ulang capaian dan data terverifikasi menjadi cerita visual ringkas berorientasi manfaat bagi masyarakat Lampung.`,
      targetWaktu: '1–2 konten per minggu',
      tujuanKomunikasi: 'Penguatan Kepercayaan & Reputasi Lembaga',
      audiensSasaran: guidance.audience,
      pesanUtama: guidance.talkingPoints,
      kpiKeberhasilan: `Jangkauan dan konsistensi narasi positif topik ${bestPositiveTopic.topic} meningkat sepanjang bulan berjalan.`,
      risikoJikaDiabaikan: 'Momentum pemberitaan positif cepat meredup tanpa pengemasan ulang di kanal media sosial resmi.',
      mitraDisarankan: guidance.collaborators,
    });
  }

  if (netralPct >= 35 || (topTopic && topTopic.netral >= 2)) {
    const eduTopic = topTopic ? topTopic.topic : 'APBN & TKD';
    const guidance = getTopicContentGuidance(eduTopic);
    rekomendasi.push({
      id: 'rec-educate-neutral',
      prioritas: 'Sedang',
      pilar: 'Edukasi & Pembentukan Persepsi',
      judul: `Konversi pemberitaan netral topik ${eduTopic} menjadi literasi publik`,
      alasanData: `${netralCount} berita (${netralPct}%) masih bernada netral/informatif sehingga peluang mengarahkan pemahaman publik sangat terbuka.`,
      formatKanal: guidance.format,
      kanalUtama: guidance.primaryChannel,
      sudutPesan: guidance.angle,
      targetWaktu: '2–4 konten per bulan',
      tujuanKomunikasi: 'Literasi Publik & Kepemimpinan Narasi',
      audiensSasaran: guidance.audience,
      pesanUtama: guidance.talkingPoints,
      kpiKeberhasilan: guidance.kpi,
      risikoJikaDiabaikan: guidance.riskIfIgnored,
      mitraDisarankan: guidance.collaborators,
    });
  }

  if (kontenScheduledAll === 0 || kontenCompletionPctAll < 50 || kontenPendingQueueCount >= 3) {
    rekomendasi.push({
      id: 'rec-calendar-execution',
      prioritas: kontenScheduledAll === 0 ? 'Tinggi' : 'Sedang',
      pilar: 'Eksekusi Kalender Konten',
      judul:
        kontenScheduledAll === 0
          ? 'Susun jadwal publikasi rutin selaras dengan topik pemberitaan'
          : 'Tuntaskan antrean produksi dan review untuk meningkatkan rasio tayang',
      alasanData:
        kontenScheduledAll === 0
          ? 'Belum ada rencana konten terjadwal yang mendampingi pemantauan media saat ini.'
          : `Rasio tayang baru ${kontenCompletionPctAll}% (${kontenTayangAll}/${kontenScheduledAll})${kontenPendingQueueCount > 0 ? ` dengan ${kontenPendingQueueCount} item menunggu di antrean usulan/revisi/review` : ''}.`,
      formatKanal: 'Kalender Konten Lintas Kanal (Instagram, TikTok, Website)',
      kanalUtama: 'Instagram',
      sudutPesan: 'Terapkan ritme 2 konten edukasi/capaian per minggu dan sediakan slot tanggap cepat apabila muncul berita berisiko sedang/tinggi.',
      targetWaktu: 'Siklus mingguan',
      tujuanKomunikasi: 'Disiplin Eksekusi & Kehadiran Konsisten',
      audiensSasaran: 'Seluruh pengikut kanal resmi dan mitra kerja Kanwil DJPb Lampung',
      pesanUtama: [
        'Tentukan PIC dan tenggat jelas untuk setiap usulan konten yang tertahan pada status Review/Revisi.',
        'Sisakan 1 slot cadangan tiap pekan untuk merespons pemberitaan aktual di Lampung.',
        'Gunakan ulang 1 riset data untuk 3 format berbeda (infografis IG, video pendek TikTok, berita Website).',
      ],
      kpiKeberhasilan: 'Rasio tayang bulanan meningkat menjadi ≥ 75% dan antrean tertahan ≤ 2 item.',
      risikoJikaDiabaikan: 'Analisis media yang tajam tidak berujung pada kehadiran komunikasi publik yang nyata.',
      mitraDisarankan: 'Tim Humas/TURT dan pengusul konten lintas bagian/bidang',
    });
  }

  if (triangulationStrength !== 'Tinggi' || singleSourceConcentrationWarning) {
    rekomendasi.push({
      id: 'rec-triangulation-quality',
      prioritas: 'Rendah',
      pilar: 'Penguatan Data & Triangulasi',
      judul: 'Perluas variasi sumber media lokal dan validasi sentimen manual',
      alasanData: singleSourceConcentrationWarning
        ? `Porsi ${sourceBreakdown[0]?.name || 'media utama'} mencapai ${topSourceSharePct}% dari ${uniqueMediaCount} media yang tercatat.`
        : `Kekuatan triangulasi saat ini berada di tingkat ${triangulationStrength} (${totalBerita} berita, ${uniqueMediaCount} media, ${verifiedPct}% tervalidasi).`,
      formatKanal: 'Pengaturan Kata Kunci RSS & Review Kliping',
      kanalUtama: 'Website',
      sudutPesan: 'Tambahkan label kata kunci lokal Lampung (kabupaten/kota, TKD, UMKM) dan lakukan koreksi manual agar analisis makin presisi.',
      targetWaktu: 'Evaluasi akhir bulan',
      tujuanKomunikasi: 'Akurasi Intelijen Media',
      audiensSasaran: 'Tim Humas/TURT dan Pimpinan pengambil keputusan',
      pesanUtama: [
        'Aktifkan penarikan RSS otomatis untuk kata kunci daerah (Bandar Lampung, Metro, KPPN, TKD, KUR Lampung).',
        'Validasi manual berita dengan tingkat keyakinan rendah atau risiko sedang/tinggi.',
        'Evaluasi keberagaman outlet tiap bulan agar tidak bias satu media saja.',
      ],
      kpiKeberhasilan: 'Tingkat triangulasi naik ke Sedang/Tinggi dengan validasi manual ≥ 50% berita penting.',
      risikoJikaDiabaikan: 'Keputusan strategi berisiko bias terhadap satu sudut pandang media atau melewatkan isu lokal penting.',
      mitraDisarankan: 'Pelaksana TURT & Admin PINTU',
    });
  }

  const priorityOrder: Record<RecommendationPriority, number> = { Tinggi: 0, Sedang: 1, Rendah: 2 };
  const rekomendasiStrategi = rekomendasi
    .sort((a, b) => priorityOrder[a.prioritas] - priorityOrder[b.prioritas])
    .slice(0, 5);

  return {
    totalBerita,
    dateFrom,
    dateTo,
    scopedMonthKey,
    scopedBeritaCount,
    positifCount,
    netralCount,
    negatifCount,
    positifPct,
    netralPct,
    negatifPct,
    netSentimentScore,
    highRiskCount,
    verifiedCount,
    verifiedPct,
    dominantTone,
    triangulationStrength,
    triangulationNote,
    uniqueMediaCount,
    lampungMediaCount,
    lampungBeritaPct,
    topSourceSharePct,
    singleSourceConcentrationWarning,
    mediaConsensus,
    mediaConsensusDetail,
    sourceBreakdown,
    topicBreakdown,
    topTopic,
    riskiestTopic,
    bestPositiveTopic,
    unaddressedNegativeTopics,
    unaddressedHighRiskBerita,
    trendDirection,
    trendDeltaScore,
    trendDetail,
    kontenTotalAll,
    kontenScheduledAll,
    kontenTayangAll,
    kontenCompletionPctAll,
    kontenPendingQueueCount,
    kontenLinkedToNegatifCount,
    kontenAlignmentLabel,
    kontenAlignmentDetail,
    framingDominan: framingStats.dominantLabel,
    narasiAspek,
    narasiParagraf,
    strategiKomunikasi,
    rekomendasiStrategi,
  };
}

export function formatMediaNarrativeForCopy(
  synthesis: MediaSentimentSynthesis,
  appName = 'PINTU',
): string {
  const lines: string[] = [
    `*NARASI ANALISIS SENTIMEN & TRIANGULASI PEMBERITAAN*`,
    `Basis Data: ${synthesis.totalBerita} berita tercatat${synthesis.dateFrom ? ` (${synthesis.dateFrom} s.d. ${synthesis.dateTo})` : ''}`,
    `Posisi Nada: *${synthesis.dominantTone}* · Kekuatan Triangulasi: *${synthesis.triangulationStrength}*`,
    '',
    ...synthesis.narasiAspek.flatMap((aspek) => [
      `*${aspek.nomor}. ${aspek.judul.toUpperCase()}* (${aspek.ringkasanLabel})`,
      aspek.isi,
      '',
    ]),
  ];

  if (synthesis.strategiKomunikasi) {
    lines.push(`*ARAH STRATEGI KOMUNIKASI:* *${synthesis.strategiKomunikasi.modeLabel}*`);
    lines.push(synthesis.strategiKomunikasi.ringkasanArah);
    lines.push(`Nada: ${synthesis.strategiKomunikasi.nadaKomunikasi}`);
    lines.push(`Ritme: ${synthesis.strategiKomunikasi.ritmeMingguan}`);
    lines.push(`Audiens utama: ${synthesis.strategiKomunikasi.fokusAudiens}`);
    lines.push('');
  }

  if (synthesis.rekomendasiStrategi.length > 0) {
    lines.push(`*REKOMENDASI STRATEGI KONTEN:*`);
    synthesis.rekomendasiStrategi.forEach((rec, idx) => {
      const extra = [
        rec.tujuanKomunikasi ? `   Tujuan: ${rec.tujuanKomunikasi}` : '',
        rec.audiensSasaran ? `   Audiens: ${rec.audiensSasaran}` : '',
        rec.pesanUtama && rec.pesanUtama.length > 0
          ? `   Pesan kunci:\n${rec.pesanUtama.map((p) => `   - ${p}`).join('\n')}`
          : '',
        rec.kpiKeberhasilan ? `   KPI: ${rec.kpiKeberhasilan}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      lines.push(
        `${idx + 1}. [${rec.prioritas}] *${rec.judul}* (${rec.targetWaktu})\n   Kanal: ${rec.formatKanal}\n   Pesan: ${rec.sudutPesan}${extra ? `\n${extra}` : ''}`,
      );
    });
  }

  lines.push('');
  lines.push(`_Kompilasi otomatis dari data terekam · Portal ${appName}_`);
  return lines.join('\n');
}

const VALID_RSS_SYNC_INTERVALS = new Set<MediaRssSyncIntervalHours>([1, 3, 6, 12, 24]);

export function sanitizeMediaRssAutoSyncConfig(raw: unknown): MediaRssAutoSyncConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawInterval = Number(obj.intervalHours);
  const intervalHours: MediaRssSyncIntervalHours = VALID_RSS_SYNC_INTERVALS.has(
    rawInterval as MediaRssSyncIntervalHours,
  )
    ? (rawInterval as MediaRssSyncIntervalHours)
    : 6;
  const rawStatus = String(obj.lastRunStatus || '').trim();
  const lastRunStatus =
    rawStatus === 'success' || rawStatus === 'partial' || rawStatus === 'error'
      ? rawStatus
      : undefined;
  return {
    enabled: Boolean(obj.enabled),
    intervalHours,
    lampungOnly: obj.lampungOnly !== false,
    autoAnalyzeNlp: Boolean(obj.autoAnalyzeNlp),
    ...(typeof obj.lastRunAt === 'string' && obj.lastRunAt.trim() ? { lastRunAt: obj.lastRunAt.trim() } : {}),
    ...(lastRunStatus ? { lastRunStatus } : {}),
    ...(typeof obj.lastRunSummary === 'string' && obj.lastRunSummary.trim()
      ? { lastRunSummary: obj.lastRunSummary.trim().slice(0, 320) }
      : {}),
    ...(typeof obj.lastAddedCount === 'number' && Number.isFinite(obj.lastAddedCount)
      ? { lastAddedCount: Math.max(0, Math.round(obj.lastAddedCount)) }
      : {}),
    ...(typeof obj.lastDuplicateCount === 'number' && Number.isFinite(obj.lastDuplicateCount)
      ? { lastDuplicateCount: Math.max(0, Math.round(obj.lastDuplicateCount)) }
      : {}),
    ...(typeof obj.lastFilteredOutCount === 'number' && Number.isFinite(obj.lastFilteredOutCount)
      ? { lastFilteredOutCount: Math.max(0, Math.round(obj.lastFilteredOutCount)) }
      : {}),
    ...(typeof obj.lastError === 'string' && obj.lastError.trim()
      ? { lastError: obj.lastError.trim().slice(0, 300) }
      : {}),
    ...(typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? { updatedAt: obj.updatedAt.trim() }
      : {}),
  };
}

const VALID_NARRATIVE_MONTH_RE = /^(ALL|\d{4}-\d{2})$/;
const VALID_REC_PRIORITIES = new Set<'Tinggi' | 'Sedang' | 'Rendah'>(['Tinggi', 'Sedang', 'Rendah']);
const MAX_STORED_AI_NARRATIVES = 24;

function cleanStringArray(raw: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const s = String(item || '').trim().slice(0, maxLen);
    if (s) out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function computeMediaNarrativeFingerprint(
  beritaRecords: MediaBeritaRecord[],
  kontenRecords: KontenRencanaRecord[],
  monthKey: string,
): string {
  const safeMonth = VALID_NARRATIVE_MONTH_RE.test(monthKey) ? monthKey : 'ALL';
  const bParts = (Array.isArray(beritaRecords) ? beritaRecords : [])
    .map((b) => `${b.id}:${b.updatedAt || ''}:${b.sentimenFinal}:${b.tingkatRisiko}:${b.topik}`)
    .sort()
    .join('|');
  const kParts = (Array.isArray(kontenRecords) ? kontenRecords : [])
    .map((k) => `${k.id}:${k.updatedAt || ''}:${k.status}:${k.tanggalRencana || ''}`)
    .sort()
    .join('|');
  const payload = `${safeMonth}#${beritaRecords.length}#${kontenRecords.length}#${bParts}#${kParts}`;
  // FNV-1a 32-bit hash for compact, deterministic cross-runtime fingerprint
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `v1-${(hash >>> 0).toString(16).padStart(8, '0')}-${beritaRecords.length}-${kontenRecords.length}`;
}

export function sanitizeMediaAiNarrativeRecord(raw: unknown): MediaAiNarrativeRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const monthKey = String(obj.monthKey || '').trim();
  if (!VALID_NARRATIVE_MONTH_RE.test(monthKey)) return null;

  const ringkasanEksekutif = String(obj.ringkasanEksekutif || '').trim().slice(0, 1200);
  if (!ringkasanEksekutif) return null;

  const rawRecs = Array.isArray(obj.rekomendasiStrategi) ? obj.rekomendasiStrategi : [];
  const rekomendasiStrategi: MediaAiNarrativeRecommendation[] = [];
  for (let i = 0; i < rawRecs.length && rekomendasiStrategi.length < 6; i += 1) {
    const r = rawRecs[i] && typeof rawRecs[i] === 'object' ? (rawRecs[i] as Record<string, unknown>) : null;
    if (!r) continue;
    const judul = String(r.judul || '').trim().slice(0, 200);
    if (!judul) continue;
    const rawPrio = String(r.prioritas || 'Sedang').trim() as 'Tinggi' | 'Sedang' | 'Rendah';
    const prioritas = VALID_REC_PRIORITIES.has(rawPrio) ? rawPrio : 'Sedang';
    const rawKanal = String(r.kanalUtama || '').trim() as KontenChannel;
    const kanalUtama = KONTEN_CHANNELS.includes(rawKanal) ? rawKanal : undefined;
    const pesanUtama = cleanStringArray(r.pesanUtama, 5, 240);
    rekomendasiStrategi.push({
      id: String(r.id || `AI-REC-${monthKey}-${i + 1}`).trim().slice(0, 80),
      prioritas,
      pilar: String(r.pilar || 'Strategi Komunikasi').trim().slice(0, 80),
      judul,
      alasanData: String(r.alasanData || '').trim().slice(0, 400),
      formatKanal: String(r.formatKanal || kanalUtama || 'Instagram / Website').trim().slice(0, 140),
      ...(kanalUtama ? { kanalUtama } : {}),
      sudutPesan: String(r.sudutPesan || '').trim().slice(0, 320),
      targetWaktu: String(r.targetWaktu || 'Pekan ini').trim().slice(0, 80),
      ...(String(r.tujuanKomunikasi || '').trim()
        ? { tujuanKomunikasi: String(r.tujuanKomunikasi).trim().slice(0, 260) }
        : {}),
      ...(String(r.audiensSasaran || '').trim()
        ? { audiensSasaran: String(r.audiensSasaran).trim().slice(0, 220) }
        : {}),
      ...(pesanUtama.length > 0 ? { pesanUtama } : {}),
      ...(String(r.kpiKeberhasilan || '').trim()
        ? { kpiKeberhasilan: String(r.kpiKeberhasilan).trim().slice(0, 220) }
        : {}),
      ...(String(r.risikoJikaDiabaikan || '').trim()
        ? { risikoJikaDiabaikan: String(r.risikoJikaDiabaikan).trim().slice(0, 260) }
        : {}),
      ...(String(r.mitraDisarankan || '').trim()
        ? { mitraDisarankan: String(r.mitraDisarankan).trim().slice(0, 200) }
        : {}),
    });
  }

  const holdingStatement = String(obj.holdingStatement || '').trim().slice(0, 800);
  const generatedAt =
    typeof obj.generatedAt === 'string' && obj.generatedAt.trim()
      ? obj.generatedAt.trim().slice(0, 64)
      : new Date().toISOString();

  return {
    monthKey,
    generatedAt,
    generatedBy: String(obj.generatedBy || 'Admin / Pelaksana TURT').trim().slice(0, 120),
    modelLabel: String(obj.modelLabel || 'Gemini AI').trim().slice(0, 60),
    sourceBeritaCount: Math.max(0, Math.round(Number(obj.sourceBeritaCount) || 0)),
    sourceKontenCount: Math.max(0, Math.round(Number(obj.sourceKontenCount) || 0)),
    dataFingerprint: String(obj.dataFingerprint || '').trim().slice(0, 80),
    ringkasanEksekutif,
    narasiSentimen: String(obj.narasiSentimen || '').trim().slice(0, 1200),
    catatanTriangulasi: String(obj.catatanTriangulasi || '').trim().slice(0, 1000),
    sorotanLintasMedia: cleanStringArray(obj.sorotanLintasMedia, 6, 300),
    modeLabel: String(obj.modeLabel || 'Mode Konsolidasi Strategis').trim().slice(0, 80),
    ringkasanArah: String(obj.ringkasanArah || '').trim().slice(0, 600),
    nadaKomunikasi: String(obj.nadaKomunikasi || '').trim().slice(0, 180),
    ritmeMingguan: String(obj.ritmeMingguan || '').trim().slice(0, 180),
    fokusAudiens: String(obj.fokusAudiens || '').trim().slice(0, 220),
    celahKomunikasi: cleanStringArray(obj.celahKomunikasi, 6, 280),
    ...(holdingStatement ? { holdingStatement } : {}),
    prioritasTujuhHari: cleanStringArray(obj.prioritasTujuhHari, 6, 260),
    rekomendasiStrategi,
  };
}

export function sanitizeMediaAiNarrativesMap(
  raw: unknown,
): Record<string, MediaAiNarrativeRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries: Array<[string, MediaAiNarrativeRecord]> = [];
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const clean = sanitizeMediaAiNarrativeRecord(
      val && typeof val === 'object' ? { ...(val as Record<string, unknown>), monthKey: key } : null,
    );
    if (clean) entries.push([clean.monthKey, clean]);
  }
  entries.sort((a, b) => (a[1].generatedAt < b[1].generatedAt ? 1 : -1));
  const out: Record<string, MediaAiNarrativeRecord> = {};
  for (const [k, v] of entries.slice(0, MAX_STORED_AI_NARRATIVES)) {
    out[k] = v;
  }
  return out;
}

export function formatMediaAiNarrativeForCopy(
  record: MediaAiNarrativeRecord,
  appName = 'PINTU',
): string {
  const periodLabel =
    record.monthKey === 'ALL' ? 'Semua Periode' : formatMonthLabelIndo(record.monthKey);
  const lines: string[] = [
    `*NARASI ANALISIS SENTIMEN & STRATEGI KOMUNIKASI (AI)*`,
    `Periode: ${periodLabel} · Sumber: ${record.sourceBeritaCount} berita`,
    `Disusun oleh: ${record.generatedBy} (${record.modelLabel})`,
    '',
    `*RINGKASAN EKSEKUTIF*`,
    record.ringkasanEksekutif,
  ];
  if (record.narasiSentimen) {
    lines.push('', '*DINAMIKA SENTIMEN*', record.narasiSentimen);
  }
  if (record.catatanTriangulasi) {
    lines.push('', '*TRIANGULASI LINTAS MEDIA*', record.catatanTriangulasi);
  }
  if (record.sorotanLintasMedia.length > 0) {
    lines.push(...record.sorotanLintasMedia.map((s) => `• ${s}`));
  }
  lines.push(
    '',
    `*ARAH STRATEGI: ${record.modeLabel}*`,
    record.ringkasanArah,
    record.nadaKomunikasi ? `Nada: ${record.nadaKomunikasi}` : '',
    record.ritmeMingguan ? `Ritme: ${record.ritmeMingguan}` : '',
    record.fokusAudiens ? `Audiens: ${record.fokusAudiens}` : '',
  );
  if (record.celahKomunikasi.length > 0) {
    lines.push('', '*CELAH KOMUNIKASI*', ...record.celahKomunikasi.map((c) => `• ${c}`));
  }
  if (record.holdingStatement) {
    lines.push('', '*DRAF HOLDING STATEMENT*', `"${record.holdingStatement}"`);
  }
  if (record.prioritasTujuhHari.length > 0) {
    lines.push('', '*PRIORITAS 7 HARI*', ...record.prioritasTujuhHari.map((p, i) => `${i + 1}. ${p}`));
  }
  if (record.rekomendasiStrategi.length > 0) {
    lines.push('', '*REKOMENDASI KONTEN*');
    record.rekomendasiStrategi.forEach((rec, i) => {
      lines.push(`${i + 1}. [${rec.prioritas}] ${rec.judul} (${rec.formatKanal} · ${rec.targetWaktu})`);
      if (rec.sudutPesan) lines.push(`   Sudut: ${rec.sudutPesan}`);
      if (rec.kpiKeberhasilan) lines.push(`   KPI: ${rec.kpiKeberhasilan}`);
    });
  }
  lines.push('', `_Draf rekomendasi AI dari data terekam · Portal ${appName} (harap direviu sebelum rilis)_`);
  return lines.filter((l, i, arr) => !(l === '' && arr[i - 1] === '')).join('\n');
}

const ALLOWED_RSS_HOSTS = new Set([
  'www.google.com',
  'google.com',
  'www.google.co.id',
  'google.co.id',
  'news.google.com',
]);

export function sanitizeGoogleAlertsRssUrl(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_RSS_HOSTS.has(host)) return '';
    const isAlertsFeed =
      (host === 'www.google.com' ||
        host === 'google.com' ||
        host === 'www.google.co.id' ||
        host === 'google.co.id') &&
      parsed.pathname.startsWith('/alerts/feeds/');
    const isNewsFeed = host === 'news.google.com' && parsed.pathname.startsWith('/rss');
    if (!isAlertsFeed && !isNewsFeed) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function parseRssKeywordsInput(raw?: string | string[] | null): string[] {
  const sourceItems = Array.isArray(raw) ? raw : [String(raw || '')];
  const tokens: string[] = [];

  for (const item of sourceItems) {
    const str = String(item || '').trim();
    if (!str) continue;
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
        current += ch;
      } else if (!inQuotes && (ch === '\n' || ch === '\r' || ch === ',' || ch === ';')) {
        const cleaned = current.trim().replace(/\s+/g, ' ').slice(0, 100);
        if (cleaned) tokens.push(cleaned);
        current = '';
      } else {
        current += ch;
      }
    }
    const tail = current.trim().replace(/\s+/g, ' ').slice(0, 100);
    if (tail) tokens.push(tail);
  }

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const kw of tokens) {
    const key = kw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(kw);
    if (unique.length >= 15) break;
  }
  return unique;
}

export function getRssFeedKeywords(feed: { kataKunci?: string; kataKunciList?: string[] }): string[] {
  if (Array.isArray(feed.kataKunciList) && feed.kataKunciList.length > 0) {
    const parsed = parseRssKeywordsInput(feed.kataKunciList);
    if (parsed.length > 0) return parsed;
  }
  return parseRssKeywordsInput(feed.kataKunci);
}

export function formatRssKeywordsForQuery(keywords: string[]): string {
  const cleaned = parseRssKeywordsInput(keywords);
  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) return cleaned[0].slice(0, 200);
  const terms = cleaned.map((kw) => {
    if (kw.includes('"') || /\s+(OR|AND)\s+/i.test(kw) || !kw.includes(' ')) {
      return kw;
    }
    return `"${kw}"`;
  });
  return `(${terms.join(' OR ')})`.slice(0, 400);
}

export function isValidIsoDateStr(value?: string | null): value is string {
  const s = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function shiftIsoDateDays(dateIso: string, deltaDays: number): string {
  if (!isValidIsoDateStr(dateIso)) return '';
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

const LAMPUNG_REGION_PATTERN =
  /\b(lampung|bandar\s*lampung|bandarlampung|kota\s+metro|pemkot\s+metro|tanggamus|pringsewu|pesawaran|pesisir\s+barat|way\s+kanan|tulang\s*bawang|mesuji|kalianda|kotabumi|gunung\s+sugih|sukadana|gedong\s+tataan|kota\s*agung|blambangan\s+umpu|menggala|panaragan|krui|liwa|bakauheni|natar|teluk\s*betung|tanjung\s*karang|lamtim|lamsel|lamteng|lamut|lambar|tubaba|pesibar|lampost|radar\s*lampung|tribun\s*lampung|lampung\s*pro|rmol\s*lampung|kupas\s*tuntas|saibumi|duajurai|teras\s*lampung|fajar\s*lampung|berita\s*lampung)\b/i;

const LAMPUNG_HOST_PATTERN =
  /(lampung|lampost|kupastuntas|saibumi|duajurai|radarlpg)/i;

/**
 * Memeriksa apakah artikel berita (judul, cuplikan, nama media, atau host tautan)
 * benar-benar relevan dengan wilayah Provinsi Lampung.
 */
export function matchesLampungRegion(article: {
  judul?: string;
  cuplikan?: string;
  sumberMedia?: string;
  linkBerita?: string;
}): boolean {
  const judul = String(article.judul || '');
  const cuplikan = String(article.cuplikan || '');
  const sumber = String(article.sumberMedia || '');
  if (LAMPUNG_REGION_PATTERN.test(judul)) return true;
  if (LAMPUNG_REGION_PATTERN.test(cuplikan)) return true;
  if (LAMPUNG_REGION_PATTERN.test(sumber)) return true;
  if (article.linkBerita) {
    try {
      const host = new URL(article.linkBerita).hostname;
      if (LAMPUNG_HOST_PATTERN.test(host)) return true;
    } catch {
      // ignore invalid URL
    }
  }
  return false;
}

export function buildGoogleNewsRssUrl(
  kataKunciOrList: string | string[],
  dateFrom?: string,
  dateTo?: string,
  lampungOnly = true,
): string {
  const keywords = parseRssKeywordsInput(kataKunciOrList);
  let baseQuery =
    keywords.length > 0
      ? formatRssKeywordsForQuery(keywords)
      : String(Array.isArray(kataKunciOrList) ? kataKunciOrList.join(' ') : kataKunciOrList || '')
          .trim()
          .slice(0, 400);
  if (!baseQuery) return '';

  if (lampungOnly) {
    const allHaveLampung =
      keywords.length > 0
        ? keywords.every((kw) => /\blampung\b/i.test(kw))
        : /\blampung\b/i.test(baseQuery);
    if (!allHaveLampung) {
      const wrapped =
        baseQuery.startsWith('(') && baseQuery.endsWith(')') ? baseQuery : `(${baseQuery})`;
      baseQuery = `${wrapped} "Lampung"`;
    }
  }

  const parts = [baseQuery];
  // Pad after/before by 1 day to account for UTC vs WIB boundary; exact WIB range filtering runs server-side
  if (isValidIsoDateStr(dateFrom)) {
    const paddedAfter = shiftIsoDateDays(dateFrom, -1);
    if (paddedAfter) parts.push(`after:${paddedAfter}`);
  }
  if (isValidIsoDateStr(dateTo)) {
    const paddedBefore = shiftIsoDateDays(dateTo, 1);
    if (paddedBefore) parts.push(`before:${paddedBefore}`);
  }

  return `https://news.google.com/rss/search?q=${encodeURIComponent(parts.join(' '))}&hl=id&gl=ID&ceid=ID:id`;
}

export function sanitizeGoogleAlertsRssFeeds(raw: unknown): GoogleAlertsRssFeed[] {
  if (!Array.isArray(raw)) return [];
  const map = new Map<string, GoogleAlertsRssFeed>();
  const nowIso = new Date().toISOString();
  for (let i = 0; i < raw.length && map.size < 20; i++) {
    const it = raw[i];
    if (!it || typeof it !== 'object') continue;
    const obj = it as Partial<GoogleAlertsRssFeed>;
    const keywordList = getRssFeedKeywords({
      kataKunci: obj.kataKunci,
      kataKunciList: obj.kataKunciList,
    });
    const kataKunci =
      keywordList.length > 0
        ? keywordList.join(', ').slice(0, 400)
        : String(obj.kataKunci || '').trim().slice(0, 400);
    if (!kataKunci) continue;
    const nama = String(obj.nama || kataKunci).trim().slice(0, 120);
    const id = String(obj.id || `RSS-${i + 1}`).trim().slice(0, 80);
    const rssUrl = sanitizeGoogleAlertsRssUrl(obj.rssUrl);
    map.set(id, {
      id,
      nama,
      kataKunci,
      ...(keywordList.length > 0 ? { kataKunciList: keywordList } : {}),
      ...(rssUrl ? { rssUrl } : {}),
      aktif: obj.aktif !== false,
      updatedAt: String(obj.updatedAt || nowIso),
    });
  }
  return Array.from(map.values());
}
