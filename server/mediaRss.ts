import {
  buildGoogleNewsRssUrl,
  getRssFeedKeywords,
  isValidIsoDateStr,
  matchesLampungRegion,
  sanitizeGoogleAlertsRssUrl,
  sanitizeMediaHttpUrl,
} from '../src/utils/mediaAnalysis.ts';

export interface RssFeedQuery {
  feedId?: string;
  feedNama?: string;
  kataKunci?: string;
  kataKunciList?: string[];
  rssUrl?: string;
  dateFrom?: string;
  dateTo?: string;
  lampungOnly?: boolean;
  limit?: number;
}

export interface RssFeedArticle {
  id: string;
  judul: string;
  sumberMedia: string;
  tanggal: string; // YYYY-MM-DD
  linkBerita: string;
  cuplikan: string;
  feedId: string;
  feedNama: string;
  kataKunci: string;
  sourceType: 'google-alerts' | 'google-news';
}

export interface RssFetchResult {
  items: RssFeedArticle[];
  feedUrlUsed: string;
  sourceType: 'google-alerts' | 'google-news';
  fetchedCount: number;
  dateFrom?: string;
  dateTo?: string;
  lampungOnly?: boolean;
  filteredOutRegionCount?: number;
}

const MAX_XML_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 2;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    });
}

function stripTagsToPlainText(raw: string, maxLen = 400): string {
  const decoded = decodeXmlEntities(raw);
  const plain = decoded
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > maxLen ? `${plain.slice(0, maxLen - 1).trim()}…` : plain;
}

function extractTagContent(block: string, tagName: string): string {
  const rx = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(rx);
  return m ? m[1] : '';
}

function extractAtomLink(block: string): string {
  const links = block.matchAll(/<link\s+([^>]*?)\/?>/gi);
  for (const m of links) {
    const attrs = m[1];
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    const relMatch = attrs.match(/\brel\s*=\s*["']([^"']+)["']/i);
    if (!relMatch || relMatch[1].toLowerCase() === 'alternate') {
      return decodeXmlEntities(hrefMatch[1]).trim();
    }
  }
  return '';
}

function unwrapGoogleRedirectUrl(rawUrl: string): string {
  const safe = sanitizeMediaHttpUrl(rawUrl);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    if (
      (host === 'www.google.com' ||
        host === 'google.com' ||
        host === 'www.google.co.id' ||
        host === 'google.co.id') &&
      parsed.pathname === '/url'
    ) {
      const target = parsed.searchParams.get('url') || parsed.searchParams.get('q') || '';
      const safeTarget = sanitizeMediaHttpUrl(target);
      if (safeTarget) return safeTarget;
    }
    return safe;
  } catch {
    return '';
  }
}

function parseIsoDateWib(rawDate: string): string {
  const d = rawDate ? new Date(rawDate) : new Date();
  if (Number.isNaN(d.getTime())) {
    return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
  return new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function inferSourceName(linkBerita: string, explicitSource: string, title: string): { judul: string; sumberMedia: string } {
  let cleanTitle = stripTagsToPlainText(title, 260);
  let sumberMedia = stripTagsToPlainText(explicitSource, 120);

  // Google News titles often end with " - Nama Media"
  if (!sumberMedia && cleanTitle.includes(' - ')) {
    const idx = cleanTitle.lastIndexOf(' - ');
    const tail = cleanTitle.slice(idx + 3).trim();
    const head = cleanTitle.slice(0, idx).trim();
    if (head.length >= 12 && tail.length >= 2 && tail.length <= 60) {
      cleanTitle = head;
      sumberMedia = tail;
    }
  } else if (sumberMedia && cleanTitle.endsWith(` - ${sumberMedia}`)) {
    cleanTitle = cleanTitle.slice(0, -(sumberMedia.length + 3)).trim();
  }

  if (!sumberMedia && linkBerita) {
    try {
      sumberMedia = new URL(linkBerita).hostname.replace(/^www\./i, '');
    } catch {
      sumberMedia = 'Google Alerts';
    }
  }

  return {
    judul: cleanTitle || 'Berita Tanpa Judul',
    sumberMedia: sumberMedia || 'Google Alerts',
  };
}

function stableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function parseRssOrAtomXml(
  xmlText: string,
  meta: {
    feedId: string;
    feedNama: string;
    kataKunci: string;
    sourceType: 'google-alerts' | 'google-news';
    limit: number;
  },
): RssFeedArticle[] {
  const results: RssFeedArticle[] = [];
  const isAtom = /<entry(?:\s|>)/i.test(xmlText);

  if (isAtom) {
    const entries = xmlText.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi) || [];
    for (let i = 0; i < entries.length && results.length < meta.limit; i++) {
      const block = entries[i];
      const rawTitle = extractTagContent(block, 'title');
      const rawLink = extractAtomLink(block);
      const rawContent = extractTagContent(block, 'content') || extractTagContent(block, 'summary');
      const rawDate = extractTagContent(block, 'published') || extractTagContent(block, 'updated');
      const linkBerita = unwrapGoogleRedirectUrl(rawLink);
      const { judul, sumberMedia } = inferSourceName(linkBerita, '', rawTitle);
      const cuplikan = stripTagsToPlainText(rawContent, 420);
      if (!judul) continue;
      results.push({
        id: `GA-${stableHash(`${meta.feedId}|${linkBerita}|${judul}`)}`,
        judul,
        sumberMedia,
        tanggal: parseIsoDateWib(stripTagsToPlainText(rawDate, 60)),
        linkBerita,
        cuplikan,
        feedId: meta.feedId,
        feedNama: meta.feedNama,
        kataKunci: meta.kataKunci,
        sourceType: meta.sourceType,
      });
    }
    return results;
  }

  const items = xmlText.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];
  for (let i = 0; i < items.length && results.length < meta.limit; i++) {
    const block = items[i];
    const rawTitle = extractTagContent(block, 'title');
    const rawLink = decodeXmlEntities(extractTagContent(block, 'link')).trim();
    const rawDesc = extractTagContent(block, 'description');
    const rawDate = extractTagContent(block, 'pubDate') || extractTagContent(block, 'dc:date');
    const rawSource = extractTagContent(block, 'source');
    const linkBerita = unwrapGoogleRedirectUrl(rawLink);
    const { judul, sumberMedia } = inferSourceName(linkBerita, rawSource, rawTitle);
    const rawPlainDesc = stripTagsToPlainText(rawDesc, 420);
    // Avoid redundant snippet when Google News description merely repeats the exact title (+ source name)
    const descNorm = rawPlainDesc.toLowerCase();
    const titleNorm = judul.toLowerCase();
    const sourceNorm = sumberMedia.toLowerCase();
    const cuplikan =
      descNorm === titleNorm ||
      descNorm === `${titleNorm} ${sourceNorm}`.trim() ||
      descNorm === `${titleNorm} - ${sourceNorm}`.trim()
        ? ''
        : rawPlainDesc;
    if (!judul) continue;
    results.push({
      id: `GN-${stableHash(`${meta.feedId}|${linkBerita}|${judul}`)}`,
      judul,
      sumberMedia,
      tanggal: parseIsoDateWib(stripTagsToPlainText(rawDate, 60)),
      linkBerita,
      cuplikan,
      feedId: meta.feedId,
      feedNama: meta.feedNama,
      kataKunci: meta.kataKunci,
      sourceType: meta.sourceType,
    });
  }
  return results;
}

async function fetchAllowlistedRssXml(initialUrl: string): Promise<string> {
  let currentUrl = sanitizeGoogleAlertsRssUrl(initialUrl);
  if (!currentUrl) {
    throw new Error('URL RSS harus berupa HTTPS Google Alerts (/alerts/feeds/...) atau Google News (/rss/...).');
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const resp = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: 'application/atom+xml, application/rss+xml, application/xml, text/xml;q=0.9',
        'User-Agent': 'PINTU-MediaMonitor/1.0 (+Kanwil-DJPb-Lampung)',
      },
    });

    if (resp.status >= 300 && resp.status < 400) {
      const loc = (resp.headers.get('location') || '').trim();
      if (!loc) {
        throw new Error('Pengalihan URL RSS tidak menyertakan alamat tujuan yang valid.');
      }
      const resolved = new URL(loc, currentUrl).toString();
      const safeNext = sanitizeGoogleAlertsRssUrl(resolved);
      if (!safeNext) {
        throw new Error('Pengalihan URL RSS berada di luar domain Google Alerts/News yang diizinkan.');
      }
      currentUrl = safeNext;
      continue;
    }

    if (!resp.ok) {
      throw new Error(`Feed RSS tidak dapat diakses (HTTP ${resp.status}). Periksa URL RSS atau kata kunci.`);
    }

    const contentLength = Number(resp.headers.get('content-length') || 0);
    if (contentLength > MAX_XML_BYTES) {
      throw new Error('Ukuran respons feed RSS melebihi batas maksimal 2 MB.');
    }

    const text = await resp.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_XML_BYTES) {
      throw new Error('Ukuran respons feed RSS melebihi batas maksimal 2 MB.');
    }
    return text;
  }

  throw new Error('Terlalu banyak pengalihan saat mengakses feed RSS.');
}

export async function fetchGoogleAlertsRssFeed(query: RssFeedQuery): Promise<RssFetchResult> {
  const keywords = getRssFeedKeywords({
    kataKunci: query.kataKunci,
    kataKunciList: query.kataKunciList,
  });
  const kataKunci =
    keywords.length > 0
      ? keywords.join(', ').slice(0, 400)
      : String(query.kataKunci || '').trim().slice(0, 400);
  const feedId = String(query.feedId || 'RSS-MANUAL').trim().slice(0, 80);
  const feedNama = String(query.feedNama || kataKunci || 'Google Alerts').trim().slice(0, 120);
  const limit = Math.max(1, Math.min(30, Number(query.limit) || 12));

  const rawDateFrom = String(query.dateFrom || '').trim();
  const rawDateTo = String(query.dateTo || '').trim();
  const dateFrom = isValidIsoDateStr(rawDateFrom) ? rawDateFrom : '';
  const dateTo = isValidIsoDateStr(rawDateTo) ? rawDateTo : '';

  if (rawDateFrom && !dateFrom) {
    throw new Error('Format tanggal mulai tidak valid. Gunakan format YYYY-MM-DD.');
  }
  if (rawDateTo && !dateTo) {
    throw new Error('Format tanggal selesai tidak valid. Gunakan format YYYY-MM-DD.');
  }
  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new Error('Tanggal mulai tidak boleh melebihi tanggal selesai.');
  }

  const lampungOnly = query.lampungOnly !== false;
  const providedUrl = String(query.rssUrl || '').trim();
  let feedUrlUsed = '';
  let sourceType: 'google-alerts' | 'google-news' = 'google-news';

  if (providedUrl) {
    const safeUrl = sanitizeGoogleAlertsRssUrl(providedUrl);
    if (!safeUrl) {
      throw new Error(
        'URL RSS harus diawali https://www.google.com/alerts/feeds/... atau https://news.google.com/rss/...',
      );
    }
    feedUrlUsed = safeUrl;
    sourceType = safeUrl.includes('/alerts/feeds/') ? 'google-alerts' : 'google-news';
  } else {
    if (keywords.length === 0 && !kataKunci) {
      throw new Error('Isi minimal satu kata kunci atau URL RSS Google Alerts terlebih dahulu.');
    }
    feedUrlUsed = buildGoogleNewsRssUrl(
      keywords.length > 0 ? keywords : kataKunci,
      dateFrom,
      dateTo,
      lampungOnly,
    );
    sourceType = 'google-news';
  }

  const xml = await fetchAllowlistedRssXml(feedUrlUsed);
  if (!/<(item|entry)(?:\s|>)/i.test(xml)) {
    return {
      items: [],
      feedUrlUsed,
      sourceType,
      fetchedCount: 0,
      lampungOnly,
      filteredOutRegionCount: 0,
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
    };
  }

  // Parse a wider raw pool when a date window or region filter is active so matching articles aren't truncated early
  const parseLimit = dateFrom || dateTo || lampungOnly ? Math.min(100, Math.max(limit * 5, 50)) : limit;
  const parsedItems = parseRssOrAtomXml(xml, {
    feedId,
    feedNama,
    kataKunci: kataKunci || feedNama,
    sourceType,
    limit: parseLimit,
  });

  const dateFiltered =
    dateFrom || dateTo
      ? parsedItems.filter(
          (item) =>
            (!dateFrom || item.tanggal >= dateFrom) &&
            (!dateTo || item.tanggal <= dateTo),
        )
      : parsedItems;

  const regionFiltered = lampungOnly
    ? dateFiltered.filter((item) => matchesLampungRegion(item))
    : dateFiltered;
  const filteredOutRegionCount = lampungOnly ? dateFiltered.length - regionFiltered.length : 0;

  regionFiltered.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  const items = regionFiltered.slice(0, limit);

  return {
    items,
    feedUrlUsed,
    sourceType,
    fetchedCount: items.length,
    lampungOnly,
    filteredOutRegionCount,
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
  };
}
