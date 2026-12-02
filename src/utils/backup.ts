import type { PintuDatabaseSnapshot } from '../types/pintu';
import { formatTanggalIndo, getTodayWib } from './formatters';

export type BackupPeriodMode = 'semua' | 'bulan-ini' | 'triwulan-ini' | 'tahun-ini' | 'kustom';

export interface ResolvedBackupPeriod {
  mode: BackupPeriodMode;
  filterStart: string | null;
  filterEnd: string | null;
  effectiveStart: string;
  effectiveEnd: string;
  label: string;
  dateRangeText: string;
  fileSlug: string;
  isValid: boolean;
}

export interface BackupMetadata {
  versiBackup: string;
  periodeMode: BackupPeriodMode;
  periodeLabel: string;
  periodeMulai: string;
  periodeSelesai: string;
  rentangTanggalDisplay: string;
  isFullDatabase: boolean;
  exportedAt: string;
  exportedBy: string;
  ringkasanJumlahData: {
    agenda: number;
    peminjaman: number;
    pemeliharaanKendaraan: number;
    permintaanAtk: number;
    rencanaBelanja: number;
    revisiBelanja: number;
    realisasiBelanja: number;
    ketidakhadiran: number;
    penunjukanPlh: number;
    pengajuanLembur: number;
    hunianRumdin: number;
    auditLogs: number;
    authLogs: number;
  };
}

export interface LastBackupRecord {
  timestamp: string;
  format: 'JSON' | 'CSV';
  detail: string;
  periodeLabel: string;
  dateRangeText: string;
  exportedBy: string;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const ROMAN_QUARTER: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

function getLastDayOfMonthIso(year: number, month1To12: number): string {
  const lastDay = new Date(year, month1To12, 0).getDate();
  return `${year}-${pad2(month1To12)}-${pad2(lastDay)}`;
}

function isIsoDate(value?: string): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function collectOperationalDates(snapshot: PintuDatabaseSnapshot): string[] {
  const dates: string[] = [];
  const pushDate = (raw?: string) => {
    if (!raw) return;
    const d = raw.slice(0, 10);
    if (isIsoDate(d)) dates.push(d);
  };

  for (const a of snapshot.agenda) pushDate(a.tanggal);
  for (const p of snapshot.peminjaman) {
    pushDate(p.tanggalMulai);
    pushDate(p.tanggalSelesai);
  }
  for (const m of snapshot.pemeliharaanKendaraan) pushDate(m.tanggal);
  for (const r of snapshot.permintaanAtk) pushDate(r.tanggal);
  for (const rev of snapshot.revisiBelanja || []) pushDate(rev.tanggalRevisi);
  for (const k of snapshot.ketidakhadiran) {
    pushDate(k.tanggalMulai);
    pushDate(k.tanggalSelesai);
  }
  for (const plh of snapshot.penunjukanPlh) {
    pushDate(plh.tanggalMulai);
    pushDate(plh.tanggalSelesai);
  }
  for (const l of snapshot.pengajuanLembur) pushDate(l.tanggal);
  for (const h of snapshot.hunianRumdin) {
    pushDate(h.tanggalMasuk);
    pushDate(h.tanggalKeluar);
  }
  for (const log of snapshot.auditLogs) pushDate(log.timestamp);
  for (const auth of snapshot.authLogs) pushDate(auth.timestamp);

  return dates;
}

export function resolveBackupPeriod(
  snapshot: PintuDatabaseSnapshot,
  mode: BackupPeriodMode,
  customStart: string,
  customEnd: string,
  referenceDateIso = getTodayWib(),
): ResolvedBackupPeriod {
  const safeRef = isIsoDate(referenceDateIso) ? referenceDateIso : getTodayWib();
  const refYear = Number(safeRef.slice(0, 4));
  const refMonth = Number(safeRef.slice(5, 7));
  const refQuarter = Math.min(4, Math.max(1, Math.ceil(refMonth / 3)));

  if (mode === 'semua') {
    const allDates = collectOperationalDates(snapshot).sort();
    const minDate = allDates[0] || `${refYear}-01-01`;
    const maxDate = allDates[allDates.length - 1] || safeRef;
    return {
      mode,
      filterStart: null,
      filterEnd: null,
      effectiveStart: minDate,
      effectiveEnd: maxDate,
      label: 'Semua Periode Data',
      dateRangeText: `${formatTanggalIndo(minDate)} s.d. ${formatTanggalIndo(maxDate)}`,
      fileSlug: `Semua-Periode_${minDate}_sd_${maxDate}`,
      isValid: true,
    };
  }

  if (mode === 'bulan-ini') {
    const start = `${refYear}-${pad2(refMonth)}-01`;
    const end = getLastDayOfMonthIso(refYear, refMonth);
    const monthName = MONTH_NAMES_ID[refMonth - 1] || `Bulan ${refMonth}`;
    return {
      mode,
      filterStart: start,
      filterEnd: end,
      effectiveStart: start,
      effectiveEnd: end,
      label: `Bulan Berjalan (${monthName} ${refYear})`,
      dateRangeText: `${formatTanggalIndo(start)} s.d. ${formatTanggalIndo(end)}`,
      fileSlug: `Bulan-${refYear}-${pad2(refMonth)}`,
      isValid: true,
    };
  }

  if (mode === 'triwulan-ini') {
    const startMonth = (refQuarter - 1) * 3 + 1;
    const endMonth = refQuarter * 3;
    const start = `${refYear}-${pad2(startMonth)}-01`;
    const end = getLastDayOfMonthIso(refYear, endMonth);
    return {
      mode,
      filterStart: start,
      filterEnd: end,
      effectiveStart: start,
      effectiveEnd: end,
      label: `Triwulan ${ROMAN_QUARTER[refQuarter]} ${refYear}`,
      dateRangeText: `${formatTanggalIndo(start)} s.d. ${formatTanggalIndo(end)}`,
      fileSlug: `TW${refQuarter}-${refYear}`,
      isValid: true,
    };
  }

  if (mode === 'tahun-ini') {
    const start = `${refYear}-01-01`;
    const end = `${refYear}-12-31`;
    return {
      mode,
      filterStart: start,
      filterEnd: end,
      effectiveStart: start,
      effectiveEnd: end,
      label: `Tahun Anggaran ${refYear}`,
      dateRangeText: `${formatTanggalIndo(start)} s.d. ${formatTanggalIndo(end)}`,
      fileSlug: `TA-${refYear}`,
      isValid: true,
    };
  }

  // mode === 'kustom'
  const validStart = isIsoDate(customStart) ? customStart : `${refYear}-01-01`;
  const validEnd = isIsoDate(customEnd) ? customEnd : safeRef;
  const isValid = validStart <= validEnd;
  const effectiveStart = isValid ? validStart : validEnd;
  const effectiveEnd = isValid ? validEnd : validStart;

  return {
    mode: 'kustom',
    filterStart: effectiveStart,
    filterEnd: effectiveEnd,
    effectiveStart,
    effectiveEnd,
    label: 'Periode Kustom',
    dateRangeText: `${formatTanggalIndo(effectiveStart)} s.d. ${formatTanggalIndo(effectiveEnd)}`,
    fileSlug: `${effectiveStart}_sd_${effectiveEnd}`,
    isValid,
  };
}

function isDateWithin(dateStr: string | undefined, start: string, end: string): boolean {
  if (!dateStr) return false;
  const d = dateStr.slice(0, 10);
  if (!isIsoDate(d)) return false;
  return d >= start && d <= end;
}

function isRangeOverlapping(
  itemStart: string | undefined,
  itemEnd: string | undefined,
  start: string,
  end: string,
): boolean {
  const s = (itemStart || '').slice(0, 10);
  const e = (itemEnd || itemStart || '').slice(0, 10);
  if (!isIsoDate(s)) return false;
  const effectiveItemEnd = isIsoDate(e) ? e : s;
  return s <= end && effectiveItemEnd >= start;
}

export function buildPeriodFilteredBackup(
  snapshot: PintuDatabaseSnapshot,
  period: ResolvedBackupPeriod,
  exportedBy: string,
): {
  filteredSnapshot: PintuDatabaseSnapshot;
  metadata: BackupMetadata;
} {
  const start = period.filterStart;
  const end = period.filterEnd;
  const hasRange = Boolean(start && end);

  const filterIfRange = <T,>(items: T[], predicate: (item: T, s: string, e: string) => boolean): T[] => {
    if (!hasRange || !start || !end) return items;
    return items.filter((item) => predicate(item, start, end));
  };

  const filteredSnapshot: PintuDatabaseSnapshot = {
    ...snapshot,
    agenda: filterIfRange(snapshot.agenda, (a, s, e) => isDateWithin(a.tanggal, s, e)),
    peminjaman: filterIfRange(snapshot.peminjaman, (p, s, e) =>
      isRangeOverlapping(p.tanggalMulai, p.tanggalSelesai, s, e),
    ),
    pemeliharaanKendaraan: filterIfRange(snapshot.pemeliharaanKendaraan, (m, s, e) =>
      isDateWithin(m.tanggal, s, e),
    ),
    permintaanAtk: filterIfRange(snapshot.permintaanAtk, (r, s, e) => isDateWithin(r.tanggal, s, e)),
    rencanaBelanja: filterIfRange(snapshot.rencanaBelanja, (r, s, e) => {
      const yr = Number(r.tahun);
      const bln = Number(r.bulan);
      if (bln >= 1 && bln <= 12) {
        const rStart = `${yr}-${pad2(bln)}-01`;
        const rEnd = getLastDayOfMonthIso(yr, bln);
        return isRangeOverlapping(rStart, rEnd, s, e);
      }
      const tw = Number(r.triwulan) || 1;
      const rStart = `${yr}-${pad2((tw - 1) * 3 + 1)}-01`;
      const rEnd = getLastDayOfMonthIso(yr, tw * 3);
      return isRangeOverlapping(rStart, rEnd, s, e);
    }),
    paguBelanja: filterIfRange(snapshot.paguBelanja || [], (p, s, e) => {
      if (isIsoDate(p.tanggalDokumen?.slice(0, 10))) {
        return isDateWithin(p.tanggalDokumen, s, e);
      }
      const yr = Number(p.tahun);
      const bln = Number(p.bulan);
      if (bln >= 1 && bln <= 12) {
        const rStart = `${yr}-${pad2(bln)}-01`;
        const rEnd = getLastDayOfMonthIso(yr, bln);
        return isRangeOverlapping(rStart, rEnd, s, e);
      }
      const tw = Number(p.triwulan) || 1;
      const rStart = `${yr}-${pad2((tw - 1) * 3 + 1)}-01`;
      const rEnd = getLastDayOfMonthIso(yr, tw * 3);
      return isRangeOverlapping(rStart, rEnd, s, e);
    }),
    paguDokumen: filterIfRange(snapshot.paguDokumen || [], (doc, s, e) => {
      if (isIsoDate(doc.tanggal?.slice(0, 10))) {
        return isDateWithin(doc.tanggal, s, e);
      }
      const yr = Number(doc.tahun);
      const rStart = `${yr}-01-01`;
      const rEnd = `${yr}-12-31`;
      return isRangeOverlapping(rStart, rEnd, s, e);
    }),
    revisiBelanja: filterIfRange(snapshot.revisiBelanja || [], (rev, s, e) => {
      if (isIsoDate(rev.tanggalRevisi?.slice(0, 10))) {
        return isDateWithin(rev.tanggalRevisi, s, e);
      }
      const yr = Number(rev.tahun);
      const tw = Number(rev.triwulan) || 1;
      const rStart = `${yr}-${pad2((tw - 1) * 3 + 1)}-01`;
      const rEnd = getLastDayOfMonthIso(yr, tw * 3);
      return isRangeOverlapping(rStart, rEnd, s, e);
    }),
    realisasiBelanja: filterIfRange(snapshot.realisasiBelanja, (r, s, e) => {
      const yr = Number(r.tahun);
      const bln = Math.min(12, Math.max(1, Number(r.bulan) || 1));
      const rStart = `${yr}-${pad2(bln)}-01`;
      const rEnd = getLastDayOfMonthIso(yr, bln);
      return isRangeOverlapping(rStart, rEnd, s, e);
    }),
    ketidakhadiran: filterIfRange(snapshot.ketidakhadiran, (k, s, e) =>
      isRangeOverlapping(k.tanggalMulai, k.tanggalSelesai, s, e),
    ),
    penunjukanPlh: filterIfRange(snapshot.penunjukanPlh, (p, s, e) =>
      isRangeOverlapping(p.tanggalMulai, p.tanggalSelesai, s, e),
    ),
    pengajuanLembur: filterIfRange(snapshot.pengajuanLembur, (l, s, e) => isDateWithin(l.tanggal, s, e)),
    hunianRumdin: filterIfRange(snapshot.hunianRumdin, (h, s, e) =>
      isRangeOverlapping(h.tanggalMasuk, h.tanggalKeluar, s, e),
    ),
    auditLogs: filterIfRange(snapshot.auditLogs, (a, s, e) => isDateWithin(a.timestamp, s, e)),
    authLogs: filterIfRange(snapshot.authLogs, (a, s, e) => isDateWithin(a.timestamp, s, e)),
    notifications: filterIfRange(snapshot.notifications, (n, s, e) => isDateWithin(n.createdAt, s, e)),
  };

  const metadata: BackupMetadata = {
    versiBackup: snapshot.config.versiAplikasi || '3.0',
    periodeMode: period.mode,
    periodeLabel: period.label,
    periodeMulai: period.effectiveStart,
    periodeSelesai: period.effectiveEnd,
    rentangTanggalDisplay: period.dateRangeText,
    isFullDatabase: period.mode === 'semua',
    exportedAt: new Date().toISOString(),
    exportedBy,
    ringkasanJumlahData: {
      agenda: filteredSnapshot.agenda.length,
      peminjaman: filteredSnapshot.peminjaman.length,
      pemeliharaanKendaraan: filteredSnapshot.pemeliharaanKendaraan.length,
      permintaanAtk: filteredSnapshot.permintaanAtk.length,
      rencanaBelanja: filteredSnapshot.rencanaBelanja.length,
      revisiBelanja: (filteredSnapshot.revisiBelanja || []).length,
      realisasiBelanja: filteredSnapshot.realisasiBelanja.length,
      ketidakhadiran: filteredSnapshot.ketidakhadiran.length,
      penunjukanPlh: filteredSnapshot.penunjukanPlh.length,
      pengajuanLembur: filteredSnapshot.pengajuanLembur.length,
      hunianRumdin: filteredSnapshot.hunianRumdin.length,
      auditLogs: filteredSnapshot.auditLogs.length,
      authLogs: filteredSnapshot.authLogs.length,
    },
  };

  return { filteredSnapshot, metadata };
}
