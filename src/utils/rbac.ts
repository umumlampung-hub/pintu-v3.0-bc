import type { MenuId, PermissionAction, UserAccount, UserRole } from '../types/pintu.ts';

export function normalizeUserRole(rawRole: unknown): UserRole {
  const trimmed = String(rawRole || '').trim();
  if (trimmed === 'Pelaksana SDM') {
    return 'Pelaksana SDM dan Kinerja';
  }
  if (trimmed === 'Approver') {
    return 'Pelaksana TURT';
  }
  return (trimmed || 'Pegawai') as UserRole;
}

export function normalizeUserRoles(rawRoles: unknown, fallback: UserRole[] = ['Sekelik']): UserRole[] {
  if (Array.isArray(rawRoles)) {
    const cleaned = Array.from(
      new Set(
        rawRoles
          .map((r) => String(r || '').trim())
          .filter(Boolean)
          .map((r) => normalizeUserRole(r)),
      ),
    );
    return cleaned.length > 0 ? cleaned : fallback;
  }
  if (typeof rawRoles === 'string' && rawRoles.trim()) {
    return [normalizeUserRole(rawRoles)];
  }
  return fallback;
}

export const ALL_ROLES: UserRole[] = [
  'Admin',
  'Pimpinan Tingkat 1',
  'Pimpinan Tingkat 2',
  'Sekretaris Pimpinan Tingkat 1',
  'Sekretaris Pimpinan Tingkat 2',
  'Pelaksana TURT',
  'Pelaksana SDM dan Kinerja',
  'Pelaksana Keuangan',
  'Pegawai',
  'Sekelik',
];

const KINERJA_SUBMENUS: MenuId[] = [
  'manajemen-kinerja',
  'kinerja-dokumen',
  'kinerja-laporan',
  'kinerja-mtl-dams',
  'kinerja-mtl-dkro',
  'kinerja-prestasi',
];

const ROLE_MENU_ACCESS: Record<UserRole, MenuId[]> = {
  Admin: [
    'dashboard',
    'kalender',
    'ruang-pimpinan',
    'analitik',
    'rekam-agenda',
    'peminjaman',
    'atk',
    'kehadiran-cuti',
    'kehadiran-plh',
    'kehadiran-lembur',
    'kehadiran-pegawai',
    ...KINERJA_SUBMENUS,
    'belanja-ringkasan',
    'belanja-rencana',
    'belanja-revisi',
    'belanja-realisasi',
    'rumah-dinas',
    'analisis-media',
    'laporan',
    'pengaturan',
  ],
  'Pimpinan Tingkat 1': [
    'dashboard',
    'kalender',
    'ruang-pimpinan',
    'analitik',
    'peminjaman',
    'atk',
    'rumah-dinas',
    'helpdesk-sarpras',
    'kehadiran-lembur',
  ],
  'Pimpinan Tingkat 2': [
    'dashboard',
    'kalender',
    'ruang-pimpinan',
    'analitik',
    'peminjaman',
    'atk',
    'rumah-dinas',
    'helpdesk-sarpras',
    'kehadiran-lembur',
  ],
  'Sekretaris Pimpinan Tingkat 1': [
    'dashboard',
    'kalender',
    'ruang-pimpinan',
    'analitik',
    'rekam-agenda',
    'peminjaman',
    'atk',
    'rumah-dinas',
    'kehadiran-lembur',
    'laporan',
  ],
  'Sekretaris Pimpinan Tingkat 2': [
    'dashboard',
    'kalender',
    'ruang-pimpinan',
    'analitik',
    'rekam-agenda',
    'peminjaman',
    'atk',
    'belanja-ringkasan',
    'belanja-rencana',
    'rumah-dinas',
    'usulan-konten',
    'kehadiran-lembur',
    'laporan',
  ],
  'Pelaksana TURT': [
    'dashboard',
    'kalender',
    'analitik',
    'peminjaman',
    'atk',
    'rumah-dinas',
    'helpdesk-sarpras',
    'analisis-media',
    'kehadiran-lembur',
    'laporan',
  ],
  'Pelaksana SDM dan Kinerja': [
    'dashboard',
    'kalender',
    'ruang-pimpinan',
    'kehadiran-cuti',
    'kehadiran-plh',
    'kehadiran-lembur',
    'kehadiran-pegawai',
    ...KINERJA_SUBMENUS,
    'laporan',
  ],
  'Pelaksana Keuangan': [
    'dashboard',
    'kalender',
    'belanja-ringkasan',
    'belanja-rencana',
    'belanja-revisi',
    'belanja-realisasi',
    'laporan',
  ],
  Pegawai: [
    'dashboard',
    'kalender',
    'peminjaman',
    'atk',
    'rumah-dinas',
    'helpdesk-sarpras',
    'kehadiran-lembur',
  ],
  Sekelik: ['dashboard'],
};

const ROLE_PERMISSIONS: Record<UserRole, PermissionAction[]> = {
  Admin: ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'SUBMIT', 'VERIFY', 'PROCESS', 'COMPLETE', 'EXPORT', 'MANAGE'],
  'Pimpinan Tingkat 1': ['VIEW', 'CREATE', 'SUBMIT', 'ASSIGN', 'EXPORT'],
  'Pimpinan Tingkat 2': ['VIEW', 'CREATE', 'UPDATE', 'SUBMIT', 'EXPORT'],
  'Sekretaris Pimpinan Tingkat 1': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'SUBMIT', 'ASSIGN', 'EXPORT'],
  'Sekretaris Pimpinan Tingkat 2': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'SUBMIT', 'EXPORT'],
  'Pelaksana TURT': ['VIEW', 'CREATE', 'UPDATE', 'VERIFY', 'APPROVE', 'REJECT', 'ASSIGN', 'PROCESS', 'COMPLETE', 'EXPORT'],
  'Pelaksana SDM dan Kinerja': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'PROCESS', 'EXPORT'],
  'Pelaksana Keuangan': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'PROCESS', 'EXPORT'],
  Pegawai: ['VIEW', 'CREATE', 'SUBMIT'],
  Sekelik: ['VIEW'],
};

export function getEffectiveRoles(user: UserAccount | null): UserRole[] {
  if (!user) return ['Sekelik'];
  return normalizeUserRoles(user.roles, ['Sekelik']);
}

export function isSekelikGuest(user: UserAccount | null): boolean {
  const roles = getEffectiveRoles(user);
  return roles.length === 1 && roles[0] === 'Sekelik';
}

export function canAccessMenu(user: UserAccount | null, menuId: MenuId): boolean {
  const roles = getEffectiveRoles(user);
  return roles.some((role) => ROLE_MENU_ACCESS[role]?.includes(menuId));
}

export function hasRole(user: UserAccount | null, ...targetRoles: UserRole[]): boolean {
  const roles = getEffectiveRoles(user);
  return targetRoles.some((r) => roles.includes(normalizeUserRole(r)));
}

export function hasPermission(user: UserAccount | null, action: PermissionAction): boolean {
  const roles = getEffectiveRoles(user);
  return roles.some((role) => ROLE_PERMISSIONS[role]?.includes(action));
}

/**
 * Persetujuan transaksi layanan Bagian Umum (Peminjaman Aset, ATK, Rumah Dinas)
 * dilakukan oleh Pelaksana TURT. Admin tetap tidak otomatis berwenang menyetujui
 * transaksi kecuali pengguna tersebut juga diberikan role Pelaksana TURT.
 */
export function canApproveTransactions(user: UserAccount | null): boolean {
  return hasRole(user, 'Pelaksana TURT');
}

export function canManageAgendaFlags(user: UserAccount | null): boolean {
  return hasRole(user, 'Admin', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2');
}

export function canViewSensitiveStaffData(user: UserAccount | null): boolean {
  return hasRole(
    user,
    'Admin',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
    'Pelaksana SDM dan Kinerja',
    'Sekretaris Pimpinan Tingkat 1',
  );
}

export function canViewRumdinDetails(user: UserAccount | null): boolean {
  return hasRole(
    user,
    'Admin',
    'Pimpinan Tingkat 1',
    'Pimpinan Tingkat 2',
    'Pelaksana TURT',
    'Pegawai',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
  );
}

/**
 * Mencocokkan visibilitas notifikasi in-app terhadap satu role aktif saat ini,
 * konsisten dengan aturan Web Push di server (matchesSubscriptionTarget).
 */
export function isNotificationVisibleForActiveRole(
  notif: { targetUserId?: string; targetRoles?: UserRole[] },
  user: UserAccount | null,
): boolean {
  if (!user) return false;
  if (notif.targetUserId && String(notif.targetUserId) === String(user.userId)) {
    return true;
  }
  const activeRole = getEffectiveRoles(user)[0];
  if (!activeRole) return false;
  const rawTargets = Array.isArray(notif.targetRoles)
    ? notif.targetRoles.map((r) => normalizeUserRole(r))
    : [];
  const effectiveTargets = notif.targetUserId
    ? rawTargets.filter((r) => r !== 'Pegawai')
    : rawTargets;
  return effectiveTargets.includes(activeRole);
}

export const PENGUMUMAN_MANAGER_ROLES: UserRole[] = [
  'Admin',
  'Pelaksana TURT',
  'Pelaksana Keuangan',
  'Pelaksana SDM dan Kinerja',
];

export const INTERNAL_NON_GUEST_ROLES: UserRole[] = ALL_ROLES.filter((r) => r !== 'Sekelik');

export function canManagePengumuman(user: UserAccount | null): boolean {
  return hasRole(user, ...PENGUMUMAN_MANAGER_ROLES);
}

export function canManageKinerjaLinks(user: UserAccount | null): boolean {
  return hasRole(user, 'Admin', 'Pelaksana SDM dan Kinerja');
}

export const NKO_VIEWER_ROLES: UserRole[] = [
  'Admin',
  'Pelaksana SDM dan Kinerja',
  'Pimpinan Tingkat 1',
  'Pimpinan Tingkat 2',
];

export const NKO_MANAGER_ROLES: UserRole[] = ['Admin', 'Pelaksana SDM dan Kinerja'];

export function canViewNko(user: UserAccount | null): boolean {
  return hasRole(user, ...NKO_VIEWER_ROLES);
}

export function canManageNko(user: UserAccount | null): boolean {
  return hasRole(user, ...NKO_MANAGER_ROLES);
}

export const MTL_DASHBOARD_ROLES: UserRole[] = [
  'Pimpinan Tingkat 1',
  'Pimpinan Tingkat 2',
  'Pelaksana SDM dan Kinerja',
];

export function canViewMtlDashboard(user: UserAccount | null): boolean {
  return hasRole(user, ...MTL_DASHBOARD_ROLES);
}

export function isMtlScopedToUnit(user: UserAccount | null): boolean {
  if (!user) return false;
  const roles = getEffectiveRoles(user);
  if (roles.includes('Pimpinan Tingkat 1') || roles.includes('Pelaksana SDM dan Kinerja')) {
    return false;
  }
  return roles.includes('Pimpinan Tingkat 2');
}

export const MEDIA_DASHBOARD_ROLES: UserRole[] = [
  'Admin',
  'Pimpinan Tingkat 1',
  'Pimpinan Tingkat 2',
  'Pelaksana TURT',
];

export function canViewMediaDashboard(user: UserAccount | null): boolean {
  return hasRole(user, ...MEDIA_DASHBOARD_ROLES);
}

export function canManageMedia(user: UserAccount | null): boolean {
  return hasRole(user, 'Pelaksana TURT');
}

export function canProposeKonten(user: UserAccount | null): boolean {
  return hasRole(user, 'Sekretaris Pimpinan Tingkat 2');
}

export function isSekpim2AgendaScopedToUnit(user: UserAccount | null): boolean {
  if (!user) return false;
  const roles = getEffectiveRoles(user);
  if (roles.includes('Admin') || roles.includes('Sekretaris Pimpinan Tingkat 1')) {
    return false;
  }
  return roles.includes('Sekretaris Pimpinan Tingkat 2');
}

export function isSekpim2RencanaScopedToUnit(user: UserAccount | null): boolean {
  if (!user) return false;
  const roles = getEffectiveRoles(user);
  if (roles.includes('Admin') || roles.includes('Pelaksana Keuangan')) {
    return false;
  }
  return roles.includes('Sekretaris Pimpinan Tingkat 2');
}

export function isAgendaInUserUnit(
  agenda: { unitId?: string; pimpinanId?: string; namaPimpinan?: string } | null | undefined,
  user: UserAccount | null,
  unitKerja: Array<{ unitId: string; namaPimpinan?: string; tingkatPimpinan?: number }>,
): boolean {
  if (!agenda || !user) return false;
  const userUnitId = String(user.unitId || '').trim();
  if (!userUnitId) return false;
  const ownUnit = unitKerja.find((u) => u.unitId === userUnitId);
  if (!ownUnit) return false;
  const agendaUnitId = String(agenda.unitId || '').trim();
  const agendaPimpinanId = String(agenda.pimpinanId || '').trim();
  const agendaNamaPimpinan = String(agenda.namaPimpinan || '').trim().toLowerCase();
  const ownNamaPimpinan = String(ownUnit.namaPimpinan || '').trim().toLowerCase();

  if (agendaUnitId !== userUnitId) return false;
  if (!agendaPimpinanId) return true;
  if (agendaPimpinanId === userUnitId) return true;
  return Boolean(ownNamaPimpinan && agendaNamaPimpinan === ownNamaPimpinan);
}

export function isRencanaInUserUnit(
  rencana: { unitId?: string } | null | undefined,
  user: UserAccount | null,
): boolean {
  if (!rencana || !user) return false;
  const userUnitId = String(user.unitId || '').trim();
  if (!userUnitId) return false;
  return String(rencana.unitId || '').trim() === userUnitId;
}

