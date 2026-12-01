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
    if (!url || !url.startsWith('https://script.google.com/')) {
      return res.status(400).json({
        ok: false,
        error: 'URL harus diawali https://script.google.com/macros/s/.../exec',
      });
    }
    const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}action=ping`, {
      method: 'GET',
      redirect: 'follow',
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
