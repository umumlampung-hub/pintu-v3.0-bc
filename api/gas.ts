import type { IncomingMessage, ServerResponse } from 'node:http';
import { PintuEngine } from '../server/engine.ts';

interface VercelReq extends IncomingMessage {
  body?: {
    action?: string;
    payload?: Record<string, unknown>;
    token?: string;
    forceLocal?: boolean;
  };
}

interface VercelRes extends ServerResponse {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
}

const engine = new PintuEngine();

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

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
        const result = engine.dispatch('updateConfig', payload, token);
        return res.status(200).json({ ok: true, data: result });
      }
      if (cfg.modeKoneksi === 'gas' && activeGasUrl && token) {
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
        const parsed = JSON.parse(await gasRes.text()) as { ok: boolean; error?: string };
        if (parsed.ok) {
          const synced = engine.applyVerifiedConfig(payload);
          return res.status(200).json({ ok: true, data: synced });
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
              payload,
              bootParsed.data?.sessionUser
                ? { userId: bootParsed.data.sessionUser.userId, nama: bootParsed.data.sessionUser.nama }
                : undefined,
            );
            return res.status(200).json({ ok: true, data: synced });
          }
        }
        return res.status(400).json({
          ok: false,
          error: parsed.error || 'Sesi tidak valid atau akses ditolak.',
        });
      }
      const result = engine.dispatch('updateConfig', payload, token);
      return res.status(200).json({ ok: true, data: result });
    }

    if (!forceLocal && cfg.modeKoneksi === 'gas' && activeGasUrl) {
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
        const target = masterTargets[String(payload.collection || '')];
        if (!target) return payload;
        return {
          ...payload,
          dbKey: payload.dbKey || target.dbKey,
          sheetName: payload.sheetName || target.sheetName,
        };
      })();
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
      return res.status(200).json(parsed);
    }

    const result = engine.dispatch(String(action), payload, token);
    return res.status(200).json({ ok: true, data: result });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
