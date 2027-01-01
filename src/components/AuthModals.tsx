import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  Camera,
  ChevronDown,
  Compass,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import { useWebPush } from '../hooks/useWebPush';
import {
  consumeGoogleRedirectResult,
  isGoogleAuthCancelledError,
  signInWithGoogleRedirect,
  warmUpFirebaseAuth,
  type GoogleSignInPopupResult,
} from '../services/firebaseAuth';
import { callPintuApi } from '../services/pintuApi';
import type { UserRole } from '../types/pintu';
import { isStandaloneDisplayMode } from '../utils/pushNotifications';
import { AvatarCropModal } from './AvatarCropModal';
import { UserAvatar } from './UserAvatar';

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

const KANWIL_BG_IMAGE = '/assets/kanwil-lampung.webp';
const PINTU_EMBLEM_IMAGE = '/assets/emblem-pintu.webp';

export const AuthModals: React.FC = () => {
  const {
    authModalMode,
    setAuthModalMode,
    loginUser,
    loginWithGoogle,
    completeRoleLogin,
    claimInitialAdmin,
    startDemoMode,
    switchUserRole,
    logoutUser,
    currentUser,
    token,
    snapshot,
    performAction,
    notify,
  } = usePintu();

  const webPush = useWebPush();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [roleChoiceState, setRoleChoiceState] = useState<{
    roleSelectionToken: string;
    availableRoles: UserRole[];
    selectedRole: UserRole;
    userPreview: { nama: string; username: string; unitId: string; avatarUrl?: string };
  } | null>(null);

  // First-run initial Admin setup state
  const [setupAdminUsername, setSetupAdminUsername] = useState('admin');
  const [setupAdminPassword, setSetupAdminPassword] = useState('');
  const [setupAdminConfirm, setSetupAdminConfirm] = useState('');

  // Register state
  const [regNama, setRegNama] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regNip, setRegNip] = useState('');
  const [regUnitId, setRegUnitId] = useState('UNIT-UMUM');
  const [regPassword, setRegPassword] = useState('');
  const [regAvatar, setRegAvatar] = useState('');
  const [googleRegToken, setGoogleRegToken] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleStage, setGoogleStage] = useState<'idle' | 'popup' | 'verify' | 'redirect'>('idle');
  const [googleSlowHint, setGoogleSlowHint] = useState(false);
  const googleAbortRef = useRef<AbortController | null>(null);
  const googleSlowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPwaStandalone = isStandaloneDisplayMode();

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);

  // Profile change password / photo / self-service data / switch role
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [showOldPass, setShowOldPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [profileUsername, setProfileUsername] = useState(String(currentUser?.username ?? ''));
  const [profileEmail, setProfileEmail] = useState(String(currentUser?.email ?? ''));
  const [profileNoWa, setProfileNoWa] = useState(String(currentUser?.noWa ?? ''));
  const [savingProfile, setSavingProfile] = useState(false);
  const [editProfileModalOpen, setEditProfileModalOpen] = useState(false);
  const [pushModalOpen, setPushModalOpen] = useState(false);
  const [profileAvatar, setProfileAvatar] = useState(currentUser?.avatarUrl || '');
  const [pendingAvatarName, setPendingAvatarName] = useState('');
  const [switchingRole, setSwitchingRole] = useState(false);
  const [fetchedProfileRoles, setFetchedProfileRoles] = useState<UserRole[]>([]);
  const [cropModal, setCropModal] = useState<{
    target: 'profile' | 'register';
    imageSrc: string;
    fileName: string;
  } | null>(null);

  useEffect(() => {
    setProfileAvatar(currentUser?.avatarUrl || '');
    setProfileUsername(String(currentUser?.username ?? ''));
    setProfileEmail(String(currentUser?.email ?? ''));
    setProfileNoWa(String(currentUser?.noWa ?? ''));
    setPendingAvatarName('');
    if (authModalMode !== 'login') {
      setRoleChoiceState(null);
    }
    if (authModalMode !== 'profile') {
      setEditProfileModalOpen(false);
      setPushModalOpen(false);
    }
    if (authModalMode !== 'register') {
      setGoogleRegToken('');
    }
  }, [currentUser?.avatarUrl, currentUser?.username, currentUser?.email, currentUser?.noWa, authModalMode]);

  useEffect(() => {
    return () => {
      if (cropModal?.imageSrc.startsWith('blob:')) {
        URL.revokeObjectURL(cropModal.imageSrc);
      }
    };
  }, [cropModal]);

  // Pre-warm Firebase Auth saat modal login dibuka agar tidak tertunda saat tombol Google diketuk
  useEffect(() => {
    if (authModalMode === 'login') {
      warmUpFirebaseAuth();
    } else if (googleAbortRef.current) {
      googleAbortRef.current.abort();
      googleAbortRef.current = null;
    }
  }, [authModalMode]);

  useEffect(() => {
    return () => {
      if (googleSlowTimerRef.current) clearTimeout(googleSlowTimerRef.current);
      if (googleAbortRef.current) googleAbortRef.current.abort();
    };
  }, []);

  const applyGoogleLoginStep = (res: Awaited<ReturnType<typeof loginWithGoogle>>) => {
    if (res.status === 'role_selection') {
      setAuthModalMode('login');
      setRoleChoiceState({
        roleSelectionToken: res.roleSelectionToken,
        availableRoles: res.availableRoles,
        selectedRole: res.availableRoles[0] || 'Pegawai',
        userPreview: res.userPreview,
      });
      setPassword('');
      return;
    }
    if (res.status === 'needs_registration') {
      setRoleChoiceState(null);
      setRegNama(res.nama || '');
      setRegEmail(res.email || '');
      setRegAvatar(res.avatarUrl || '');
      setRegPassword('');
      setGoogleRegToken(res.idToken);
      setAuthModalMode('register');
      notify(
        'info',
        'Akun Google belum terdaftar di PINTU. Silakan lengkapi data registrasi untuk menunggu persetujuan Admin.',
      );
      return;
    }
    setRoleChoiceState(null);
    setUsername('');
    setPassword('');
  };

  // Tangani hasil login Google Redirect (hanya berjalan jika user sebelumnya memilih "Gunakan Redirect")
  useEffect(() => {
    let active = true;
    void (async () => {
      const outcome = await consumeGoogleRedirectResult();
      if (!active || !outcome.pending) return;
      if (outcome.error) {
        setAuthModalMode('login');
        notify('error', outcome.error);
        return;
      }
      if (!outcome.result) return;
      setAuthModalMode('login');
      setGoogleLoading(true);
      setGoogleStage('verify');
      try {
        const res = await loginWithGoogle({ preAuthResult: outcome.result as GoogleSignInPopupResult });
        if (active) applyGoogleLoginStep(res);
      } catch (err) {
        if (active && !isGoogleAuthCancelledError(err)) {
          notify('error', err instanceof Error ? err.message : 'Gagal memverifikasi login Google.');
        }
      } finally {
        if (active) {
          setGoogleLoading(false);
          setGoogleStage('idle');
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (authModalMode !== 'profile' || !currentUser?.username) return;
    let active = true;
    callPintuApi<{ found: boolean; roles: UserRole[] }>(
      'getUserRoles',
      { username: currentUser.username },
      token,
    )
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
  }, [authModalMode, currentUser?.username, token]);

  useEffect(() => {
    if (!authModalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cropModal) {
        if (editProfileModalOpen) {
          setEditProfileModalOpen(false);
          return;
        }
        if (pushModalOpen) {
          setPushModalOpen(false);
          return;
        }
        setAuthModalMode(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalMode, cropModal, editProfileModalOpen, pushModalOpen, setAuthModalMode]);

  const closeCropModal = () => {
    setCropModal((prev) => {
      if (prev?.imageSrc.startsWith('blob:')) {
        URL.revokeObjectURL(prev.imageSrc);
      }
      return null;
    });
  };

  const openAvatarCropper = (file: File | undefined, target: 'profile' | 'register') => {
    if (!file) return;
    const isImageFile =
      file.type.startsWith('image/') ||
      /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name);
    if (!isImageFile) {
      notify('error', 'Pilih file foto berformat JPG, PNG, atau WebP.');
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setCropModal((prev) => {
      if (prev?.imageSrc.startsWith('blob:')) {
        URL.revokeObjectURL(prev.imageSrc);
      }
      return {
        target,
        imageSrc: objectUrl,
        fileName: file.name,
      };
    });
  };

  const handleCropConfirm = async (croppedDataUrl: string) => {
    if (!cropModal) return;
    if (cropModal.target === 'register') {
      setRegAvatar(croppedDataUrl);
      closeCropModal();
      return;
    }

    setSubmitting(true);
    try {
      await performAction('updateProfile', { avatarUrl: croppedDataUrl });
      setProfileAvatar(croppedDataUrl);
      setPendingAvatarName('');
      closeCropModal();
      notify('success', 'Foto profil berhasil diperbarui.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui foto profil.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await loginUser(username, password);
      if (res.requiresRoleSelection) {
        setRoleChoiceState({
          roleSelectionToken: res.roleSelectionToken,
          availableRoles: res.availableRoles,
          selectedRole: res.availableRoles[0] || 'Pegawai',
          userPreview: res.userPreview,
        });
        setPassword('');
        return;
      }
      setRoleChoiceState(null);
      setUsername('');
      setPassword('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Login gagal.');
    } finally {
      setSubmitting(false);
    }
  };

  const cancelGoogleLogin = () => {
    if (googleSlowTimerRef.current) {
      clearTimeout(googleSlowTimerRef.current);
      googleSlowTimerRef.current = null;
    }
    if (googleAbortRef.current) {
      googleAbortRef.current.abort();
      googleAbortRef.current = null;
    }
    setGoogleLoading(false);
    setGoogleStage('idle');
    setGoogleSlowHint(false);
  };

  const handleGoogleRedirectLogin = async () => {
    cancelGoogleLogin();
    setGoogleLoading(true);
    setGoogleStage('redirect');
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setGoogleLoading(false);
      setGoogleStage('idle');
      notify('error', err instanceof Error ? err.message : 'Gagal mengalihkan ke login Google.');
    }
  };

  const handleGoogleLogin = async () => {
    cancelGoogleLogin();
    const controller = new AbortController();
    googleAbortRef.current = controller;
    setGoogleLoading(true);
    setGoogleStage('popup');
    setGoogleSlowHint(false);
    googleSlowTimerRef.current = setTimeout(() => {
      setGoogleSlowHint(true);
    }, 3500);
    try {
      const res = await loginWithGoogle({
        signal: controller.signal,
        onStage: (stage) => {
          if (googleAbortRef.current === controller) {
            setGoogleStage(stage);
          }
        },
      });
      if (googleAbortRef.current !== controller) return;
      applyGoogleLoginStep(res);
    } catch (err) {
      if (isGoogleAuthCancelledError(err)) return;
      notify('error', err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.');
    } finally {
      if (googleSlowTimerRef.current) {
        clearTimeout(googleSlowTimerRef.current);
        googleSlowTimerRef.current = null;
      }
      if (googleAbortRef.current === controller) {
        googleAbortRef.current = null;
        setGoogleLoading(false);
        setGoogleStage('idle');
        setGoogleSlowHint(false);
      }
    }
  };

  const handleCompleteRoleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleChoiceState) return;
    setSubmitting(true);
    try {
      await completeRoleLogin(roleChoiceState.roleSelectionToken, roleChoiceState.selectedRole);
      setRoleChoiceState(null);
      setUsername('');
      setPassword('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan peran terpilih.';
      if (msg.includes('kedaluwarsa')) {
        setRoleChoiceState(null);
      }
      notify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaimInitialAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (setupAdminPassword.length < 6) {
      notify('error', 'Kata sandi Admin minimal 6 karakter.');
      return;
    }
    if (setupAdminPassword !== setupAdminConfirm) {
      notify('error', 'Konfirmasi kata sandi Admin tidak cocok.');
      return;
    }
    setSubmitting(true);
    try {
      await claimInitialAdmin(setupAdminPassword, setupAdminUsername.trim() || 'admin');
      setSetupAdminPassword('');
      setSetupAdminConfirm('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Aktivasi awal Admin gagal.');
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
        ...(googleRegToken ? { googleIdToken: googleRegToken } : {}),
      });
      notify(
        'success',
        'Pendaftaran terkirim. Menunggu persetujuan Admin; pemberitahuan akan dikirim ke email Anda setelah akun disetujui.',
      );
      setRegNama('');
      setRegEmail('');
      setRegNip('');
      setRegPassword('');
      setRegAvatar('');
      setGoogleRegToken('');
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
      const res = await performAction<{ accepted?: boolean; message?: string }>('requestReset', {
        email: forgotEmail,
      });
      setForgotStep(2);
      notify(
        'info',
        res?.message ||
          'Jika email terdaftar dan aktif, instruksi kode verifikasi telah dikirim ke email dinas Anda.',
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memproses permintaan reset.');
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
      setForgotCode('');
      setForgotNewPass('');
      setAuthModalMode('login');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Kode verifikasi tidak valid atau kedaluwarsa.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateProfilePhoto = async () => {
    if (!profileAvatar) return;
    setSubmitting(true);
    try {
      await performAction('updateProfile', { avatarUrl: profileAvatar });
      setPendingAvatarName('');
      notify('success', 'Foto profil berhasil diperbarui.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui foto profil.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveProfilePhoto = async () => {
    setSubmitting(true);
    try {
      await performAction('updateProfile', { avatarUrl: '' });
      setProfileAvatar('');
      setPendingAvatarName('');
      notify('success', 'Foto profil berhasil dihapus.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus foto profil.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateProfileData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const nextUsername = profileUsername.trim().toLowerCase();
    const nextEmail = profileEmail.trim().toLowerCase();
    const rawWa = profileNoWa.trim();
    const nextWa = rawWa ? rawWa.replace(/[\s\-()+]/g, '') : '';

    if (!/^[a-z0-9._-]{3,40}$/.test(nextUsername)) {
      notify(
        'error',
        'Username hanya boleh berisi huruf kecil, angka, titik, garis bawah, atau tanda hubung (3–40 karakter).',
      );
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      notify('error', 'Format email tidak valid.');
      return;
    }
    if (nextWa && !/^\d{8,16}$/.test(nextWa)) {
      notify('error', 'Nomor WhatsApp harus berisi 8–16 digit angka.');
      return;
    }

    setSavingProfile(true);
    try {
      await performAction('updateProfile', {
        username: nextUsername,
        email: nextEmail,
        noWa: nextWa,
      });
      setProfileUsername(nextUsername);
      setProfileEmail(nextEmail);
      setProfileNoWa(nextWa);
      setEditProfileModalOpen(false);
      notify('success', 'Profil berhasil diperbarui.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui profil.');
    } finally {
      setSavingProfile(false);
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
    'w-full rounded-xl border border-[#DFE4EC] bg-white px-3.5 py-2 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-pintu-primary focus-visible:ring-2 focus-visible:ring-pintu-accent/35 sm:text-[13px] dark:border-[#1E3557] dark:bg-[#091830] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-pintu-accent';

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
          className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/55 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={headingTitle}
          onClick={() => setAuthModalMode(null)}
        >
          {/* Centered split authentication card */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-blur-in relative z-10 my-auto flex w-full max-w-[780px] flex-col overflow-hidden rounded-[24px] border border-white/60 bg-white p-2.5 shadow-2xl md:min-h-[450px] md:flex-row dark:border-[#1E3557] dark:bg-[#0C1E3A]"
          >
            {/* Left visual showcase panel (Reference 1 composition + Reference 2 Kanwil photo) */}
            <div className="relative hidden overflow-hidden rounded-[18px] bg-gradient-to-br from-[#092653] via-[#13386B] to-[#06152B] md:flex md:w-[44%] md:flex-col md:justify-between">
              <img
                src={KANWIL_BG_IMAGE}
                alt="Gedung Kantor Wilayah DJPb Provinsi Lampung"
                loading="lazy"
                decoding="async"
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
                      width={28}
                      height={28}
                      loading="lazy"
                      decoding="async"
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
                      width={36}
                      height={36}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white" style={{ textWrap: 'balance' }}>
                    {headingTitle}
                  </h2>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{headingSubtitle}</p>
                </div>

                {/* LOGIN OR FIRST-RUN ADMIN ACTIVATION */}
                {authModalMode === 'login' && snapshot.needsAdminSetup && (
                  <form onSubmit={handleClaimInitialAdmin} className="space-y-2.5">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                      <strong>Aktivasi Awal Admin:</strong> Saat aplikasi baru diinisiasi, akun bawaan <code>admin</code> belum memiliki kata sandi tetap. Tetapkan kata sandi Admin perdana di bawah ini (atau atur lewat secret <code>PINTU_BOOTSTRAP_ADMIN_PASSWORD</code> di server / <code>INITIAL_ADMIN_PASSWORD</code> di GAS).
                    </div>
                    <div>
                      <label htmlFor="setup-admin-username" className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Username Admin
                      </label>
                      <input
                        id="setup-admin-username"
                        type="text"
                        required
                        value={setupAdminUsername}
                        onChange={(e) => setSetupAdminUsername(e.target.value)}
                        placeholder="admin"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label htmlFor="setup-admin-password" className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Kata Sandi Baru Admin
                      </label>
                      <input
                        id="setup-admin-password"
                        type="password"
                        required
                        minLength={6}
                        value={setupAdminPassword}
                        onChange={(e) => setSetupAdminPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label htmlFor="setup-admin-confirm" className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Konfirmasi Kata Sandi
                      </label>
                      <input
                        id="setup-admin-confirm"
                        type="password"
                        required
                        minLength={6}
                        value={setupAdminConfirm}
                        onChange={(e) => setSetupAdminConfirm(e.target.value)}
                        placeholder="Ulangi kata sandi Admin"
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
                        {submitting ? 'Mengaktifkan...' : 'Aktifkan Akun Admin & Masuk'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startDemoMode('Pimpinan Tingkat 1', true)}
                        className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-[#E5EAF1] bg-slate-50 px-5 text-xs font-semibold text-pintu-ink transition hover:bg-slate-100 dark:border-[#243B61] dark:bg-[#091830] dark:text-pintu-accent dark:hover:bg-[#132645]"
                      >
                        <Compass className="h-3.5 w-3.5" />
                        Atau Coba Tur / Demo Interaktif
                      </button>
                    </div>
                  </form>
                )}

                {authModalMode === 'login' && !snapshot.needsAdminSetup && roleChoiceState && (
                  <form onSubmit={handleCompleteRoleLogin} className="space-y-3">
                    <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#1E3557] dark:bg-[#091830]">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {roleChoiceState.userPreview.nama}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        @{roleChoiceState.userPreview.username} · Pilih 1 peran aktif untuk sesi ini
                      </p>
                    </div>

                    <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5" role="radiogroup" aria-label="Pilih peran aktif">
                      {roleChoiceState.availableRoles.map((roleOption) => {
                        const selected = roleChoiceState.selectedRole === roleOption;
                        return (
                          <button
                            key={roleOption}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() =>
                              setRoleChoiceState((prev) =>
                                prev ? { ...prev, selectedRole: roleOption } : null,
                              )
                            }
                            className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition ${
                              selected
                                ? 'border-pintu-primary bg-pintu-primary/8 text-pintu-ink dark:border-pintu-accent dark:bg-pintu-accent/15 dark:text-pintu-accent'
                                : 'border-[#E5EAF1] bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <span>{roleOption}</span>
                            <span
                              className={`h-3.5 w-3.5 rounded-full border-2 ${
                                selected
                                  ? 'border-pintu-primary bg-pintu-primary dark:border-pintu-accent dark:bg-pintu-accent'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-pintu-primary px-6 text-sm font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/60 disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                      >
                        <LogIn className="h-4 w-4" />
                        {submitting ? 'Memasuki...' : `Masuk sebagai ${roleChoiceState.selectedRole}`}
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setRoleChoiceState(null)}
                        className="inline-flex h-9 w-full items-center justify-center rounded-full text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                      >
                        Ganti Akun
                      </button>
                    </div>
                  </form>
                )}

                {authModalMode === 'login' && !snapshot.needsAdminSetup && !roleChoiceState && (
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
                        placeholder="Username atau Email Dinas"
                        className={inputCls}
                      />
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
                      <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-400">
                        Akun multi-peran akan diminta memilih 1 peran aktif setelah verifikasi kata sandi.
                      </p>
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

                    <div className="space-y-2 pt-1">
                      <button
                        type="submit"
                        disabled={submitting || googleLoading}
                        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-pintu-primary px-6 text-sm font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/60 disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                      >
                        <LogIn className="h-4 w-4" />
                        {submitting ? 'Memeriksa...' : 'Masuk'}
                      </button>

                      <div className="flex items-center gap-2.5 py-0.5">
                        <span className="h-px flex-1 bg-[#E5EAF1] dark:bg-[#1E3557]" />
                        <span className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                          atau
                        </span>
                        <span className="h-px flex-1 bg-[#E5EAF1] dark:bg-[#1E3557]" />
                      </div>

                      <button
                        type="button"
                        disabled={submitting || googleLoading}
                        onClick={handleGoogleLogin}
                        className="inline-flex h-10 w-full items-center justify-center gap-2.5 rounded-full border border-[#DFE4EC] bg-white px-5 text-sm font-semibold text-slate-700 shadow-xs transition hover:border-pintu-primary/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/50 disabled:opacity-60 dark:border-[#243B61] dark:bg-[#091830] dark:text-slate-100 dark:hover:border-pintu-accent/60 dark:hover:bg-[#132645]"
                      >
                        {googleLoading ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-pintu-primary dark:text-pintu-accent" />
                        ) : (
                          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="#4285F4"
                              d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
                            />
                            <path
                              fill="#34A853"
                              d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.59H1.27a12 12 0 0 0 0 10.82l4.01-3.11z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.59l4.01 3.11C6.23 6.86 8.88 4.75 12 4.75z"
                            />
                          </svg>
                        )}
                        <span>
                          {googleStage === 'popup'
                            ? 'Menunggu jendela Google...'
                            : googleStage === 'verify'
                              ? 'Memverifikasi akun...'
                              : googleStage === 'redirect'
                                ? 'Mengalihkan ke Google...'
                                : 'Masuk dengan Google'}
                        </span>
                      </button>

                      {googleLoading && googleStage !== 'redirect' && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-2 text-[11px] text-slate-600 dark:border-[#1E3557] dark:bg-[#091830]/70 dark:text-slate-300">
                          <span className="min-w-0 flex-1">
                            {googleSlowHint
                              ? isPwaStandalone
                                ? 'Popup lambat di PWA? Coba metode Redirect atau batalkan.'
                                : 'Proses login membutuhkan waktu lebih lama dari biasanya.'
                              : googleStage === 'verify'
                                ? 'Memeriksa akun Google Anda di server PINTU...'
                                : 'Pilih akun Google Anda pada jendela yang terbuka.'}
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {(googleSlowHint || isPwaStandalone) && googleStage === 'popup' && (
                              <button
                                type="button"
                                onClick={handleGoogleRedirectLogin}
                                className="rounded-md border border-pintu-primary/30 bg-white px-2 py-1 font-semibold text-pintu-ink hover:bg-pintu-primary/5 dark:border-pintu-accent/40 dark:bg-[#0C1E3A] dark:text-pintu-accent-dark"
                              >
                                Gunakan Redirect
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={cancelGoogleLogin}
                              className="rounded-md border border-[#E5EAF1] bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-[#243B61] dark:bg-[#0C1E3A] dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}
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

                    <div className="border-t border-[#E5EAF1] pt-2.5 dark:border-[#1E3557]">
                      <button
                        type="button"
                        onClick={() => startDemoMode('Pimpinan Tingkat 1', true)}
                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-[#E5EAF1] bg-slate-50 px-5 text-xs font-semibold text-pintu-ink transition hover:bg-slate-100 dark:border-[#243B61] dark:bg-[#091830] dark:text-pintu-accent dark:hover:bg-[#132645]"
                      >
                        <Compass className="h-3.5 w-3.5" />
                        Coba Tur / Demo Interaktif (Data Simulasi)
                      </button>
                    </div>
                  </form>
                )}

                {/* REGISTRATION FORM */}
                {authModalMode === 'register' && (
                  <form onSubmit={handleRegister} className="space-y-2.5">
                    {googleRegToken && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-[11px] text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                        <span className="min-w-0 leading-snug">
                          Email <strong>{regEmail}</strong> terverifikasi melalui Google. Lengkapi data lalu tunggu persetujuan Admin.
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setGoogleRegToken('');
                            setRegEmail('');
                            setRegAvatar('');
                          }}
                          className="shrink-0 rounded-lg border border-emerald-300 bg-white px-2 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200"
                        >
                          Ganti
                        </button>
                      </div>
                    )}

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
                          readOnly={Boolean(googleRegToken)}
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="nama@gmail.com"
                          className={`${inputCls}${googleRegToken ? ' cursor-default bg-slate-50 opacity-85 dark:bg-[#081529]' : ''}`}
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
                          {googleRegToken ? 'Kata Sandi (Opsional)' : 'Kata Sandi'}
                        </label>
                        <div className="relative">
                          <input
                            type={showRegPassword ? 'text' : 'password'}
                            required={!googleRegToken}
                            minLength={googleRegToken ? undefined : 6}
                            value={regPassword}
                            onChange={(e) => setRegPassword(e.target.value)}
                            placeholder={googleRegToken ? 'Kosongkan jika login Google' : 'Minimal 6 karakter'}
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
                        <div className="flex items-center gap-2">
                          {regAvatar && (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-pintu-accent/50 bg-pintu-primary text-[10px] font-bold text-pintu-accent">
                              <UserAvatar
                                avatarUrl={regAvatar}
                                nama={regNama || 'User'}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          )}
                          <label className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#DFE4EC] bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-pintu-primary hover:text-pintu-ink dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:border-pintu-accent">
                            <Camera className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{regAvatar ? 'Ganti / Crop Foto' : 'Pilih & Crop Foto'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                openAvatarCropper(file, 'register');
                              }}
                            />
                          </label>
                          {regAvatar && (
                            <button
                              type="button"
                              onClick={() => setRegAvatar('')}
                              aria-label="Hapus foto pendaftaran"
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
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
                        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-[11px] leading-relaxed text-blue-900 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                          Jika email terdaftar dan aktif, kode verifikasi 6 digit dikirim ke email dinas Anda (atau hubungi Admin untuk reset kata sandi melalui menu User &amp; Audit jika pengiriman email belum dikonfigurasi).
                        </div>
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
              <div className="pt-1 text-center text-[10px] text-slate-600 dark:text-slate-400">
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
        const currentUsernameNorm = String(currentUser.username ?? '').trim().toLowerCase();
        const currentEmailNorm = String(currentUser.email ?? '').trim().toLowerCase();
        const currentWaNorm = String(currentUser.noWa ?? '').trim();
        const draftWaNorm = profileNoWa.trim().replace(/[\s\-()+]/g, '');
        const hasProfileChanges =
          profileUsername.trim().toLowerCase() !== currentUsernameNorm ||
          profileEmail.trim().toLowerCase() !== currentEmailNorm ||
          draftWaNorm !== currentWaNorm;
        const unitLabel = (() => {
          const unit = snapshot.unitKerja.find((u) => u.unitId === currentUser.unitId);
          return unit ? unit.namaUnit : currentUser.unitId || '-';
        })();

        return (
          <div
            className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/55 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Profil dan Keamanan Akun"
            onClick={() => setAuthModalMode(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal-blur-in relative z-10 my-auto w-full max-w-[460px] overflow-hidden rounded-[24px] border border-[#E5EAF1] bg-white px-5 py-5 shadow-2xl sm:px-7 sm:py-6 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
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
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-pintu-accent/55 bg-pintu-primary font-display text-xl font-bold text-pintu-accent shadow-md">
                    <UserAvatar
                      avatarUrl={profileAvatar || currentUser.avatarUrl}
                      nama={currentUser.nama}
                      token={token}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <span className="absolute -right-1 -bottom-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-pintu-primary text-pintu-accent shadow-sm transition group-hover:scale-105 dark:border-[#0C1E3A]">
                    <Camera className="h-3.5 w-3.5" />
                  </span>
                  <input
                    id="profile-avatar-input"
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      openAvatarCropper(file, 'profile');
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

                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <label
                    htmlFor="profile-avatar-input"
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[#DFE4EC] bg-[#F8FAFC] px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-pintu-primary hover:text-pintu-ink dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300 dark:hover:border-pintu-accent dark:hover:text-pintu-accent"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {pendingAvatarName ? pendingAvatarName : 'Ganti & Crop Foto Profil'}
                  </label>

                  {(profileAvatar || currentUser.avatarUrl) && !hasPendingPhoto && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleRemoveProfilePhoto}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60"
                    >
                      <Trash2 className="h-3 w-3" />
                      Hapus Foto
                    </button>
                  )}

                  {hasPendingPhoto && (
                    <>
                      <button
                        type="button"
                        onClick={handleUpdateProfilePhoto}
                        disabled={submitting}
                        className="inline-flex min-h-[36px] items-center rounded-full bg-pintu-primary px-3.5 py-1.5 text-xs font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                      >
                        {submitting ? 'Menyimpan...' : 'Simpan Foto'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileAvatar(currentUser.avatarUrl || '');
                          setPendingAvatarName('');
                        }}
                        className="inline-flex min-h-[36px] items-center rounded-full border border-[#DFE4EC] px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:text-slate-800 dark:border-[#1E3557] dark:text-slate-400 dark:hover:text-slate-200"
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

                {/* Edit Profile Trigger Button */}
                <button
                  type="button"
                  onClick={() => {
                    setProfileUsername(String(currentUser.username ?? ''));
                    setProfileEmail(String(currentUser.email ?? ''));
                    setProfileNoWa(String(currentUser.noWa ?? ''));
                    setEditProfileModalOpen(true);
                  }}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[#DFE4EC] bg-[#F8FAFC] px-5 text-sm font-semibold text-pintu-ink transition hover:border-pintu-primary hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-pintu-accent dark:hover:border-pintu-accent dark:hover:bg-[#0E2444]"
                >
                  <User className="h-4 w-4" />
                  Ubah Profil
                </button>

                {/* Native Web Push Trigger Button */}
                <button
                  type="button"
                  onClick={() => setPushModalOpen(true)}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[#DFE4EC] bg-[#F8FAFC] px-5 text-sm font-semibold text-pintu-ink transition hover:border-pintu-primary hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-pintu-accent dark:hover:border-pintu-accent dark:hover:bg-[#0E2444]"
                >
                  {webPush.isSubscribed ? (
                    <BellRing className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : webPush.permission === 'denied' ? (
                    <BellOff className="h-4 w-4 text-rose-500" />
                  ) : (
                    <Bell className="h-4 w-4" />
                  )}
                  <span>Notifikasi Push Perangkat</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      webPush.isSubscribed
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : webPush.iosNeedsInstall
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                          : webPush.permission === 'denied'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {webPush.isSubscribed
                      ? 'Aktif'
                      : webPush.iosNeedsInstall
                        ? 'Pasang PWA'
                        : webPush.permission === 'denied'
                          ? 'Diblokir'
                          : 'Belum Aktif'}
                  </span>
                </button>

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

              <div className="mt-5 text-center text-[11px] text-slate-600 dark:text-slate-400">
                {instansiName} · {snapshot.config.versiAplikasi || 'PINTU v3.0'}
              </div>
            </div>

            {editProfileModalOpen && (
              <div
                className="animate-modal-backdrop fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-slate-950/65 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6"
                role="dialog"
                aria-modal="true"
                aria-label="Ubah Profil"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!savingProfile) setEditProfileModalOpen(false);
                }}
              >
                <form
                  onSubmit={handleUpdateProfileData}
                  onClick={(e) => e.stopPropagation()}
                  className="animate-modal-blur-in relative z-10 my-auto w-full max-w-[460px] space-y-4 overflow-hidden rounded-[24px] border border-[#E5EAF1] bg-white px-5 py-5 shadow-2xl sm:px-6 sm:py-6 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent">
                        <User className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                          Ubah Profil
                        </h3>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                          Perbarui data akun tanpa memengaruhi sinkronisasi data pegawai.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => setEditProfileModalOpen(false)}
                      aria-label="Tutup jendela ubah profil"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E5EAF1] bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Read-only Employee-Synced Metadata */}
                  <div className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#1E3557] dark:bg-[#091830]">
                    <p className="mb-1.5 flex items-center gap-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                      <Lock className="h-3 w-3 shrink-0" />
                      Data Kepegawaian (disinkronkan Admin)
                    </p>
                    <dl className="grid grid-cols-1 gap-x-3 gap-y-1.5 text-[11px] sm:grid-cols-2">
                      <div>
                        <dt className="text-[10px] text-slate-500 dark:text-slate-400">Nama</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-100">
                          {currentUser.nama || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-slate-500 dark:text-slate-400">NIP</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-100">
                          {currentUser.nip || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-slate-500 dark:text-slate-400">Jabatan</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-100">
                          {currentUser.jabatan || '-'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-slate-500 dark:text-slate-400">Unit Kerja</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-100">
                          {unitLabel}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-[10px] text-slate-500 dark:text-slate-400">
                          Jenis Kepegawaian
                        </dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-100">
                          {currentUser.jenisKepegawaian || '-'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Editable Fields */}
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="profile-username"
                        className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Username Login
                      </label>
                      <input
                        id="profile-username"
                        type="text"
                        required
                        autoComplete="username"
                        value={profileUsername}
                        onChange={(e) => setProfileUsername(e.target.value)}
                        placeholder="contoh: budi.santoso"
                        className={inputCls}
                      />
                      <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                        3–40 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung.
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="profile-email"
                        className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Email Notifikasi &amp; Reset Password
                      </label>
                      <input
                        id="profile-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={profileEmail}
                        onChange={(e) => setProfileEmail(e.target.value)}
                        placeholder="nama@domain.go.id"
                        className={inputCls}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="profile-nowa"
                        className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Nomor WhatsApp
                      </label>
                      <input
                        id="profile-nowa"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={profileNoWa}
                        onChange={(e) => setProfileNoWa(e.target.value)}
                        placeholder="Contoh: 081234567890 (opsional)"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 border-t border-[#E5EAF1] pt-3.5 dark:border-[#1E3557]">
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => {
                        setProfileUsername(String(currentUser.username ?? ''));
                        setProfileEmail(String(currentUser.email ?? ''));
                        setProfileNoWa(String(currentUser.noWa ?? ''));
                        setEditProfileModalOpen(false);
                      }}
                      className="inline-flex h-10 items-center justify-center rounded-full border border-[#DFE4EC] bg-white px-5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={savingProfile || submitting || !hasProfileChanges}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-pintu-primary px-5 text-xs font-semibold text-pintu-on-primary shadow-sm transition hover:bg-pintu-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pintu-accent/60 disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {pushModalOpen && (
              <div
                className="animate-modal-backdrop fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-slate-950/65 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6"
                role="dialog"
                aria-modal="true"
                aria-label="Notifikasi Push Perangkat"
                onClick={(e) => {
                  e.stopPropagation();
                  setPushModalOpen(false);
                }}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="animate-modal-blur-in relative z-10 my-auto w-full max-w-[460px] space-y-4 overflow-hidden rounded-[24px] border border-[#E5EAF1] bg-white px-5 py-5 shadow-2xl sm:px-6 sm:py-6 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          webPush.isSubscribed
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-pintu-primary/10 text-pintu-ink dark:bg-pintu-accent/15 dark:text-pintu-accent'
                        }`}
                      >
                        {webPush.isSubscribed ? (
                          <BellRing className="h-4 w-4" />
                        ) : webPush.permission === 'denied' ? (
                          <BellOff className="h-4 w-4 text-rose-500" />
                        ) : (
                          <Bell className="h-4 w-4" />
                        )}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                            Notifikasi Push Perangkat
                          </h3>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              webPush.isSubscribed
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : webPush.iosNeedsInstall
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                  : webPush.permission === 'denied'
                                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {webPush.isSubscribed
                              ? 'Aktif'
                              : webPush.iosNeedsInstall
                                ? 'Pasang PWA'
                                : webPush.permission === 'denied'
                                  ? 'Diblokir'
                                  : 'Belum Aktif'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                          Web &amp; PWA · Otomatis sesuai peran aktif
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPushModalOpen(false)}
                      aria-label="Tutup jendela notifikasi push"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E5EAF1] bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {webPush.roleScopeDescription}
                  </p>

                  {webPush.isSubscribed && webPush.pushSyncStatus === 'syncing' && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-2.5 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                      Menyinkronkan peran aktif ({activeRoleValue}) ke layanan Web Push...
                    </div>
                  )}

                  {webPush.pushSyncStatus === 'error' && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200">
                      <span className="min-w-0 flex-1 leading-snug">
                        {webPush.pushSyncError || 'Sinkronisasi peran push gagal.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void webPush.retryPushSync()}
                        className="shrink-0 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-950 dark:text-rose-200"
                      >
                        Ulangi
                      </button>
                    </div>
                  )}

                  {webPush.iosNeedsInstall ? (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-[11px] leading-relaxed text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                      <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Khusus iPhone/iPad: ketuk <strong>Share</strong> lalu pilih{' '}
                        <strong>Add to Home Screen</strong>, kemudian buka PINTU dari ikon di Layar Utama untuk mengaktifkan notifikasi push.
                      </span>
                    </div>
                  ) : !webPush.supported ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Peramban ini belum mendukung Web Push Notification. Gunakan Chrome, Edge, Firefox, atau PWA terpasang.
                    </p>
                  ) : (
                    <>
                      {webPush.permission === 'denied' && (
                        <p className="rounded-xl border border-rose-200 bg-rose-50/80 p-2.5 text-[11px] text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                          Izin notifikasi sedang diblokir browser. Buka ikon gembok di address bar lalu ubah izin Notifikasi ke <strong>Izinkan</strong>.
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        {!webPush.isSubscribed ? (
                          <button
                            type="button"
                            disabled={webPush.busy || webPush.permission === 'denied'}
                            onClick={() => void webPush.enablePush()}
                            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-pintu-primary px-4 py-1.5 text-xs font-semibold text-pintu-on-primary shadow-xs transition hover:bg-pintu-secondary disabled:opacity-50 dark:bg-pintu-accent dark:text-pintu-on-accent dark:hover:bg-[#E5B852]"
                          >
                            <BellRing className="h-3.5 w-3.5" />
                            {webPush.busy ? 'Mengaktifkan...' : 'Aktifkan Notifikasi Push'}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={webPush.busy}
                              onClick={() => void webPush.sendTestPush()}
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[#DFE4EC] bg-white px-3.5 py-1.5 text-xs font-semibold text-pintu-ink transition hover:border-pintu-primary hover:bg-slate-50 disabled:opacity-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-pintu-accent dark:hover:border-pintu-accent"
                            >
                              <Send className="h-3.5 w-3.5" />
                              {webPush.busy ? 'Mengirim...' : 'Tes Notifikasi'}
                            </button>
                            <button
                              type="button"
                              disabled={webPush.busy}
                              onClick={() => void webPush.disablePush()}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-rose-50/70 px-3.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
                            >
                              <BellOff className="h-3.5 w-3.5" />
                              Nonaktifkan
                            </button>
                          </>
                        )}
                      </div>

                      <div className="space-y-1.5 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                        <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          Kategori Notifikasi
                        </p>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { key: 'agenda', label: 'Agenda' },
                              { key: 'usulan', label: 'Usulan & Status' },
                              { key: 'pengumuman', label: 'Pengumuman' },
                            ] as const
                          ).map((item) => {
                            const active = webPush.prefs[item.key];
                            return (
                              <button
                                key={item.key}
                                type="button"
                                aria-pressed={active}
                                onClick={() => void webPush.toggleCategoryPref(item.key)}
                                className={`flex min-h-[36px] items-center justify-center rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                                  active
                                    ? 'border-pintu-primary/30 bg-pintu-primary/8 text-pintu-ink dark:border-pintu-accent/40 dark:bg-pintu-accent/15 dark:text-pintu-accent-dark'
                                    : 'border-[#DFE4EC] bg-white text-slate-400 line-through dark:border-[#1E3557] dark:bg-[#0A162B] dark:text-slate-500'
                                }`}
                              >
                                {item.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                        <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                          {webPush.soundEnabled ? (
                            <Volume2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <VolumeX className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          )}
                          <span>
                            Suara Notifikasi:{' '}
                            <strong className="font-semibold text-slate-800 dark:text-white">
                              {webPush.soundEnabled ? 'Aktif' : 'Senyap'}
                            </strong>
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void webPush.testSound()}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-[#DFE4EC] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-pintu-primary hover:text-pintu-ink dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:border-pintu-accent"
                          >
                            <Volume2 className="h-3 w-3" />
                            Tes Suara
                          </button>
                          <button
                            type="button"
                            onClick={() => webPush.toggleSound()}
                            className={`inline-flex min-h-[32px] items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                              webPush.soundEnabled
                                ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'border border-[#DFE4EC] bg-slate-100 text-slate-600 hover:bg-slate-200 dark:border-[#1E3557] dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {webPush.soundEnabled ? 'Senyapkan' : 'Aktifkan Suara'}
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  <div className="flex items-center justify-end border-t border-[#E5EAF1] pt-3 dark:border-[#1E3557]">
                    <button
                      type="button"
                      onClick={() => setPushModalOpen(false)}
                      className="inline-flex h-10 items-center justify-center rounded-full border border-[#DFE4EC] bg-white px-5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {cropModal && (
        <AvatarCropModal
          imageSrc={cropModal.imageSrc}
          fileName={cropModal.fileName}
          confirmLabel={cropModal.target === 'profile' ? 'Simpan Foto' : 'Gunakan Foto'}
          busy={submitting}
          onCancel={closeCropModal}
          onConfirm={handleCropConfirm}
          onLoadError={(msg) => notify('error', msg)}
        />
      )}
    </>
  );
};
