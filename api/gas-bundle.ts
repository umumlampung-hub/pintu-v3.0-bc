import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

interface VercelRes extends ServerResponse {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
}

export default function handler(_req: IncomingMessage, res: VercelRes) {
  try {
    const gasDir = path.resolve(process.cwd(), 'gas-backend');
    if (!fs.existsSync(gasDir)) {
      return res.status(200).json({ ok: true, files: [] });
    }
    const filenames = fs.readdirSync(gasDir).filter((f) => f.endsWith('.gs')).sort();
    const files = filenames.map((name) => ({
      name,
      content: fs.readFileSync(path.join(gasDir, name), 'utf-8'),
    }));
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.status(200).json({ ok: true, files });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err) });
  }
}
