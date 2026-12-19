import React, { useMemo, useState } from 'react';
import { Search, UserCheck, X } from 'lucide-react';
import type { PegawaiRecord } from '../types/pintu';
import { normalizeNipKey } from '../utils/pegawaiUserLink';

export interface PegawaiExtraOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface PegawaiSelectFieldProps {
  pegawaiList: PegawaiRecord[];
  value: string;
  onChange: (value: string, matchedPegawai: PegawaiRecord | null) => void;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  searchPlaceholder?: string;
  displayMode?: 'nama' | 'jabatan';
  extraOptions?: PegawaiExtraOption[];
  extraGroupLabel?: string;
  emptyMessage?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  allowEmpty?: boolean;
  emptyOptionLabel?: string;
  compact?: boolean;
}

export const PegawaiSelectField: React.FC<PegawaiSelectFieldProps> = ({
  pegawaiList,
  value,
  onChange,
  label,
  required = false,
  disabled = false,
  searchPlaceholder = 'Cari nama, NIP, jabatan, atau unit...',
  displayMode = 'nama',
  extraOptions = [],
  extraGroupLabel = 'Akun Non-ASN / Lainnya',
  emptyMessage = 'Data Pegawai masih kosong. Unggah atau rekam terlebih dahulu di Manajemen Kehadiran → Data Pegawai.',
  emptyActionLabel = 'Buka Data Pegawai',
  onEmptyAction,
  allowEmpty = false,
  emptyOptionLabel = '-- Pilih Pegawai --',
  compact = false,
}) => {
  const [search, setSearch] = useState('');

  const sortedPegawai = useMemo(
    () => [...pegawaiList].sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
    [pegawaiList],
  );

  const normalizedQuery = search.trim().toLowerCase();
  const normalizedQueryNip = search.replace(/[\s.\-/]/g, '').toLowerCase();

  const filteredPegawai = useMemo(() => {
    if (!normalizedQuery) return sortedPegawai;
    return sortedPegawai.filter((p) => {
      const nipKey = normalizeNipKey(p.nip);
      return (
        p.nama.toLowerCase().includes(normalizedQuery) ||
        p.nip.toLowerCase().includes(normalizedQuery) ||
        (normalizedQueryNip && nipKey.includes(normalizedQueryNip)) ||
        (p.jabatan || '').toLowerCase().includes(normalizedQuery) ||
        (p.unitKerja || '').toLowerCase().includes(normalizedQuery)
      );
    });
  }, [sortedPegawai, normalizedQuery, normalizedQueryNip]);

  const filteredExtras = useMemo(() => {
    if (extraOptions.length === 0) return [];
    if (!normalizedQuery) return extraOptions;
    return extraOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(normalizedQuery) ||
        (opt.sublabel || '').toLowerCase().includes(normalizedQuery),
    );
  }, [extraOptions, normalizedQuery]);

  const selectedPegawai = useMemo(
    () => sortedPegawai.find((p) => p.pegawaiId === value) || null,
    [sortedPegawai, value],
  );

  const selectedInFiltered =
    !value ||
    filteredPegawai.some((p) => p.pegawaiId === value) ||
    filteredExtras.some((e) => e.value === value);

  const hasAnyOptions = sortedPegawai.length > 0 || extraOptions.length > 0;
  const totalMatches = filteredPegawai.length + filteredExtras.length;

  const formatPegawaiLabel = (p: PegawaiRecord) => {
    const nipText = p.nip && p.nip !== '-' ? ` (NIP ${p.nip})` : '';
    if (displayMode === 'jabatan') {
      const role = p.jabatan || p.unitKerja || 'Pegawai';
      const unit = p.unitKerja && p.unitKerja !== role ? ` · ${p.unitKerja}` : '';
      return `${role}${unit} — ${p.nama}${nipText}`;
    }
    const role = p.jabatan ? ` — ${p.jabatan}` : '';
    return `${p.nama}${role}${nipText}`;
  };

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      {label && (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <UserCheck className="h-3.5 w-3.5 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            <span>
              {label}
              {required && <span className="ml-0.5 text-rose-500">*</span>}
            </span>
          </label>
          {hasAnyOptions && normalizedQuery && (
            <span className="font-mono-tabular text-[10px] font-medium text-slate-500 dark:text-slate-400">
              {totalMatches} cocok
            </span>
          )}
        </div>
      )}

      {!hasAnyOptions ? (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          <p>{emptyMessage}</p>
          {onEmptyAction && (
            <button
              type="button"
              onClick={onEmptyAction}
              className="self-start rounded-md bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
            >
              {emptyActionLabel}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              disabled={disabled}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className={`w-full rounded-lg border border-[#E5EAF1] bg-white pr-8 pl-8 text-xs text-slate-900 placeholder:text-slate-400 disabled:opacity-60 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white ${
                compact ? 'min-h-[36px] py-1.5 sm:min-h-0' : 'min-h-[40px] py-2 sm:min-h-0'
              }`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Hapus pencarian pegawai"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            required={required}
            disabled={disabled || (!allowEmpty && totalMatches === 0 && !selectedPegawai)}
            value={value}
            onChange={(e) => {
              const nextVal = e.target.value;
              const matched = sortedPegawai.find((p) => p.pegawaiId === nextVal) || null;
              onChange(nextVal, matched);
            }}
            className={`w-full rounded-lg border border-[#E5EAF1] bg-white px-3 text-xs text-slate-900 disabled:opacity-60 dark:border-[#1E3557] dark:bg-[#091830] dark:text-white ${
              compact ? 'min-h-[38px] py-1.5 sm:min-h-0' : 'min-h-[42px] py-2 sm:min-h-0'
            }`}
          >
            {allowEmpty && <option value="">{emptyOptionLabel}</option>}
            {totalMatches === 0 && !allowEmpty && (
              <option value="">-- Tidak ada pegawai cocok dengan pencarian --</option>
            )}
            {!selectedInFiltered && selectedPegawai && (
              <option value={selectedPegawai.pegawaiId}>
                {formatPegawaiLabel(selectedPegawai)} [Dipilih]
              </option>
            )}
            {filteredPegawai.length > 0 && (
              <optgroup label={`Data Pegawai (${filteredPegawai.length})`}>
                {filteredPegawai.map((p) => (
                  <option key={p.pegawaiId} value={p.pegawaiId}>
                    {formatPegawaiLabel(p)}
                  </option>
                ))}
              </optgroup>
            )}
            {filteredExtras.length > 0 && (
              <optgroup label={`${extraGroupLabel} (${filteredExtras.length})`}>
                {filteredExtras.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                    {opt.sublabel ? ` — ${opt.sublabel}` : ''}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          {selectedPegawai && !compact && (
            <p className="font-mono-tabular truncate text-[11px] text-slate-500 dark:text-slate-400">
              Terpilih: {selectedPegawai.nama}
              {selectedPegawai.nip && selectedPegawai.nip !== '-' ? ` · NIP ${selectedPegawai.nip}` : ''}
              {selectedPegawai.unitKerja ? ` · ${selectedPegawai.unitKerja}` : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
};
