import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { PintuEngine } from './server/engine.ts';

const app = express();
const engine = new PintuEngine();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '15mb' }));

// Uji koneksi langsung ke endpoint Google Apps Script Web App
app.post('/api/gas/test', async (req, res) => {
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
      signal: AbortSignal.timeout(15000),
    });
    const text = await response.text();
    const parsed = JSON.parse(text);
    return res.json({ ok: Boolean(parsed?.ok), data: parsed?.data, error: parsed?.error });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: `Gagal menghubungi endpoint Google Apps Script: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
});

// Mengambil seluruh berkas .gs dari folder gas-backend untuk ditampilkan/diunduh dari menu Pengaturan
app.get('/api/gas-bundle', (_req, res) => {
  try {
    const gasDir = path.resolve(process.cwd(), 'gas-backend');
    if (!fs.existsSync(gasDir)) {
      return res.json({ ok: true, files: [] });
    }
    const filenames = fs.readdirSync(gasDir).filter((f) => f.endsWith('.gs')).sort();
    const files = filenames.map((name) => ({
      name,
      content: fs.readFileSync(path.join(gasDir, name), 'utf-8'),
    }));
    return res.json({ ok: true, files });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err) });
  }
});

// Gateway utama: memproksi ke GAS Web App jika aktif, atau menjalankan PintuEngine lokal
app.post('/api/gas', async (req, res) => {
  try {
    const { action, payload = {}, token, forceLocal } = req.body || {};
    if (!action) {
      return res.status(400).json({ ok: false, error: 'Parameter action wajib diisi.' });
    }

    const cfg = engine.getConfig();
    const activeGasUrl = cfg.gasWebAppUrl || process.env.GAS_WEB_APP_URL || '';

    if (action === 'updateConfig') {
      const localActor = engine.verifyToken(token);
      if (localActor) {
        const result = engine.dispatch('updateConfig', payload as Record<string, unknown>, token);
        return res.json({ ok: true, data: result });
      }
      if (cfg.modeKoneksi === 'gas' && activeGasUrl && token) {
        try {
          const gasRes = await fetch(activeGasUrl, {
            method: 'POST',
            redirect: 'follow',
            signal: AbortSignal.timeout(25000),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'updateConfig',
              payload,
              token,
              apiSecret: process.env.GAS_API_SECRET || '',
            }),
          });
          const text = await gasRes.text();
          const parsed = JSON.parse(text) as { ok: boolean; data?: Record<string, unknown>; error?: string };
          if (parsed.ok) {
            const synced = engine.applyVerifiedConfig(payload as Record<string, unknown>);
            return res.json({ ok: true, data: synced });
          }
          if (String(parsed.error || '').includes('Aksi tidak dikenali')) {
            const bootRes = await fetch(activeGasUrl, {
              method: 'POST',
              redirect: 'follow',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                action: 'bootstrap',
                payload: {},
                token,
                apiSecret: process.env.GAS_API_SECRET || '',
              }),
            });
            const bootParsed = JSON.parse(await bootRes.text()) as {
              ok: boolean;
              data?: {
                sessionValid?: boolean;
                sessionUser?: { userId: string; nama: string; roles?: string[] } | null;
                users?: unknown[];
                auditLogs?: unknown[];
              };
            };
            const isGasAdmin =
              bootParsed.ok &&
              (bootParsed.data?.sessionUser?.roles?.includes('Admin') ||
                (Array.isArray(bootParsed.data?.users) &&
                  bootParsed.data.users.length > 0 &&
                  Array.isArray(bootParsed.data?.auditLogs) &&
                  bootParsed.data.auditLogs.length > 0));
            if (isGasAdmin) {
              const synced = engine.applyVerifiedConfig(
                payload as Record<string, unknown>,
                bootParsed.data?.sessionUser
                  ? { userId: bootParsed.data.sessionUser.userId, nama: bootParsed.data.sessionUser.nama }
                  : undefined,
              );
              return res.json({ ok: true, data: synced });
            }
          }
          return res.status(400).json({
            ok: false,
            error: parsed.error || 'Sesi tidak valid atau akses ditolak.',
          });
        } catch (gasErr) {
          return res.status(502).json({
            ok: false,
            error: `Koneksi ke Google Apps Script gagal: ${gasErr instanceof Error ? gasErr.message : String(gasErr)}`,
          });
        }
      }
      const result = engine.dispatch('updateConfig', payload as Record<string, unknown>, token);
      return res.json({ ok: true, data: result });
    }

    // Aksi pengaturan konfigurasi selalu disimpan ke engine agar URL GAS tersimpan
    if (
      !forceLocal &&
      cfg.modeKoneksi === 'gas' &&
      activeGasUrl
    ) {
      const masterTargets: Record<string, { dbKey: string; sheetName: string }> = {
        unitKerja: { dbKey: 'DB_CORE', sheetName: 'UnitKerja' },
        kategoriKegiatan: { dbKey: 'DB_CORE', sheetName: 'KategoriKegiatan' },
        ruangan: { dbKey: 'DB_CORE', sheetName: 'Ruangan' },
        kendaraan: { dbKey: 'DB_CORE', sheetName: 'Kendaraan' },
        peralatan: { dbKey: 'DB_CORE', sheetName: 'Peralatan' },
        drivers: { dbKey: 'DB_CORE', sheetName: 'Drivers' },
        atkMaster: { dbKey: 'DB_SUPPORT', sheetName: 'ATKMaster' },
        rumahDinas: { dbKey: 'DB_RUMDIN', sheetName: 'RumahDinas' },
      };
      const forwardedPayload = (() => {
        if (action !== 'saveMasterRecord' || !payload || typeof payload !== 'object') return payload;
        const p = payload as Record<string, unknown>;
        const target = masterTargets[String(p.collection || '')];
        if (!target) return payload;
        return {
          ...p,
          dbKey: p.dbKey || target.dbKey,
          sheetName: p.sheetName || target.sheetName,
        };
      })();
      try {
        const gasRes = await fetch(activeGasUrl, {
          method: 'POST',
          redirect: 'follow',
          signal: AbortSignal.timeout(25000),
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action,
            payload: forwardedPayload,
            token,
            apiSecret: process.env.GAS_API_SECRET || '',
          }),
        });
        const text = await gasRes.text();
        const parsed = JSON.parse(text) as { ok?: boolean; error?: string; data?: unknown };
        if (
          action === 'switchRole' &&
          !parsed.ok &&
          (String(parsed.error || '').includes('switchUserRole_') ||
            String(parsed.error || '').includes('Aksi tidak dikenali'))
        ) {
          return res.status(400).json({
            ok: false,
            error:
              'Deployment Google Apps Script aktif belum memiliki fungsi switchRole terbaru. Salin ulang 03_AuthService.gs & 06_Code.gs dari menu Pengaturan lalu buat New deployment di script.google.com, atau keluar dan login ulang dengan peran yang diinginkan.',
          });
        }
        return res.json(parsed);
      } catch (gasErr) {
        return res.status(502).json({
          ok: false,
          error: `Koneksi ke Google Apps Script gagal: ${gasErr instanceof Error ? gasErr.message : String(gasErr)}`,
        });
      }
    }

    const result = engine.dispatch(String(action), payload as Record<string, unknown>, token);
    return res.json({ ok: true, data: result });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PINTU Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
