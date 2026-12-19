import React from 'react';
import { ArrowRight, CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import type { PegawaiToUserSyncItem } from '../utils/pegawaiUserLink';
import { ModalShell } from './CommonUI';

interface PegawaiSyncPreviewModalProps {
  open: boolean;
  onClose: () => void;
  items: PegawaiToUserSyncItem[];
  nonAsnCount?: number;
  submitting: boolean;
  onConfirm: () => void;
}

export const PegawaiSyncPreviewModal: React.FC<PegawaiSyncPreviewModalProps> = ({
  open,
  onClose,
  items,
  nonAsnCount = 0,
  submitting,
  onConfirm,
}) => {
  return (
    <ModalShell
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Pratinjau Sinkronisasi Data Pegawai ke Akun User"
      subtitle="Hanya memperbarui Nama, Jabatan, dan Unit Kerja pada akun ASN yang NIP-nya cocok dengan Data Pegawai."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4 text-xs">
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div className="space-y-0.5 leading-relaxed">
            <p className="font-semibold">Sinkronisasi Satu Arah yang Aman</p>
            <p className="text-[11px] opacity-90">
              Peran (RBAC), email, username, kata sandi, dan status akun tidak akan diubah.
              {nonAsnCount > 0
                ? ` ${nonAsnCount} akun Non-ASN / Honorer otomatis dilewati.`
                : ' Akun Non-ASN / Honorer otomatis dilewati.'}
            </p>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] px-4 py-8 text-center dark:border-[#1E3557] dark:bg-[#091830]">
            <CheckCircle2 className="mb-2 h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            <p className="font-semibold text-slate-800 dark:text-slate-100">Semua akun ASN sudah selaras</p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Tidak ada perbedaan Nama, Jabatan, atau Unit Kerja terhadap Data Pegawai.
            </p>
          </div>
        ) : (
          <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
            {items.map((item) => (
              <div
                key={item.userId}
                className="rounded-xl border border-[#E5EAF1] bg-[#F8FAFC] p-3 dark:border-[#1E3557] dark:bg-[#091830]"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF1] pb-1.5 dark:border-[#1E3557]">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">
                      {item.currentNama}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                      @{item.username} · NIP {item.nip}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-700/60">
                    {item.changes.length} perubahan
                  </span>
                </div>

                <div className="space-y-1.5">
                  {item.changes.map((diff) => (
                    <div
                      key={diff.field}
                      className="grid grid-cols-1 gap-1 rounded-lg bg-white px-2.5 py-2 sm:grid-cols-[88px_1fr] sm:items-center dark:bg-[#0C1E3A]"
                    >
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {diff.label}
                      </span>
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="break-words text-slate-500 line-through dark:text-slate-400">
                          {diff.before}
                        </span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                        <span className="font-semibold break-words text-pintu-ink dark:text-pintu-accent-dark">
                          {diff.after}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-[#E5EAF1] pt-3 sm:flex-row sm:justify-end dark:border-[#1E3557]">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[38px] rounded-lg border border-[#E5EAF1] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#1E3557] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Batal
          </button>
          {items.length > 0 && (
            <button
              type="button"
              disabled={submitting}
              onClick={onConfirm}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-pintu-primary px-4 py-2 text-xs font-semibold text-pintu-on-primary transition hover:bg-pintu-secondary disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${submitting ? 'animate-spin' : ''}`} />
              {submitting ? 'Menyinkronkan...' : `Sinkronkan ${items.length} Akun`}
            </button>
          )}
        </div>
      </div>
    </ModalShell>
  );
};
