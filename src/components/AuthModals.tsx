import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import { callPintuApi } from '../services/pintuApi';
import type { AccountStatus, UserRole } from '../types/pintu';

const AUTH_SLIDES = [
  {
    badge: 'Portal Layanan Terpadu',
    title: 'Satu Pintu, Semua Terbantu',
    subtitle: 'Kanwil DJPb Provinsi Lampung',
  },
  {
    badge: 'Agenda & Aset Dinas',
    title: 'Koordinasi Jadwal Tanpa Bentrok',
    subtitle: 'Ruangan, Armada & Plh/Plt Terintegrasi',
  },
  {
    badge: 'Anggaran & SDM',
    title: 'Belanja & Kepegawaian Akurat',
    subtitle: 'Pemantauan Real-Time Triwulanan',
  },
];

const KANWIL_BG_IMAGE = '/assets/aistudio/Kanwil_DJPb_Kantor_1aba552d.jpg';
const PINTU_EMBLEM_IMAGE = '/assets/aistudio/Golden_Octagonal_Portal_Emblem_c263009d.png';

export const AuthModals: React.FC = () => {
  const {
    authModalMode,
    setAuthModalMode,
    loginUser,
    switchUserRole,
    logoutUser,
    currentUser,
    snapshot,
    performAction,
    notify,
  } = usePintu();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [availableRoles, setAvailableRoles] = useState<UserRole[]>([]);
  const [selectedRole, setSelectedRole] = useState<UserRole | ''>('');
  const [roleLookupStatus, setRoleLookupStatus] = useState<'idle' | 'loading' | 'found' | 'not-found'>('idle');
  const [userAccountStatus, setUserAccountStatus] = useState<AccountStatus | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const lookupSeqRef = useRef(0);
  const lastLookedUpRef = useRef('');

  // Register state
  const [regNama, setRegNama] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regNip, setRegNip] = useState('');
  const [regUnitId, setRegUnitId] = useState('UNIT-UMUM');
  const [regPassword, setRegPassword] = useState('');
  const [regAvatar, setRegAvatar] = useState('');

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [issuedCodeHint, setIssuedCodeHint] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);

  // Profile change password / photo / switch role
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [showOldPass, setShowOldPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [profileAvatar, setProfileAvatar] = useState(currentUser?.avatarUrl || '');
  const [pendingAvatarName, setPendingAvatarName] = useState('');
  const [switchingRole, setSwitchingRole] = useState(false);
  const [fetchedProfileRoles, setFetchedProfileRoles] = useState<UserRole[]>([]);

  useEffect(() => {
    setProfileAvatar(currentUser?.avatarUrl || '');
    setPendingAvatarName('');
  }, [currentUser?.avatarUrl]);

  useEffect(() => {
    if (authModalMode !== 'profile' || !currentUser?.username) return;
    let active = true;
    callPintuApi<{ found: boolean; roles: UserRole[] }>('getUserRoles', {
      username: currentUser.username,
    })
      .then((res) => {
        if (!active) return;
        if (res.found && Array.isArray(res.roles) && res.roles.length > 0) {
          setFetchedProfileRoles(res.roles);
        }
      })
      .catch(() => {
        // fallback to roles already on currentUser
      });
    return () => {
      active = false;
    };
  }, [authModalMode, currentUser?.username]);

  useEffect(() => {
    if (!authModalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAuthModalMode(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalMode, setAuthModalMode]);

  const handleFileAvatar = (file: File | undefined, cb: (dataUrl: string) => void) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (!file.type.startsWith('image/')) {
        cb(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || maxSide) * scale));
        const h = Math.max(1, Math.round((img.height || maxSide) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cb(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        cb(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => cb(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const lookupRoles = useCallback(async (rawUsername: string) => {
    const trimmed = rawUsername.trim();
    const key = trimmed.toLowerCase();

    if (!trimmed) {
      lastLookedUpRef.current = '';
      setAvailableRoles([]);
      setSelectedRole('');
      setRoleLookupStatus('idle');
      setUserAccountStatus('');
      return;
    }

    if (lastLookedUpRef.current === key) {
      return;
    }
    lastLookedUpRef.current = key;
    const seq = ++lookupSeqRef.current;

    setRoleLookupStatus('loading');
    try {
      const res = await callPintuApi<{
        found: boolean;
        roles: UserRole[];
        statusAkun?: AccountStatus;
      }>('getUserRoles', { username: trimmed });

      if (seq !== lookupSeqRef.current) return;

      if (res.found && Array.isArray(res.roles) && res.roles.length > 0) {
        setAvailableRoles(res.roles);
        setSelectedRole((prev) => (prev && res.roles.includes(prev) ? prev : res.roles[0]));
        setRoleLookupStatus('found');
        setUserAccountStatus(res.statusAkun || '');
      } else {
        setAvailableRoles([]);
        setSelectedRole('');
        setRoleLookupStatus('not-found');
        setUserAccountStatus('');
      }
    } catch {
      if (seq !== lookupSeqRef.current) return;
      lastLookedUpRef.current = '';
      setAvailableRoles([]);
      setSelectedRole('');
      setRoleLookupStatus('idle');
      setUserAccountStatus('');
    }
  }, []);

  useEffect(() => {
    if (authModalMode !== 'login') return;
    if (!username.trim()) {
      lookupSeqRef.current += 1;
      lastLookedUpRef.current = '';
      setAvailableRoles([]);
      setSelectedRole('');
      setRoleLookupStatus('idle');
      setUserAccountStatus('');
      return;
    }
    const timer = setTimeout(() => {
      lookupRoles(username);
    }, 320);
    return () => clearTimeout(timer);
  }, [username, authModalMode, lookupRoles]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await loginUser(username, password, selectedRole || undefined);
      setUsername('');
      setPassword('');
      lastLookedUpRef.current = '';
      setAvailableRoles([]);
      setSelectedRole('');
      setRoleLookupStatus('idle');
      setUserAccountStatus('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Login gagal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await performAction('register', {
        nama: regNama,
        email: regEmail,
        nip: regNip,
        unitId: regUnitId,
        password: regPassword,
        avatarUrl: regAvatar,
      });
      notify('success', 'Pendaftaran terkirim. Menunggu persetujuan aktivasi oleh Admin.');
      setRegNama('');
      setRegEmail('');
      setRegPassword('');
      setRegAvatar('');
      setAuthModalMode('login');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Registrasi gagal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await performAction<{ email: string; resetCode: string }>('requestReset', {
        email: forgotEmail,
      });
      setIssuedCodeHint(res.resetCode);
      setForgotStep(2);
      notify('info', 'Kode rahasia reset kata sandi telah dibuat.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal meminta kode reset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await performAction('confirmReset', {
        email: forgotEmail,
        code: forgotCode,
        newPassword: forgotNewPass,
      });
      notify('success', 'Kata sandi berhasil diperbarui. Silakan login.');
      setForgotStep(1);
      setIssuedCodeHint('');
      setAuthModalMode('login');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Kode rahasia tidak valid.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateProfilePhoto = async () => {
    if (!profileAvatar) return;
    setSubmitting(true);
    try {
      const updated = await performAction('updateProfile', { avatarUrl: profileAvatar });
      localStorage.setItem('pintu_session_user_v3', JSON.stringify(updated));
      setPendingAvatarName('');
      notify('success', 'Foto profil berhasil diperbarui.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui foto profil.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchProfileRole = async (nextRole: UserRole) => {
    const activeRole = currentUser?.roles?.[0];
    if (!nextRole || nextRole === activeRole) return;
    setSwitchingRole(true);
    try {
      await switchUserRole(nextRole);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengganti peran aktif.');
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await performAction('changePassword', { oldPassword: oldPass, newPassword: newPass });
      setOldPass('');
      setNewPass('');
      setShowOldPass(false);
      setShowNewPass(false);
      notify('success', 'Kata sandi berhasil diubah.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengubah kata sandi.');
    } finally {
      setSubmitting(false);
    }
  };

  const isAuthFlowOpen =
    authModalMode === 'login' || authModalMode === 'register' || authModalMode === 'forgot';
  const activeSlide = AUTH_SLIDES[slideIdx % AUTH_SLIDES.length];
  const appName = snapshot.config.namaAplikasi || 'PINTU';
  const instansiName = snapshot.config.namaInstansi || 'Kanwil DJPb Provinsi Lampung';

  const inputCls =
    'w-full rounded-xl border border-[#DFE4EC] bg-white px-3.5 py-2 text-[13px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-pintu-primary focus-visible:ring-2 focus-visible:ring-pintu-accent/35 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-pintu-accent';

  const headingTitle =
    authModalMode === 'login'
      ? 'Selamat Datang'
      : authModalMode === 'register'
        ? 'Registrasi Pegawai'
        : 'Lupa Kata Sandi';

  const headingSubtitle =
    authModalMode === 'login'
      ? `Masuk ke ${appName} · ${instansiName}`
      : authModalMode === 'register'
        ? 'Pendaftaran cepat · Akun aktif setelah disetujui Admin'
        : forgotStep === 1
          ? 'Verifikasi email dinas terdaftar untuk menerima kode reset'
          : 'Masukkan kode verifikasi 6 digit dan kata sandi baru';

  return (
    <>
      {isAuthFlowOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={headingTitle}
          onClick={() => setAuthModalMode(null)}
        >
          {/* Centered split authentication card */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 my-auto flex w-full max-w-[780px] flex-col overflow-hidden rounded-[24px] border border-white/60 bg-white p-2.5 shadow-2xl md:min-h-[450px] md:flex-row dark:border-[#1E3557] dark:bg-[#0C1E3A]"
          >
            {/* Left visual showcase panel (Reference 1 composition + Reference 2 Kanwil photo) */}
            <div className="relative hidden overflow-hidden rounded-[18px] bg-gradient-to-br from-[#092653] via-[#13386B] to-[#06152B] md:flex md:w-[44%] md:flex-col md:justify-between">
              <img
                src={KANWIL_BG_IMAGE}
                alt="Gedung Kantor Wilayah DJPb Provinsi Lampung"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/20 to-slate-950/85" />

              {/* Left panel top bar */}
              <div className="relative z-10 flex items-center justify-between gap-2 p-4">
                <span className="truncate text-[11px] font-semibold tracking-wide text-white/95">
                  {activeSlide.badge}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('login')}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition whitespace-nowrap ${
                      authModalMode === 'login'
                        ? 'border border-white/80 bg-white/15 text-white'
                        : 'text-white/85 hover:text-white'
                    }`}
                  >
                    Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('register')}
                    className={`rounded-full px-3 py-1 text-[11px] font-medium transition whitespace-nowrap ${
                      authModalMode === 'register'
                        ? 'border border-white/90 bg-white/20 text-white'
                        : 'border border-white/65 text-white hover:bg-white/15'
                    }`}
                  >
                    Daftar
                  </button>
                </div>
              </div>

              {/* Left panel bottom caption & slide controls */}
              <div className="relative z-10 flex items-end justify-between gap-2 p-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/35 bg-[#092653]/85 p-1 shadow-md">
                    <img
                      src={PINTU_EMBLEM_IMAGE}
                      alt={`Logo ${appName}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">{activeSlide.title}</p>
                    <p className="truncate text-[11px] text-white/80">{activeSlide.subtitle}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Info sebelumnya"
                    onClick={() => setSlideIdx((prev) => (prev - 1 + AUTH_SLIDES.length) % AUTH_SLIDES.length)}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-white/50 bg-black/25 text-white transition hover:bg-white/20"
                  >
                    <ArrowLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Info berikutnya"
                    onClick={() => setSlideIdx((prev) => (prev + 1) % AUTH_SLIDES.length)}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-white/50 bg-black/25 text-white transition hover:bg-white/20"
                  >
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right form column */}
            <div className="flex w-full flex-col justify-between px-4 py-4 sm:px-7 sm:py-5 md:w-[56%]">
              {/* Right top header */}
              <div className="flex items-center justify-between gap-3 md:justify-end">
                <div className="flex items-center gap-1 rounded-full border border-[#E5EAF1] p-0.5 md:hidden dark:border-[#1E3557]">
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('login')}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                      authModalMode === 'login'
                        ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('register')}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                      authModalMode === 'register'
                        ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Daftar
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModalMode(null)}
                  aria-label="Tutup jendela autentikasi"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E5EAF1] bg-white px-3 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <span>Tutup</span>
                  <X className="h-3 w-3" />
                </button>
              </div>

              {/* Centered form body */}
              <div className="mx-auto my-auto w-full max-w-[330px] py-2">
                <div className="mb-4 text-center">
                  <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-pintu-accent/45 bg-pintu-primary p-1 shadow-md">
                    <img
                      src={PINTU_EMBLEM_IMAGE}
                      alt={`Logo ${appName}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white" style={{ textWrap: 'balance' }}>
                    {headingTitle}
                  </h2>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{headingSubtitle}</p>
                </div>

                {/* LOGIN FORM */}
                {authModalMode === 'login' && (
                  <form onSubmit={handleLogin} className="space-y-2.5">
                    <div>
                      <label htmlFor="login-username-input" className="sr-only">
                        Username atau Email Dinas
                      </label>
                      <input
                        id="login-username-input"
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        onBlur={() => lookupRoles(username)}
                        placeholder="Username atau Email Dinas"
                        className={inputCls}
                      />
                    </div>

                    <div>
                      <label htmlFor="login-role-select" className="sr-only">
                        Role / Peran Masuk
                      </label>
                      <div className="relative">
                        <select
                          id="login-role-select"
                          value={selectedRole}
                          onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                          disabled={availableRoles.length === 0}
                          required={availableRoles.length > 0}
                          className={`${inputCls} appearance-none pr-9 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-[#071326] dark:disabled:text-slate-500`}
                        >
                          {roleLookupStatus === 'loading' ? (
                            <option value="">Memuat role pengguna...</option>
                          ) : !username.trim() ? (
                            <option value="">Role / Peran Masuk (otomatis terdeteksi)</option>
                          ) : availableRoles.length === 0 ? (
                            <option value="">Username belum terdaftar</option>
                          ) : (
                            availableRoles.map((role) => (
                              <option key={role} value={role}>
                                {role}
                              </option>
                            ))
                          )}
                        </select>
                        <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      </div>
                      {availableRoles.length > 1 && (
                        <p className="mt-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          {availableRoles.length} role tersedia untuk akun ini
                        </p>
                      )}
                      {userAccountStatus && userAccountStatus !== 'Aktif' && (
                        <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                          Status akun: {userAccountStatus}. Hubungi Admin untuk aktivasi.
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="login-password-input" className="sr-only">
                        Kata Sandi
                      </label>
                      <div className="relative">
                        <input
                          id="login-password-input"
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Kata Sandi"
                          className={`${inputCls} pr-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                          className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-end pt-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setForgotStep(1);
                          setAuthModalMode('forgot');
                        }}
                        className="font-semibold text-pintu-ink hover:text-pintu-secondary hover:underline dark:text-pintu-accent dark:hover:text-[#ECC25E]"
                      >
                        Lupa kata sandi ?
                      </button>
                    </div>

                    <div className="pt-1">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-pintu-primary px-6 text-sm font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/60 disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                      >
                        <LogIn className="h-4 w-4" />
                        {submitting ? 'Memeriksa...' : 'Masuk'}
                      </button>
                    </div>

                    <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum punya akun?{' '}
                      <button
                        type="button"
                        onClick={() => setAuthModalMode('register')}
                        className="font-semibold text-pintu-ink hover:text-pintu-secondary hover:underline dark:text-pintu-accent dark:hover:text-[#ECC25E]"
                      >
                        Daftar Mandiri
                      </button>
                    </p>
                  </form>
                )}

                {/* REGISTRATION FORM */}
                {authModalMode === 'register' && (
                  <form onSubmit={handleRegister} className="space-y-2.5">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          Nama Lengkap
                        </label>
                        <input
                          type="text"
                          required
                          value={regNama}
                          onChange={(e) => setRegNama(e.target.value)}
                          placeholder="Nama pegawai"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          NIP
                        </label>
                        <input
                          type="text"
                          value={regNip}
                          onChange={(e) => setRegNip(e.target.value)}
                          placeholder="18 digit NIP"
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          Email Dinas
                        </label>
                        <input
                          type="email"
                          required
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="nama@kemenkeu.go.id"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          Bagian / Bidang
                        </label>
                        <div className="relative">
                          <select
                            value={regUnitId}
                            onChange={(e) => setRegUnitId(e.target.value)}
                            className={`${inputCls} appearance-none pr-8`}
                          >
                            {snapshot.unitKerja.map((u) => (
                              <option key={u.unitId} value={u.unitId}>
                                {u.namaUnit}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          Kata Sandi
                        </label>
                        <div className="relative">
                          <input
                            type={showRegPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={regPassword}
                            onChange={(e) => setRegPassword(e.target.value)}
                            placeholder="Minimal 6 karakter"
                            className={`${inputCls} pr-9`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegPassword((s) => !s)}
                            aria-label={showRegPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                            className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          Foto Profil (Opsional)
                        </label>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleFileAvatar(e.target.files?.[0], setRegAvatar)}
                          className="w-full rounded-xl border border-[#DFE4EC] bg-white px-2.5 py-2 text-xs text-slate-600 file:mr-2 file:rounded-md file:border-0 file:bg-slate-100 file:px-2 file:py-0.5 file:text-[11px] file:font-medium file:text-slate-700 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-200"
                        />
                      </div>
                    </div>

                    <div className="pt-1">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-pintu-primary px-6 text-sm font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/60 disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                      >
                        <UserPlus className="h-4 w-4" />
                        {submitting ? 'Mendaftarkan...' : 'Daftar Sekarang'}
                      </button>
                    </div>

                    <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                      Sudah punya akun?{' '}
                      <button
                        type="button"
                        onClick={() => setAuthModalMode('login')}
                        className="font-semibold text-pintu-ink hover:text-pintu-secondary hover:underline dark:text-pintu-accent dark:hover:text-[#ECC25E]"
                      >
                        Masuk
                      </button>
                    </p>
                  </form>
                )}

                {/* FORGOT PASSWORD FORM */}
                {authModalMode === 'forgot' && (
                  <>
                    {forgotStep === 1 ? (
                      <form onSubmit={handleForgotRequest} className="space-y-4">
                        <div>
                          <label htmlFor="forgot-email-input" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Email Terdaftar
                          </label>
                          <input
                            id="forgot-email-input"
                            type="email"
                            required
                            value={forgotEmail}
                            onChange={(e) => setForgotEmail(e.target.value)}
                            placeholder="contoh: pegawai.lampung@kemenkeu.go.id"
                            className={inputCls}
                          />
                        </div>

                        <div className="pt-1">
                          <button
                            type="submit"
                            disabled={submitting}
                            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-pintu-primary px-6 text-sm font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/60 disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                          >
                            <KeyRound className="h-4 w-4" />
                            {submitting ? 'Memproses...' : 'Kirim Kode Rahasia'}
                          </button>
                        </div>

                        <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                          Ingat kata sandi Anda?{' '}
                          <button
                            type="button"
                            onClick={() => setAuthModalMode('login')}
                            className="font-semibold text-pintu-ink hover:text-pintu-secondary hover:underline dark:text-pintu-accent dark:hover:text-[#ECC25E]"
                          >
                            Kembali ke Masuk
                          </button>
                        </p>
                      </form>
                    ) : (
                      <form onSubmit={handleForgotConfirm} className="space-y-3.5">
                        {issuedCodeHint && (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                            Kode rahasia verifikasi Anda:{' '}
                            <strong className="font-mono-tabular text-sm">{issuedCodeHint}</strong>
                          </div>
                        )}
                        <div>
                          <label htmlFor="forgot-code-input" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Kode Rahasia (6 Digit)
                          </label>
                          <input
                            id="forgot-code-input"
                            type="text"
                            required
                            value={forgotCode}
                            onChange={(e) => setForgotCode(e.target.value)}
                            placeholder="6 digit kode verifikasi"
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                        <div>
                          <label htmlFor="forgot-newpass-input" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Kata Sandi Baru
                          </label>
                          <input
                            id="forgot-newpass-input"
                            type="password"
                            required
                            minLength={6}
                            value={forgotNewPass}
                            onChange={(e) => setForgotNewPass(e.target.value)}
                            placeholder="Minimal 6 karakter"
                            className={inputCls}
                          />
                        </div>

                        <div className="pt-1">
                          <button
                            type="submit"
                            disabled={submitting}
                            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-pintu-primary px-6 text-sm font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/60 disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                          >
                            <ShieldCheck className="h-4 w-4" />
                            {submitting ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
                          </button>
                        </div>

                        <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                          <button
                            type="button"
                            onClick={() => {
                              setForgotStep(1);
                              setAuthModalMode('login');
                            }}
                            className="font-semibold text-pintu-ink hover:text-pintu-secondary hover:underline dark:text-pintu-accent dark:hover:text-[#ECC25E]"
                          >
                            Kembali ke Masuk
                          </button>
                        </p>
                      </form>
                    )}
                  </>
                )}
              </div>

              {/* Quiet institutional footer inside card */}
              <div className="pt-1 text-center text-[10px] text-slate-400 dark:text-slate-500">
                {instansiName} · {snapshot.config.versiAplikasi || 'PINTU v3.0'}
              </div>
            </div>
          </div>
        </div>
      )}

      {authModalMode === 'profile' && currentUser && (() => {
        const snapshotUserRoles =
          snapshot.users.find((u) => u.userId === currentUser.userId)?.roles || [];
        const profileRoleOptions = Array.from(
          new Set<UserRole>([
            ...(Array.isArray(currentUser.availableRoles) ? currentUser.availableRoles : []),
            ...fetchedProfileRoles,
            ...snapshotUserRoles,
            ...(Array.isArray(currentUser.roles) ? currentUser.roles : []),
          ]),
        ).filter(Boolean);
        const activeRoleValue: UserRole =
          (Array.isArray(currentUser.roles) && currentUser.roles[0]) ||
          profileRoleOptions[0] ||
          'Pegawai';
        const hasPendingPhoto =
          Boolean(pendingAvatarName) && profileAvatar !== (currentUser.avatarUrl || '');

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Profil dan Keamanan Akun"
            onClick={() => setAuthModalMode(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative z-10 my-auto w-full max-w-[440px] overflow-hidden rounded-[24px] border border-[#E5EAF1] bg-white px-5 py-5 shadow-2xl sm:px-7 sm:py-6 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
            >
              {/* Top close pill bar */}
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setAuthModalMode(null)}
                  aria-label="Tutup jendela profil"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E5EAF1] bg-white px-3.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <span>Tutup</span>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Centered profile identity header (login-style without photo background) */}
              <div className="mx-auto mt-1 mb-6 text-center">
                <label
                  htmlFor="profile-avatar-input"
                  className="group relative mx-auto inline-flex cursor-pointer items-center justify-center"
                  title="Klik untuk mengganti foto profil"
                >
                  <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2 border-pintu-accent/55 bg-pintu-primary font-display text-lg font-bold text-pintu-accent shadow-md">
                    {profileAvatar || currentUser.avatarUrl ? (
                      <img
                        src={profileAvatar || currentUser.avatarUrl}
                        alt={currentUser.nama}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      (currentUser.nama || 'US').slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <span className="absolute -right-1 -bottom-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-pintu-primary text-pintu-accent shadow-sm transition group-hover:scale-105 dark:border-[#0C1E3A]">
                    <Camera className="h-3 w-3" />
                  </span>
                  <input
                    id="profile-avatar-input"
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setPendingAvatarName(file.name);
                      handleFileAvatar(file, setProfileAvatar);
                    }}
                  />
                </label>

                <h2
                  className="font-display mt-3 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white"
                  style={{ textWrap: 'balance' }}
                >
                  {currentUser.nama}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {currentUser.jabatan || 'Pegawai'} · NIP {currentUser.nip || '-'}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                  <label
                    htmlFor="profile-avatar-input"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#DFE4EC] bg-[#F8FAFC] px-3 py-1 text-[11px] font-medium text-slate-700 transition hover:border-pintu-primary hover:text-pintu-ink dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300 dark:hover:border-pintu-accent dark:hover:text-pintu-accent"
                  >
                    <Camera className="h-3 w-3" />
                    {pendingAvatarName ? pendingAvatarName : 'Ganti Foto Profil'}
                  </label>

                  {hasPendingPhoto && (
                    <>
                      <button
                        type="button"
                        onClick={handleUpdateProfilePhoto}
                        disabled={submitting}
                        className="inline-flex items-center rounded-full bg-pintu-primary px-3.5 py-1 text-[11px] font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                      >
                        {submitting ? 'Menyimpan...' : 'Simpan Foto'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileAvatar(currentUser.avatarUrl || '');
                          setPendingAvatarName('');
                        }}
                        className="inline-flex items-center rounded-full border border-[#DFE4EC] px-2.5 py-1 text-[11px] font-medium text-slate-500 transition hover:text-slate-800 dark:border-[#1E3557] dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        Batal
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Switch Role Section (without logging out) */}
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="profile-switch-role"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Peran Aktif (Switch Role)
                  </label>
                  <div className="relative">
                    <select
                      id="profile-switch-role"
                      value={activeRoleValue}
                      disabled={switchingRole || profileRoleOptions.length <= 1}
                      onChange={(e) => handleSwitchProfileRole(e.target.value as UserRole)}
                      className={`${inputCls} appearance-none pr-9 font-medium disabled:cursor-default disabled:bg-[#F8FAFC] dark:disabled:bg-[#081529]`}
                    >
                      {profileRoleOptions.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {switchingRole
                      ? 'Mengalihkan peran aktif dan hak akses...'
                      : profileRoleOptions.length > 1
                        ? `Tersedia ${profileRoleOptions.length} peran. Pilih untuk beralih langsung tanpa keluar.`
                        : `Akun ini memiliki 1 peran aktif (${activeRoleValue}).`}
                  </p>
                </div>

                {/* Change Password Section */}
                <form
                  onSubmit={handleChangePassword}
                  className="space-y-3 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]"
                >
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-white">
                      <ShieldCheck className="h-4 w-4 text-pintu-ink dark:text-pintu-accent" />
                      Ubah Kata Sandi
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotStep(1);
                        setAuthModalMode('forgot');
                      }}
                      className="text-xs font-semibold text-pintu-ink hover:text-pintu-secondary hover:underline dark:text-pintu-accent dark:hover:text-[#ECC25E]"
                    >
                      Lupa kata sandi ?
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <div className="relative">
                      <label htmlFor="profile-old-pass" className="sr-only">
                        Kata sandi saat ini
                      </label>
                      <input
                        id="profile-old-pass"
                        type={showOldPass ? 'text' : 'password'}
                        required
                        value={oldPass}
                        onChange={(e) => setOldPass(e.target.value)}
                        placeholder="Kata sandi saat ini"
                        className={`${inputCls} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowOldPass((s) => !s)}
                        aria-label={showOldPass ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showOldPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>

                    <div className="relative">
                      <label htmlFor="profile-new-pass" className="sr-only">
                        Kata sandi baru
                      </label>
                      <input
                        id="profile-new-pass"
                        type={showNewPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={newPass}
                        onChange={(e) => setNewPass(e.target.value)}
                        placeholder="Kata sandi baru (minimal 6 karakter)"
                        className={`${inputCls} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPass((s) => !s)}
                        aria-label={showNewPass ? 'Sembunyikan kata sandi baru' : 'Lihat kata sandi baru'}
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showNewPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-pintu-primary px-6 text-sm font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/60 disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {submitting ? 'Memperbarui...' : 'Perbarui Kata Sandi'}
                  </button>
                </form>

                {/* Bottom Logout & Cancel row */}
                <div className="flex items-center justify-between gap-3 border-t border-[#E5EAF1] pt-4 dark:border-[#1E3557]">
                  <button
                    type="button"
                    onClick={logoutUser}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-rose-600 px-5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Keluar
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthModalMode(null)}
                    className="inline-flex h-10 items-center justify-center rounded-full border border-[#DFE4EC] bg-white px-5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                </div>
              </div>

              <div className="mt-5 text-center text-[11px] text-slate-400 dark:text-slate-500">
                {instansiName} · {snapshot.config.versiAplikasi || 'PINTU v3.0'}
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
};
