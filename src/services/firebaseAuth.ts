import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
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

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;

function getFirebaseAuthInstance(): Auth {
  if (cachedAuth) return cachedAuth;
  cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  cachedAuth = getAuth(cachedApp);
  return cachedAuth;
}

export interface GoogleSignInPopupResult {
  idToken: string;
  email: string;
  displayName: string;
  photoURL: string;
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
      return 'Popup login Google diblokir oleh browser. Izinkan popup untuk situs ini lalu coba kembali.';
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

export async function signInWithGooglePopup(): Promise<GoogleSignInPopupResult> {
  const auth = getFirebaseAuthInstance();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const credential = await signInWithPopup(auth, provider);
    const idToken = await credential.user.getIdToken(true);
    return {
      idToken,
      email: String(credential.user.email || '').trim().toLowerCase(),
      displayName: String(credential.user.displayName || '').trim(),
      photoURL: String(credential.user.photoURL || '').trim(),
    };
  } catch (err) {
    throw new Error(mapFirebaseAuthError(err));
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
