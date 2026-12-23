import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidGasWebAppUrl, PintuEngine } from '../../server/engine.ts';
import { fetchGoogleAlertsRssFeed } from '../../server/mediaRss.ts';
import type { UserAccount } from '../../src/types/pintu.ts';

interface VercelReq extends IncomingMessage {
  body?: {
    feedId?: string;
    feedNama?: string;
    kataKunci?: string;
    rssUrl?: string;
    limit?: number;
    token?: string;
  };
}

interface VercelRes extends ServerResponse {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
}

const engine = new PintuEngine();
const SESSION_COOKIE_NAME = 'pintu_session';

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function resolveRequestToken(req: VercelReq, bodyToken?: string): { token?: string; viaCookie: boolean } {
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  if (bodyToken && typeof bodyToken === 'string') return { token: bodyToken, viaCookie: false };
  const cookies = parseCookies(req.headers.cookie);
  return { token: cookies[SESSION_COOKIE_NAME], viaCookie: Boolean(cookies[SESSION_COOKIE_NAME]) };
}

function verifySameOriginOrClientHeader(req: VercelReq): boolean {
  const clientHeader = String(req.headers['x-pintu-client'] || '');
  if (clientHeader === 'web') return true;
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function resolveActor(token?: string): Promise<UserAccount | null> {
  if (!token) return null;
  const local = engine.verifyToken(token);
  if (local) return local;
  const cfg = engine.getConfig();
  const rawGasUrl = cfg.gasWebAppUrl || process.env.GAS_WEB_APP_URL || '';
  if (cfg.modeKoneksi === 'gas' && isValidGasWebAppUrl(rawGasUrl)) {
    try {
      const resp = await fetch(rawGasUrl.trim(), {
        method: 'POST',
        redirect: 'follow',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'bootstrapCore', payload: {}, token }),
      });
      const parsed = (await resp.json()) as { ok?: boolean; data?: { sessionUser?: UserAccount | null } };
      if (parsed?.ok && parsed.data?.sessionUser) return parsed.data.sessionUser;
    } catch {
      return null;
    }
  }
  return null;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Metode tidak diizinkan.' });
  }
  try {
    const body = req.body || {};
    const { token, viaCookie } = resolveRequestToken(req, body.token);
    if (viaCookie && !verifySameOriginOrClientHeader(req)) {
      return res.status(403).json({ ok: false, error: 'Permintaan lintas origin tidak diizinkan.' });
    }
    const actor = await resolveActor(token);
    if (!actor) {
      return res.status(401).json({ ok: false, error: 'Sesi login diperlukan untuk menarik feed Google Alerts RSS.' });
    }
    const allowed =
      Array.isArray(actor.roles) &&
      (actor.roles.includes('Admin') || actor.roles.includes('Pelaksana TURT'));
    if (!allowed) {
      return res.status(403).json({ ok: false, error: 'Feed Google Alerts RSS hanya dapat diakses oleh Admin atau Pelaksana TURT.' });
    }
    const result = await fetchGoogleAlertsRssFeed({
      feedId: body.feedId,
      feedNama: body.feedNama,
      kataKunci: body.kataKunci,
      rssUrl: body.rssUrl,
      limit: body.limit,
    });
    return res.status(200).json({ ok: true, data: result });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menarik feed Google Alerts RSS.',
    });
  }
}
