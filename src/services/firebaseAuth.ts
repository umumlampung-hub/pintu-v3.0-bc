import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from 'firebase/auth';

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBNrAwRH-CUdI5eHZR1sWEIV1ZfPgHotxE',
  authDomain: 'pintu-lampung.firebaseapp.com',
  projectId: 'pintu-lampung',
  storageBucket: 'pintu-lampung.firebasestorage.app',
  messagingSenderId: '465834396725',
  appId: '1:465834396725:web:1fed1ffcda1a966787757c',
  measurementId: 'G-MLFJHSJ1QK',
};

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || DEFAULT_FIREBASE_CONFIG.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || DEFAULT_FIREBASE_CONFIG.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_CONFIG.projectId,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || DEFAULT_FIREBASE_CONFIG.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || DEFAULT_FIREBASE_CONFIG.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || DEFAULT_FIREBASE_CONFIG.appId,
  measurementId:
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || DEFAULT_FIREBASE_CONFIG.measurementId,
};

const GOOGLE_REDIRECT_PENDING_KEY = 'pintu:google_redirect_pending';
const DEFAULT_POPUP_TIMEOUT_MS = 45000;

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;

function getFirebaseAuthInstance(): Auth {
  if (cachedAuth) return cachedAuth;
  cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  cachedAuth = getAuth(cachedApp);
  return cachedAuth;
}

function createGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

export function warmUpFirebaseAuth(): void {
  if (typeof window === 'undefined') return;
  try {
    getFirebaseAuthInstance();
  } catch {
    // Abaikan error warm-up agar modal login tetap bisa dibuka normal
  }
}

export interface GoogleSignInPopupResult {
  idToken: string;
  email: string;
  displayName: string;
  photoURL: string;
}

export class GoogleAuthCancelledError extends Error {
  constructor(message = 'Login Google dibatalkan.') {
    super(message);
    this.name = 'GoogleAuthCancelledError';
  }
}

export function isGoogleAuthCancelledError(err: unknown): boolean {
  return err instanceof GoogleAuthCancelledError || (err instanceof Error && err.name === 'AbortError');
}

function mapFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum selesai.';
    case 'auth/cancelled-popup-request':
      return 'Permintaan login Google sebelumnya dibatalkan.';
    case 'auth/popup-blocked':
      return 'Popup login Google diblokir oleh browser/PWA. Coba tombol "Gunakan Redirect" atau izinkan popup.';
    case 'auth/unauthorized-domain':
      return 'Domain aplikasi ini belum terdaftar di Authorized Domains pada Firebase Console (Authentication → Settings → Authorized domains).';
    case 'auth/operation-not-allowed':
      return 'Login Google belum diaktifkan di Firebase Console (Authentication → Sign-in method → Google).';
    case 'auth/network-request-failed':
      return 'Koneksi jaringan gagal saat menghubungi layanan login Google.';
    case 'auth/account-exists-with-different-credential':
      return 'Email ini sudah terdaftar dengan metode login lain.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'Gagal masuk dengan akun Google.';
  }
}

export async function signInWithGooglePopup(options?: {
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<GoogleSignInPopupResult> {
  if (options?.signal?.aborted) {
    throw new GoogleAuthCancelledError();
  }
  const auth = getFirebaseAuthInstance();
  const provider = createGoogleProvider();
  const timeoutMs = Math.max(5000, options?.timeoutMs ?? DEFAULT_POPUP_TIMEOUT_MS);

  const popupPromise = signInWithPopup(auth, provider).then(async (credential) => {
    // Gunakan token segar bawaan hasil sign-in (false) agar tidak menambah round-trip jaringan
    const idToken = await credential.user.getIdToken(false);
    return {
      idToken,
      email: String(credential.user.email || '').trim().toLowerCase(),
      displayName: String(credential.user.displayName || '').trim(),
      photoURL: String(credential.user.photoURL || '').trim(),
    };
  });
  // Cegah unhandled rejection jika promise selesai setelah timeout/batal
  popupPromise.catch(() => {});

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let onAbort: (() => void) | null = null;

  try {
    return await new Promise<GoogleSignInPopupResult>((resolve, reject) => {
      timeoutId = setTimeout(() => {
        reject(
          new Error(
            'Jendela login Google tidak merespons (timeout). Di PWA, coba gunakan tombol "Gunakan Redirect".',
          ),
        );
      }, timeoutMs);

      if (options?.signal) {
        onAbort = () => {
          reject(new GoogleAuthCancelledError());
        };
        options.signal.addEventListener('abort', onAbort, { once: true });
      }

      popupPromise.then(resolve, (err) => {
        if (options?.signal?.aborted) {
          reject(new GoogleAuthCancelledError());
          return;
        }
        reject(new Error(mapFirebaseAuthError(err)));
      });
    });
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (onAbort && options?.signal) {
      options.signal.removeEventListener('abort', onAbort);
    }
  }
}

export async function signInWithGoogleRedirect(): Promise<void> {
  const auth = getFirebaseAuthInstance();
  const provider = createGoogleProvider();
  try {
    sessionStorage.setItem(GOOGLE_REDIRECT_PENDING_KEY, String(Date.now()));
  } catch {
    // Abaikan error sessionStorage private mode
  }
  try {
    await signInWithRedirect(auth, provider);
  } catch (err) {
    try {
      sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
    } catch {
      // ignore
    }
    throw new Error(mapFirebaseAuthError(err));
  }
}

export async function consumeGoogleRedirectResult(): Promise<{
  pending: boolean;
  result: GoogleSignInPopupResult | null;
  error?: string;
}> {
  if (typeof window === 'undefined') return { pending: false, result: null };
  let flaggedAt = '';
  try {
    flaggedAt = sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY) || '';
  } catch {
    return { pending: false, result: null };
  }
  if (!flaggedAt) return { pending: false, result: null };

  // Hapus penanda lebih dulu agar tidak berulang jika user menutup halaman
  try {
    sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
  } catch {
    // ignore
  }

  // Abaikan flag usang (> 10 menit)
  const ageMs = Date.now() - Number(flaggedAt || 0);
  if (!Number.isFinite(ageMs) || ageMs > 10 * 60 * 1000) {
    return { pending: false, result: null };
  }

  try {
    const auth = getFirebaseAuthInstance();
    const credential = await Promise.race([
      getRedirectResult(auth),
      new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error('Verifikasi hasil redirect Google melebihi batas waktu.')), 15000),
      ),
    ]);
    if (!credential) {
      return {
        pending: true,
        result: null,
        error:
          'Sesi login redirect Google tidak kembali dari browser. Pada beberapa perangkat PWA, silakan coba login kembali atau masuk dengan email & kata sandi.',
      };
    }
    const idToken = await credential.user.getIdToken(false);
    return {
      pending: true,
      result: {
        idToken,
        email: String(credential.user.email || '').trim().toLowerCase(),
        displayName: String(credential.user.displayName || '').trim(),
        photoURL: String(credential.user.photoURL || '').trim(),
      },
    };
  } catch (err) {
    return {
      pending: true,
      result: null,
      error: mapFirebaseAuthError(err),
    };
  }
}

export async function signOutFirebaseQuietly(): Promise<void> {
  try {
    if (getApps().length === 0) return;
    const auth = getFirebaseAuthInstance();
    if (auth.currentUser) {
      await signOut(auth);
    }
  } catch {
    // Abaikan kegagalan logout Firebase klien agar sesi PINTU tetap terhapus bersih
  }
}
