import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidGasWebAppUrl, PintuEngine } from '../../server/engine.ts';
import { analyzeMediaWithNlp } from '../../server/mediaNlp.ts';
import type { UserAccount } from '../../src/types/pintu.ts';

interface VercelReq extends IncomingMessage {
  body?: {
    judul?: string;
    cuplikan?: string;
    sumberMedia?: string;
    linkBerita?: string;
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

function resolveRequestToken(req: VercelReq, bodyToken?: string): string | undefined {
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  if (bodyToken && typeof bodyToken === 'string') return bodyToken;
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME];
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

function hasTurtRole(user: UserAccount | null): boolean {
  if (!user) return false;
  return Array.isArray(user.roles) && user.roles.includes('Pelaksana TURT');
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Metode tidak diizinkan.' });
  }
  try {
    const body = req.body || {};
    const token = resolveRequestToken(req, body.token);
    const actor = await resolveActor(token);
    if (!actor) {
      return res.status(401).json({ ok: false, error: 'Sesi login diperlukan untuk menjalankan analisis NLP.' });
    }
    if (!hasTurtRole(actor)) {
      return res.status(403).json({ ok: false, error: 'Analisis Media hanya dapat digunakan oleh Pelaksana TURT.' });
    }
    const result = await analyzeMediaWithNlp({
      judul: body.judul,
      cuplikan: body.cuplikan,
      sumberMedia: body.sumberMedia,
      linkBerita: body.linkBerita,
    });
    return res.status(200).json({ ok: true, data: result });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menjalankan analisis NLP berita.',
    });
  }
}
