export interface ApiResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface CallPintuApiOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function callPintuApi<T = unknown>(
  action: string,
  payload: Record<string, unknown> = {},
  token?: string | null,
  forceLocal = false,
  options?: CallPintuApiOptions,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Pintu-Client': 'web',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let controller: AbortController | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let onExternalAbort: (() => void) | null = null;
  let timedOut = false;

  if (options?.timeoutMs || options?.signal) {
    controller = new AbortController();
    if (options.signal) {
      if (options.signal.aborted) {
        const abortErr = new Error('Permintaan dibatalkan.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      onExternalAbort = () => controller?.abort();
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    if (options.timeoutMs && options.timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        timedOut = true;
        controller?.abort();
      }, options.timeoutMs);
    }
  }

  let response: Response;
  let rawText: string;
  try {
    response = await fetch('/api/gas', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({ action, payload, forceLocal }),
      ...(controller ? { signal: controller.signal } : {}),
    });
    rawText = await response.text();
  } catch (err) {
    if (timedOut) {
      throw new Error('Server membutuhkan waktu terlalu lama untuk merespons. Silakan coba lagi.');
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    throw err;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (onExternalAbort && options?.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  let json: ApiResponse<T> | null = null;
  try {
    json = rawText ? (JSON.parse(rawText) as ApiResponse<T>) : null;
  } catch {
    json = null;
  }

  if (!response.ok || !json?.ok) {
    if (response.status === 413) {
      throw new Error('Ukuran dokumen atau data melebihi batas maksimal server (maks. 3 MB).');
    }
    throw new Error(
      json?.error ||
        (response.ok
          ? `Respons server tidak valid saat memproses aksi ${action}.`
          : `Gagal memproses aksi ${action} (HTTP ${response.status}).`),
    );
  }
  return json.data as T;
}

export async function testGasEndpoint(gasWebAppUrl: string): Promise<ApiResponse> {
  const res = await fetch('/api/gas/test', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Pintu-Client': 'web' },
    body: JSON.stringify({ gasWebAppUrl }),
  });
  return (await res.json()) as ApiResponse;
}

export async function fetchGasScriptBundle(): Promise<Array<{ name: string; content: string }>> {
  const res = await fetch(`/api/gas-bundle?t=${Date.now()}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-Pintu-Client': 'web' },
  });
  const json = (await res.json()) as { ok: boolean; files?: Array<{ name: string; content: string }> };
  return json.files || [];
}

export interface MediaNlpAnalyzeResponse {
  sentiment: 'Positif' | 'Netral' | 'Negatif';
  confidence: number;
  riskLevel: 'Rendah' | 'Sedang' | 'Tinggi';
  topic: 'APBN & TKD' | 'KUR & UMi' | 'Kinerja Layanan' | 'Opini & RCE' | 'Isu & Keluhan' | 'Lainnya';
  reason: string;
  suggestedAction: string;
  metodeAnalisis: 'NLP' | 'Lokal';
  extractedTitle?: string;
  extractedSnippet?: string;
  fallbackReason?: string;
}

export async function analyzeMediaBeritaNlp(
  payload: {
    judul?: string;
    cuplikan?: string;
    sumberMedia?: string;
    linkBerita?: string;
  },
  token?: string | null,
): Promise<MediaNlpAnalyzeResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Pintu-Client': 'web',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch('/api/media/analyze', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify(payload),
  });
  const rawText = await res.text();
  let json: ApiResponse<MediaNlpAnalyzeResponse> | null = null;
  try {
    json = rawText ? (JSON.parse(rawText) as ApiResponse<MediaNlpAnalyzeResponse>) : null;
  } catch {
    json = null;
  }
  if (!res.ok || !json?.ok || !json.data) {
    throw new Error(json?.error || `Gagal menjalankan analisis NLP (HTTP ${res.status}).`);
  }
  return json.data;
}

export interface RssFeedArticleItem {
  id: string;
  judul: string;
  sumberMedia: string;
  tanggal: string;
  linkBerita: string;
  cuplikan: string;
  feedId: string;
  feedNama: string;
  kataKunci: string;
  sourceType: 'google-alerts' | 'google-news';
}

export interface RssFeedFetchResponse {
  items: RssFeedArticleItem[];
  feedUrlUsed: string;
  sourceType: 'google-alerts' | 'google-news';
  fetchedCount: number;
  dateFrom?: string;
  dateTo?: string;
  lampungOnly?: boolean;
  filteredOutRegionCount?: number;
}

export async function fetchGoogleAlertsRss(
  payload: {
    feedId?: string;
    feedNama?: string;
    kataKunci?: string;
    kataKunciList?: string[];
    rssUrl?: string;
    dateFrom?: string;
    dateTo?: string;
    lampungOnly?: boolean;
    limit?: number;
  },
  token?: string | null,
): Promise<RssFeedFetchResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Pintu-Client': 'web',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch('/api/media/rss', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify(payload),
  });
  const rawText = await res.text();
  let json: ApiResponse<RssFeedFetchResponse> | null = null;
  try {
    json = rawText ? (JSON.parse(rawText) as ApiResponse<RssFeedFetchResponse>) : null;
  } catch {
    json = null;
  }
  if (!res.ok || !json?.ok || !json.data) {
    throw new Error(json?.error || `Gagal menarik feed Google Alerts RSS (HTTP ${res.status}).`);
  }
  return json.data;
}

export interface AutoRssSyncResponse {
  skipped: boolean;
  reason?: string;
  status: 'success' | 'partial' | 'error';
  feedsProcessed: number;
  feedsFailed: number;
  addedCount: number;
  duplicateCount: number;
  filteredOutCount: number;
  autoSyncConfig: import('../types/pintu').MediaRssAutoSyncConfig;
  feedErrors: Array<{ feedId: string; feedNama: string; error: string }>;
}

export async function triggerAutoRssSync(token?: string | null): Promise<AutoRssSyncResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Pintu-Client': 'web',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch('/api/media/rss-sync', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify({}),
  });
  const rawText = await res.text();
  let json: ApiResponse<AutoRssSyncResponse> | null = null;
  try {
    json = rawText ? (JSON.parse(rawText) as ApiResponse<AutoRssSyncResponse>) : null;
  } catch {
    json = null;
  }
  if (!res.ok || !json?.ok || !json.data) {
    throw new Error(json?.error || `Gagal menjalankan sinkronisasi RSS (HTTP ${res.status}).`);
  }
  return json.data;
}

export async function generateMediaAiNarrativeApi(
  payload: {
    monthKey: string;
    beritaRecords: import('../types/pintu').MediaBeritaRecord[];
    kontenRecords: import('../types/pintu').KontenRencanaRecord[];
  },
  token?: string | null,
): Promise<import('../types/pintu').MediaAiNarrativeRecord> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Pintu-Client': 'web',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch('/api/media/narrative', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify(payload),
  });
  const rawText = await res.text();
  let json: ApiResponse<import('../types/pintu').MediaAiNarrativeRecord> | null = null;
  try {
    json = rawText
      ? (JSON.parse(rawText) as ApiResponse<import('../types/pintu').MediaAiNarrativeRecord>)
      : null;
  } catch {
    json = null;
  }
  if (!res.ok || !json?.ok || !json.data) {
    throw new Error(json?.error || `Gagal menyusun Narasi AI (HTTP ${res.status}).`);
  }
  return json.data;
}
