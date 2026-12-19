import type {
  JenisKepegawaian,
  PegawaiRecord,
  UnitKerja,
  UserAccount,
} from '../types/pintu';

export function normalizeNipKey(rawNip?: string | null): string {
  const s = String(rawNip || '')
    .trim()
    .replace(/^'+/, '');
  if (!s || s === '-') return '';
  const digits = s.replace(/[\s.\-/]/g, '');
  if (!/^\d{8,24}$/.test(digits)) return '';
  return digits;
}

export function inferJenisKepegawaian(
  user: Pick<UserAccount, 'jenisKepegawaian' | 'nip'>,
): JenisKepegawaian {
  if (user.jenisKepegawaian === 'Non-ASN / Honorer') return 'Non-ASN / Honorer';
  if (user.jenisKepegawaian === 'ASN') return 'ASN';
  const nipKey = normalizeNipKey(user.nip);
  return nipKey.length >= 15 ? 'ASN' : 'Non-ASN / Honorer';
}

export function isNonAsnUser(user: Pick<UserAccount, 'jenisKepegawaian' | 'nip'>): boolean {
  return inferJenisKepegawaian(user) === 'Non-ASN / Honorer';
}

export function buildPegawaiByNipMap(pegawaiList: PegawaiRecord[]): Map<string, PegawaiRecord> {
  const map = new Map<string, PegawaiRecord>();
  for (const p of pegawaiList) {
    const key = normalizeNipKey(p.nip);
    if (key && !map.has(key)) {
      map.set(key, p);
    }
  }
  return map;
}

export function buildUserByNipMap(users: UserAccount[]): Map<string, UserAccount> {
  const map = new Map<string, UserAccount>();
  for (const u of users) {
    if (isNonAsnUser(u)) continue;
    const key = normalizeNipKey(u.nip);
    if (key && !map.has(key)) {
      map.set(key, u);
    }
  }
  return map;
}

export function resolveUnitIdForPegawai(
  pegawai: PegawaiRecord,
  unitKerjaList: UnitKerja[],
): string | null {
  if (pegawai.unitId) {
    const direct = unitKerjaList.find((u) => u.unitId === pegawai.unitId);
    if (direct) return direct.unitId;
  }
  const namaRaw = String(pegawai.unitKerja || '').trim().toLowerCase();
  if (!namaRaw) return null;
  const byExact = unitKerjaList.find(
    (u) =>
      u.namaUnit.trim().toLowerCase() === namaRaw ||
      u.kodeUnit.trim().toLowerCase() === namaRaw,
  );
  if (byExact) return byExact.unitId;
  const byPartial = unitKerjaList.find(
    (u) =>
      namaRaw.includes(u.namaUnit.trim().toLowerCase()) ||
      u.namaUnit.trim().toLowerCase().includes(namaRaw),
  );
  return byPartial ? byPartial.unitId : null;
}

export type UserPegawaiLinkStatus = 'linked' | 'non-asn' | 'unlinked-asn' | 'missing-nip';

export interface UserPegawaiLinkInfo {
  status: UserPegawaiLinkStatus;
  jenis: JenisKepegawaian;
  label: string;
  matchedPegawai: PegawaiRecord | null;
  badgeClass: string;
}

export function computeUserPegawaiLinkStatus(
  user: UserAccount,
  pegawaiByNip: Map<string, PegawaiRecord>,
): UserPegawaiLinkInfo {
  const jenis = inferJenisKepegawaian(user);
  if (jenis === 'Non-ASN / Honorer') {
    return {
      status: 'non-asn',
      jenis,
      label: 'Non-ASN / Honorer',
      matchedPegawai: null,
      badgeClass:
        'bg-slate-100 text-slate-700 ring-1 ring-slate-200 dark:bg-[#152A4A] dark:text-slate-200 dark:ring-[#2A456F]',
    };
  }
  const nipKey = normalizeNipKey(user.nip);
  if (!nipKey) {
    return {
      status: 'missing-nip',
      jenis,
      label: 'NIP Belum Diisi',
      matchedPegawai: null,
      badgeClass:
        'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-700/60',
    };
  }
  const matched = pegawaiByNip.get(nipKey) || null;
  if (matched) {
    return {
      status: 'linked',
      jenis,
      label: 'Terhubung Data Pegawai',
      matchedPegawai: matched,
      badgeClass:
        'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-700/60',
    };
  }
  return {
    status: 'unlinked-asn',
    jenis,
    label: 'Belum di Data Pegawai',
    matchedPegawai: null,
    badgeClass:
      'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-700/60',
  };
}

export interface SyncFieldDiff {
  field: 'nama' | 'jabatan' | 'unitId';
  label: string;
  before: string;
  after: string;
  afterValue: string;
}

export interface PegawaiToUserSyncItem {
  userId: string;
  username: string;
  pegawaiId: string;
  nip: string;
  currentNama: string;
  changes: SyncFieldDiff[];
}

export function computeSinglePairDiffs(
  pegawai: PegawaiRecord,
  user: UserAccount,
  unitKerjaList: UnitKerja[],
): SyncFieldDiff[] {
  const diffs: SyncFieldDiff[] = [];
  const nextNama = String(pegawai.nama || '').trim();
  if (nextNama && nextNama !== String(user.nama || '').trim()) {
    diffs.push({
      field: 'nama',
      label: 'Nama',
      before: user.nama || '-',
      after: nextNama,
      afterValue: nextNama,
    });
  }
  const nextJabatan = String(pegawai.jabatan || '').trim();
  if (nextJabatan && nextJabatan !== String(user.jabatan || '').trim()) {
    diffs.push({
      field: 'jabatan',
      label: 'Jabatan',
      before: user.jabatan || '-',
      after: nextJabatan,
      afterValue: nextJabatan,
    });
  }
  const resolvedUnitId = resolveUnitIdForPegawai(pegawai, unitKerjaList);
  if (resolvedUnitId && resolvedUnitId !== user.unitId) {
    const beforeName =
      unitKerjaList.find((u) => u.unitId === user.unitId)?.kodeUnit || user.unitId || '-';
    const afterName =
      unitKerjaList.find((u) => u.unitId === resolvedUnitId)?.kodeUnit || resolvedUnitId;
    diffs.push({
      field: 'unitId',
      label: 'Unit Kerja',
      before: beforeName,
      after: afterName,
      afterValue: resolvedUnitId,
    });
  }
  return diffs;
}

export function computePegawaiToUserSyncPreview(
  pegawaiList: PegawaiRecord[],
  users: UserAccount[],
  unitKerjaList: UnitKerja[],
): PegawaiToUserSyncItem[] {
  const pegawaiByNip = buildPegawaiByNipMap(pegawaiList);
  const items: PegawaiToUserSyncItem[] = [];
  for (const user of users) {
    if (isNonAsnUser(user)) continue;
    const nipKey = normalizeNipKey(user.nip);
    if (!nipKey) continue;
    const pegawai = pegawaiByNip.get(nipKey);
    if (!pegawai) continue;
    const changes = computeSinglePairDiffs(pegawai, user, unitKerjaList);
    if (changes.length > 0) {
      items.push({
        userId: user.userId,
        username: user.username,
        pegawaiId: pegawai.pegawaiId,
        nip: pegawai.nip,
        currentNama: user.nama,
        changes,
      });
    }
  }
  return items;
}

export type PegawaiUserLinkStatus = 'linked' | 'needs-sync' | 'no-account';

export interface PegawaiUserLinkInfo {
  status: PegawaiUserLinkStatus;
  label: string;
  matchedUser: UserAccount | null;
  diffs: SyncFieldDiff[];
  badgeClass: string;
}

export function computePegawaiUserLinkStatus(
  pegawai: PegawaiRecord,
  userByNip: Map<string, UserAccount>,
  unitKerjaList: UnitKerja[],
): PegawaiUserLinkInfo {
  const nipKey = normalizeNipKey(pegawai.nip);
  const matched = nipKey ? userByNip.get(nipKey) || null : null;
  if (!matched) {
    return {
      status: 'no-account',
      label: 'Belum Punya Akun',
      matchedUser: null,
      diffs: [],
      badgeClass:
        'bg-slate-100 text-slate-600 ring-1 ring-slate-200 dark:bg-[#152A4A] dark:text-slate-300 dark:ring-[#2A456F]',
    };
  }
  const diffs = computeSinglePairDiffs(pegawai, matched, unitKerjaList);
  if (diffs.length > 0) {
    return {
      status: 'needs-sync',
      label: 'Perlu Sinkron',
      matchedUser: matched,
      diffs,
      badgeClass:
        'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-700/60',
    };
  }
  return {
    status: 'linked',
    label: 'Terhubung',
    matchedUser: matched,
    diffs: [],
    badgeClass:
      'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-700/60',
  };
}

export function suggestUsernameFromNama(nama: string): string {
  const cleaned = String(nama || '')
    .split(',')[0]
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) return cleaned[0].slice(0, 20);
  return `${cleaned[0]}.${cleaned[cleaned.length - 1]}`.slice(0, 24);
}
