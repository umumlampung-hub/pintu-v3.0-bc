import type { IncomingMessage, ServerResponse } from 'node:http';
import { PintuEngine } from '../../server/engine.ts';
import { runAutoRssSync } from '../../server/mediaRssSync.ts';
import { constantTimeEqualSecret, dispatchWebPushBundle } from '../../server/pushService.ts';

interface VercelReq extends IncomingMessage {
  query?: { force?: string };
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
  return String(req.headers['x-cron-secret'] || '').trim();
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const expectedSecret = String(process.env.PUSH_CRON_SECRET || process.env.CRON_SECRET || '').trim();
  const providedSecret = extractBearerToken(req);

  if (expectedSecret) {
    if (!providedSecret || !constantTimeEqualSecret(providedSecret, expectedSecret)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized RSS cron request.' });
    }
  } else if (process.env.VERCEL) {
    return res.status(503).json({
      ok: false,
      error: 'PUSH_CRON_SECRET belum dikonfigurasi pada Environment Variables Vercel.',
    });
  }

  try {
    const force = req.query?.force === '1' || req.query?.force === 'true';
    const outcome = await runAutoRssSync(engine, { respectInterval: !force });
    const pushBundle = engine.consumePendingPushBundle();
    if (pushBundle) {
      await dispatchWebPushBundle(pushBundle, async (expired) => {
        engine.deactivatePushEndpoints(expired);
      });
    }
    return res.status(200).json({ ok: true, data: outcome });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
