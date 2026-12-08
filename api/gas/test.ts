import type { IncomingMessage, ServerResponse } from 'node:http';

interface VercelReq extends IncomingMessage {
  body?: { gasWebAppUrl?: string };
}

interface VercelRes extends ServerResponse {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const url = String(req.body?.gasWebAppUrl || '').trim();
    let parsedUrl: URL | null = null;
    try {
      parsedUrl = new URL(url);
    } catch {
      parsedUrl = null;
    }
    if (
      !parsedUrl ||
      parsedUrl.protocol !== 'https:' ||
      parsedUrl.hostname !== 'script.google.com' ||
      !parsedUrl.pathname.startsWith('/macros/s/') ||
      Boolean(parsedUrl.username) ||
      Boolean(parsedUrl.password)
    ) {
      return res.status(400).json({
        ok: false,
        error: 'URL harus diawali https://script.google.com/macros/s/.../exec',
      });
    }
    const response = await fetch(`${parsedUrl.toString()}${parsedUrl.toString().includes('?') ? '&' : '?'}action=ping`, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
    const text = await response.text();
    const parsed = JSON.parse(text);
    return res.status(200).json({ ok: Boolean(parsed?.ok), data: parsed?.data, error: parsed?.error });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: `Gagal menghubungi endpoint Google Apps Script: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}
