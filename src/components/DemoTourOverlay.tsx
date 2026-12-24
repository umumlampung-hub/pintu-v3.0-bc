import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  LogOut,
  RotateCcw,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import { usePintu } from '../context/PintuContext';
import { DEMO_ROLES, DEMO_TOUR_STEPS } from '../data/demoSandboxSeed';
import type { UserRole } from '../types/pintu';
import { ModalShell } from './CommonUI';

export const DemoModeBar: React.FC = () => {
  const {
    isDemoMode,
    currentUser,
    demoTourOpen,
    setDemoTourOpen,
    switchDemoRole,
    resetDemoData,
    exitDemoMode,
    setActiveMenu,
    setPengaturanSubmenu,
  } = usePintu();

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  if (!isDemoMode) return null;

  const activeRole = (currentUser?.roles?.[0] || 'Pimpinan Tingkat 1') as UserRole;
  const currentStep = DEMO_TOUR_STEPS[stepIdx] || DEMO_TOUR_STEPS[0];

  const goToStep = (nextIdx: number) => {
    const safeIdx = Math.max(0, Math.min(DEMO_TOUR_STEPS.length - 1, nextIdx));
    const step = DEMO_TOUR_STEPS[safeIdx];
    setStepIdx(safeIdx);
    switchDemoRole(step.role, step.menu);
    if (step.pengaturanSubmenu) {
      setPengaturanSubmenu(step.pengaturanSubmenu);
    }
    setActiveMenu(step.menu);
  };

  return (
    <>
      {/* Persistent Demo Mode Top Banner */}
      <div
        role="region"
        aria-label="Kontrol Mode Demo Interaktif"
        className="no-print border-b border-amber-300/60 bg-amber-50/95 px-3 py-2 text-amber-950 backdrop-blur-sm lg:px-6 dark:border-amber-700/60 dark:bg-[#1E1A0E]/95 dark:text-amber-100"
      >
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <ShieldCheck className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <span className="truncate font-semibold">
              Mode Demo · Data Simulasi
            </span>
            <span className="hidden text-amber-800/80 sm:inline dark:text-amber-200/80">
              — Peran aktif: <strong>{activeRole}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRoleModalOpen(true)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-pintu-primary px-2.5 text-[11px] font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-[30px]"
            >
              <UserCog className="h-3.5 w-3.5" />
              Ganti Peran Demo
            </button>
            <button
              type="button"
              onClick={() => {
                setDemoTourOpen(true);
                goToStep(stepIdx);
              }}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 text-[11px] font-semibold text-amber-950 transition hover:bg-amber-100 sm:min-h-[30px] dark:border-amber-700/70 dark:bg-[#2A2413] dark:text-amber-100 dark:hover:bg-[#3A3219]"
            >
              <Compass className="h-3.5 w-3.5" />
              {demoTourOpen ? 'Tur Aktif' : 'Panduan Tur'}
            </button>
            <button
              type="button"
              onClick={resetDemoData}
              title="Reset data simulasi ke kondisi awal"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 text-[11px] font-medium text-amber-900 transition hover:bg-amber-100 sm:min-h-[30px] dark:border-amber-700/70 dark:bg-[#2A2413] dark:text-amber-100"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={exitDemoMode}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-50 sm:min-h-[30px] dark:border-rose-800/70 dark:bg-[#2A1519] dark:text-rose-200"
            >
              <LogOut className="h-3 w-3" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </div>

      {/* Modal Ganti Peran Demo */}
      <ModalShell
        open={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title="Ganti Peran Demo Interaktif"
        subtitle="Pilih sudut pandang peran untuk mencoba menu dan alur kerja PINTU menggunakan data simulasi."
        maxWidthClass="max-w-2xl"
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {DEMO_ROLES.map((opt) => {
            const isSelected = opt.role === activeRole;
            return (
              <button
                key={opt.role}
                type="button"
                onClick={() => {
                  switchDemoRole(opt.role, opt.defaultMenu);
                  setRoleModalOpen(false);
                }}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                  isSelected
                    ? 'border-pintu-primary bg-pintu-primary/5 ring-1 ring-pintu-primary/30 dark:border-pintu-accent dark:bg-pintu-accent/10 dark:ring-pintu-accent/30'
                    : 'border-[#E5EAF1] bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0A162B] dark:hover:bg-[#132645]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {opt.role}
                  </span>
                  {isSelected && (
                    <span className="text-[10px] font-semibold text-pintu-ink dark:text-pintu-accent">
                      Aktif
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {opt.shortDesc}
                </p>
              </button>
            );
          })}
        </div>
      </ModalShell>

      {/* Floating Interactive Guided Tour Card */}
      {demoTourOpen && (
        <aside
          aria-label="Panduan Tur Interaktif PINTU"
          className="no-print animate-modal-blur-in fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-40 rounded-2xl border border-[#E5EAF1] bg-white/95 p-4 shadow-2xl backdrop-blur-md lg:right-auto lg:bottom-6 lg:left-[calc(17rem)] lg:w-[360px] dark:border-[#243B61] dark:bg-[#0C1E3A]/95"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono-tabular text-[11px] font-semibold text-pintu-ink dark:text-pintu-accent">
                Tur {stepIdx + 1}/{DEMO_TOUR_STEPS.length} · {currentStep.role}
              </p>
              <h3 className="font-display mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                {currentStep.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setDemoTourOpen(false)}
              aria-label="Tutup panduan tur"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5EAF1] text-slate-500 transition hover:bg-slate-100 dark:border-[#243B61] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {currentStep.description}
          </p>
          <p className="mt-2 border-l-2 border-pintu-accent pl-2.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {currentStep.highlightTip}
          </p>

          {/* Progress Dots */}
          <div className="mt-3 flex items-center gap-1">
            {DEMO_TOUR_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Ke langkah ${idx + 1}: ${s.title}`}
                onClick={() => goToStep(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIdx
                    ? 'w-6 bg-pintu-accent'
                    : 'w-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E5EAF1] pt-3 dark:border-[#243B61]">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => goToStep(stepIdx - 1)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E5EAF1] px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-[#243B61] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Sebelumnya
            </button>

            {stepIdx < DEMO_TOUR_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => goToStep(stepIdx + 1)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-pintu-primary px-3 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary"
              >
                Lanjut
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setDemoTourOpen(false)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition hover:bg-emerald-700"
              >
                Selesai Tur
              </button>
            )}
          </div>
        </aside>
      )}
    </>
  );
};
