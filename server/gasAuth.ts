import { isValidGasWebAppUrl, type PintuEngine } from './engine.ts';
import { normalizeUserRoles } from '../src/utils/rbac.ts';
import type { UserAccount } from '../src/types/pintu.ts';

export interface ResolvedActorResult {
  actor: UserAccount | null;
  errorStatus?: number;
  errorMessage?: string;
}

interface GasBootstrapResponse {
  ok?: boolean;
  error?: string;
  data?: {
    sessionUser?: UserAccount | null;
  };
}

async function callGasBootstrap(
  gasUrl: string,
  action: 'bootstrapCore' | 'bootstrap',
  token: string,
): Promise<GasBootstrapResponse> {
  const resp = await fetch(gasUrl, {
    method: 'POST',
    redirect: 'follow',
    signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action,
      payload: {},
      token,
      apiSecret: process.env.GAS_API_SECRET || '',
    }),
  });
  const text = await resp.text();
  try {
    return JSON.parse(text) as GasBootstrapResponse;
  } catch {
    return { ok: false, error: `Respons Google Apps Script tidak valid (HTTP ${resp.status}).` };
  }
}

/**
 * Memverifikasi token sesi (Bearer / Cookie HttpOnly) terhadap PintuEngine lokal,
 * lalu fallback ke endpoint Google Apps Script aktif dengan apiSecret server-side.
 */
export async function resolveAuthenticatedActor(
  engine: PintuEngine,
  token: string | undefined,
  unauthenticatedMessage: string,
): Promise<ResolvedActorResult> {
  if (!token) {
    return { actor: null, errorStatus: 401, errorMessage: unauthenticatedMessage };
  }

  const localActor = engine.verifyToken(token);
  if (localActor) {
    return {
      actor: {
        ...localActor,
        roles: normalizeUserRoles(localActor.roles, []),
      },
    };
  }

  const cfg = engine.getConfig();
  const rawGasUrl = cfg.gasWebAppUrl || process.env.GAS_WEB_APP_URL || '';
  const hasGasEnv = Boolean(process.env.GAS_WEB_APP_URL && isValidGasWebAppUrl(process.env.GAS_WEB_APP_URL));
  const shouldVerifyWithGas =
    isValidGasWebAppUrl(rawGasUrl) && (cfg.modeKoneksi === 'gas' || hasGasEnv);

  if (!shouldVerifyWithGas) {
    return { actor: null, errorStatus: 401, errorMessage: unauthenticatedMessage };
  }

  const gasUrl = rawGasUrl.trim();
  try {
    let gasJson = await callGasBootstrap(gasUrl, 'bootstrapCore', token);
    if (!gasJson?.ok && String(gasJson?.error || '').includes('Aksi tidak dikenali')) {
      gasJson = await callGasBootstrap(gasUrl, 'bootstrap', token);
    }

    if (!gasJson?.ok) {
      const gasErr = String(gasJson?.error || '').trim();
      if (/unauthorized api secret/i.test(gasErr)) {
        return {
          actor: null,
          errorStatus: 502,
          errorMessage:
            'Verifikasi sesi ke Google Apps Script ditolak. Periksa kecocokan GAS_API_SECRET di server dengan Script Properties GAS.',
        };
      }
      return {
        actor: null,
        errorStatus: 502,
        errorMessage: gasErr || 'Gagal memverifikasi sesi ke Google Apps Script.',
      };
    }

    const sessionUser = gasJson.data?.sessionUser;
    if (!sessionUser || sessionUser.statusAkun === 'Nonaktif') {
      return { actor: null, errorStatus: 401, errorMessage: unauthenticatedMessage };
    }

    return {
      actor: {
        ...sessionUser,
        roles: normalizeUserRoles(sessionUser.roles, []),
      },
    };
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
      actor: null,
      errorStatus: 502,
      errorMessage: isTimeout
        ? 'Waktu verifikasi sesi ke Google Apps Script habis. Silakan coba muat ulang berita.'
        : 'Tidak dapat menghubungi Google Apps Script untuk memverifikasi sesi.',
    };
  }
}
