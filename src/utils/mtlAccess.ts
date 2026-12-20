import type { UnitKerja, UserAccount } from '../types/pintu.ts';
import { getEffectiveRoles } from './rbac.ts';

export type MtlUnitRelation = 'utama' | 'pendukung' | 'keduanya' | null;

function normalizeText(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s*-\s*/g, ' ')
    .replace(/[()[\]{}.,:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Menghasilkan daftar token pencocokan kanonik dari sebuah UnitKerja agar
 * variasi penulisan UIC (nama lengkap, singkatan dalam kurung, kode unit,
 * maupun tanpa awalan "Bidang"/"Bagian"/"Subbagian") dapat dicocokkan akurat
 * tanpa false-positive (mis. "PPA I" tidak akan cocok dengan "PPA II").
 */
export function buildUnitMatchTokens(unit: Pick<UnitKerja, 'unitId' | 'kodeUnit' | 'namaUnit'>): string[] {
  const tokens = new Set<string>();
  const add = (raw?: string) => {
    const clean = normalizeText(raw || '');
    if (clean.length >= 3) tokens.add(clean);
  };

  add(unit.kodeUnit);
  add(unit.namaUnit);

  // Nama tanpa awalan "Bidang" / "Bagian" / "Subbagian" / "Subbidang"
  const stripped = String(unit.namaUnit || '')
    .replace(/^(bidang|bagian|subbagian|subbidang|seksi)\s+/i, '')
    .trim();
  add(stripped);

  // Nama tanpa bagian dalam kurung
  const withoutParens = String(unit.namaUnit || '').replace(/\([^)]*\)/g, '').trim();
  add(withoutParens);
  add(withoutParens.replace(/^(bidang|bagian|subbagian|subbidang|seksi)\s+/i, '').trim());

  // Singkatan dalam tanda kurung, mis. "(PPA I)", "(SKKI)", "(PAPK)"
  const parenMatches = String(unit.namaUnit || '').match(/\(([^)]+)\)/g) || [];
  for (const m of parenMatches) {
    const inner = m.slice(1, -1).trim();
    add(inner);
    add(`bidang ${inner}`);
    add(`bagian ${inner}`);
  }

  return Array.from(tokens).sort((a, b) => b.length - a.length);
}

export function splitUicEntries(rawUic?: string | null): string[] {
  return String(rawUic || '')
    .split(/[,;/|\n]+/)
    .map((part) => normalizeText(part))
    .filter(Boolean);
}

export function matchUicFieldToUnit(
  rawUic: string | null | undefined,
  unit: Pick<UnitKerja, 'unitId' | 'kodeUnit' | 'namaUnit'> | null | undefined,
): boolean {
  if (!rawUic || !unit) return false;
  const tokens = buildUnitMatchTokens(unit);
  if (tokens.length === 0) return false;

  const entries = splitUicEntries(rawUic);
  if (entries.length === 0) return false;

  for (const entry of entries) {
    if (tokens.includes(entry)) return true;
    for (const token of tokens) {
      // Gunakan batas kata penuh sehingga "ppa i" tidak cocok dengan "ppa ii"
      const rx = new RegExp(`(^|\\s)${escapeRegex(token)}(\\s|$)`, 'i');
      if (rx.test(entry)) return true;
    }
  }
  return false;
}

export function resolveMtlUnitRelation(
  record: { uicUtama?: string; uicPendukung?: string },
  unit: Pick<UnitKerja, 'unitId' | 'kodeUnit' | 'namaUnit'> | null | undefined,
): MtlUnitRelation {
  if (!unit) return null;
  const isUtama = matchUicFieldToUnit(record.uicUtama, unit);
  const isPendukung = matchUicFieldToUnit(record.uicPendukung, unit);
  if (isUtama && isPendukung) return 'keduanya';
  if (isUtama) return 'utama';
  if (isPendukung) return 'pendukung';
  return null;
}

export function filterMtlRecordsForUser<T extends { uicUtama?: string; uicPendukung?: string }>(
  records: T[],
  user: UserAccount | null,
  unitKerja: UnitKerja[],
): T[] {
  if (!user) return [];
  const roles = getEffectiveRoles(user);
  if (
    roles.includes('Pimpinan Tingkat 1') ||
    roles.includes('Pelaksana SDM dan Kinerja') ||
    roles.includes('Admin')
  ) {
    return records;
  }
  if (roles.includes('Pimpinan Tingkat 2')) {
    const myUnit = unitKerja.find((u) => u.unitId === user.unitId);
    if (!myUnit) return [];
    return records.filter((r) => resolveMtlUnitRelation(r, myUnit) !== null);
  }
  return [];
}
