import type {
  GoogleAlertsRssFeed,
  KontenChannel,
  KontenRencanaRecord,
  KontenStatus,
  MediaBeritaRecord,
  MediaRiskLevel,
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
