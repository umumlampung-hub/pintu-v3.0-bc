import { MenuId, PermissionAction, UserAccount, UserRole } from '../types/pintu';

export function normalizeUserRole(rawRole: unknown): UserRole {
  const trimmed = String(rawRole || '').trim();
  if (trimmed === 'Pelaksana SDM') {
    return 'Pelaksana SDM dan Kinerja';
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
  'Approver',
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
    'helpdesk-sarpras',
    'laporan',
    'pengaturan',
  ],
  'Pimpinan Tingkat 1': [
    'dashboard',
    'kalender',
    'ruang-pimpinan',
    'analitik',
    ...KINERJA_SUBMENUS,
    'helpdesk-sarpras',
  ],
  'Pimpinan Tingkat 2': [
    'dashboard',
    'kalender',
    'ruang-pimpinan',
    'analitik',
    ...KINERJA_SUBMENUS,
    'helpdesk-sarpras',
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
    'helpdesk-sarpras',
    'kehadiran-lembur',
    ...KINERJA_SUBMENUS,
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
    'helpdesk-sarpras',
    'kehadiran-lembur',
    ...KINERJA_SUBMENUS,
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
    'kehadiran-lembur',
    ...KINERJA_SUBMENUS,
    'laporan',
  ],
  'Pelaksana SDM dan Kinerja': [
    'dashboard',
    'kalender',
    'helpdesk-sarpras',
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
    'helpdesk-sarpras',
    ...KINERJA_SUBMENUS,
    'belanja-ringkasan',
    'belanja-rencana',
    'belanja-revisi',
    'belanja-realisasi',
    'laporan',
  ],
  Approver: [
    'dashboard',
    'kalender',
    'peminjaman',
    'atk',
    'rumah-dinas',
    'helpdesk-sarpras',
    'kehadiran-lembur',
    ...KINERJA_SUBMENUS,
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
    ...KINERJA_SUBMENUS,
  ],
  Sekelik: ['dashboard'],
};

const ROLE_PERMISSIONS: Record<UserRole, PermissionAction[]> = {
  Admin: ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'SUBMIT', 'VERIFY', 'PROCESS', 'COMPLETE', 'EXPORT', 'MANAGE'],
  'Pimpinan Tingkat 1': ['VIEW', 'ASSIGN', 'EXPORT'],
  'Pimpinan Tingkat 2': ['VIEW', 'UPDATE', 'EXPORT'],
  'Sekretaris Pimpinan Tingkat 1': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'SUBMIT', 'ASSIGN', 'EXPORT'],
  'Sekretaris Pimpinan Tingkat 2': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'SUBMIT', 'EXPORT'],
  'Pelaksana TURT': ['VIEW', 'CREATE', 'UPDATE', 'VERIFY', 'ASSIGN', 'PROCESS', 'COMPLETE', 'EXPORT'],
  'Pelaksana SDM dan Kinerja': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'PROCESS', 'EXPORT'],
  'Pelaksana Keuangan': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'PROCESS', 'EXPORT'],
  Approver: ['VIEW', 'VERIFY', 'APPROVE', 'REJECT', 'EXPORT'],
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
 * Prinsip 6.4.d: Admin tidak otomatis mempunyai kewenangan menyetujui transaksi
 * kecuali pengguna tersebut juga diberikan role Approver.
 */
export function canApproveTransactions(user: UserAccount | null): boolean {
  return hasRole(user, 'Approver');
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
    'Pelaksana TURT',
    'Approver',
    'Pegawai',
    'Sekretaris Pimpinan Tingkat 1',
    'Sekretaris Pimpinan Tingkat 2',
  );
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

