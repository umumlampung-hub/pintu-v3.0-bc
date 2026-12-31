import { GoogleGenAI } from '@google/genai';
import {
  analyzeMediaSentiment,
  MEDIA_RISK_LEVELS,
  MEDIA_SENTIMENTS,
  MEDIA_TOPICS,
  sanitizeMediaHttpUrl,
} from '../src/utils/mediaAnalysis.ts';
import type { MediaRiskLevel, MediaSentiment, MediaTopic } from '../src/types/pintu.ts';

export interface MediaNlpRequest {
  judul?: string;
  cuplikan?: string;
  sumberMedia?: string;
  linkBerita?: string;
}

export interface MediaNlpResult {
  sentiment: MediaSentiment;
  confidence: number;
  riskLevel: MediaRiskLevel;
  topic: MediaTopic;
  reason: string;
  suggestedAction: string;
  metodeAnalisis: 'NLP' | 'Lokal';
  extractedTitle?: string;
  extractedSnippet?: string;
  fallbackReason?: string;
}

const NLP_MODEL = 'gemini-helium';

const NLP_SYSTEM_INSTRUCTION = `Anda adalah analis media dan kehumasan profesional untuk Kantor Wilayah Direktorat Jenderal Perbendaharaan (DJPb) Provinsi Lampung, Kementerian Keuangan RI.

Tugas Anda adalah melakukan analisis NLP (Natural Language Processing) terhadap berita media massa berbahasa Indonesia untuk memetakan:
1. sentiment:
   - "Positif": berita memuat capaian, realisasi baik, pertumbuhan, apresiasi, penghargaan, inovasi, kelancaran penyaluran APBN/TKD/KUR/UMi, opini mendukung, atau keberhasilan layanan.
   - "Netral": berita informatif, seremonial, pengumuman, rapat koordinasi, atau pemberitaan berimbang tanpa muatan pujian maupun kritik dominan.
   - "Negatif": berita memuat keluhan, keterlambatan, penolakan, kritik, penurunan tajam, hambatan layanan, polemik, dugaan pelanggaran, atau risiko reputasi.
2. confidence: bilangan bulat 0 sampai 100 mencerminkan tingkat keyakinan klasifikasi berdasarkan kelengkapan teks berita.
3. riskLevel:
   - "Rendah": tidak ada dampak reputasi negatif berarti.
   - "Sedang": ada isu, kritik moderat, atau ketidakpastian yang perlu dipantau.
   - "Tinggi": ada potensi krisis reputasi, dugaan pelanggaran/pungli/korupsi, keluhan luas, atau sorotan tajam.
4. topic: pilih tepat satu dari: "APBN & TKD", "KUR & UMi", "Kinerja Layanan", "Opini & RCE", "Isu & Keluhan", "Lainnya".
5. reason: tepat 1 kalimat singkat objektif dalam Bahasa Indonesia yang menjelaskan alasan penetapan sentimen.
6. suggestedAction: 1 kalimat singkat rekomendasi tindak lanjut humas (mis. klarifikasi/edukasi/amplifikasi konten) dalam Bahasa Indonesia.`;

const NLP_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    sentiment: {
      type: 'string',
      enum: ['Positif', 'Netral', 'Negatif'],
    },
    confidence: {
      type: 'integer',
    },
    riskLevel: {
      type: 'string',
      enum: ['Rendah', 'Sedang', 'Tinggi'],
    },
    topic: {
      type: 'string',
      enum: ['APBN & TKD', 'KUR & UMi', 'Kinerja Layanan', 'Opini & RCE', 'Isu & Keluhan', 'Lainnya'],
    },
    reason: {
      type: 'string',
    },
    suggestedAction: {
      type: 'string',
    },
  },
  required: ['sentiment', 'confidence', 'riskLevel', 'topic', 'reason', 'suggestedAction'],
};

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

function isBlockedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80')
  ) {
    return true;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaTag(html: string, pattern: RegExp): string {
  const m = html.match(pattern);
  if (!m || !m[1]) return '';
  return decodeHtmlEntities(m[1]).slice(0, 600);
}

async function fetchSafeArticleMetadata(
  rawUrl?: string,
): Promise<{ title?: string; snippet?: string }> {
  let currentUrl = sanitizeMediaHttpUrl(rawUrl);
  if (!currentUrl) return {};
  try {
    const MAX_REDIRECTS = 3;
    let res: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const parsed = new URL(currentUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return {};
      if (isBlockedHost(parsed.hostname)) return {};
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(4500),
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'User-Agent': 'Mozilla/5.0 (compatible; PINTU-MediaAnalyzer/1.0)',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const location = (res.headers.get('location') || '').trim();
        if (!location || hop === MAX_REDIRECTS) return {};
        let resolved: string;
        try {
          resolved = new URL(location, currentUrl).toString();
        } catch {
          return {};
        }
        const safeNext = sanitizeMediaHttpUrl(resolved);
        if (!safeNext) return {};
        const nextParsed = new URL(safeNext);
        if (isBlockedHost(nextParsed.hostname)) return {};
        currentUrl = safeNext;
        continue;
      }
      break;
    }
    if (!res || !res.ok) return {};
    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return {};
    }
    const rawHtml = (await res.text()).slice(0, 180000);
    const ogTitle =
      extractMetaTag(rawHtml, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      extractMetaTag(rawHtml, /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
    const tagTitle = extractMetaTag(rawHtml, /<title[^>]*>([^<]+)<\/title>/i);
    const ogDesc =
      extractMetaTag(rawHtml, /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
      extractMetaTag(rawHtml, /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i) ||
      extractMetaTag(rawHtml, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
      extractMetaTag(rawHtml, /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
    const title = (ogTitle || tagTitle).slice(0, 260);
    const snippet = ogDesc.slice(0, 1200);
    return {
      ...(title ? { title } : {}),
      ...(snippet ? { snippet } : {}),
    };
  } catch {
    return {};
  }
}

function buildLocalFallback(
  judul: string,
  cuplikan: string,
  extractedTitle?: string,
  extractedSnippet?: string,
  fallbackReason?: string,
): MediaNlpResult {
  const local = analyzeMediaSentiment(judul, cuplikan);
  const absScore = Math.abs(local.score);
  const confidence = Math.max(45, Math.min(82, 52 + absScore * 8));
  const suggestedAction =
    local.sentiment === 'Negatif'
      ? 'Siapkan klarifikasi atau konten edukasi terkait isu ini untuk dipantau pimpinan.'
      : local.sentiment === 'Positif'
        ? 'Pertimbangkan untuk mengamplifikasi capaian ini pada kanal media sosial resmi.'
        : 'Pantau perkembangan pemberitaan bila diperlukan respons lanjutan.';

  return {
    sentiment: local.sentiment,
    confidence,
    riskLevel: local.riskLevel,
    topic: local.suggestedTopic,
    reason: local.reason,
    suggestedAction,
    metodeAnalisis: 'Lokal',
    ...(extractedTitle ? { extractedTitle } : {}),
    ...(extractedSnippet ? { extractedSnippet } : {}),
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}

export async function analyzeMediaWithNlp(input: MediaNlpRequest): Promise<MediaNlpResult> {
  let judul = String(input.judul || '').trim().slice(0, 280);
  let cuplikan = String(input.cuplikan || '').trim().slice(0, 2500);
  const sumberMedia = String(input.sumberMedia || '').trim().slice(0, 120);
  const linkBerita = sanitizeMediaHttpUrl(input.linkBerita);

  let extractedTitle: string | undefined;
  let extractedSnippet: string | undefined;

  if (linkBerita && (!judul || !cuplikan)) {
    const meta = await fetchSafeArticleMetadata(linkBerita);
    if (!judul && meta.title) {
      judul = meta.title;
      extractedTitle = meta.title;
    }
    if (!cuplikan && meta.snippet) {
      cuplikan = meta.snippet;
      extractedSnippet = meta.snippet;
    }
  }

  if (!judul && !cuplikan) {
    throw new Error('Judul berita, cuplikan isi, atau tautan yang dapat dibaca wajib tersedia untuk analisis NLP.');
  }

  const ai = getGeminiClient();
  if (!ai) {
    return buildLocalFallback(
      judul,
      cuplikan,
      extractedTitle,
      extractedSnippet,
      'Layanan NLP server belum dikonfigurasi; menggunakan analisis kata kunci lokal.',
    );
  }

  const promptParts = [
    judul ? `Judul Berita: ${judul}` : '',
    sumberMedia ? `Sumber Media: ${sumberMedia}` : '',
    linkBerita ? `Tautan: ${linkBerita}` : '',
    cuplikan ? `Cuplikan / Ringkasan Isi Berita:\n${cuplikan}` : '(Tidak ada cuplikan isi berita; analisis berdasarkan judul.)',
  ].filter(Boolean);

  try {
    const interaction = await ai.interactions.create({
      model: NLP_MODEL,
      input: promptParts.join('\n'),
      system_instruction: NLP_SYSTEM_INSTRUCTION,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: NLP_RESPONSE_SCHEMA,
      },
      store: false,
    });

    const rawText = String(interaction.output_text || '').trim();
    if (!rawText) {
      return buildLocalFallback(
        judul,
        cuplikan,
        extractedTitle,
        extractedSnippet,
        'Respons NLP kosong; beralih ke analisis kata kunci lokal.',
      );
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const sentiment: MediaSentiment = MEDIA_SENTIMENTS.includes(parsed.sentiment as MediaSentiment)
      ? (parsed.sentiment as MediaSentiment)
      : 'Netral';
    const riskLevel: MediaRiskLevel = MEDIA_RISK_LEVELS.includes(parsed.riskLevel as MediaRiskLevel)
      ? (parsed.riskLevel as MediaRiskLevel)
      : sentiment === 'Negatif'
        ? 'Sedang'
        : 'Rendah';
    const topic: MediaTopic = MEDIA_TOPICS.includes(parsed.topic as MediaTopic)
      ? (parsed.topic as MediaTopic)
      : 'Lainnya';
    const rawConf = Number(parsed.confidence);
    const confidence = Number.isFinite(rawConf) ? Math.max(0, Math.min(100, Math.round(rawConf))) : 75;
    const reason = String(parsed.reason || '').trim().slice(0, 320) || 'Dianalisis otomatis dengan NLP.';
    const suggestedAction = String(parsed.suggestedAction || '').trim().slice(0, 320);

    return {
      sentiment,
      confidence,
      riskLevel,
      topic,
      reason,
      suggestedAction,
      metodeAnalisis: 'NLP',
      ...(extractedTitle ? { extractedTitle } : {}),
      ...(extractedSnippet ? { extractedSnippet } : {}),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return buildLocalFallback(
      judul,
      cuplikan,
      extractedTitle,
      extractedSnippet,
      `Analisis NLP sementara tidak tersedia (${msg.slice(0, 120)}); menggunakan analisis kata kunci lokal.`,
    );
  }
}
