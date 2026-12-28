import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

type SplashPhase = 'brand' | 'skeleton' | 'exit' | 'done';

export const SplashScreen: React.FC<{ visible: boolean; loading?: boolean }> = ({
  visible,
  loading = false,
}) => {
  const [phase, setPhase] = useState<SplashPhase>(visible || loading ? 'brand' : 'done');

  // Single global safety cap from mount so splash never blocks indefinitely
  useEffect(() => {
    const cap = setTimeout(() => {
      setPhase((prev) => (prev === 'done' ? 'done' : 'exit'));
    }, 1800);
    return () => clearTimeout(cap);
  }, []);

  useEffect(() => {
    if (phase === 'done') return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      if (phase === 'exit' || (!loading && !visible)) setPhase('done');
      return;
    }

    if (phase === 'brand') {
      // If data is already ready, skip skeleton wait and fade straight out
      if (!loading) {
        const t = setTimeout(() => setPhase('exit'), 90);
        return () => clearTimeout(t);
      }
      // Still loading: hand off quickly to lightweight layout skeleton
      const t = setTimeout(() => setPhase('skeleton'), 180);
      return () => clearTimeout(t);
    }

    if (phase === 'skeleton' && !loading) {
      setPhase('exit');
      return;
    }

    if (phase === 'exit') {
      const t = setTimeout(() => setPhase('done'), 180);
      return () => clearTimeout(t);
    }
  }, [phase, visible, loading]);

  if (phase === 'done') return null;

  const isBrand = phase === 'brand';
  const isExiting = phase === 'exit';

  return (
    <div
      aria-hidden={isExiting}
      aria-label="Memuat aplikasi PINTU"
      role="status"
      className={`no-print fixed inset-0 z-[100] overflow-hidden transition-opacity duration-[180ms] ease-out motion-reduce:transition-none ${
        isExiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {isBrand ? (
        <div className="relative flex h-full w-full flex-col items-center justify-center bg-pintu-primary bg-[radial-gradient(circle_at_50%_42%,rgba(217,170,67,0.14)_0%,rgba(9,38,83,0)_58%)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-pintu-on-primary">
          <div className="animate-splash-emblem flex flex-col items-center gap-4 px-6 text-center">
            <div className="h-20 w-20 overflow-hidden rounded-2xl border border-pintu-accent/45 bg-pintu-primary p-2 shadow-xl">
              <img
                src="/assets/emblem-pintu.webp"
                alt="Logo PINTU"
                width={64}
                height={64}
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-pintu-on-primary">PINTU</h1>
              <p className="mt-1 text-xs font-medium text-pintu-accent">Satu Pintu, Semua Terbantu</p>
            </div>
            <div className="relative mt-1 h-1 w-40 overflow-hidden rounded-full bg-white/15">
              <div className="animate-splash-progress absolute inset-y-0 left-0 w-1/2 rounded-full bg-pintu-accent" />
            </div>
          </div>
        </div>
      ) : (
        /* Lightweight Skeleton Handoff (only hero card pulses; chrome stays static) */
        <div className="flex h-full w-full bg-[#F3F5F9] dark:bg-[#081326]">
          {/* Desktop Sidebar Skeleton (static) */}
          <div className="hidden h-full w-64 shrink-0 flex-col bg-pintu-primary pt-[env(safe-area-inset-top)] lg:flex">
            <div className="flex h-[68px] items-center gap-3 border-b border-white/15 px-4">
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-pintu-accent/40 bg-pintu-primary p-1">
                <img
                  src="/assets/emblem-pintu.webp"
                  alt=""
                  width={28}
                  height={28}
                  decoding="async"
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="h-3.5 w-20 rounded bg-white/15" />
                <div className="h-2.5 w-32 rounded bg-white/10" />
              </div>
            </div>
            <div className="flex-1 space-y-2.5 px-3 py-4">
              {[82, 68, 76, 60, 72].map((w, idx) => (
                <div key={idx} className="flex items-center gap-3 rounded-lg px-2 py-2">
                  <div className="h-4 w-4 shrink-0 rounded bg-white/10" />
                  <div className="h-3 rounded bg-white/10" style={{ width: `${w}%` }} />
                </div>
              ))}
            </div>
          </div>

          {/* Main Chrome Skeleton */}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center justify-between border-b border-[#E5EAF1] bg-white pt-[calc(0.5rem+env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-2 pl-[max(1rem,env(safe-area-inset-left))] lg:h-[calc(68px+env(safe-area-inset-top))] lg:px-6 lg:pt-[env(safe-area-inset-top)] lg:pb-0 dark:border-[#243B61] dark:bg-[#0F1F38]">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-slate-200/75 lg:h-9 lg:w-9 lg:rounded-lg dark:bg-[#193052]" />
                <div className="space-y-1.5">
                  <div className="h-3 w-40 max-w-[42vw] rounded bg-slate-200/75 dark:bg-[#193052]" />
                  <div className="h-2.5 w-28 max-w-[30vw] rounded bg-slate-200/60 dark:bg-[#152946]" />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-lg bg-slate-200/75 dark:bg-[#193052]" />
                <div className="h-9 w-9 rounded-full bg-slate-200/75 sm:w-24 sm:rounded-lg dark:bg-[#193052]" />
              </div>
            </div>

            <div className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 overflow-hidden pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(5.75rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] lg:space-y-5 lg:p-6">
              {/* Hero Card — Only animated skeleton area */}
              <div className="rounded-2xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-2">
                    <div className="pintu-shimmer h-5 w-48 max-w-[70%] rounded-md" />
                    <div className="pintu-shimmer h-3 w-64 max-w-[85%] rounded" />
                  </div>
                  <div className="pintu-shimmer h-9 w-32 rounded-xl" />
                </div>
              </div>

              {/* Static KPI & Content Placeholders */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="rounded-2xl border border-[#E5EAF1] bg-white p-4 dark:border-[#243B61] dark:bg-[#0F1F38]"
                  >
                    <div className="h-3 w-20 rounded bg-slate-200/70 dark:bg-[#162B4B]" />
                    <div className="mt-3 h-7 w-16 rounded-md bg-slate-200/80 dark:bg-[#193052]" />
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
                <div className="h-4 w-36 rounded bg-slate-200/75 dark:bg-[#193052]" />
                <div className="mt-4 space-y-3">
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="h-10 w-full rounded-xl bg-slate-100 dark:bg-[#132642]" />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid min-h-[64px] grid-cols-4 border-t border-[#E5EAF1] bg-white pt-2 pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] lg:hidden dark:border-[#1E3557] dark:bg-[#0C1E3A]">
              {[0, 1, 2, 3].map((tab) => (
                <div key={tab} className="flex flex-col items-center justify-center gap-1.5">
                  <div className="h-5 w-8 rounded-full bg-slate-200/75 dark:bg-[#193052]" />
                  <div className="h-2 w-10 rounded bg-slate-200/60 dark:bg-[#152946]" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

let openModalCount = 0;
let previousBodyOverflow = '';

function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (openModalCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  openModalCount += 1;
  return () => {
    openModalCount = Math.max(0, openModalCount - 1);
    if (openModalCount === 0) {
      document.body.style.overflow = previousBodyOverflow;
    }
  };
}

export const ModalShell: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  stickyHeaderExtra?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  stickyHeaderExtra,
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    return lockBodyScroll();
  }, [open]);

  if (!open) return null;

  const modalNode = (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 flex items-end justify-center overflow-hidden bg-slate-950/55 pt-[max(0.75rem,env(safe-area-inset-top))] sm:items-center sm:px-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))]"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`animate-sheet-blur-in sm:animate-modal-blur-in flex max-h-[calc(100dvh-env(safe-area-inset-top)-0.75rem)] w-full ${maxWidthClass} flex-col overflow-hidden rounded-t-3xl border border-[#E5EAF1] bg-white shadow-2xl sm:max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-2rem)] sm:rounded-2xl sm:shadow-xl dark:border-[#1E3557] dark:bg-[#0C1E3A]`}
      >
        {/* Mobile sheet handle indicator */}
        <div className="flex shrink-0 justify-center pt-2 pb-0.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>

        <div className="shrink-0 border-b border-[#E5EAF1] px-5 pt-2.5 pb-3.5 sm:px-6 sm:py-4 dark:border-[#1E3557]">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-slate-900 sm:text-lg dark:text-white">
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup formulir"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-[#1E3557] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {stickyHeaderExtra && <div className="mt-3">{stickyHeaderExtra}</div>}
        </div>

        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5 ${
            footer ? '' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5'
          }`}
        >
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-[#E5EAF1] bg-[#F8FAFC]/95 px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3.5 dark:border-[#1E3557] dark:bg-[#091830]/95">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
};

export const PaginationControls: React.FC<{
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  pageSize?: number;
  compact?: boolean;
}> = ({ page, totalPages, totalItems, onPageChange, pageSize = 10, compact = false }) => {
  if (totalItems === 0) return null;
  if (compact) {
    return (
      <div className="flex items-center justify-between gap-2 border-t border-[#E5EAF1] pt-3 text-[11px] text-slate-500 dark:border-[#243B61] dark:text-slate-300">
        <span className="font-mono-tabular">
          Hal. {page}/{totalPages} · {totalItems} data ({pageSize}/hal)
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Halaman sebelumnya"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#29436E] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-[#152A4A]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Halaman berikutnya"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5EAF1] bg-white text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#29436E] dark:bg-[#091830] dark:text-slate-200 dark:hover:bg-[#152A4A]"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5EAF1] pt-3 text-xs text-slate-500 dark:border-[#1E3557] dark:text-slate-400">
      <span className="tabular-nums">
        Halaman {page} dari {totalPages} · Total {totalItems} data ({pageSize} per halaman)
      </span>
      <div className="flex items-center gap-2 sm:gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 sm:h-8 sm:min-h-0 sm:px-2.5 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Sebelumnya
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 sm:h-8 sm:min-h-0 sm:px-2.5 dark:border-[#1E3557] dark:bg-[#091830] dark:text-slate-200"
        >
          Berikutnya
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

export const StatusLabel: React.FC<{ status: string; animated?: boolean }> = ({ status, animated }) => {
  const map: Record<string, string> = {
    Selesai: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    Disetujui: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    Aktif: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    Tersedia: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    Siaga: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    Berlangsung: 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/60 dark:border-blue-800',
    Terjadwal: 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/60 dark:border-blue-800',
    Digunakan: 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/60 dark:border-blue-800',
    Bertugas: 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/60 dark:border-blue-800',
    Dipinjam: 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/60 dark:border-blue-800',
    Menunggu: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    Ditunda: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    Sedang: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    Tinggi: 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/60 dark:border-rose-800',
    Ditolak: 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/60 dark:border-rose-800',
    Dibatalkan: 'text-slate-600 bg-slate-100 border-slate-200 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700',
    Rendah: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    Plh: 'text-pintu-ink bg-pintu-primary/10 border-pintu-primary/20 dark:text-pintu-accent-dark dark:bg-pintu-accent/15 dark:border-pintu-accent/30',
    Plt: 'text-indigo-700 bg-indigo-50 border-indigo-200 dark:text-indigo-300 dark:bg-indigo-950/60 dark:border-indigo-800',
    'Dinas Luar': 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    Diklat: 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/60 dark:border-blue-800',
    Cuti: 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/60 dark:border-rose-800',
    Izin: 'text-slate-700 bg-slate-100 border-slate-200 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700',
    'Baik/Layak Huni': 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    'Layak Huni': 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    'Rusak Ringan': 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    'Rusak Berat': 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/60 dark:border-rose-800',
    Renovasi: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    Perawatan: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    'Pengisian BBM': 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/60 dark:border-blue-800',
    'Servis Berkala': 'text-indigo-700 bg-indigo-50 border-indigo-200 dark:text-indigo-300 dark:bg-indigo-950/60 dark:border-indigo-800',
    Perbaikan: 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/60 dark:border-rose-800',
    Terpakai: 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/60 dark:border-rose-800',
    Dipesan: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    Virtual: 'text-indigo-700 bg-indigo-50 border-indigo-200 dark:text-indigo-300 dark:bg-indigo-950/60 dark:border-indigo-800',
    Fleksibel: 'text-sky-700 bg-sky-50 border-sky-200 dark:text-sky-300 dark:bg-sky-950/60 dark:border-sky-800',
    'Pajak / KIR': 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    'Cuci & Kebersihan': 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    Diajukan: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    Terkonfirmasi: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    Dikembalikan: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800',
    Berakhir: 'text-slate-600 bg-slate-100 border-slate-200 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700',
    Baru: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    Diproses: 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/60 dark:border-blue-800',
    'Menunggu Suku Cadang': 'text-indigo-700 bg-indigo-50 border-indigo-200 dark:text-indigo-300 dark:bg-indigo-950/60 dark:border-indigo-800',
    Normal: 'text-slate-700 bg-slate-100 border-slate-200 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700',
    Mendesak: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800',
    Darurat: 'text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/60 dark:border-rose-800',
  };
  const cls =
    map[status] || 'text-slate-700 bg-slate-100 border-slate-200 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700';

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${cls}`}>
      {animated && status === 'Berlangsung' && (
        <span className="h-1.5 w-1.5 animate-ping rounded-full bg-blue-600 dark:bg-blue-400" />
      )}
      {status}
    </span>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg lg:bottom-4 lg:left-4">
      <WifiOff className="h-4 w-4" />
      Mode Offline — Menampilkan data tersimpan lokal
    </div>
  );
};

export const MenuLoadingFallback: React.FC<{ label?: string }> = ({ label = 'Memuat halaman menu...' }) => (
  <div className="space-y-4 sm:space-y-5" role="status" aria-live="polite">
    {/* Hero Card — Only animated skeleton area */}
    <div className="rounded-2xl border border-[#E5EAF1] bg-white p-4 sm:p-5 dark:border-[#1E3557] dark:bg-[#0C1E3A]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="pintu-shimmer h-5 w-48 rounded-md" />
          <div className="pintu-shimmer h-3.5 w-72 max-w-full rounded" />
        </div>
        <div className="pintu-shimmer h-9 w-36 rounded-xl" />
      </div>
    </div>
    {/* Static placeholders below hero card */}
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-[#E5EAF1] bg-white p-4 dark:border-[#1E3557] dark:bg-[#0C1E3A]"
        >
          <div className="h-3.5 w-28 rounded bg-slate-200/70 dark:bg-[#162B4B]" />
          <div className="mt-3 h-7 w-40 rounded-md bg-slate-200/80 dark:bg-[#193052]" />
          <div className="mt-3 h-3 w-full rounded bg-slate-100 dark:bg-[#132642]" />
        </div>
      ))}
    </div>
    <div className="rounded-2xl border border-[#E5EAF1] bg-white p-5 text-center dark:border-[#1E3557] dark:bg-[#0C1E3A]">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
    </div>
  </div>
);
