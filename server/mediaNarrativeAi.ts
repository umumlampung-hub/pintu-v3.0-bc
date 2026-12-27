import { GoogleGenAI } from '@google/genai';
import {
  buildMediaSentimentSynthesis,
  computeMediaNarrativeFingerprint,
  formatMonthLabelIndo,
  KONTEN_CHANNELS,
  sanitizeMediaAiNarrativeRecord,
} from '../src/utils/mediaAnalysis.ts';
import type {
  KontenRencanaRecord,
  MediaAiNarrativeRecord,
  MediaBeritaRecord,
} from '../src/types/pintu.ts';

const NARRATIVE_MODEL = 'gemini-helium';
const MAX_BERITA_CONTEXT = 40;
const MAX_KONTEN_CONTEXT = 25;

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  if (cachedClient && cachedApiKey === key) return cachedClient;
  cachedApiKey = key;
  cachedClient = new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return cachedClient;
}

const NARRATIVE_SYSTEM_INSTRUCTION = `Anda adalah analis media senior dan perencana strategi komunikasi untuk Kantor Wilayah Direktorat Jenderal Perbendaharaan (DJPb) Provinsi Lampung, Kementerian Keuangan RI.

Tugas Anda adalah menyusun "Narasi Analisis Sentimen & Triangulasi Pemberitaan" yang TAJAM, PRAKTIKAL, dan LANGSUNG SIAP DIPAKAI pimpinan maupun tim humas/TURT berdasarkan data terekam.

Aturan ketat anti-halusinasi:
1. HANYA gunakan fakta, angka statistik, judul berita, nama media, topik, sentimen, dan daftar rencana konten yang tercantum pada data masukan.
2. JANGAN mengarang angka, kutipan pejabat, nama media baru, atau peristiwa yang tidak ada pada data.
3. Lakukan triangulasi nyata: bandingkan apakah isu tertentu diberitakan lintas media secara seragam, berbeda sudut pandang, atau hanya berasal dari satu media tunggal.
4. Identifikasi celah antara isu media yang ramai/berisiko dan kalender rencana konten yang sudah tersedia.
5. Gunakan Bahasa Indonesia eksekutif yang ringkas, lugas, dan tidak bertele-tele.
6. Nilai kanalUtama HANYA boleh salah satu dari: "Instagram", "TikTok", "YouTube", "Website", "Press Release", "Lainnya".
7. Nilai prioritas HANYA boleh salah satu dari: "Tinggi", "Sedang", "Rendah".
8. Field holdingStatement diisi hanya jika terdapat berita bersentimen Negatif atau risiko Sedang/Tinggi; jika tidak ada, isi string kosong "".
9. Susun 3 sampai 5 rekomendasiStrategi yang konkret, menyebut isu nyata dari data, lengkap dengan tujuanKomunikasi, audiensSasaran, pesanUtama (2-3 poin tajam), kpiKeberhasilan, risikoJikaDiabaikan, dan mitraDisarankan.`;

const NARRATIVE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    ringkasanEksekutif: { type: 'string' },
    narasiSentimen: { type: 'string' },
    catatanTriangulasi: { type: 'string' },
    sorotanLintasMedia: { type: 'array', items: { type: 'string' } },
    modeLabel: { type: 'string' },
    ringkasanArah: { type: 'string' },
    nadaKomunikasi: { type: 'string' },
    ritmeMingguan: { type: 'string' },
    fokusAudiens: { type: 'string' },
    celahKomunikasi: { type: 'array', items: { type: 'string' } },
    holdingStatement: { type: 'string' },
    prioritasTujuhHari: { type: 'array', items: { type: 'string' } },
    rekomendasiStrategi: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          prioritas: { type: 'string', enum: ['Tinggi', 'Sedang', 'Rendah'] },
          pilar: { type: 'string' },
          judul: { type: 'string' },
          alasanData: { type: 'string' },
          formatKanal: { type: 'string' },
          kanalUtama: {
            type: 'string',
            enum: ['Instagram', 'TikTok', 'YouTube', 'Website', 'Press Release', 'Lainnya'],
          },
          sudutPesan: { type: 'string' },
          targetWaktu: { type: 'string' },
          tujuanKomunikasi: { type: 'string' },
          audiensSasaran: { type: 'string' },
          pesanUtama: { type: 'array', items: { type: 'string' } },
          kpiKeberhasilan: { type: 'string' },
          risikoJikaDiabaikan: { type: 'string' },
          mitraDisarankan: { type: 'string' },
        },
        required: [
          'prioritas',
          'pilar',
          'judul',
          'alasanData',
          'formatKanal',
          'kanalUtama',
          'sudutPesan',
          'targetWaktu',
          'tujuanKomunikasi',
          'audiensSasaran',
          'pesanUtama',
          'kpiKeberhasilan',
          'risikoJikaDiabaikan',
          'mitraDisarankan',
        ],
      },
    },
  },
  required: [
    'ringkasanEksekutif',
    'narasiSentimen',
    'catatanTriangulasi',
    'sorotanLintasMedia',
    'modeLabel',
    'ringkasanArah',
    'nadaKomunikasi',
    'ritmeMingguan',
    'fokusAudiens',
    'celahKomunikasi',
    'holdingStatement',
    'prioritasTujuhHari',
    'rekomendasiStrategi',
  ],
};

function selectRepresentativeBerita(list: MediaBeritaRecord[]): MediaBeritaRecord[] {
  const rank = (b: MediaBeritaRecord): number => {
    let score = 0;
    if (b.sentimenFinal === 'Negatif' && b.tingkatRisiko === 'Tinggi') score += 100;
    else if (b.sentimenFinal === 'Negatif') score += 60;
    else if (b.tingkatRisiko === 'Tinggi') score += 50;
    else if (b.tingkatRisiko === 'Sedang') score += 30;
    return score;
  };
  return [...list]
    .sort((a, b) => {
      const diff = rank(b) - rank(a);
      if (diff !== 0) return diff;
      return String(b.tanggal || '').localeCompare(String(a.tanggal || ''));
    })
    .slice(0, MAX_BERITA_CONTEXT);
}

function getTodayWibServer(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export interface GenerateNarrativeInput {
  monthKey: string;
  beritaRecords: MediaBeritaRecord[];
  kontenRecords: KontenRencanaRecord[];
  generatedBy: string;
}

export async function generateMediaAiNarrative(
  input: GenerateNarrativeInput,
): Promise<MediaAiNarrativeRecord> {
  const safeMonth = /^(ALL|\d{4}-\d{2})$/.test(String(input.monthKey || '').trim())
    ? String(input.monthKey).trim()
    : 'ALL';
  const beritaList = Array.isArray(input.beritaRecords) ? input.beritaRecords : [];
  const kontenList = Array.isArray(input.kontenRecords) ? input.kontenRecords : [];

  if (beritaList.length === 0) {
    throw new Error('Belum ada kliping berita yang dapat dirangkum menjadi Narasi AI.');
  }

  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'Layanan AI belum dikonfigurasi pada server (GEMINI_API_KEY belum tersedia). Narasi lokal tetap ditampilkan.',
    );
  }

  const todayWib = getTodayWibServer();
  const synthesis = buildMediaSentimentSynthesis(beritaList, kontenList, safeMonth, todayWib);
  const selectedBerita = selectRepresentativeBerita(beritaList);
  const selectedKonten = [...kontenList]
    .sort((a, b) => String(b.tanggalRencana || '').localeCompare(String(a.tanggalRencana || '')))
    .slice(0, MAX_KONTEN_CONTEXT);

  const periodLabel = safeMonth === 'ALL' ? 'Semua Periode' : formatMonthLabelIndo(safeMonth);

  const contextLines: string[] = [
    `PERIODE FOKUS: ${periodLabel} (kode: ${safeMonth}) | Tanggal analisis: ${todayWib} (WIB)`,
    `STATISTIK KOMPILASI SELURUH KLIPING (${synthesis.totalBerita} berita, rentang ${synthesis.dateFrom} s.d. ${synthesis.dateTo}):`,
    `- Positif: ${synthesis.positifCount} (${synthesis.positifPct}%), Netral: ${synthesis.netralCount} (${synthesis.netralPct}%), Negatif: ${synthesis.negatifCount} (${synthesis.negatifPct}%)`,
    `- Indeks Sentimen Bersih: ${synthesis.netSentimentScore} | Nada Dominan: ${synthesis.dominantTone}`,
    `- Risiko Tinggi: ${synthesis.highRiskCount} berita | Tervalidasi NLP/manual: ${synthesis.verifiedCount} (${synthesis.verifiedPct}%)`,
    `- Sumber Media Unik: ${synthesis.uniqueMediaCount} media (${synthesis.lampungBeritaPct}% konteks Lampung) | Porsi sumber terbesar: ${synthesis.topSourceSharePct}% (${synthesis.sourceBreakdown[0]?.name || '-'})`,
    `- Arah Tren: ${synthesis.trendDirection} — ${synthesis.trendDetail}`,
    `- Keselarasan Konten Lokal: ${synthesis.kontenAlignmentLabel} — ${synthesis.kontenAlignmentDetail}`,
    '',
    `DAFTAR KLIPING BERITA TERWAKIL (${selectedBerita.length} dari ${beritaList.length} berita):`,
    ...selectedBerita.map((b, i) => {
      const snippet = String(b.cuplikan || '').replace(/\s+/g, ' ').trim().slice(0, 180);
      return `${i + 1}. [${b.tanggal}] ${b.sumberMedia} | Topik: ${b.topik} | Sentimen: ${b.sentimenFinal} | Risiko: ${b.tingkatRisiko} | Judul: "${b.judul}"${snippet ? ` | Cuplikan: ${snippet}` : ''}`;
    }),
    '',
    `RENCANA & REALISASI KONTEN (${selectedKonten.length} dari ${kontenList.length} entri):`,
    ...(selectedKonten.length === 0
      ? ['- Belum ada rencana atau publikasi konten tercatat.']
      : selectedKonten.map(
          (k, i) =>
            `${i + 1}. [${k.tanggalRencana}] ${k.kanal} | Status: ${k.status} | Judul: "${k.judul}"`,
        )),
  ];

  const interaction = await ai.interactions.create({
    model: NARRATIVE_MODEL,
    input: contextLines.join('\n'),
    system_instruction: NARRATIVE_SYSTEM_INSTRUCTION,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: NARRATIVE_RESPONSE_SCHEMA,
    },
    store: false,
  });

  const rawText = String(interaction.output_text || '').trim();
  if (!rawText) {
    throw new Error('Respons AI kosong. Silakan coba kembali beberapa saat lagi.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error('Format respons AI tidak valid. Silakan ulangi penyusunan narasi.');
  }

  const fingerprint = computeMediaNarrativeFingerprint(beritaList, kontenList, safeMonth);
  const nowIso = new Date().toISOString();
  const rawRecs = Array.isArray(parsed.rekomendasiStrategi) ? parsed.rekomendasiStrategi : [];

  const sanitized = sanitizeMediaAiNarrativeRecord({
    ...parsed,
    monthKey: safeMonth,
    generatedAt: nowIso,
    generatedBy: input.generatedBy,
    modelLabel: 'Gemini AI',
    sourceBeritaCount: beritaList.length,
    sourceKontenCount: kontenList.length,
    dataFingerprint: fingerprint,
    rekomendasiStrategi: rawRecs.map((rec, idx) => {
      const obj = rec && typeof rec === 'object' ? (rec as Record<string, unknown>) : {};
      const ch = String(obj.kanalUtama || '').trim();
      return {
        ...obj,
        id: `AI-REC-${safeMonth}-${Date.now()}-${idx + 1}`,
        kanalUtama: KONTEN_CHANNELS.includes(ch as typeof KONTEN_CHANNELS[number]) ? ch : 'Instagram',
      };
    }),
  });

  if (!sanitized) {
    throw new Error('Hasil narasi AI tidak memenuhi struktur minimum. Silakan coba kembali.');
  }
  return sanitized;
}
