import { MenuId, PermissionAction, UserAccount, UserRole } from '../types/pintu';

export const ALL_ROLES: UserRole[] = [
  'Admin',
  'Pimpinan Tingkat 1',
  'Pimpinan Tingkat 2',
  'Sekretaris Pimpinan Tingkat 1',
  'Sekretaris Pimpinan Tingkat 2',
  'Pelaksana TURT',
  'Pelaksana SDM',
  'Pelaksana Keuangan',
  'Approver',
  'Pegawai',
  'Sekelik',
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
    'belanja-ringkasan',
    'belanja-rencana',
    'belanja-revisi',
    'belanja-realisasi',
    'rumah-dinas',
    'helpdesk-sarpras',
    'laporan',
    'pengaturan',
  ],
  'Pimpinan Tingkat 1': ['dashboard', 'kalender', 'ruang-pimpinan', 'analitik', 'helpdesk-sarpras'],
  'Pimpinan Tingkat 2': ['dashboard', 'kalender', 'ruang-pimpinan', 'analitik', 'helpdesk-sarpras'],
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
    'laporan',
  ],
  'Pelaksana SDM': ['dashboard', 'kalender', 'helpdesk-sarpras', 'kehadiran-cuti', 'kehadiran-plh', 'kehadiran-lembur', 'kehadiran-pegawai', 'laporan'],
  'Pelaksana Keuangan': ['dashboard', 'kalender', 'helpdesk-sarpras', 'belanja-ringkasan', 'belanja-rencana', 'belanja-revisi', 'belanja-realisasi', 'laporan'],
  Approver: ['dashboard', 'kalender', 'peminjaman', 'atk', 'rumah-dinas', 'helpdesk-sarpras', 'kehadiran-lembur', 'laporan'],
  Pegawai: ['dashboard', 'kalender', 'peminjaman', 'atk', 'rumah-dinas', 'helpdesk-sarpras', 'kehadiran-lembur'],
  Sekelik: ['dashboard'],
};

const ROLE_PERMISSIONS: Record<UserRole, PermissionAction[]> = {
  Admin: ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'SUBMIT', 'VERIFY', 'PROCESS', 'COMPLETE', 'EXPORT', 'MANAGE'],
  'Pimpinan Tingkat 1': ['VIEW', 'ASSIGN', 'EXPORT'],
  'Pimpinan Tingkat 2': ['VIEW', 'UPDATE', 'EXPORT'],
  'Sekretaris Pimpinan Tingkat 1': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'SUBMIT', 'ASSIGN', 'EXPORT'],
  'Sekretaris Pimpinan Tingkat 2': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'SUBMIT', 'EXPORT'],
  'Pelaksana TURT': ['VIEW', 'CREATE', 'UPDATE', 'VERIFY', 'ASSIGN', 'PROCESS', 'COMPLETE', 'EXPORT'],
  'Pelaksana SDM': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'PROCESS', 'EXPORT'],
  'Pelaksana Keuangan': ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'PROCESS', 'EXPORT'],
  Approver: ['VIEW', 'VERIFY', 'APPROVE', 'REJECT', 'EXPORT'],
  Pegawai: ['VIEW', 'CREATE', 'SUBMIT'],
  Sekelik: ['VIEW'],
};

export function getEffectiveRoles(user: UserAccount | null): UserRole[] {
  if (!user) return ['Sekelik'];
  if (Array.isArray(user.roles)) {
    return user.roles.length > 0 ? user.roles : ['Sekelik'];
  }
  if (typeof user.roles === 'string' && String(user.roles).trim()) {
    return [String(user.roles).trim() as UserRole];
  }
  return ['Sekelik'];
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
  return targetRoles.some((r) => roles.includes(r));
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
  return hasRole(user, 'Admin', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Pelaksana SDM', 'Sekretaris Pimpinan Tingkat 1');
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
  'Pelaksana SDM',
];

export const INTERNAL_NON_GUEST_ROLES: UserRole[] = ALL_ROLES.filter((r) => r !== 'Sekelik');

export function canManagePengumuman(user: UserAccount | null): boolean {
  return hasRole(user, ...PENGUMUMAN_MANAGER_ROLES);
}

