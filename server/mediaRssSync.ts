import {
  analyzeMediaSentiment,
  getRssFeedKeywords,
  sanitizeMediaRssAutoSyncConfig,
} from '../src/utils/mediaAnalysis.ts';
import type { MediaBeritaRecord, MediaRssAutoSyncConfig } from '../src/types/pintu.ts';
import type { PintuEngine } from './engine.ts';
import { analyzeMediaWithNlp } from './mediaNlp.ts';
import { fetchGoogleAlertsRssFeed } from './mediaRss.ts';

export interface AutoRssSyncOutcome {
  skipped: boolean;
  reason?: string;
  status: 'success' | 'partial' | 'error';
  feedsProcessed: number;
  feedsFailed: number;
  addedCount: number;
  duplicateCount: number;
  filteredOutCount: number;
  newRecords: MediaBeritaRecord[];
  autoSyncConfig: MediaRssAutoSyncConfig;
  feedErrors: Array<{ feedId: string; feedNama: string; error: string }>;
}

const MAX_NEW_RECORDS_PER_RUN = 30;
const MAX_NLP_RECORDS_PER_RUN = 8;

let activeSyncPromise: Promise<AutoRssSyncOutcome> | null = null;

function normalizeDedupeKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function normalizeUrlDedupeKey(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    u.hash = '';
    // Strip common tracking query params
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid']) {
      u.searchParams.delete(key);
    }
    return u.toString().toLowerCase().replace(/\/+$/, '');
  } catch {
    return s.toLowerCase();
  }
}

export async function runAutoRssSync(
  engine: PintuEngine,
  options: {
    respectInterval?: boolean;
    actor?: { userId: string; nama: string };
  } = {},
): Promise<AutoRssSyncOutcome> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const run = async (): Promise<AutoRssSyncOutcome> => {
    const cfg = engine.getConfig();
    const currentSync = sanitizeMediaRssAutoSyncConfig(cfg.mediaRssAutoSync);
    const activeFeeds = (cfg.googleAlertsRssFeeds || []).filter((f) => f && f.aktif);

    if (options.respectInterval) {
      if (!currentSync.enabled) {
        return {
          skipped: true,
          reason: 'Penarikan RSS otomatis sedang nonaktif.',
          status: 'success',
          feedsProcessed: 0,
          feedsFailed: 0,
          addedCount: 0,
          duplicateCount: 0,
          filteredOutCount: 0,
          newRecords: [],
          autoSyncConfig: currentSync,
          feedErrors: [],
        };
      }
      if (currentSync.lastRunAt) {
        const lastMs = Date.parse(currentSync.lastRunAt);
        const intervalMs = currentSync.intervalHours * 60 * 60 * 1000;
        if (Number.isFinite(lastMs) && Date.now() - lastMs < intervalMs - 60_000) {
          return {
            skipped: true,
            reason: `Belum memasuki jadwal berikutnya (${currentSync.intervalHours} jam).`,
            status: 'success',
            feedsProcessed: 0,
            feedsFailed: 0,
            addedCount: 0,
            duplicateCount: 0,
            filteredOutCount: 0,
            newRecords: [],
            autoSyncConfig: currentSync,
            feedErrors: [],
          };
        }
      }
    }

    const nowIso = new Date().toISOString();
    if (activeFeeds.length === 0) {
      const nextCfg: MediaRssAutoSyncConfig = {
        ...currentSync,
        lastRunAt: nowIso,
        lastRunStatus: 'partial',
        lastRunSummary: 'Belum ada feed kata kunci aktif untuk ditarik.',
        lastAddedCount: 0,
        lastDuplicateCount: 0,
        lastFilteredOutCount: 0,
        lastError: undefined,
      };
      engine.applyAutoRssSyncResult([], nextCfg, options.actor);
      return {
        skipped: false,
        status: 'partial',
        feedsProcessed: 0,
        feedsFailed: 0,
        addedCount: 0,
        duplicateCount: 0,
        filteredOutCount: 0,
        newRecords: [],
        autoSyncConfig: nextCfg,
        feedErrors: [],
      };
    }

    const existingList = cfg.mediaBeritaRecords || [];
    const seenUrls = new Set<string>();
    const seenTitles = new Set<string>();
    for (const ex of existingList) {
      const u = normalizeUrlDedupeKey(ex.linkBerita || '');
      if (u) seenUrls.add(u);
      const t = normalizeDedupeKey(`${ex.tanggal || ''} ${ex.judul || ''}`);
      if (t) seenTitles.add(t);
    }

    let feedsProcessed = 0;
    let feedsFailed = 0;
    let duplicateCount = 0;
    let filteredOutCount = 0;
    let nlpUsedCount = 0;
    const newRecords: MediaBeritaRecord[] = [];
    const feedErrors: Array<{ feedId: string; feedNama: string; error: string }> = [];

    for (const feed of activeFeeds) {
      try {
        const keywords = getRssFeedKeywords(feed);
        const res = await fetchGoogleAlertsRssFeed({
          feedId: feed.id,
          feedNama: feed.nama,
          kataKunci: feed.kataKunci,
          kataKunciList: keywords,
          rssUrl: feed.rssUrl,
          lampungOnly: currentSync.lampungOnly !== false,
          limit: 12,
        });
        feedsProcessed += 1;
        filteredOutCount += Number(res.filteredOutRegionCount || 0);

        for (const art of res.items) {
          if (newRecords.length >= MAX_NEW_RECORDS_PER_RUN) break;
          const uKey = normalizeUrlDedupeKey(art.linkBerita || '');
          const tKey = normalizeDedupeKey(`${art.tanggal || ''} ${art.judul || ''}`);
          if ((uKey && seenUrls.has(uKey)) || (tKey && seenTitles.has(tKey))) {
            duplicateCount += 1;
            continue;
          }
          if (uKey) seenUrls.add(uKey);
          if (tKey) seenTitles.add(tKey);

          const localAnalysis = analyzeMediaSentiment(art.judul, art.cuplikan || '');
          let sentiment = localAnalysis.sentiment;
          let riskLevel = localAnalysis.riskLevel;
          let topic = localAnalysis.suggestedTopic;
          let confidence = Math.min(90, Math.max(55, 60 + Math.abs(localAnalysis.score) * 10));
          let reason = localAnalysis.reason;
          let suggestedAction = '';
          let metodeAnalisis: 'NLP' | 'Lokal' = 'Lokal';

          if (currentSync.autoAnalyzeNlp && nlpUsedCount < MAX_NLP_RECORDS_PER_RUN) {
            try {
              const nlpRes = await analyzeMediaWithNlp({
                judul: art.judul,
                cuplikan: art.cuplikan,
                sumberMedia: art.sumberMedia,
                linkBerita: art.linkBerita,
              });
              sentiment = nlpRes.sentiment;
              confidence = nlpRes.confidence;
              riskLevel = nlpRes.riskLevel;
              topic = nlpRes.topic;
              reason = nlpRes.reason;
              suggestedAction = nlpRes.suggestedAction;
              metodeAnalisis = nlpRes.metodeAnalisis;
              nlpUsedCount += 1;
            } catch {
              // Keep deterministic local sentiment analysis on NLP failure
            }
          }

          const recordId = `BRT-RSS-${Date.now()}-${Math.floor(Math.random() * 10000)}-${newRecords.length}`;
          const sourceLabel = art.sourceType === 'google-alerts' ? 'Google Alerts RSS' : 'Google News RSS';
          const noteParts = [
            reason,
            suggestedAction ? `Saran: ${suggestedAction}` : '',
            `Sumber otomatis: "${feed.nama}" (${sourceLabel}).`,
          ].filter(Boolean);

          newRecords.push({
            id: recordId,
            judul: art.judul.slice(0, 260),
            sumberMedia: (art.sumberMedia || feed.nama || 'RSS Berita').slice(0, 140),
            tanggal: art.tanggal,
            linkBerita: art.linkBerita || undefined,
            cuplikan: (art.cuplikan || '').slice(0, 1200) || undefined,
            topik: topic,
            sentimenOtomatis: sentiment,
            sentimenFinal: sentiment,
            dikoreksiManual: false,
            skorKeyakinan: confidence,
            tingkatRisiko: riskLevel,
            metodeAnalisis,
            catatanAnalisis: noteParts.join(' ').slice(0, 600),
            createdBy: options.actor?.nama || 'Penarik RSS Otomatis',
            updatedAt: nowIso,
          });
        }
      } catch (err) {
        feedsFailed += 1;
        feedErrors.push({
          feedId: feed.id,
          feedNama: feed.nama,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const status: 'success' | 'partial' | 'error' =
      feedsProcessed === 0 && feedsFailed > 0
        ? 'error'
        : feedsFailed > 0
          ? 'partial'
          : 'success';

    const summaryParts = [
      `${newRecords.length} berita baru`,
      `${duplicateCount} duplikat dilewati`,
      filteredOutCount > 0 ? `${filteredOutCount} luar Lampung disaring` : '',
      feedsFailed > 0 ? `${feedsFailed} feed gagal` : '',
    ].filter(Boolean);

    const nextCfg: MediaRssAutoSyncConfig = {
      ...currentSync,
      lastRunAt: nowIso,
      lastRunStatus: status,
      lastRunSummary: `${feedsProcessed}/${activeFeeds.length} feed diproses · ${summaryParts.join(' · ')}.`,
      lastAddedCount: newRecords.length,
      lastDuplicateCount: duplicateCount,
      lastFilteredOutCount: filteredOutCount,
      lastError: feedErrors.length > 0 ? `${feedErrors[0].feedNama}: ${feedErrors[0].error}`.slice(0, 280) : undefined,
    };

    engine.applyAutoRssSyncResult(newRecords, nextCfg, options.actor);

    return {
      skipped: false,
      status,
      feedsProcessed,
      feedsFailed,
      addedCount: newRecords.length,
      duplicateCount,
      filteredOutCount,
      newRecords,
      autoSyncConfig: nextCfg,
      feedErrors,
    };
  };

  activeSyncPromise = run().finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}
