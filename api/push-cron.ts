import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidGasWebAppUrl, PintuEngine } from '../server/engine.ts';
import {
  constantTimeEqualSecret,
  dispatchWebPushBundle,
  getVapidConfig,
  type PushDispatchBundle,
} from '../server/pushService.ts';

interface VercelReq extends IncomingMessage {
  body?: unknown;
}

interface VercelRes extends ServerResponse {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
}

const engine = new PintuEngine();

function extractBearerToken(req: VercelReq): string {
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cronHeader = String(req.headers['x-cron-secret'] || '').trim();
  return cronHeader;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const expectedSecret = String(process.env.PUSH_CRON_SECRET || process.env.CRON_SECRET || '').trim();
  const providedSecret = extractBearerToken(req);

  if (expectedSecret) {
    if (!providedSecret || !constantTimeEqualSecret(providedSecret, expectedSecret)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized push cron request.' });
    }
  } else if (process.env.VERCEL) {
    return res.status(503).json({
      ok: false,
      error: 'PUSH_CRON_SECRET belum dikonfigurasi pada Environment Variables Vercel.',
    });
  }

  const vapid = getVapidConfig();
  if (!vapid.enabled) {
    return res.status(200).json({
      ok: true,
      skipped: true,
      reason: 'VAPID keys belum dikonfigurasi.',
    });
  }

  try {
    const cfg = engine.getConfig();
    const rawGasUrl = cfg.gasWebAppUrl || process.env.GAS_WEB_APP_URL || '';
    const activeGasUrl = isValidGasWebAppUrl(rawGasUrl) ? rawGasUrl.trim() : '';

    const parsedBody =
      req.method === 'POST'
        ? typeof req.body === 'string'
          ? (JSON.parse(req.body || '{}') as Partial<PushDispatchBundle>)
          : ((req.body || {}) as Partial<PushDispatchBundle>)
        : {};

    let bundle: PushDispatchBundle | null = null;
    if (Array.isArray(parsedBody.items) && Array.isArray(parsedBody.subscriptions)) {
      bundle = {
        items: parsedBody.items,
        subscriptions: parsedBody.subscriptions,
      };
    } else if (cfg.modeKoneksi === 'gas' && activeGasUrl) {
      const gasRes = await fetch(activeGasUrl, {
        method: 'POST',
        redirect: 'follow',
        signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'collectAgendaPushReminders',
          payload: {},
          apiSecret: process.env.GAS_API_SECRET || '',
          cronSecret: expectedSecret,
        }),
      });
      const gasParsed = JSON.parse(await gasRes.text()) as {
        ok?: boolean;
        error?: string;
        data?: PushDispatchBundle;
      };
      if (!gasParsed.ok) {
        return res.status(502).json({
          ok: false,
          error: gasParsed.error || 'Gagal mengambil pengingat agenda dari GAS.',
        });
      }
      bundle = gasParsed.data || { items: [], subscriptions: [] };
    } else {
      bundle = engine.collectPendingAgendaReminders();
    }

    const result = await dispatchWebPushBundle(bundle, async (expiredEndpoints) => {
      if (cfg.modeKoneksi === 'gas' && activeGasUrl) {
        await fetch(activeGasUrl, {
          method: 'POST',
          redirect: 'follow',
          signal: AbortSignal.timeout(8000),
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'deactivatePushEndpointsInternal',
            payload: { endpoints: expiredEndpoints },
            apiSecret: process.env.GAS_API_SECRET || '',
            cronSecret: expectedSecret,
          }),
        });
      } else {
        engine.deactivatePushEndpoints(expiredEndpoints);
      }
    });

    return res.status(200).json({
      ok: true,
      remindersQueued: bundle.items.length,
      ...result,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
