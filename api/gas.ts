import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidGasWebAppUrl, PintuEngine } from '../server/engine.ts';
import {
  dispatchWebPushBundle,
  getVapidConfig,
  isValidPushEndpointUrl,
  type PushDispatchBundle,
  type StoredPushSubscription,
} from '../server/pushService.ts';
import { resolveAuthenticatedActor } from '../server/gasAuth.ts';
import {
  getSmtpStatusSummary,
  isSmtpConfigured,
  sendEmailViaSmtp,
  sendTestSmtpEmail,
  type EmailDispatchItem,
} from '../server/smtpService.ts';
import { verifyFirebaseIdToken } from '../server/firebaseAuth.ts';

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

function isHttpsRequest(req: VercelReq): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto.includes('https');
}

function setSessionCookie(req: VercelReq, res: VercelRes, token: string): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=43200',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: VercelReq, res: VercelRes): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function verifySameOriginOrClientHeader(req: VercelReq): boolean {
  const customHeader = String(req.headers['x-pintu-client'] || '');
  if (customHeader === 'web') return true;
  const origin = String(req.headers.origin || '');
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    return Boolean(expectedHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

function resolveRequestToken(req: VercelReq, bodyToken?: string): { token?: string; viaCookie: boolean } {
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  if (bodyToken && typeof bodyToken === 'string') {
    return { token: bodyToken, viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: undefined, viaCookie: false };
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const parsedBody =
      typeof req.body === 'string'
        ? (JSON.parse(req.body || '{}') as NonNullable<VercelReq['body']>)
        : req.body || {};
    const { action, payload = {}, token: bodyToken, forceLocal } = parsedBody;
    if (!action) {
      return res.status(400).json({ ok: false, error: 'Parameter action wajib diisi.' });
    }

    if (action === 'getVapidPublicKey') {
      const vapid = getVapidConfig();
      return res.status(200).json({
        ok: true,
        data: {
          enabled: vapid.enabled,
          publicKey: vapid.publicKey,
          isEphemeral: vapid.isEphemeral,
        },
      });
    }

    const { token, viaCookie } = resolveRequestToken(req, bodyToken);
    if (viaCookie && !verifySameOriginOrClientHeader(req)) {
      return res.status(403).json({ ok: false, error: 'Permintaan lintas origin tidak diizinkan.' });
    }

    const cfg = engine.getConfig();
    const rawGasUrl = cfg.gasWebAppUrl || process.env.GAS_WEB_APP_URL || '';
    const activeGasUrl = isValidGasWebAppUrl(rawGasUrl) ? rawGasUrl.trim() : '';

    const deactivateGasEndpoints = async (endpoints: string[]) => {
      if (!activeGasUrl || endpoints.length === 0) return;
      await fetch(activeGasUrl, {
        method: 'POST',
        redirect: 'follow',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'deactivatePushEndpointsInternal',
          payload: { endpoints },
          apiSecret: process.env.GAS_API_SECRET || '',
          cronSecret: process.env.PUSH_CRON_SECRET || '',
        }),
      });
    };

    if (action === 'logout') {
      const endpoint = String(payload?.endpoint || '').trim();
      if (endpoint && isValidPushEndpointUrl(endpoint)) {
        if (!forceLocal && cfg.modeKoneksi === 'gas' && activeGasUrl) {
          fetch(activeGasUrl, {
            method: 'POST',
            redirect: 'follow',
            signal: AbortSignal.timeout(5000),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'logout',
              payload: { endpoint },
              apiSecret: process.env.GAS_API_SECRET || '',
            }),
          }).catch(() => {});
        } else {
          engine.removePushSubscription(null, endpoint);
        }
      }
      clearSessionCookie(req, res);
      return res.status(200).json({ ok: true, data: true });
    }

    if (action === 'sendTestPush') {
      if (!token) {
        return res.status(401).json({ ok: false, error: 'Silakan login terlebih dahulu.' });
      }
      const vapid = getVapidConfig();
      if (!vapid.enabled) {
        return res.status(400).json({
          ok: false,
          error: 'Kunci VAPID Web Push belum dikonfigurasi di Environment Variables server.',
        });
      }
      let targetSubs: StoredPushSubscription[] = [];
      let targetUserId = '';
      if (!forceLocal && cfg.modeKoneksi === 'gas' && activeGasUrl) {
        const subRes = await fetch(activeGasUrl, {
          method: 'POST',
          redirect: 'follow',
          signal: AbortSignal.timeout(15000),
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'getMyPushSubscriptions',
            payload: {},
            token,
            apiSecret: process.env.GAS_API_SECRET || '',
          }),
        });
        const subParsed = JSON.parse(await subRes.text()) as {
          ok?: boolean;
          error?: string;
          data?: StoredPushSubscription[];
        };
        if (!subParsed.ok) {
          return res.status(400).json({ ok: false, error: subParsed.error || 'Gagal memeriksa langganan perangkat.' });
        }
        targetSubs = Array.isArray(subParsed.data) ? subParsed.data : [];
        targetUserId = targetSubs[0]?.userId || '';
      } else {
        const localUser = engine.verifyToken(token);
        if (!localUser) {
          return res.status(401).json({ ok: false, error: 'Sesi tidak valid atau telah kedaluwarsa.' });
        }
        targetUserId = localUser.userId;
        targetSubs = engine.getActivePushSubscriptions().filter((s) => s.userId === localUser.userId);
      }
      const reqEndpoint = String(payload?.endpoint || '').trim();
      if (reqEndpoint) {
        const matched = targetSubs.filter((s) => s.endpoint === reqEndpoint);
        if (matched.length > 0) targetSubs = matched;
      }
      if (targetSubs.length === 0) {
        return res.status(400).json({
          ok: false,
          error: 'Perangkat ini belum terdaftar. Klik "Aktifkan Notifikasi Push" terlebih dahulu.',
        });
      }
      const result = await dispatchWebPushBundle(
        {
          items: [
            {
              notifId: `TEST-${Date.now()}`,
              targetRoles: [],
              targetUserId: targetUserId || targetSubs[0].userId,
              title: 'Tes Notifikasi PINTU Berhasil',
              message: 'Perangkat ini aktif menerima notifikasi persetujuan dan pengingat Agenda Pimpinan.',
              targetTab: 'dashboard',
              tag: `pintu-test-${Date.now()}`,
              createdAt: new Date().toISOString(),
            },
          ],
          subscriptions: targetSubs,
        },
        async (expired) => {
          if (!forceLocal && cfg.modeKoneksi === 'gas' && activeGasUrl) {
            await deactivateGasEndpoints(expired);
          } else {
            engine.deactivatePushEndpoints(expired);
          }
        },
      );
      return res.status(200).json({ ok: true, data: result });
    }

    if (action === 'getSmtpStatus' || action === 'testSmtpEmail') {
      const { actor, errorStatus, errorMessage } = await resolveAuthenticatedActor(
        engine,
        token,
        'Login sebagai Admin diperlukan untuk memeriksa atau menguji Gmail SMTP.',
      );
      if (!actor || !actor.roles.includes('Admin')) {
        return res.status(actor ? 403 : (errorStatus || 401)).json({
          ok: false,
          error: actor ? 'Fitur ini khusus peran Admin.' : (errorMessage || 'Akses ditolak.'),
        });
      }
      if (action === 'getSmtpStatus') {
        return res.status(200).json({ ok: true, data: getSmtpStatusSummary() });
      }
      const targetEmail = String(payload?.toEmail || actor.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
        return res.status(400).json({ ok: false, error: 'Masukkan alamat email tujuan uji coba yang valid.' });
      }
      const testSend = await sendTestSmtpEmail(targetEmail, cfg.namaAplikasi, cfg.namaInstansi);
      if (!testSend.sent) {
        return res.status(400).json({
          ok: false,
          error: testSend.error || testSend.skippedReason || 'Gagal mengirim email uji coba Gmail SMTP.',
        });
      }
      return res.status(200).json({
        ok: true,
        data: {
          sent: true,
          to: testSend.to,
          message: `Email uji coba Gmail SMTP berhasil dikirim ke ${testSend.to}.`,
        },
      });
    }

    if (action === 'loginWithGoogleInternal') {
      return res.status(403).json({ ok: false, error: 'Akses langsung ke aksi internal tidak diizinkan.' });
    }

    const maybeAttachAuthCookie = (data: unknown) => {
      if (
        (action === 'login' ||
          action === 'loginWithGoogle' ||
          action === 'switchRole' ||
          action === 'claimInitialAdmin') &&
        data &&
        typeof data === 'object' &&
        typeof (data as { token?: unknown }).token === 'string'
      ) {
        setSessionCookie(req, res, (data as { token: string }).token);
      }
    };

    if (action === 'loginWithGoogle') {
      const p = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
      const idToken = String(p.idToken || '').trim();
      const verified = await verifyFirebaseIdToken(idToken);
      const verifiedPayload: Record<string, unknown> = {
        email: verified.email,
        uid: verified.uid,
        name: verified.name,
        picture: verified.picture,
        requireRoleChoice: p.requireRoleChoice !== false,
        ...(p.pushEndpoint ? { pushEndpoint: p.pushEndpoint } : {}),
        ...(p.pushSub ? { pushSub: p.pushSub } : {}),
      };
      if (!forceLocal && cfg.modeKoneksi === 'gas' && activeGasUrl) {
        try {
          const gasRes = await fetch(activeGasUrl, {
            method: 'POST',
            redirect: 'follow',
            signal: AbortSignal.timeout(25000),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'loginWithGoogleInternal',
              payload: verifiedPayload,
              apiSecret: process.env.GAS_API_SECRET || '',
            }),
          });
          const parsed = JSON.parse(await gasRes.text()) as {
            ok?: boolean;
            error?: string;
            data?: Record<string, unknown>;
            _pushDispatch?: PushDispatchBundle;
          };
          if (
            !parsed.ok &&
            (String(parsed.error || '').includes('Aksi tidak dikenali') ||
              String(parsed.error || '').includes('authenticateGoogleUser_'))
          ) {
            return res.status(400).json({
              ok: false,
              error:
                'Deployment Google Apps Script aktif belum memiliki dukungan Login Google terbaru. Salin ulang 03_AuthService.gs & 06_Code.gs dari menu Pengaturan lalu deploy New version di script.google.com.',
            });
          }
          if (parsed.ok) {
            maybeAttachAuthCookie(parsed.data);
            if (parsed._pushDispatch) {
              const pushBundle = parsed._pushDispatch;
              delete parsed._pushDispatch;
              await dispatchWebPushBundle(pushBundle, deactivateGasEndpoints);
            }
          }
          return res.status(200).json(parsed);
        } catch (gasErr) {
          return res.status(502).json({
            ok: false,
            error: `Koneksi ke Google Apps Script gagal: ${gasErr instanceof Error ? gasErr.message : String(gasErr)}`,
          });
        }
      }
      const gResult = engine.dispatch('loginWithGoogleInternal', verifiedPayload);
      maybeAttachAuthCookie(gResult);
      const localPushBundle = engine.consumePendingPushBundle();
      if (localPushBundle) {
        await dispatchWebPushBundle(localPushBundle, async (expired) => {
          engine.deactivatePushEndpoints(expired);
        });
      }
      return res.status(200).json({ ok: true, data: gResult });
    }

    const safePayload = (payload && typeof payload === 'object' ? { ...(payload as Record<string, unknown>) } : {}) as Record<string, unknown>;
    if (action === 'register') {
      delete safePayload.googleVerified;
      const googleIdToken = String(safePayload.googleIdToken || '').trim();
      delete safePayload.googleIdToken;
      if (googleIdToken) {
        const verifiedReg = await verifyFirebaseIdToken(googleIdToken);
        safePayload.email = verifiedReg.email;
        safePayload.googleVerified = true;
        if (!safePayload.nama && verifiedReg.name) {
          safePayload.nama = verifiedReg.name;
        }
        if (!safePayload.avatarUrl && verifiedReg.picture) {
          safePayload.avatarUrl = verifiedReg.picture;
        }
      }
    }

    if (action === 'updateConfig') {
      const localActor = engine.verifyToken(token);
      if (localActor) {
        const result = engine.dispatch('updateConfig', payload, token);
        const localPushBundle = engine.consumePendingPushBundle();
        if (localPushBundle) {
          await dispatchWebPushBundle(localPushBundle, async (expired) => {
            engine.deactivatePushEndpoints(expired);
          });
        }
        return res.status(200).json({ ok: true, data: result });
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
          const parsed = JSON.parse(await gasRes.text()) as {
            ok: boolean;
            error?: string;
            _pushDispatch?: PushDispatchBundle;
          };
          if (parsed.ok) {
            if (parsed._pushDispatch) {
              const pushBundle = parsed._pushDispatch;
              delete parsed._pushDispatch;
              await dispatchWebPushBundle(pushBundle, deactivateGasEndpoints);
            }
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
                sessionValid?: boolean;
                sessionUser?: { userId: string; nama: string; roles?: string[] } | null;
              };
            };
            const isGasAdmin = Boolean(
              bootParsed.ok &&
                bootParsed.data?.sessionValid &&
                bootParsed.data?.sessionUser?.roles?.includes('Admin'),
            );
            if (isGasAdmin && bootParsed.data?.sessionUser) {
              const synced = engine.applyVerifiedConfig(payload, {
                userId: bootParsed.data.sessionUser.userId,
                nama: bootParsed.data.sessionUser.nama,
              });
              return res.status(200).json({ ok: true, data: synced });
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
      const result = engine.dispatch('updateConfig', payload, token);
      const localPushBundle = engine.consumePendingPushBundle();
      if (localPushBundle) {
        await dispatchWebPushBundle(localPushBundle, async (expired) => {
          engine.deactivatePushEndpoints(expired);
        });
      }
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
        if (action !== 'saveMasterRecord' || !safePayload || typeof safePayload !== 'object') return safePayload;
        const target = masterTargets[String(safePayload.collection || '')];
        if (!target) return safePayload;
        return {
          ...safePayload,
          dbKey: safePayload.dbKey || target.dbKey,
          sheetName: safePayload.sheetName || target.sheetName,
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
            ...(action === 'requestReset' || action === 'manageUser'
              ? { smtpReady: isSmtpConfigured() }
              : {}),
          }),
        });
        let text = await gasRes.text();
        let parsed = JSON.parse(text) as {
          ok?: boolean;
          error?: string;
          data?: Record<string, unknown>;
          _pushDispatch?: PushDispatchBundle;
          _emailDispatch?: EmailDispatchItem[];
        };
        if (
          action === 'bootstrapCore' &&
          !parsed.ok &&
          String(parsed.error || '').includes('Aksi tidak dikenali')
        ) {
          const fallbackRes = await fetch(activeGasUrl, {
            method: 'POST',
            redirect: 'follow',
            signal: AbortSignal.timeout(25000),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'bootstrap',
              payload: forwardedPayload,
              token,
              apiSecret: process.env.GAS_API_SECRET || '',
            }),
          });
          text = await fallbackRes.text();
          parsed = JSON.parse(text) as { ok?: boolean; error?: string; data?: Record<string, unknown> };
        }
        if (
          action === 'bootstrapRest' &&
          !parsed.ok &&
          String(parsed.error || '').includes('Aksi tidak dikenali')
        ) {
          return res.status(200).json({
            ok: true,
            data: { bootstrapStage: 'rest', fallbackNoop: true },
          });
        }
        if (
          (action === 'bootstrap' || action === 'bootstrapCore') &&
          parsed.ok &&
          parsed.data &&
          token &&
          parsed.data.sessionValid === undefined
        ) {
          try {
            const probeRes = await fetch(activeGasUrl, {
              method: 'POST',
              redirect: 'follow',
              signal: AbortSignal.timeout(10000),
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                action: 'getUserRoles',
                payload: {},
                token,
                apiSecret: process.env.GAS_API_SECRET || '',
              }),
            });
            const probeParsed = JSON.parse(await probeRes.text()) as { ok?: boolean; error?: string };
            const probeErr = String(probeParsed.error || '');
            const tokenRejected =
              probeParsed.ok === false &&
              (probeErr.includes('Sesi tidak valid') ||
                probeErr.includes('kedaluwarsa') ||
                probeErr.includes('Unauthorized'));
            if (probeParsed.ok || (!tokenRejected && probeErr.includes('Aksi tidak dikenali'))) {
              parsed.data.legacySessionValid = true;
              parsed.data.outdatedGasDeployment = true;
            } else {
              parsed.data.sessionValid = false;
            }
          } catch {
            // Leave sessionValid undefined on transient probe failure
          }
        }
        if (
          (action === 'bootstrap' || action === 'bootstrapRest') &&
          parsed.ok &&
          parsed.data &&
          parsed.data.bootstrapStage !== 'core' &&
          parsed.data.dataPegawai === undefined
        ) {
          const isPublic = !parsed.data.sessionValid && !parsed.data.legacySessionValid;
          parsed.data.dataPegawai = isPublic ? [] : engine.getDataPegawai();
        }
        if (
          (action === 'savePegawaiBatch' || action === 'updatePegawai' || action === 'deletePegawai') &&
          !parsed.ok &&
          String(parsed.error || '').includes('Aksi tidak dikenali')
        ) {
          const bootRes = await fetch(activeGasUrl, {
            method: 'POST',
            redirect: 'follow',
            signal: AbortSignal.timeout(15000),
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'bootstrap',
              payload: {},
              token,
              apiSecret: process.env.GAS_API_SECRET || '',
            }),
          });
          const bootParsed = JSON.parse(await bootRes.text()) as {
            ok?: boolean;
            data?: { sessionValid?: boolean; sessionUser?: { userId: string; nama: string; roles?: string[] } | null };
          };
          const sUser = bootParsed.data?.sessionUser;
          const canSdm = Boolean(
            bootParsed.ok &&
              bootParsed.data?.sessionValid &&
              sUser &&
              Array.isArray(sUser.roles) &&
              (sUser.roles.includes('Admin') ||
                sUser.roles.includes('Pelaksana SDM dan Kinerja') ||
                sUser.roles.includes('Pelaksana SDM')),
          );
          if (!canSdm || !sUser) {
            return res.status(403).json({
              ok: false,
              error: 'Akses ditolak. Fitur ini khusus Pelaksana SDM dan Kinerja atau Admin.',
            });
          }
          const result = engine.executePegawaiAction(
            action,
            (payload || {}) as Record<string, unknown>,
            { userId: sUser.userId, nama: sUser.nama },
          );
          return res.status(200).json({ ok: true, data: result });
        }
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
        if (parsed._emailDispatch) {
          const emailItems = Array.isArray(parsed._emailDispatch) ? parsed._emailDispatch : [];
          delete parsed._emailDispatch;
          if (parsed.ok && emailItems.length > 0) {
            for (const item of emailItems) {
              const sendRes = await sendEmailViaSmtp(item);
              if (item.kind === 'account_approved' && parsed.data && typeof parsed.data === 'object') {
                parsed.data.approvalEmailSent = sendRes.sent;
                parsed.data.approvalEmailRecipient = sendRes.to;
                if (!sendRes.sent) {
                  parsed.data.approvalEmailError = sendRes.error || sendRes.skippedReason || 'Gagal mengirim email via Gmail SMTP.';
                } else {
                  delete parsed.data.approvalEmailError;
                }
              }
              try {
                await fetch(activeGasUrl, {
                  method: 'POST',
                  redirect: 'follow',
                  signal: AbortSignal.timeout(10000),
                  headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                  body: JSON.stringify({
                    action: 'logEmailDeliveryInternal',
                    payload: {
                      kind: item.kind,
                      to: sendRes.to,
                      sent: sendRes.sent,
                      error: sendRes.error || '',
                      skippedReason: sendRes.skippedReason || '',
                      userId: item.meta?.userId || '',
                      username: item.meta?.username || '',
                      nama: item.meta?.nama || '',
                    },
                    apiSecret: process.env.GAS_API_SECRET || '',
                  }),
                });
              } catch {
                // Jangan menggagalkan respons utama bila pencatatan callback audit gagal sementara
              }
            }
          }
        }
        if (parsed.ok) {
          maybeAttachAuthCookie(parsed.data);
          if (parsed._pushDispatch) {
            const pushBundle = parsed._pushDispatch;
            delete parsed._pushDispatch;
            await dispatchWebPushBundle(pushBundle, deactivateGasEndpoints);
          }
        }
        return res.status(200).json(parsed);
      } catch (gasErr) {
        return res.status(502).json({
          ok: false,
          error: `Koneksi ke Google Apps Script gagal: ${gasErr instanceof Error ? gasErr.message : String(gasErr)}`,
        });
      }
    }

    const result = engine.dispatch(String(action), safePayload, token);
    const localEmails = engine.consumePendingEmails();
    if (localEmails.length > 0) {
      for (const item of localEmails) {
        const sendRes = await sendEmailViaSmtp(item);
        engine.recordEmailDeliveryResult(item, sendRes);
        if (item.kind === 'account_approved' && result && typeof result === 'object') {
          const obj = result as Record<string, unknown>;
          obj.approvalEmailSent = sendRes.sent;
          obj.approvalEmailRecipient = sendRes.to;
          if (!sendRes.sent) {
            obj.approvalEmailError = sendRes.error || sendRes.skippedReason || 'Gagal mengirim email via Gmail SMTP.';
          } else {
            delete obj.approvalEmailError;
            delete obj.approvalEmailSkippedReason;
          }
        }
      }
    }
    maybeAttachAuthCookie(result);
    const localPushBundle = engine.consumePendingPushBundle();
    if (localPushBundle) {
      await dispatchWebPushBundle(localPushBundle, async (expired) => {
        engine.deactivatePushEndpoints(expired);
      });
    }
    return res.status(200).json({ ok: true, data: result });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
