import crypto from 'node:crypto';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const DEFAULT_FIREBASE_PROJECT_ID = 'pintu-lampung';

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;

export interface VerifiedFirebaseGoogleIdentity {
  uid: string;
  email: string;
  name: string;
  picture: string;
  emailVerified: true;
}

function getExpectedProjectId(): string {
  return String(
    process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      DEFAULT_FIREBASE_PROJECT_ID,
  ).trim();
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const raw = Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
  return JSON.parse(raw) as T;
}

function decodeBase64UrlBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function parseMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return 60 * 60 * 1000;
  const m = cacheControl.match(/max-age=(\d+)/i);
  if (!m) return 60 * 60 * 1000;
  const sec = Number(m[1]);
  if (!Number.isFinite(sec) || sec <= 0) return 5 * 60 * 1000;
  return Math.min(sec, 24 * 60 * 60) * 1000;
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && certCache && Date.now() < certCache.expiresAt) {
    return certCache.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL, {
    method: 'GET',
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error('Gagal mengambil sertifikat verifikasi Google Firebase.');
  }
  const certs = (await res.json()) as Record<string, string>;
  certCache = {
    certs,
    expiresAt: Date.now() + parseMaxAgeMs(res.headers.get('cache-control')),
  };
  return certs;
}

export function warmUpFirebaseCerts(): void {
  void fetchGooglePublicCerts(false).catch(() => {
    // Abaikan kegagalan warm-up; akan diambil ulang saat login Google pertama
  });
}

/**
 * Cryptographically verifies a Firebase Auth ID Token (RS256) against Google's
 * official public x509 certificates without requiring a service account key.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
): Promise<VerifiedFirebaseGoogleIdentity> {
  const rawToken = String(idToken || '').trim();
  const parts = rawToken.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error('Token login Google tidak valid.');
  }

  let header: { alg?: unknown; kid?: unknown };
  let claims: Record<string, unknown>;
  try {
    header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(parts[0]);
    claims = decodeBase64UrlJson<Record<string, unknown>>(parts[1]);
  } catch {
    throw new Error('Format token login Google tidak dapat dibaca.');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Metode tanda tangan token login Google tidak didukung.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let pem = certs[header.kid];
  if (!pem) {
    certs = await fetchGooglePublicCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) {
    throw new Error('Kunci verifikasi token login Google tidak ditemukan.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const signature = decodeBase64UrlBuffer(parts[2]);
  if (!verifier.verify(pem, signature)) {
    throw new Error('Tanda tangan token login Google tidak sah.');
  }

  const projectId = getExpectedProjectId();
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = Number(claims.exp);
  const iat = Number(claims.iat);
  const sub = String(claims.sub || '').trim();
  const aud = String(claims.aud || '').trim();
  const iss = String(claims.iss || '').trim();
  const email = String(claims.email || '').trim().toLowerCase();
  const emailVerified = claims.email_verified === true;

  if (aud !== projectId) {
    throw new Error('Token login Google bukan untuk proyek Firebase aplikasi ini.');
  }
  if (iss !== expectedIssuer) {
    throw new Error('Penerbit token login Google tidak sah.');
  }
  if (!Number.isFinite(exp) || exp <= nowSec - 60) {
    throw new Error('Token login Google sudah kedaluwarsa. Silakan coba masuk kembali.');
  }
  if (!Number.isFinite(iat) || iat > nowSec + 60) {
    throw new Error('Waktu penerbitan token login Google tidak valid.');
  }
  if (!sub || sub.length > 128) {
    throw new Error('Identitas pengguna Google tidak valid.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Akun Google tidak menyertakan alamat email yang valid.');
  }
  if (!emailVerified) {
    throw new Error('Alamat email pada akun Google Anda belum terverifikasi.');
  }

  const rawPicture = String(claims.picture || '').trim();
  const safePicture =
    rawPicture.startsWith('https://') && rawPicture.length <= 500 ? rawPicture : '';

  return {
    uid: sub,
    email,
    name: String(claims.name || '').trim().slice(0, 120),
    picture: safePicture,
    emailVerified: true,
  };
}
