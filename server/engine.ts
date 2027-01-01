import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createKanwilSeedData } from '../src/data/kanwilSeed.ts';
import { matchUicFieldToUnit } from '../src/utils/mtlAccess.ts';
import {
  sanitizeGoogleAlertsRssFeeds,
  sanitizeKontenRencanaRecords,
  sanitizeMediaAiNarrativeRecord,
  sanitizeMediaAiNarrativesMap,
  sanitizeMediaBeritaRecords,
  sanitizeMediaRssAutoSyncConfig,
} from '../src/utils/mediaAnalysis.ts';
import {
  isValidPushEndpointUrl,
  type PushDispatchBundle,
  type PushDispatchItem,
  type StoredPushSubscription,
} from './pushService.ts';
import {
  buildAccountApprovalEmailItem,
  buildPasswordResetEmailItem,
  isSmtpConfigured,
  type EmailDispatchItem,
  type EmailSendResult,
} from './smtpService.ts';
import type {
  AgendaItem,
  AppConfiguration,
  ATKMasterItem,
  HelpdeskKategori,
  HelpdeskPrioritas,
  HelpdeskSarprasTicket,
  HelpdeskStatus,
  HunianRumdin,
  MediaAiNarrativeRecord,
  MediaBeritaRecord,
  MediaRssAutoSyncConfig,
  JenisKepegawaian,
  KinerjaDokumenBagian,
  KinerjaLinkKategori,
  KinerjaSharepointLink,
  KinerjaSubmenuKey,
  MenuId,
  MtlDamsRecord,
  MtlDkroRecord,
  NkoRecord,
  NkoTriwulan,
  NkoUnitJenis,
  PaguBelanjaItem,
  PaguDokumenRecord,
  PemeliharaanJenis,
  PemeliharaanKendaraanBbm,
  PegawaiRecord,
  PeminjamanAset,
  PengajuanLembur,
  PengumumanItem,
  PengumumanKategori,
  PrestasiUnitRecord,
  PermintaanATK,
  PintuDatabaseSnapshot,
  RealisasiBelanja,
  RencanaBelanja,
  RevisiBelanja,
  SipLaptopRecord,
  SipLaptopStatus,
  UserAccount,
  UserRole,
} from '../src/types/pintu.ts';

interface StoredCredential {
  userId: string;
  salt: string;
  hash: string;
  resetCode?: string;
  resetSalt?: string;
  resetExpiry?: number;
  resetAttempts?: number;
  resetLockedUntil?: number;
}

interface PersistedState {
  snapshot: PintuDatabaseSnapshot;
  credentials: Record<string, StoredCredential>;
  pushSubscriptions?: StoredPushSubscription[];
  agendaReminderKeys?: string[];
}

const STORE_FILE = process.env.VERCEL
  ? path.join('/tmp', '.pintu-store.json')
  : path.resolve(process.cwd(), '.pintu-store.json');
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  process.env.GAS_API_SECRET ||
  crypto.randomBytes(32).toString('hex');

function hashPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 10000, 32, 'sha256').toString('hex');
}

function hashResetCode(code: string, salt: string): string {
  return crypto.createHmac('sha256', salt).update(String(code)).digest('hex');
}

function constantTimeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a || ''), 'utf-8');
  const bufB = Buffer.from(String(b || ''), 'utf-8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isValidGasWebAppUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      parsed.pathname.startsWith('/macros/s/') &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

function sanitizeOptionalHttpUrl(rawUrl: unknown, fieldLabel: string): string | undefined {
  if (rawUrl === undefined || rawUrl === null) return undefined;
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error(`${fieldLabel} harus diawali https:// atau http://.`);
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof Error && err.message.includes('harus diawali')) {
      throw err;
    }
    throw new Error(`Format ${fieldLabel} tidak valid. Gunakan tautan https:// atau http://.`);
  }
}

function toMinutes(hhmm: string): number {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function diffDaysIsoServer(fromIso: string, toIso: string): number | null {
  const from = String(fromIso || '').trim().slice(0, 10);
  const to = String(toIso || '').trim().slice(0, 10);
  if (!ISO_DATE_RE.test(from) || !ISO_DATE_RE.test(to)) return null;
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return null;
  return Math.round((toMs - fromMs) / 86400000);
}

function addDaysIsoServer(isoDate: string, days: number): string {
  const clean = String(isoDate || '').trim().slice(0, 10);
  if (!ISO_DATE_RE.test(clean)) return clean;
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function formatExpiryDaysText(daysLeft: number): string {
  if (daysLeft < 0) return `lewat ${Math.abs(daysLeft)} hari`;
  if (daysLeft === 0) return 'berakhir hari ini';
  return `${daysLeft} hari lagi`;
}

function timeOverlaps(startA: string, endA: string, startB: string, endB: string): boolean {
  return toMinutes(startA) < toMinutes(endB) && toMinutes(startB) < toMinutes(endA);
}

function isVirtualLocation(lokasi: string): boolean {
  const low = String(lokasi || '').toLowerCase();
  return low.includes('virtual') || low.includes('zoom') || low.includes('teams');
}

function isFlexibleExternalRoom(room?: { namaRuangan?: string } | null): boolean {
  if (!room) return false;
  return /\blainnya\b|luar\s*kantor|eksternal/i.test(String(room.namaRuangan || ''));
}

function normalizeUserRoleValue(rawRole: unknown): UserRole {
  const trimmed = String(rawRole || '').trim();
  if (trimmed === 'Pelaksana SDM') {
    return 'Pelaksana SDM dan Kinerja';
  }
  if (trimmed === 'Approver') {
    return 'Pelaksana TURT';
  }
  return (trimmed || 'Pegawai') as UserRole;
}

function normalizeUserRolesList(rawRoles: unknown, fallback: UserRole[] = ['Pegawai']): UserRole[] {
  if (Array.isArray(rawRoles)) {
    const cleaned = Array.from(
      new Set(
        rawRoles
          .map((r) => String(r || '').trim())
          .filter(Boolean)
          .map((r) => normalizeUserRoleValue(r)),
      ),
    );
    return cleaned.length > 0 ? cleaned : fallback;
  }
  if (typeof rawRoles === 'string' && rawRoles.trim()) {
    return [normalizeUserRoleValue(rawRoles)];
  }
  return fallback;
}

function dateRangeDays(startStr: string, endStr: string): string[] {
  const start = new Date(`${startStr}T00:00:00Z`);
  const end = new Date(`${endStr}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error('Format tanggal tidak valid.');
  }
  if (end < start) {
    throw new Error('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
  }
  const days: string[] = [];
  const cur = new Date(start.getTime());
  while (cur <= end) {
    days.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
    if (days.length > 31) {
      throw new Error('Rentang multi-hari maksimal 31 hari berturut-turut.');
    }
  }
  return days;
}

export class PintuEngine {
  private state: PersistedState;
  private failedAttempts: Map<string, { count: number; lockedUntil: number }> = new Map();
  private resetRequestLimits: Map<string, { count: number; windowStart: number }> = new Map();
  private pendingPushQueue: PushDispatchItem[] = [];
  private pendingEmailQueue: EmailDispatchItem[] = [];
  private activePushActorId = '';

  constructor() {
    this.state = this.loadOrInit();
    if (process.env.GAS_WEB_APP_URL && isValidGasWebAppUrl(process.env.GAS_WEB_APP_URL)) {
      this.state.snapshot.config.gasWebAppUrl = process.env.GAS_WEB_APP_URL;
      this.state.snapshot.config.modeKoneksi = 'gas';
      this.persist();
    }
  }

  private loadOrInit(): PersistedState {
    const envAdminPass = String(process.env.PINTU_BOOTSTRAP_ADMIN_PASSWORD || '').trim();
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed?.snapshot?.users && parsed?.credentials) {
          if (!Array.isArray(parsed.snapshot.pemeliharaanKendaraan)) {
            parsed.snapshot.pemeliharaanKendaraan = createKanwilSeedData().pemeliharaanKendaraan;
          }
          if (!Array.isArray(parsed.snapshot.pengajuanLembur)) {
            parsed.snapshot.pengajuanLembur = createKanwilSeedData().pengajuanLembur;
          }
          if (!Array.isArray(parsed.snapshot.revisiBelanja)) {
            parsed.snapshot.revisiBelanja = createKanwilSeedData().revisiBelanja || [];
          }
          if (!Array.isArray(parsed.snapshot.paguDokumen)) {
            parsed.snapshot.paguDokumen = [];
          }
          if (!Array.isArray(parsed.snapshot.paguBelanja)) {
            parsed.snapshot.paguBelanja = [];
          }
          const docIds = new Set(parsed.snapshot.paguDokumen.map((d) => d.dokumenId));
          const remainingRencana: RencanaBelanja[] = [];
          const existingPaguIds = new Set(parsed.snapshot.paguBelanja.map((p) => p.paguId));
          for (const r of parsed.snapshot.rencanaBelanja || []) {
            const isFa =
              r.sourceType === 'fa-detail-16' ||
              Boolean(r.batchId && (r.batchId.startsWith('PAGU-DOC-') || docIds.has(r.batchId)));
            if (isFa) {
              if (!existingPaguIds.has(r.rencanaId)) {
                parsed.snapshot.paguBelanja.push({
                  paguId: r.rencanaId,
                  tahun: r.tahun,
                  triwulan: r.triwulan,
                  bulan: r.bulan,
                  unitId: r.unitId,
                  jenisBelanja: r.jenisBelanja,
                  akunBelanja: r.akunBelanja,
                  uraian: r.uraian,
                  pagu: r.pagu,
                  tanggalDokumen: r.tanggalDokumen,
                  nomorDokumen: r.nomorDokumen,
                  batchId: r.batchId,
                  sourceType: 'fa-detail-16',
                  updatedAt: r.updatedAt,
                });
                existingPaguIds.add(r.rencanaId);
              }
            } else {
              remainingRencana.push(r);
            }
          }
          parsed.snapshot.rencanaBelanja = remainingRencana;
          if (!parsed.snapshot.config.defaultPaguByYear || typeof parsed.snapshot.config.defaultPaguByYear !== 'object') {
            parsed.snapshot.config.defaultPaguByYear = {};
          }
          if (!Array.isArray(parsed.snapshot.dataPegawai)) {
            parsed.snapshot.dataPegawai = [];
          }
          if (!Array.isArray(parsed.snapshot.sipLaptop)) {
            parsed.snapshot.sipLaptop = [];
          }
          if (!Array.isArray(parsed.snapshot.helpdeskSarpras)) {
            parsed.snapshot.helpdeskSarpras = [];
          }
          if (!Array.isArray(parsed.snapshot.pengumuman)) {
            parsed.snapshot.pengumuman = [];
          }
          if (!Array.isArray(parsed.snapshot.config.kinerjaLinks)) {
            parsed.snapshot.config.kinerjaLinks = [];
          }
          if (!Array.isArray(parsed.snapshot.config.nkoRecords)) {
            parsed.snapshot.config.nkoRecords = [];
          }
          if (!Array.isArray(parsed.snapshot.config.mtlDamsRecords)) {
            parsed.snapshot.config.mtlDamsRecords = [];
          }
          if (!Array.isArray(parsed.snapshot.config.mtlDkroRecords)) {
            parsed.snapshot.config.mtlDkroRecords = [];
          }
          if (!Array.isArray(parsed.snapshot.config.prestasiUnitRecords)) {
            parsed.snapshot.config.prestasiUnitRecords = [];
          }
          if (!Array.isArray(parsed.snapshot.config.mediaBeritaRecords)) {
            parsed.snapshot.config.mediaBeritaRecords = [];
          }
          if (!Array.isArray(parsed.snapshot.config.kontenRencanaRecords)) {
            parsed.snapshot.config.kontenRencanaRecords = [];
          }
          if (!Array.isArray(parsed.snapshot.config.googleAlertsRssFeeds)) {
            parsed.snapshot.config.googleAlertsRssFeeds = [];
          }
          parsed.snapshot.config.mediaAiNarratives = sanitizeMediaAiNarrativesMap(
            parsed.snapshot.config.mediaAiNarratives,
          );
          if (Array.isArray(parsed.snapshot.users)) {
            for (const u of parsed.snapshot.users) {
              u.roles = normalizeUserRolesList(u.roles, ['Pegawai']);
              if (Array.isArray(u.availableRoles)) {
                u.availableRoles = normalizeUserRolesList(u.availableRoles, u.roles);
              }
              if (u.jenisKepegawaian !== 'ASN' && u.jenisKepegawaian !== 'Non-ASN / Honorer') {
                const digits = String(u.nip || '').trim().replace(/^'+/, '').replace(/[\s.\-/]/g, '');
                u.jenisKepegawaian = /^\d{15,24}$/.test(digits) ? 'ASN' : 'Non-ASN / Honorer';
              }
            }
          }
          if (Array.isArray(parsed.snapshot.notifications)) {
            for (const n of parsed.snapshot.notifications) {
              if (Array.isArray(n.targetRoles)) {
                n.targetRoles = normalizeUserRolesList(n.targetRoles, []);
              }
            }
          }
          if (!Array.isArray(parsed.pushSubscriptions)) {
            parsed.pushSubscriptions = [];
          } else {
            for (const s of parsed.pushSubscriptions) {
              if (Array.isArray(s.roles)) {
                const normalized = normalizeUserRolesList(s.roles, ['Pegawai']);
                s.roles = [normalized[0] || 'Pegawai'];
              }
            }
          }
          if (!Array.isArray(parsed.agendaReminderKeys)) {
            parsed.agendaReminderKeys = [];
          }
          if (envAdminPass.length >= 6) {
            const adminUser =
              parsed.snapshot.users.find((u) => u.userId === 'USR-01') ||
              parsed.snapshot.users.find((u) => u.roles.includes('Admin'));
            if (adminUser) {
              const adminSalt = crypto.randomBytes(16).toString('hex');
              parsed.credentials[adminUser.userId] = {
                userId: adminUser.userId,
                salt: adminSalt,
                hash: hashPassword(envAdminPass, adminSalt),
              };
            }
          }
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
    const seed = createKanwilSeedData();
    const envDemoPass = String(process.env.PINTU_UAT_DEMO_PASSWORD || '').trim();
    const credentials: Record<string, StoredCredential> = {};
    for (const user of seed.users) {
      const salt = crypto.randomBytes(16).toString('hex');
      let hash = '';
      if (user.userId === 'USR-01' && envAdminPass.length >= 6) {
        hash = hashPassword(envAdminPass, salt);
      } else if (envDemoPass.length >= 6) {
        hash = hashPassword(envDemoPass, salt);
      }
      credentials[user.userId] = {
        userId: user.userId,
        salt,
        hash,
      };
    }
    const initial: PersistedState = {
      snapshot: seed,
      credentials,
      pushSubscriptions: [],
      agendaReminderKeys: [],
    };
    this.saveToDisk(initial);
    return initial;
  }

  private hasInitialAdminSetupPending(): boolean {
    if (String(process.env.PINTU_BOOTSTRAP_ADMIN_PASSWORD || '').trim().length >= 6) {
      return false;
    }
    const adminUser =
      this.state.snapshot.users.find((u) => u.userId === 'USR-01') ||
      this.state.snapshot.users.find((u) => u.roles.includes('Admin'));
    if (!adminUser) return false;
    const cred = this.state.credentials[adminUser.userId];
    return !cred || !cred.hash;
  }

  private saveToDisk(data: PersistedState): void {
    try {
      fs.writeFileSync(STORE_FILE, JSON.stringify(data), 'utf-8');
    } catch {
      // Ignore read-only filesystem errors if any
    }
  }

  private persist(): void {
    this.state.snapshot.lastSyncedAt = new Date().toISOString();
    this.saveToDisk(this.state);
  }

  public getConfig(): AppConfiguration {
    return this.state.snapshot.config;
  }

  public signToken(user: UserAccount): string {
    const payload = {
      userId: user.userId,
      username: user.username,
      roles: user.roles,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  private signRoleSelectionToken(user: UserAccount): string {
    const payload = {
      userId: user.userId,
      purpose: 'role_select',
      exp: Date.now() + 5 * 60 * 1000,
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyRoleSelectionToken(token?: string): UserAccount | null {
    if (!token || !token.includes('.')) return null;
    const [encoded, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    if (!constantTimeEqualStr(sig, expected)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
        userId: string;
        purpose?: string;
        exp: number;
      };
      if (parsed.purpose !== 'role_select') return null;
      if (!parsed.exp || Date.now() > parsed.exp) return null;
      const user = this.state.snapshot.users.find((u) => u.userId === parsed.userId);
      if (!user || user.statusAkun !== 'Aktif') return null;
      return user;
    } catch {
      return null;
    }
  }

  public verifyToken(token?: string): UserAccount | null {
    if (!token || !token.includes('.')) return null;
    const [encoded, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    if (!constantTimeEqualStr(sig, expected)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
        userId: string;
        purpose?: string;
        roles?: UserRole[];
        exp: number;
      };
      if (parsed.purpose === 'role_select') return null;
      if (!parsed.exp || Date.now() > parsed.exp) return null;
      const user = this.state.snapshot.users.find((u) => u.userId === parsed.userId);
      if (!user || user.statusAkun !== 'Aktif') return null;
      const scopedRoles = Array.isArray(parsed.roles)
        ? normalizeUserRolesList(parsed.roles, []).filter((r) => user.roles.includes(r))
        : [];
      const fallbackRole = user.roles[0] || 'Pegawai';
      return scopedRoles.length > 0
        ? { ...user, roles: [scopedRoles[0]], availableRoles: [...user.roles] }
        : { ...user, roles: [fallbackRole], availableRoles: [...user.roles] };
    } catch {
      return null;
    }
  }

  private addAudit(actor: { userId: string; nama: string }, moduleName: string, action: string, targetId: string, summary: string): void {
    this.state.snapshot.auditLogs.unshift({
      logId: `LOG-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      timestamp: new Date().toISOString(),
      actorId: actor.userId,
      actorName: actor.nama,
      module: moduleName,
      action,
      targetId,
      summary,
    });
    if (this.state.snapshot.auditLogs.length > 500) {
      this.state.snapshot.auditLogs.length = 500;
    }
  }

  private addAuthLog(username: string, event: string, success: boolean, note: string): void {
    this.state.snapshot.authLogs.unshift({
      authId: `AUTH-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      timestamp: new Date().toISOString(),
      username,
      event,
      success,
      note,
    });
    if (this.state.snapshot.authLogs.length > 300) {
      this.state.snapshot.authLogs.length = 300;
    }
  }

  private addNotification(
    targetRoles: UserRole[],
    title: string,
    message: string,
    targetTab: MenuId,
    targetRecordId?: string,
    targetUserId?: string,
  ): void {
    const notifId = `NTF-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const createdAt = new Date().toISOString();
    this.state.snapshot.notifications.unshift({
      notifId,
      targetRoles,
      targetUserId,
      title,
      message,
      targetTab,
      targetRecordId,
      isReadBy: [],
      createdAt,
    });
    if (this.state.snapshot.notifications.length > 150) {
      this.state.snapshot.notifications.length = 150;
    }
    this.pendingPushQueue.push({
      notifId,
      targetRoles: [...targetRoles],
      targetUserId: targetUserId || undefined,
      excludeUserId: this.activePushActorId || undefined,
      title,
      message,
      targetTab,
      targetRecordId: targetRecordId || undefined,
      createdAt,
    });
  }

  public getActivePushSubscriptions(): StoredPushSubscription[] {
    if (!Array.isArray(this.state.pushSubscriptions)) {
      this.state.pushSubscriptions = [];
    }
    return this.state.pushSubscriptions
      .filter((s) => s && s.isActive !== false && Boolean(s.endpoint && s.p256dh && s.auth))
      .map((s) => ({ ...s, roles: [...(s.roles || [])] }));
  }

  public consumePendingPushBundle(): PushDispatchBundle | null {
    if (this.pendingPushQueue.length === 0) return null;
    const items = this.pendingPushQueue.splice(0, this.pendingPushQueue.length);
    return {
      items,
      subscriptions: this.getActivePushSubscriptions(),
    };
  }

  public consumePendingEmails(): EmailDispatchItem[] {
    if (this.pendingEmailQueue.length === 0) return [];
    return this.pendingEmailQueue.splice(0, this.pendingEmailQueue.length);
  }

  public recordEmailDeliveryResult(item: EmailDispatchItem, result: EmailSendResult): void {
    const targetEmail = String(result.to || item.to || '').trim().toLowerCase();
    const userId = String(item.meta?.userId || '').trim();
    const username = String(item.meta?.username || targetEmail || '-').trim();
    const nama = String(item.meta?.nama || username).trim();

    if (item.kind === 'reset_password') {
      if (result.sent) {
        const note = `Kode reset dikirim via Gmail SMTP ke ${targetEmail}`;
        this.addNotification(
          ['Admin'],
          'Permintaan Reset Kata Sandi',
          `${nama} (${targetEmail}) meminta reset kata sandi. Kode verifikasi telah dikirim melalui Gmail SMTP.`,
          'pengaturan',
          userId || undefined,
        );
        this.addAuthLog(username, 'RESET_REQUEST', true, note);
        this.addAudit({ userId: userId || 'SYSTEM', nama }, 'Users', 'RESET_REQUEST', userId || '-', note);
      } else {
        if (userId && this.state.credentials[userId]) {
          delete this.state.credentials[userId].resetCode;
          delete this.state.credentials[userId].resetSalt;
          delete this.state.credentials[userId].resetExpiry;
        }
        const reason = result.error || result.skippedReason || 'Gagal mengirim email via Gmail SMTP.';
        const note = `Gagal kirim email reset via Gmail SMTP ke ${targetEmail}: ${reason}`;
        this.addNotification(
          ['Admin'],
          'Gagal Kirim Email Reset Password',
          `Permintaan reset ${nama} (${targetEmail}) gagal dikirim via Gmail SMTP: ${reason}`,
          'pengaturan',
          userId || undefined,
        );
        this.addAuthLog(username, 'RESET_MAIL_FAILED', false, note);
        this.addAudit({ userId: userId || 'SYSTEM', nama }, 'Users', 'RESET_MAIL_FAILED', userId || '-', note);
      }
      this.persist();
      return;
    }

    if (item.kind === 'account_approved') {
      if (result.sent) {
        const note = `Email persetujuan akun terkirim via Gmail SMTP ke ${targetEmail}`;
        this.addAuthLog(username, 'ACCOUNT_APPROVED_MAIL', true, note);
        this.addAudit({ userId: userId || 'SYSTEM', nama }, 'Users', 'APPROVE_MAIL_SENT', userId || '-', note);
      } else {
        const reason = result.error || result.skippedReason || 'Gagal mengirim email via Gmail SMTP.';
        const note = `Email persetujuan akun gagal dikirim ke ${targetEmail}: ${reason}`;
        this.addAuthLog(username, 'ACCOUNT_APPROVED_MAIL_FAILED', false, note);
        this.addAudit({ userId: userId || 'SYSTEM', nama }, 'Users', 'APPROVE_MAIL_FAILED', userId || '-', note);
      }
      this.persist();
    }
  }

  public applyAutoRssSyncResult(
    newRecords: MediaBeritaRecord[],
    nextSyncCfg: MediaRssAutoSyncConfig,
    actor?: { userId: string; nama: string },
  ): { addedCount: number; mediaRssAutoSync: MediaRssAutoSyncConfig } {
    const cleanSync = sanitizeMediaRssAutoSyncConfig(nextSyncCfg);
    const existing = Array.isArray(this.state.snapshot.config.mediaBeritaRecords)
      ? this.state.snapshot.config.mediaBeritaRecords
      : [];
    const merged = sanitizeMediaBeritaRecords([...newRecords, ...existing]);
    const addedCount = Math.max(0, merged.length - existing.length);

    this.state.snapshot.config = {
      ...this.state.snapshot.config,
      mediaBeritaRecords: merged,
      mediaRssAutoSync: cleanSync,
    };

    const newHighRisk = newRecords.filter(
      (b) => b.sentimenFinal === 'Negatif' && b.tingkatRisiko === 'Tinggi',
    );
    if (newHighRisk.length > 0) {
      const first = newHighRisk[0];
      const title =
        newHighRisk.length === 1
          ? 'Peringatan Berita Negatif Risiko Tinggi'
          : `${newHighRisk.length} Berita Negatif Risiko Tinggi Terdeteksi`;
      const message =
        newHighRisk.length === 1
          ? `${first.sumberMedia}: "${first.judul.slice(0, 140)}"`
          : `Contoh: ${first.sumberMedia} — "${first.judul.slice(0, 110)}" (+${newHighRisk.length - 1} berita lainnya).`;
      this.addNotification(['Pimpinan Tingkat 1', 'Pimpinan Tingkat 2'], title, message, 'ruang-pimpinan', first.id);
      this.addNotification(['Pelaksana TURT'], title, message, 'analisis-media', first.id);
    }

    if (addedCount > 0) {
      this.addAudit(
        {
          userId: actor?.userId || 'SYSTEM-RSS',
          nama: actor?.nama || 'Penarik RSS Otomatis',
        },
        'AnalisisMedia',
        'CREATE',
        newRecords[0]?.id || 'RSS-SYNC',
        `Penarikan RSS otomatis menambahkan ${addedCount} berita baru.`,
      );
    }

    this.persist();
    return { addedCount, mediaRssAutoSync: cleanSync };
  }

  public saveMediaAiNarrative(
    rawNarrative: MediaAiNarrativeRecord,
    actor?: { userId: string; nama: string },
  ): Record<string, MediaAiNarrativeRecord> {
    const clean = sanitizeMediaAiNarrativeRecord(rawNarrative);
    if (!clean) {
      throw new Error('Data Narasi AI tidak valid.');
    }
    const existing = sanitizeMediaAiNarrativesMap(this.state.snapshot.config.mediaAiNarratives);
    const merged = sanitizeMediaAiNarrativesMap({
      ...existing,
      [clean.monthKey]: clean,
    });
    this.state.snapshot.config = {
      ...this.state.snapshot.config,
      mediaAiNarratives: merged,
    };
    this.addAudit(
      {
        userId: actor?.userId || 'SYSTEM-AI',
        nama: actor?.nama || clean.generatedBy || 'Admin / Pelaksana TURT',
      },
      'Config',
      'UPDATE',
      `MEDIA_AI_NARRATIVE_${clean.monthKey}`,
      `Penyusunan Narasi Analisis Sentimen AI (${clean.monthKey}, ${clean.sourceBeritaCount} berita).`,
    );
    this.persist();
    return merged;
  }

  public deactivatePushEndpoints(endpoints: string[]): number {
    if (!Array.isArray(endpoints) || endpoints.length === 0) return 0;
    if (!Array.isArray(this.state.pushSubscriptions)) return 0;
    const nowIso = new Date().toISOString();
    let count = 0;
    for (const sub of this.state.pushSubscriptions) {
      if (endpoints.includes(sub.endpoint) && sub.isActive !== false) {
        sub.isActive = false;
        sub.updatedAt = nowIso;
        count += 1;
      }
    }
    if (count > 0) this.saveToDisk(this.state);
    return count;
  }

  public savePushSubscription(actor: UserAccount, payload: Record<string, unknown>): Record<string, unknown> {
    const endpoint = String(payload.endpoint || '').trim();
    const rawKeys = (payload.keys && typeof payload.keys === 'object' ? payload.keys : {}) as Record<string, unknown>;
    const p256dh = String(payload.p256dh || rawKeys.p256dh || '').trim();
    const auth = String(payload.auth || rawKeys.auth || '').trim();
    if (!isValidPushEndpointUrl(endpoint) || !p256dh || !auth) {
      throw new Error('Data langganan Web Push (endpoint HTTPS dan keys) tidak valid.');
    }
    const deviceLabel = String(payload.deviceLabel || 'Browser/PWA').trim().slice(0, 120);
    const activeRole = normalizeUserRoleValue(
      Array.isArray(actor.roles) && actor.roles.length > 0 ? actor.roles[0] : 'Pegawai',
    );
    const activeRoles: UserRole[] = [activeRole];
    const nowIso = new Date().toISOString();
    if (!Array.isArray(this.state.pushSubscriptions)) {
      this.state.pushSubscriptions = [];
    }
    const rawPrefs =
      payload.prefs && typeof payload.prefs === 'object'
        ? (payload.prefs as Record<string, unknown>)
        : null;
    const sanitizePrefs = (
      input: Record<string, unknown>,
      fallback?: { agenda?: boolean; usulan?: boolean; pengumuman?: boolean },
    ) => ({
      agenda: typeof input.agenda === 'boolean' ? input.agenda : fallback?.agenda ?? true,
      usulan: typeof input.usulan === 'boolean' ? input.usulan : fallback?.usulan ?? true,
      pengumuman:
        typeof input.pengumuman === 'boolean' ? input.pengumuman : fallback?.pengumuman ?? true,
    });
    const existing = this.state.pushSubscriptions.find((s) => s.endpoint === endpoint);
    if (existing) {
      existing.userId = actor.userId;
      existing.unitId = actor.unitId || '';
      existing.roles = activeRoles;
      existing.p256dh = p256dh;
      existing.auth = auth;
      existing.deviceLabel = deviceLabel;
      if (rawPrefs) {
        existing.prefs = sanitizePrefs(rawPrefs, existing.prefs);
      } else if (!existing.prefs) {
        existing.prefs = { agenda: true, usulan: true, pengumuman: true };
      }
      existing.isActive = true;
      existing.updatedAt = nowIso;
      this.saveToDisk(this.state);
      return {
        subId: existing.subId,
        userId: existing.userId,
        roles: [...existing.roles],
        activeRole,
        prefs: existing.prefs,
        isActive: true,
        updatedAt: nowIso,
      };
    }
    const nextPrefs = rawPrefs
      ? sanitizePrefs(rawPrefs)
      : { agenda: true, usulan: true, pengumuman: true };
    const rec: StoredPushSubscription = {
      subId: `PSUB-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId: actor.userId,
      unitId: actor.unitId || '',
      roles: activeRoles,
      endpoint,
      p256dh,
      auth,
      deviceLabel,
      prefs: nextPrefs,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.state.pushSubscriptions.push(rec);
    this.saveToDisk(this.state);
    return {
      subId: rec.subId,
      userId: rec.userId,
      roles: [...rec.roles],
      activeRole,
      prefs: rec.prefs,
      isActive: true,
      updatedAt: nowIso,
    };
  }

  private syncPushEndpointOnAuth(sessionUser: UserAccount, payload: Record<string, unknown>): void {
    const pushSubObj =
      payload.pushSub && typeof payload.pushSub === 'object'
        ? (payload.pushSub as Record<string, unknown>)
        : null;
    const endpoint = String(payload.pushEndpoint || pushSubObj?.endpoint || '').trim();
    if (!endpoint || !isValidPushEndpointUrl(endpoint)) return;

    if (pushSubObj && pushSubObj.p256dh && pushSubObj.auth) {
      try {
        this.savePushSubscription(sessionUser, {
          endpoint,
          p256dh: pushSubObj.p256dh,
          auth: pushSubObj.auth,
          deviceLabel: pushSubObj.deviceLabel,
        });
        return;
      } catch {
        // Fall through to rebind existing endpoint if present
      }
    }

    if (!Array.isArray(this.state.pushSubscriptions)) return;
    const activeRole = normalizeUserRoleValue(
      Array.isArray(sessionUser.roles) && sessionUser.roles.length > 0 ? sessionUser.roles[0] : 'Pegawai',
    );
    const nowIso = new Date().toISOString();
    const existing = this.state.pushSubscriptions.find((s) => s.endpoint === endpoint);
    if (existing) {
      existing.userId = sessionUser.userId;
      existing.unitId = sessionUser.unitId || '';
      existing.roles = [activeRole];
      existing.isActive = true;
      existing.updatedAt = nowIso;
    }
  }

  public removePushSubscription(actor: UserAccount | null, endpoint: string): boolean {
    const clean = String(endpoint || '').trim();
    if (!clean || !Array.isArray(this.state.pushSubscriptions)) return false;
    let changed = false;
    const nowIso = new Date().toISOString();
    for (const sub of this.state.pushSubscriptions) {
      if (sub.endpoint !== clean) continue;
      if (actor && sub.userId !== actor.userId) continue;
      if (sub.isActive !== false) {
        sub.isActive = false;
        sub.updatedAt = nowIso;
        changed = true;
      }
    }
    if (changed) this.saveToDisk(this.state);
    return changed;
  }

  public collectPendingAgendaReminders(): PushDispatchBundle {
    const wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const todayWib = wibNow.toISOString().slice(0, 10);
    const tomorrowWib = new Date(new Date(`${todayWib}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
    const wibMinutesNow = wibNow.getUTCHours() * 60 + wibNow.getUTCMinutes();

    if (!Array.isArray(this.state.agendaReminderKeys)) {
      this.state.agendaReminderKeys = [];
    }
    const sentSet = new Set(this.state.agendaReminderKeys);
    const unitMap = new Map(this.state.snapshot.unitKerja.map((u) => [u.unitId, u]));
    const items: PushDispatchItem[] = [];
    const nowIso = new Date().toISOString();

    for (const ag of this.state.snapshot.agenda) {
      if (!ag || ag.status === 'Dibatalkan' || ag.status === 'Ditunda') continue;
      const agDate = String(ag.tanggal || '').slice(0, 10);
      if (agDate !== todayWib && agDate !== tomorrowWib) continue;

      const unitInfo = unitMap.get(String(ag.pimpinanId || '')) || unitMap.get(String(ag.unitId || ''));
      const isEselon1 =
        (unitInfo && Number(unitInfo.tingkatPimpinan) === 1) ||
        String(ag.pimpinanId || '').includes('KANWIL') ||
        String(ag.namaPimpinan || '').toLowerCase().includes('kepala kantor wilayah');

      const targetRoles: string[] = isEselon1
        ? ['Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 1']
        : ['Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 2'];
      const unitScopedRoles = isEselon1
        ? []
        : ['Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 2'];
      const scopedUnitIds = [ag.unitId, ag.delegasiUnitId].filter(Boolean).map(String);

      const needsVehicle = Boolean(ag.butuhMobil || ag.peminjamanMobilId);
      if (needsVehicle) {
        targetRoles.push('Pelaksana TURT');
      }

      const jamMulai = String(ag.jamMulai || '08:00').slice(0, 5);
      const jamSelesai = String(ag.jamSelesai || '').slice(0, 5);
      const lokasiStr = String(ag.lokasi || '-');

      if (agDate === tomorrowWib && wibMinutesNow >= 16 * 60) {
        const h1Key = `${ag.agendaId}_H1`;
        if (!sentSet.has(h1Key)) {
          sentSet.add(h1Key);
          this.state.agendaReminderKeys.push(h1Key);
          items.push({
            notifId: `REM-${h1Key}`,
            targetRoles: [...targetRoles],
            unitScopedRoles: [...unitScopedRoles],
            scopedUnitIds: [...scopedUnitIds],
            title: 'Pengingat H-1 Agenda Pimpinan',
            message: `Besok (${tomorrowWib}) ${jamMulai} WIB: ${ag.judul} · ${lokasiStr}${needsVehicle ? ' (Perlu Armada Dinas)' : ''}`,
            targetTab: 'dashboard',
            targetRecordId: ag.agendaId,
            tag: `agenda-h1-${ag.agendaId}`,
            createdAt: nowIso,
          });
        }
      }

      if (agDate === todayWib) {
        const startMin = toMinutes(jamMulai);
        const diffMin = startMin - wibMinutesNow;
        if (diffMin >= 25 && diffMin <= 65) {
          const preKey = `${ag.agendaId}_PRE`;
          if (!sentSet.has(preKey)) {
            sentSet.add(preKey);
            this.state.agendaReminderKeys.push(preKey);
            items.push({
              notifId: `REM-${preKey}`,
              targetRoles: [...targetRoles],
              unitScopedRoles: [...unitScopedRoles],
              scopedUnitIds: [...scopedUnitIds],
              title: `Agenda Pimpinan ${diffMin} Menit Lagi`,
              message: `${jamMulai}${jamSelesai ? `–${jamSelesai}` : ''} WIB: ${ag.judul} · ${lokasiStr}${needsVehicle ? ' (Siapkan Armada Dinas)' : ''}`,
              targetTab: 'dashboard',
              targetRecordId: ag.agendaId,
              tag: `agenda-pre-${ag.agendaId}`,
              createdAt: nowIso,
            });
          }
        }
      }
    }

    const expiryItems = this.collectPendingExpiryReminders(todayWib, sentSet, nowIso);
    items.push(...expiryItems);

    const helpdeskItems = this.collectPendingHelpdeskReminders(todayWib, sentSet, nowIso);
    items.push(...helpdeskItems);

    if (this.state.agendaReminderKeys.length > 1500) {
      this.state.agendaReminderKeys = this.state.agendaReminderKeys.slice(-1500);
    }
    if (items.length > 0) {
      this.saveToDisk(this.state);
    }

    return {
      items,
      subscriptions: items.length > 0 ? this.getActivePushSubscriptions() : [],
    };
  }

  private collectPendingExpiryReminders(
    todayWib: string,
    sentSet: Set<string>,
    nowIso: string,
  ): PushDispatchItem[] {
    interface PendingExpiryCandidate {
      remKey: string;
      urgencyRank: number;
      sortWeight: number;
      title: string;
      message: string;
      shortSummary: string;
      targetTab: MenuId;
      targetRecordId: string;
      tag: string;
    }

    const candidates: PendingExpiryCandidate[] = [];
    const monthKey = todayWib.slice(0, 7);
    const expiryTargetRoles: UserRole[] = ['Admin', 'Pelaksana TURT'];

    const enqueueCandidate = (item: PendingExpiryCandidate) => {
      if (sentSet.has(item.remKey)) return;
      sentSet.add(item.remKey);
      this.state.agendaReminderKeys?.push(item.remKey);
      candidates.push(item);
    };

    // 1. SIP Laptop (Aktif <= 30 hari / lewat batas)
    for (const sip of this.state.snapshot.sipLaptop || []) {
      if (!sip || sip.status !== 'Aktif' || !sip.tanggalBerakhir) continue;
      const daysLeft = diffDaysIsoServer(todayWib, sip.tanggalBerakhir);
      if (daysLeft === null || daysLeft > 30) continue;
      const tier = daysLeft < 0 ? `OVR_${monthKey}` : daysLeft === 0 ? 'D0' : daysLeft <= 7 ? 'S7' : 'M30';
      const statusTxt = formatExpiryDaysText(daysLeft);
      const label = `${sip.namaLaptop}${sip.nomorSip ? ` · ${sip.nomorSip}` : ''}`;
      enqueueCandidate({
        remKey: `EXP_SIP_${sip.sipId}_${tier}`,
        urgencyRank: daysLeft < 0 ? 0 : daysLeft <= 7 ? 1 : 2,
        sortWeight: daysLeft,
        title: 'Pengingat Masa Berlaku · SIP Laptop',
        message: `${label} (${sip.namaPeminjam}): ${statusTxt} (batas ${sip.tanggalBerakhir}).`,
        shortSummary: `SIP Laptop ${sip.namaLaptop} (${statusTxt})`,
        targetTab: 'peminjaman',
        targetRecordId: sip.sipId,
        tag: `exp-sip-${sip.sipId}`,
      });
    }

    // 2. Rumah Dinas (Aktif <= 45 hari / lewat batas)
    for (const h of this.state.snapshot.hunianRumdin || []) {
      if (!h || h.status !== 'Aktif') continue;
      const expiryDate = String(h.sipBerlakuSampai || h.tanggalKeluar || '').trim().slice(0, 10);
      const daysLeft = diffDaysIsoServer(todayWib, expiryDate);
      if (daysLeft === null || daysLeft > 45) continue;
      const tier = daysLeft < 0 ? `OVR_${monthKey}` : daysLeft === 0 ? 'D0' : daysLeft <= 7 ? 'S7' : 'M45';
      const statusTxt = formatExpiryDaysText(daysLeft);
      const label = `${h.namaRumah}${h.nomorSip ? ` · ${h.nomorSip}` : ''}`;
      enqueueCandidate({
        remKey: `EXP_RUMDIN_${h.hunianId}_${tier}`,
        urgencyRank: daysLeft < 0 ? 0 : daysLeft <= 7 ? 1 : 2,
        sortWeight: daysLeft,
        title: 'Pengingat Masa Berlaku · Rumah Dinas',
        message: `${label} (${h.namaPenghuni}): ${statusTxt} (s.d. ${expiryDate}).`,
        shortSummary: `Rumah Dinas ${h.namaRumah} (${statusTxt})`,
        targetTab: 'rumah-dinas',
        targetRecordId: h.hunianId,
        tag: `exp-rumdin-${h.hunianId}`,
      });
    }

    // 3. Penunjukan Plh/Plt aktif berakhir dalam 0..3 hari
    for (const plh of this.state.snapshot.penunjukanPlh || []) {
      if (!plh || !plh.tanggalMulai || !plh.tanggalSelesai) continue;
      const tglMulai = String(plh.tanggalMulai).slice(0, 10);
      const tglSelesai = String(plh.tanggalSelesai).slice(0, 10);
      if (tglMulai > todayWib) continue;
      const daysLeft = diffDaysIsoServer(todayWib, tglSelesai);
      if (daysLeft === null || daysLeft < 0 || daysLeft > 3) continue;
      const tier = daysLeft === 0 ? 'D0' : 'S3';
      const statusTxt = formatExpiryDaysText(daysLeft);
      enqueueCandidate({
        remKey: `EXP_PLH_${plh.plhId}_${tier}`,
        urgencyRank: 1,
        sortWeight: daysLeft,
        title: `Pengingat Masa Berlaku · ${plh.jenis || 'Plh/Plt'}`,
        message: `${plh.jenis || 'Plh'} ${plh.jabatanDefinitif} (${plh.namaPejabatPlh}): ${statusTxt} (selesai ${tglSelesai}).`,
        shortSummary: `${plh.jenis || 'Plh'} ${plh.jabatanDefinitif} (${statusTxt})`,
        targetTab: 'dashboard',
        targetRecordId: plh.plhId,
        tag: `exp-plh-${plh.plhId}`,
      });
    }

    // 4. Kendaraan Dinas: Servis Berkala (<= 1000 km) & Pajak/KIR (<= 30 hari)
    const maintLogs = this.state.snapshot.pemeliharaanKendaraan || [];
    const loans = this.state.snapshot.peminjaman || [];
    for (const veh of this.state.snapshot.kendaraan || []) {
      const vehLogs = maintLogs
        .filter((m) => m.kendaraanId === veh.kendaraanId)
        .sort((a, b) => `${b.tanggal}${b.createdAt}`.localeCompare(`${a.tanggal}${a.createdAt}`));
      if (vehLogs.length === 0) continue;

      const latestNextService = vehLogs.find((m) => Number(m.servisBerikutnyaKm) > 0);
      if (latestNextService && Number(latestNextService.servisBerikutnyaKm) > 0) {
        const targetKm = Number(latestNextService.servisBerikutnyaKm);
        const maxLogKm = Math.max(0, ...vehLogs.map((m) => Number(m.odometerKm) || 0));
        const maxLoanKm = Math.max(
          0,
          ...loans
            .filter((p) => p.jenisAset === 'Kendaraan' && p.asetId === veh.kendaraanId)
            .map((p) => Number(p.kmAkhir) || 0),
        );
        const currentKm = Math.max(maxLogKm, maxLoanKm);
        if (currentKm > 0) {
          const remainingKm = targetKm - currentKm;
          if (remainingKm <= 1000) {
            const tier = remainingKm <= 0 ? `KMOVR_${monthKey}` : remainingKm <= 300 ? 'KM300' : 'KM1000';
            const statusTxt =
              remainingKm <= 0
                ? `lewat ${Math.abs(remainingKm).toLocaleString('id-ID')} km`
                : `sisa ${remainingKm.toLocaleString('id-ID')} km`;
            enqueueCandidate({
              remKey: `EXP_VEH_SRV_${veh.kendaraanId}_${tier}`,
              urgencyRank: remainingKm <= 0 ? 0 : remainingKm <= 300 ? 1 : 2,
              sortWeight: remainingKm <= 0 ? -5 : remainingKm <= 300 ? 2 : 12,
              title: 'Pengingat Servis Berkala · Kendaraan',
              message: `${veh.merkJenis} (${veh.nopol}): ${statusTxt} menuju target ${targetKm.toLocaleString('id-ID')} km (odometer ${currentKm.toLocaleString('id-ID')} km).`,
              shortSummary: `Servis ${veh.nopol} (${statusTxt})`,
              targetTab: 'peminjaman',
              targetRecordId: veh.kendaraanId,
              tag: `exp-veh-srv-${veh.kendaraanId}`,
            });
          }
        }
      }

      const latestTax = vehLogs.find(
        (m) => m.jenisKegiatan === 'Pajak / KIR' && ISO_DATE_RE.test(String(m.tanggal || '').slice(0, 10)),
      );
      if (latestTax) {
        const nextDue = addDaysIsoServer(String(latestTax.tanggal).slice(0, 10), 365);
        const daysLeft = diffDaysIsoServer(todayWib, nextDue);
        if (daysLeft !== null && daysLeft <= 30) {
          const tier = daysLeft < 0 ? `OVR_${monthKey}` : daysLeft === 0 ? 'D0' : daysLeft <= 7 ? 'S7' : 'M30';
          const statusTxt = formatExpiryDaysText(daysLeft);
          enqueueCandidate({
            remKey: `EXP_VEH_TAX_${veh.kendaraanId}_${tier}`,
            urgencyRank: daysLeft < 0 ? 0 : daysLeft <= 7 ? 1 : 2,
            sortWeight: daysLeft,
            title: 'Pengingat Pajak / KIR · Kendaraan',
            message: `${veh.merkJenis} (${veh.nopol}): ${statusTxt} (jatuh tempo ${nextDue}).`,
            shortSummary: `Pajak/KIR ${veh.nopol} (${statusTxt})`,
            targetTab: 'peminjaman',
            targetRecordId: veh.kendaraanId,
            tag: `exp-veh-tax-${veh.kendaraanId}`,
          });
        }
      }
    }

    if (candidates.length === 0) return [];

    candidates.sort((a, b) => a.urgencyRank - b.urgencyRank || a.sortWeight - b.sortWeight);

    if (candidates.length <= 2) {
      return candidates.map((c) => ({
        notifId: `REM-${c.remKey}`,
        targetRoles: [...expiryTargetRoles],
        unitScopedRoles: [],
        scopedUnitIds: [],
        title: c.title,
        message: c.message,
        targetTab: c.targetTab,
        targetRecordId: c.targetRecordId,
        tag: c.tag,
        createdAt: nowIso,
      }));
    }

    const preview = candidates
      .slice(0, 2)
      .map((c) => c.shortSummary)
      .join('; ');
    return [
      {
        notifId: `REM-EXP-BATCH-${todayWib}-${candidates.length}`,
        targetRoles: [...expiryTargetRoles],
        unitScopedRoles: [],
        scopedUnitIds: [],
        title: `${candidates.length} Pengingat Masa Berlaku Dokumen & Kendaraan`,
        message: `${preview} (+${candidates.length - 2} lainnya). Buka Dasbor untuk rincian.`,
        targetTab: 'dashboard',
        tag: `exp-radar-batch-${todayWib}`,
        createdAt: nowIso,
      },
    ];
  }

  private collectPendingHelpdeskReminders(
    todayWib: string,
    sentSet: Set<string>,
    nowIso: string,
  ): PushDispatchItem[] {
    interface PendingHelpdeskCandidate {
      remKey: string;
      urgencyRank: number;
      title: string;
      message: string;
      shortSummary: string;
      targetRecordId: string;
      tag: string;
    }

    const candidates: PendingHelpdeskCandidate[] = [];
    const targetRoles: UserRole[] = ['Pelaksana TURT'];

    const enqueueCandidate = (item: PendingHelpdeskCandidate) => {
      if (sentSet.has(item.remKey)) return;
      sentSet.add(item.remKey);
      this.state.agendaReminderKeys?.push(item.remKey);
      candidates.push(item);
    };

    for (const tiket of this.state.snapshot.helpdeskSarpras || []) {
      if (!tiket || !tiket.tiketId) continue;

      if (tiket.status === 'Baru') {
        const isUrgent = tiket.prioritas === 'Darurat' || tiket.prioritas === 'Mendesak';
        const remKey = isUrgent
          ? `HLP_NEW_URG_${tiket.tiketId}_${todayWib}`
          : `HLP_NEW_${tiket.tiketId}_${todayWib}`;
        enqueueCandidate({
          remKey,
          urgencyRank: tiket.prioritas === 'Darurat' ? 0 : tiket.prioritas === 'Mendesak' ? 1 : 2,
          title: `Pengingat Helpdesk Sarpras (${tiket.prioritas})`,
          message: `${tiket.nomorTiket} · ${tiket.kategori} (${tiket.lokasi}): ${tiket.judul} — menunggu respon Pelaksana TURT.`,
          shortSummary: `${tiket.nomorTiket} (${tiket.prioritas} · ${tiket.kategori})`,
          targetRecordId: tiket.tiketId,
          tag: `hlp-rem-${tiket.tiketId}`,
        });
        continue;
      }

      if (
        (tiket.status === 'Diproses' || tiket.status === 'Menunggu Suku Cadang') &&
        tiket.estimasiSelesai
      ) {
        const daysLeft = diffDaysIsoServer(todayWib, tiket.estimasiSelesai);
        if (daysLeft !== null && daysLeft <= 0) {
          const dueTxt =
            daysLeft < 0 ? `lewat ${Math.abs(daysLeft)} hari` : 'jatuh tempo hari ini';
          enqueueCandidate({
            remKey: `HLP_DUE_${tiket.tiketId}_${todayWib}`,
            urgencyRank: daysLeft < 0 ? 0 : 1,
            title: 'Jatuh Tempo Tindak Lanjut Helpdesk',
            message: `${tiket.nomorTiket} · ${tiket.judul} (${tiket.lokasi}): estimasi selesai ${dueTxt}.`,
            shortSummary: `${tiket.nomorTiket} (${dueTxt})`,
            targetRecordId: tiket.tiketId,
            tag: `hlp-due-${tiket.tiketId}`,
          });
        }
      }
    }

    if (candidates.length === 0) return [];

    candidates.sort((a, b) => a.urgencyRank - b.urgencyRank);

    if (candidates.length <= 2) {
      return candidates.map((c) => ({
        notifId: `REM-${c.remKey}`,
        targetRoles: [...targetRoles],
        unitScopedRoles: [],
        scopedUnitIds: [],
        title: c.title,
        message: c.message,
        targetTab: 'helpdesk-sarpras',
        targetRecordId: c.targetRecordId,
        tag: c.tag,
        createdAt: nowIso,
      }));
    }

    const preview = candidates
      .slice(0, 2)
      .map((c) => c.shortSummary)
      .join('; ');
    return [
      {
        notifId: `REM-HLP-BATCH-${todayWib}-${candidates.length}`,
        targetRoles: [...targetRoles],
        unitScopedRoles: [],
        scopedUnitIds: [],
        title: `${candidates.length} Tiket Helpdesk Sarpras Perlu Tindak Lanjut`,
        message: `${preview} (+${candidates.length - 2} lainnya). Buka Helpdesk Sarpras.`,
        targetTab: 'helpdesk-sarpras',
        tag: `hlp-batch-${todayWib}`,
        createdAt: nowIso,
      },
    ];
  }

  private requireRoles(actor: UserAccount | null, allowed: UserRole[]): UserAccount {
    if (!actor) throw new Error('Silakan login terlebih dahulu untuk melakukan tindakan ini.');
    const ok = actor.roles.some((r) => allowed.includes(r));
    if (!ok) {
      throw new Error('Akses ditolak: peran Anda tidak memiliki kewenangan untuk aksi ini.');
    }
    return actor;
  }

  private getSekpim2ScopedUnitId(actor: UserAccount, bypassRoles: UserRole[]): string | null {
    const canBypass = actor.roles.some((r) => bypassRoles.includes(r));
    if (canBypass) return null;
    if (!actor.roles.includes('Sekretaris Pimpinan Tingkat 2')) return null;
    const unitId = String(actor.unitId || '').trim();
    if (!unitId) {
      throw new Error('Akses ditolak: akun Sekretaris Pimpinan Tingkat 2 belum memiliki unit kerja.');
    }
    const exists = this.state.snapshot.unitKerja.some((u) => u.unitId === unitId);
    if (!exists) {
      throw new Error('Akses ditolak: unit kerja pada akun Anda tidak ditemukan di master unit kerja.');
    }
    return unitId;
  }

  private isAgendaInUnit(agenda: AgendaItem, unitId: string): boolean {
    const ownUnit = this.state.snapshot.unitKerja.find((u) => u.unitId === unitId);
    if (!ownUnit) return false;
    if (String(agenda.unitId || '').trim() !== unitId) return false;
    const agendaPimpinanId = String(agenda.pimpinanId || '').trim();
    if (!agendaPimpinanId) return true;
    if (agendaPimpinanId === unitId) return true;
    const ownNama = String(ownUnit.namaPimpinan || '').trim().toLowerCase();
    const agNama = String(agenda.namaPimpinan || '').trim().toLowerCase();
    return Boolean(ownNama && agNama === ownNama);
  }

  public dispatch(action: string, payload: Record<string, unknown>, token?: string): unknown {
    this.pendingPushQueue = [];
    this.pendingEmailQueue = [];
    const actor = this.verifyToken(token);
    this.activePushActorId = actor?.userId || '';

    try {
      switch (action) {
      case 'ping':
        return {
          app: this.state.snapshot.config.namaAplikasi,
          version: this.state.snapshot.config.versiAplikasi,
          instansi: this.state.snapshot.config.namaInstansi,
          mode: this.state.snapshot.config.modeKoneksi,
          timestamp: new Date().toISOString(),
        };

      case 'bootstrapCore': {
        const actorRoles = actor?.roles || [];
        const isPublic = !actor || actorRoles.length === 0 || (actorRoles.length === 1 && actorRoles[0] === 'Sekelik');
        const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const maxUpcomingDate = new Date(new Date(`${todayWib}T00:00:00Z`).getTime() + 7 * 86400000)
          .toISOString()
          .slice(0, 10);
        const userNameMap = new Map(this.state.snapshot.users.map((u) => [u.userId, u.nama]));
        const rawAgenda = this.state.snapshot.agenda.map((a) => ({
          ...a,
          createdByName:
            a.createdByName ||
            userNameMap.get(a.createdBy) ||
            (a.createdBy === 'SYSTEM' ? 'Sistem' : undefined),
        }));
        const agenda = isPublic
          ? rawAgenda
              .filter((a) => a.tanggal >= todayWib && a.tanggal <= maxUpcomingDate)
              .map((a) => ({
                ...a,
                linkMeeting: undefined,
                linkBahan: undefined,
                catatanDisposisi: undefined,
                notulensi: undefined,
                tindakLanjut: undefined,
                statusTindakLanjut: undefined,
                peminjamanMobilId: undefined,
              }))
          : rawAgenda;

        const cfgClone = structuredClone(this.state.snapshot.config);
        const canAccessKinerja =
          actorRoles.includes('Admin') || actorRoles.includes('Pelaksana SDM dan Kinerja');
        const canAccessNko =
          actorRoles.includes('Admin') ||
          actorRoles.includes('Pelaksana SDM dan Kinerja') ||
          actorRoles.includes('Pimpinan Tingkat 1') ||
          actorRoles.includes('Pimpinan Tingkat 2');
        if (isPublic) {
          cfgClone.portalAplikasi = Array.isArray(cfgClone.portalAplikasi)
            ? cfgClone.portalAplikasi.filter((app) => app.aktif !== false && Boolean(app.tampilUntukTamu))
            : [];
        }
        if (!canAccessKinerja) {
          cfgClone.kinerjaLinks = [];
          cfgClone.prestasiUnitRecords = [];
        }
        const canViewAllMtlCore =
          actorRoles.includes('Admin') ||
          actorRoles.includes('Pelaksana SDM dan Kinerja') ||
          actorRoles.includes('Pimpinan Tingkat 1');
        const isPimpinan2Core = !canViewAllMtlCore && actorRoles.includes('Pimpinan Tingkat 2');
        if (isPublic || (!canViewAllMtlCore && !isPimpinan2Core)) {
          cfgClone.mtlDamsRecords = [];
          cfgClone.mtlDkroRecords = [];
        } else if (isPimpinan2Core) {
          const myUnit = this.state.snapshot.unitKerja.find((u) => u.unitId === actor?.unitId);
          cfgClone.mtlDamsRecords = myUnit
            ? (cfgClone.mtlDamsRecords || []).filter(
                (r) => matchUicFieldToUnit(r.uicUtama, myUnit) || matchUicFieldToUnit(r.uicPendukung, myUnit),
              )
            : [];
          cfgClone.mtlDkroRecords = myUnit
            ? (cfgClone.mtlDkroRecords || []).filter(
                (r) => matchUicFieldToUnit(r.uicUtama, myUnit) || matchUicFieldToUnit(r.uicPendukung, myUnit),
              )
            : [];
        }
        if (isPublic || !canAccessNko) {
          cfgClone.nkoRecords = [];
        }
        const canAccessMediaCore =
          !isPublic &&
          (actorRoles.includes('Admin') ||
            actorRoles.includes('Pimpinan Tingkat 1') ||
            actorRoles.includes('Pimpinan Tingkat 2') ||
            actorRoles.includes('Pelaksana TURT'));
        const isSekpim2Core = !isPublic && actorRoles.includes('Sekretaris Pimpinan Tingkat 2');
        if (!canAccessMediaCore) {
          cfgClone.mediaBeritaRecords = [];
          cfgClone.googleAlertsRssFeeds = [];
          cfgClone.mediaAiNarratives = {};
          if (isSekpim2Core && actor) {
            cfgClone.kontenRencanaRecords = (cfgClone.kontenRencanaRecords || []).filter(
              (k) => k.pengusulUserId === actor.userId,
            );
          } else {
            cfgClone.kontenRencanaRecords = [];
          }
        }

        return {
          config: cfgClone,
          unitKerja: structuredClone(this.state.snapshot.unitKerja),
          kategoriKegiatan: structuredClone(this.state.snapshot.kategoriKegiatan),
          agenda,
          pengumuman: isPublic ? [] : structuredClone(this.state.snapshot.pengumuman || []),
          sessionValid: Boolean(actor && !isPublic),
          sessionUser: actor && !isPublic ? structuredClone(actor) : null,
          needsAdminSetup: this.hasInitialAdminSetupPending(),
          bootstrapStage: 'core',
          lastSyncedAt: new Date().toISOString(),
        };
      }

      case 'bootstrapRest': {
        const actorRoles = actor?.roles || [];
        const isPublic = !actor || actorRoles.length === 0 || (actorRoles.length === 1 && actorRoles[0] === 'Sekelik');
        if (isPublic) {
          return {
            users: [],
            auditLogs: [],
            authLogs: [],
            notifications: [],
            ruangan: [],
            kendaraan: [],
            peralatan: [],
            drivers: [],
            peminjaman: [],
            pemeliharaanKendaraan: [],
            sipLaptop: [],
            atkMaster: [],
            permintaanAtk: [],
            rencanaBelanja: [],
            paguBelanja: [],
            revisiBelanja: [],
            paguDokumen: [],
            realisasiBelanja: [],
            ketidakhadiran: [],
            penunjukanPlh: [],
            pengajuanLembur: [],
            dataPegawai: [],
            rumahDinas: [],
            hunianRumdin: [],
            helpdeskSarpras: [],
            pengumuman: [],
            sessionValid: false,
            sessionUser: null,
            needsAdminSetup: this.hasInitialAdminSetupPending(),
            bootstrapStage: 'rest',
            lastSyncedAt: new Date().toISOString(),
          };
        }
        const snap = this.state.snapshot;
        const isAdmin = actor.roles.includes('Admin');
        const isTurt = isAdmin || actor.roles.includes('Pelaksana TURT');
        const canAccessHelpdesk =
          actor.roles.includes('Pegawai') ||
          actor.roles.includes('Pimpinan Tingkat 1') ||
          actor.roles.includes('Pelaksana TURT');
        return {
          users: structuredClone(snap.users),
          ruangan: structuredClone(snap.ruangan),
          kendaraan: structuredClone(snap.kendaraan),
          peralatan: structuredClone(snap.peralatan),
          drivers: structuredClone(snap.drivers),
          peminjaman: structuredClone(snap.peminjaman),
          pemeliharaanKendaraan: isTurt ? structuredClone(snap.pemeliharaanKendaraan) : [],
          sipLaptop: structuredClone(snap.sipLaptop || []),
          atkMaster: structuredClone(snap.atkMaster),
          permintaanAtk: structuredClone(snap.permintaanAtk),
          rencanaBelanja: structuredClone(snap.rencanaBelanja),
          paguBelanja: structuredClone(snap.paguBelanja || []),
          revisiBelanja: structuredClone(snap.revisiBelanja || []),
          paguDokumen: structuredClone(snap.paguDokumen || []),
          realisasiBelanja: structuredClone(snap.realisasiBelanja),
          ketidakhadiran: structuredClone(snap.ketidakhadiran),
          penunjukanPlh: structuredClone(snap.penunjukanPlh),
          pengajuanLembur: structuredClone(snap.pengajuanLembur),
          dataPegawai: structuredClone(snap.dataPegawai || []),
          rumahDinas: structuredClone(snap.rumahDinas),
          hunianRumdin: structuredClone(snap.hunianRumdin),
          helpdeskSarpras: canAccessHelpdesk ? structuredClone(snap.helpdeskSarpras || []) : [],
          pengumuman: structuredClone(snap.pengumuman || []),
          auditLogs: isAdmin ? structuredClone(snap.auditLogs) : [],
          authLogs: isAdmin ? structuredClone(snap.authLogs) : [],
          notifications: structuredClone(snap.notifications),
          sessionValid: true,
          sessionUser: structuredClone(actor),
          needsAdminSetup: this.hasInitialAdminSetupPending(),
          bootstrapStage: 'rest',
          lastSyncedAt: new Date().toISOString(),
        };
      }

      case 'bootstrap': {
        const snap = structuredClone(this.state.snapshot);
        const actorRoles = actor?.roles || [];
        const isPublic = !actor || actorRoles.length === 0 || (actorRoles.length === 1 && actorRoles[0] === 'Sekelik');
        const fullUserNameMap = new Map(this.state.snapshot.users.map((u) => [u.userId, u.nama]));
        snap.agenda = snap.agenda.map((a) => ({
          ...a,
          createdByName:
            a.createdByName ||
            fullUserNameMap.get(a.createdBy) ||
            (a.createdBy === 'SYSTEM' ? 'Sistem' : undefined),
        }));
        const canAccessKinerjaFull =
          actorRoles.includes('Admin') || actorRoles.includes('Pelaksana SDM dan Kinerja');
        const canAccessNkoFull =
          actorRoles.includes('Admin') ||
          actorRoles.includes('Pelaksana SDM dan Kinerja') ||
          actorRoles.includes('Pimpinan Tingkat 1') ||
          actorRoles.includes('Pimpinan Tingkat 2');
        if (!canAccessKinerjaFull) {
          snap.config.kinerjaLinks = [];
          snap.config.prestasiUnitRecords = [];
        }
        const canViewAllMtlFull =
          actorRoles.includes('Admin') ||
          actorRoles.includes('Pelaksana SDM dan Kinerja') ||
          actorRoles.includes('Pimpinan Tingkat 1');
        const isPimpinan2Full = !canViewAllMtlFull && actorRoles.includes('Pimpinan Tingkat 2');
        if (isPublic || (!canViewAllMtlFull && !isPimpinan2Full)) {
          snap.config.mtlDamsRecords = [];
          snap.config.mtlDkroRecords = [];
        } else if (isPimpinan2Full) {
          const myUnit = this.state.snapshot.unitKerja.find((u) => u.unitId === actor?.unitId);
          snap.config.mtlDamsRecords = myUnit
            ? (snap.config.mtlDamsRecords || []).filter(
                (r) => matchUicFieldToUnit(r.uicUtama, myUnit) || matchUicFieldToUnit(r.uicPendukung, myUnit),
              )
            : [];
          snap.config.mtlDkroRecords = myUnit
            ? (snap.config.mtlDkroRecords || []).filter(
                (r) => matchUicFieldToUnit(r.uicUtama, myUnit) || matchUicFieldToUnit(r.uicPendukung, myUnit),
              )
            : [];
        }
        if (!canAccessNkoFull) {
          snap.config.nkoRecords = [];
        }
        const canAccessMediaFull =
          !isPublic &&
          (actorRoles.includes('Admin') ||
            actorRoles.includes('Pimpinan Tingkat 1') ||
            actorRoles.includes('Pimpinan Tingkat 2') ||
            actorRoles.includes('Pelaksana TURT'));
        const isSekpim2Full = !isPublic && actorRoles.includes('Sekretaris Pimpinan Tingkat 2');
        if (!canAccessMediaFull) {
          snap.config.mediaBeritaRecords = [];
          snap.config.googleAlertsRssFeeds = [];
          snap.config.mediaAiNarratives = {};
          if (isSekpim2Full && actor) {
            snap.config.kontenRencanaRecords = (snap.config.kontenRencanaRecords || []).filter(
              (k) => k.pengusulUserId === actor.userId,
            );
          } else {
            snap.config.kontenRencanaRecords = [];
          }
        }
        if (isPublic) {
          const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const maxUpcomingDate = new Date(new Date(`${todayWib}T00:00:00Z`).getTime() + 7 * 86400000)
            .toISOString()
            .slice(0, 10);
          snap.config.portalAplikasi = Array.isArray(snap.config.portalAplikasi)
            ? snap.config.portalAplikasi.filter((app) => app.aktif !== false && Boolean(app.tampilUntukTamu))
            : [];
          snap.config.kinerjaLinks = [];
          snap.config.prestasiUnitRecords = [];
          snap.config.mtlDamsRecords = [];
          snap.config.mtlDkroRecords = [];
          snap.config.nkoRecords = [];
          snap.config.mediaBeritaRecords = [];
          snap.config.kontenRencanaRecords = [];
          snap.config.googleAlertsRssFeeds = [];
          snap.config.mediaAiNarratives = {};
          snap.users = [];
          snap.auditLogs = [];
          snap.authLogs = [];
          snap.notifications = [];
          snap.ruangan = [];
          snap.kendaraan = [];
          snap.peralatan = [];
          snap.drivers = [];
          snap.agenda = snap.agenda
            .filter((a) => a.tanggal >= todayWib && a.tanggal <= maxUpcomingDate)
            .map((a) => ({
              ...a,
              linkMeeting: undefined,
              linkBahan: undefined,
              catatanDisposisi: undefined,
              notulensi: undefined,
              tindakLanjut: undefined,
              statusTindakLanjut: undefined,
              peminjamanMobilId: undefined,
            }));
          snap.peminjaman = [];
          snap.pemeliharaanKendaraan = [];
          snap.sipLaptop = [];
          snap.atkMaster = [];
          snap.permintaanAtk = [];
          snap.rencanaBelanja = [];
          snap.paguBelanja = [];
          snap.revisiBelanja = [];
          snap.paguDokumen = [];
          snap.realisasiBelanja = [];
          snap.ketidakhadiran = [];
          snap.penunjukanPlh = [];
          snap.pengajuanLembur = [];
          snap.dataPegawai = [];
          snap.rumahDinas = [];
          snap.hunianRumdin = [];
          snap.helpdeskSarpras = [];
          snap.pengumuman = [];
        } else if (!actor.roles.includes('Admin')) {
          snap.auditLogs = [];
          snap.authLogs = [];
        }
        if (!actor || (!actor.roles.includes('Admin') && !actor.roles.includes('Pelaksana TURT'))) {
          snap.pemeliharaanKendaraan = [];
        }
        if (
          !actor ||
          (!actor.roles.includes('Pegawai') &&
            !actor.roles.includes('Pimpinan Tingkat 1') &&
            !actor.roles.includes('Pelaksana TURT'))
        ) {
          snap.helpdeskSarpras = [];
        }
        snap.sessionValid = Boolean(actor);
        snap.sessionUser = actor ? structuredClone(actor) : null;
        snap.needsAdminSetup = this.hasInitialAdminSetupPending();
        snap.bootstrapStage = 'full';
        return snap;
      }

      case 'claimInitialAdmin': {
        if (!this.hasInitialAdminSetupPending()) {
          throw new Error('Aktivasi awal Admin sudah selesai atau dikunci oleh konfigurasi server.');
        }
        const newPassword = String(payload.password || '');
        if (newPassword.length < 6) {
          throw new Error('Kata sandi Admin minimal 6 karakter.');
        }
        const adminUser =
          this.state.snapshot.users.find((u) => u.userId === 'USR-01') ||
          this.state.snapshot.users.find((u) => u.roles.includes('Admin'));
        if (!adminUser) {
          throw new Error('Akun Admin awal tidak ditemukan.');
        }
        const requestedUsername = String(payload.username || '').trim().toLowerCase();
        if (requestedUsername && requestedUsername !== adminUser.username.toLowerCase()) {
          const dup = this.state.snapshot.users.some(
            (u) => u.userId !== adminUser.userId && u.username.toLowerCase() === requestedUsername,
          );
          if (dup) throw new Error('Username sudah digunakan oleh akun lain.');
          adminUser.username = requestedUsername;
        }
        adminUser.statusAkun = 'Aktif';
        adminUser.lastLoginAt = new Date().toISOString();
        const salt = crypto.randomBytes(16).toString('hex');
        this.state.credentials[adminUser.userId] = {
          userId: adminUser.userId,
          salt,
          hash: hashPassword(newPassword, salt),
        };
        const sessionUser: UserAccount = {
          ...adminUser,
          roles: [adminUser.roles[0] || 'Admin'],
          availableRoles: [...adminUser.roles],
        };
        this.syncPushEndpointOnAuth(sessionUser, payload);
        this.addAuthLog(adminUser.username, 'ADMIN_CLAIMED', true, 'Aktivasi awal Admin berhasil');
        this.persist();
        return { token: this.signToken(sessionUser), user: sessionUser };
      }

      case 'getUserRoles': {
        if (!actor) {
          throw new Error('Silakan login terlebih dahulu.');
        }
        const usernameOrEmail = String(payload.username || '').trim().toLowerCase();
        if (actor.roles.includes('Admin') && usernameOrEmail) {
          const user = this.state.snapshot.users.find(
            (u) => u.username.toLowerCase() === usernameOrEmail || u.email.toLowerCase() === usernameOrEmail,
          );
          if (!user) return { found: false, roles: [] as UserRole[] };
          return { found: true, roles: user.roles, statusAkun: user.statusAkun };
        }
        return {
          found: true,
          roles: actor.availableRoles && actor.availableRoles.length > 0 ? actor.availableRoles : actor.roles,
          statusAkun: actor.statusAkun,
        };
      }

      case 'login': {
        const roleSelectionToken = String(payload.roleSelectionToken || '').trim();
        const requestedRole = String(payload.role || '').trim()
          ? normalizeUserRoleValue(payload.role)
          : ('' as UserRole);

        if (roleSelectionToken) {
          const pendingUser = this.verifyRoleSelectionToken(roleSelectionToken);
          if (!pendingUser) {
            throw new Error('Sesi pemilihan peran telah kedaluwarsa. Silakan masukkan kembali username dan kata sandi.');
          }
          if (!requestedRole || !pendingUser.roles.includes(requestedRole)) {
            this.addAuthLog(pendingUser.username, 'LOGIN_DENIED', false, `Role "${requestedRole || '-'}" tidak dimiliki akun`);
            this.persist();
            throw new Error(`Role "${requestedRole || '-'}" tidak dimiliki oleh akun ${pendingUser.username}.`);
          }
          const sessionUser: UserAccount = {
            ...pendingUser,
            roles: [requestedRole],
            availableRoles: [...pendingUser.roles],
          };
          this.syncPushEndpointOnAuth(sessionUser, payload);
          pendingUser.lastLoginAt = new Date().toISOString();
          this.addAuthLog(pendingUser.username, 'LOGIN_SUCCESS', true, `Autentikasi berhasil (${requestedRole})`);
          this.persist();
          return { token: this.signToken(sessionUser), user: sessionUser };
        }

        const usernameOrEmail = String(payload.username || '').trim().toLowerCase();
        const password = String(payload.password || '');
        const rl = this.failedAttempts.get(usernameOrEmail);
        if (rl && rl.lockedUntil > Date.now()) {
          this.addAuthLog(usernameOrEmail, 'LOGIN_BLOCKED', false, 'Rate limit aktif 15 menit');
          this.persist();
          throw new Error('Terlalu banyak percobaan login gagal. Coba kembali dalam 15 menit.');
        }

        const user = this.state.snapshot.users.find(
          (u) => u.username.toLowerCase() === usernameOrEmail || u.email.toLowerCase() === usernameOrEmail,
        );
        const cred = user ? this.state.credentials[user.userId] : undefined;
        const dummySalt = '00000000000000000000000000000000';
        const candidateHash = hashPassword(password, cred?.salt || dummySalt);
        const passwordMatches = Boolean(user && cred && cred.hash && constantTimeEqualStr(candidateHash, cred.hash));

        if (!passwordMatches || !user) {
          const prev = this.failedAttempts.get(usernameOrEmail) || { count: 0, lockedUntil: 0 };
          const count = prev.count + 1;
          this.failedAttempts.set(usernameOrEmail, {
            count,
            lockedUntil: count >= 5 ? Date.now() + 15 * 60 * 1000 : 0,
          });
          this.addAuthLog(user ? user.username : usernameOrEmail, 'LOGIN_FAILED', false, 'Kredensial tidak valid');
          this.persist();
          throw new Error('Username atau kata sandi tidak valid.');
        }

        if (user.statusAkun !== 'Aktif') {
          this.addAuthLog(user.username, 'LOGIN_DENIED', false, `Status akun ${user.statusAkun}`);
          this.persist();
          throw new Error(`Akun berstatus "${user.statusAkun}". Hubungi Admin untuk aktivasi.`);
        }

        if (!requestedRole && payload.requireRoleChoice === true && user.roles.length > 1) {
          this.failedAttempts.delete(usernameOrEmail);
          this.addAuthLog(user.username, 'LOGIN_ROLE_PROMPT', true, `Menunggu pemilihan peran (${user.roles.length} peran)`);
          this.persist();
          return {
            requiresRoleSelection: true,
            roleSelectionToken: this.signRoleSelectionToken(user),
            availableRoles: [...user.roles],
            userPreview: {
              nama: user.nama,
              username: user.username,
              unitId: user.unitId,
              avatarUrl: user.avatarUrl || '',
            },
          };
        }

        let activeRoles: UserRole[] = [user.roles[0] || 'Pegawai'];
        if (requestedRole) {
          if (!user.roles.includes(requestedRole)) {
            this.addAuthLog(user.username, 'LOGIN_DENIED', false, `Role "${requestedRole}" tidak dimiliki akun`);
            this.persist();
            throw new Error(`Role "${requestedRole}" tidak dimiliki oleh akun ${user.username}.`);
          }
          activeRoles = [requestedRole];
        }

        const sessionUser: UserAccount = {
          ...user,
          roles: activeRoles,
          availableRoles: [...user.roles],
        };
        this.syncPushEndpointOnAuth(sessionUser, payload);
        this.failedAttempts.delete(usernameOrEmail);
        user.lastLoginAt = new Date().toISOString();
        this.addAuthLog(user.username, 'LOGIN_SUCCESS', true, `Autentikasi berhasil (${activeRoles.join(', ')})`);
        this.persist();
        return { token: this.signToken(sessionUser), user: sessionUser };
      }

      case 'loginWithGoogleInternal': {
        const verifiedEmail = String(payload.email || '').trim().toLowerCase();
        if (!verifiedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(verifiedEmail)) {
          throw new Error('Email akun Google tidak valid.');
        }
        const user = this.state.snapshot.users.find(
          (u) => String(u.email || '').trim().toLowerCase() === verifiedEmail,
        );
        if (!user) {
          this.addAuthLog(verifiedEmail, 'GOOGLE_LOGIN_UNREGISTERED', true, 'Akun Google belum terdaftar; diarahkan ke form registrasi');
          this.persist();
          return {
            needsRegistration: true,
            googleProfile: {
              email: verifiedEmail,
              nama: String(payload.name || '').trim(),
              avatarUrl: String(payload.picture || '').trim(),
            },
          };
        }
        if (user.statusAkun !== 'Aktif') {
          this.addAuthLog(user.username, 'LOGIN_DENIED', false, `Login Google ditolak: status akun ${user.statusAkun}`);
          this.persist();
          throw new Error(`Akun berstatus "${user.statusAkun}". Hubungi Admin untuk aktivasi.`);
        }
        const requestedRole = String(payload.role || '').trim()
          ? normalizeUserRoleValue(payload.role)
          : ('' as UserRole);
        if (!requestedRole && payload.requireRoleChoice === true && user.roles.length > 1) {
          this.failedAttempts.delete(verifiedEmail);
          this.failedAttempts.delete(user.username.toLowerCase());
          this.addAuthLog(user.username, 'LOGIN_ROLE_PROMPT', true, `Login Google menunggu pemilihan peran (${user.roles.length} peran)`);
          this.persist();
          return {
            requiresRoleSelection: true,
            roleSelectionToken: this.signRoleSelectionToken(user),
            availableRoles: [...user.roles],
            userPreview: {
              nama: user.nama,
              username: user.username,
              unitId: user.unitId,
              avatarUrl: user.avatarUrl || '',
            },
          };
        }
        let activeRoles: UserRole[] = [user.roles[0] || 'Pegawai'];
        if (requestedRole) {
          if (!user.roles.includes(requestedRole)) {
            this.addAuthLog(user.username, 'LOGIN_DENIED', false, `Role "${requestedRole}" tidak dimiliki akun`);
            this.persist();
            throw new Error(`Role "${requestedRole}" tidak dimiliki oleh akun ${user.username}.`);
          }
          activeRoles = [requestedRole];
        }
        const sessionUser: UserAccount = {
          ...user,
          roles: activeRoles,
          availableRoles: [...user.roles],
        };
        this.syncPushEndpointOnAuth(sessionUser, payload);
        this.failedAttempts.delete(verifiedEmail);
        this.failedAttempts.delete(user.username.toLowerCase());
        user.lastLoginAt = new Date().toISOString();
        this.addAuthLog(user.username, 'LOGIN_GOOGLE_SUCCESS', true, `Autentikasi Google berhasil (${activeRoles.join(', ')})`);
        this.persist();
        return { token: this.signToken(sessionUser), user: sessionUser };
      }

      case 'switchRole': {
        if (!actor) throw new Error('Sesi tidak valid. Silakan login kembali.');
        const user = this.state.snapshot.users.find((u) => u.userId === actor.userId);
        if (!user || user.statusAkun !== 'Aktif') {
          throw new Error('Akun pengguna tidak aktif atau tidak ditemukan.');
        }
        const requestedRole = String(payload.role || '').trim()
          ? normalizeUserRoleValue(payload.role)
          : ('' as UserRole);
        if (!requestedRole || !user.roles.includes(requestedRole)) {
          throw new Error(`Role "${requestedRole || '-'}" tidak dimiliki oleh akun ${user.username}.`);
        }
        const sessionUser: UserAccount = {
          ...user,
          roles: [requestedRole],
          availableRoles: [...user.roles],
        };
        this.syncPushEndpointOnAuth(sessionUser, payload);
        this.addAuthLog(user.username, 'SWITCH_ROLE', true, `Ganti peran aktif menjadi ${requestedRole}`);
        this.persist();
        return { token: this.signToken(sessionUser), user: sessionUser };
      }

      case 'register': {
        const nama = String(payload.nama || '').trim();
        const email = String(payload.email || '').trim().toLowerCase();
        const unitId = String(payload.unitId || 'UNIT-UMUM');
        const googleVerified = payload.googleVerified === true;
        const rawPassword = String(payload.password || '');
        if (!nama || !email) {
          throw new Error('Nama dan email wajib diisi.');
        }
        if (!googleVerified && rawPassword.length < 6) {
          throw new Error('Nama, email, dan kata sandi (minimal 6 karakter) wajib diisi.');
        }
        if (rawPassword && rawPassword.length < 6) {
          throw new Error('Kata sandi minimal 6 karakter.');
        }
        const effectivePassword = rawPassword || crypto.randomBytes(32).toString('hex');
        const username = String(payload.username || email.split('@')[0]).trim().toLowerCase();
        const exists = this.state.snapshot.users.some(
          (u) => u.email.toLowerCase() === email || u.username.toLowerCase() === username,
        );
        if (exists) throw new Error('Email atau username sudah terdaftar.');

        const userId = `USR-${Date.now()}`;
        const salt = crypto.randomBytes(16).toString('hex');
        const sanitizedRegAvatar = this.sanitizeAvatarUrlInput(payload.avatarUrl);
        const newUser: UserAccount = {
          userId,
          username,
          email,
          nama,
          nip: String(payload.nip || '-'),
          jabatan: String(payload.jabatan || 'Pegawai'),
          unitId,
          roles: ['Pegawai'],
          statusAkun: 'Menunggu Persetujuan',
          avatarUrl: sanitizedRegAvatar || undefined,
          noWa: payload.noWa ? String(payload.noWa) : undefined,
          createdAt: new Date().toISOString(),
        };
        this.state.snapshot.users.push(newUser);
        this.state.credentials[userId] = { userId, salt, hash: hashPassword(effectivePassword, salt) };
        this.addNotification(
          ['Admin'],
          'Pendaftaran Akun Baru',
          `${nama} mendaftar${googleVerified ? ' via Google' : ''} dan menunggu persetujuan aktivasi Admin.`,
          'pengaturan',
          userId,
        );
        this.addAudit(
          { userId, nama },
          'Users',
          'REGISTER',
          userId,
          `Registrasi akun ${email}${googleVerified ? ' (terverifikasi Google)' : ''}`,
        );
        this.persist();
        return newUser;
      }

      case 'requestReset': {
        const email = String(payload.email || '').trim().toLowerCase();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          throw new Error('Masukkan format email dinas yang valid.');
        }
        const now = Date.now();
        const rl = this.resetRequestLimits.get(email);
        if (rl && now - rl.windowStart < 15 * 60 * 1000) {
          if (rl.count >= 3) {
            this.addAuthLog(email, 'RESET_RATE_LIMITED', false, 'Melebihi batas 3 permintaan reset dalam 15 menit');
            this.addAudit({ userId: 'PUBLIC', nama: email }, 'Users', 'RESET_RATE_LIMITED', '-', `Permintaan reset ditolak karena melebihi batas frekuensi: ${email}`);
            this.persist();
            throw new Error('Terlalu banyak permintaan reset kata sandi. Silakan tunggu 15 menit.');
          }
          rl.count += 1;
        } else {
          this.resetRequestLimits.set(email, { count: 1, windowStart: now });
        }

        const user = this.state.snapshot.users.find(
          (u) => String(u.email || '').trim().toLowerCase() === email,
        );
        if (user && String(user.statusAkun || '').trim() === 'Aktif') {
          const cred = this.state.credentials[user.userId];
          if (cred) {
            const code = String(crypto.randomInt(100000, 1000000));
            const resetSalt = crypto.randomBytes(16).toString('hex');
            cred.resetSalt = resetSalt;
            cred.resetCode = hashResetCode(code, resetSalt);
            cred.resetExpiry = now + 15 * 60 * 1000;
            cred.resetAttempts = 0;
            cred.resetLockedUntil = undefined;
            if (isSmtpConfigured()) {
              const cfg = this.state.snapshot.config;
              this.pendingEmailQueue.push(
                buildPasswordResetEmailItem({
                  to: user.email,
                  nama: user.nama || user.username,
                  username: user.username,
                  userId: user.userId,
                  code,
                  appName: cfg.namaAplikasi,
                  instansiName: cfg.namaInstansi,
                  primaryColor: cfg.warnaUtama,
                  accentColor: cfg.warnaAksen,
                }),
              );
              this.persist();
            } else {
              const note = `Permintaan reset dicatat untuk ${user.email} (Gmail SMTP belum dikonfigurasi pada server: SMTP_USER / SMTP_APP_PASSWORD)`;
              this.addNotification(
                ['Admin'],
                'Permintaan Reset Kata Sandi',
                `${user.nama} (${user.email}) meminta reset kata sandi, namun Gmail SMTP belum dikonfigurasi di server.`,
                'pengaturan',
                user.userId,
              );
              this.addAuthLog(user.username, 'RESET_MAIL_FAILED', false, note);
              this.addAudit({ userId: user.userId, nama: user.nama || user.username }, 'Users', 'RESET_MAIL_FAILED', user.userId, note);
              this.persist();
            }
          }
        } else if (user) {
          const note = `Permintaan reset diabaikan karena status akun: ${String(user.statusAkun || '-')} (${email})`;
          this.addAuthLog(user.username, 'RESET_SKIPPED', false, note);
          this.addAudit({ userId: user.userId, nama: user.nama || user.username }, 'Users', 'RESET_SKIPPED', user.userId, note);
          this.persist();
        } else {
          const note = `Permintaan reset tidak cocok dengan email akun mana pun pada data lokal: ${email}`;
          this.addAuthLog(email, 'RESET_NOT_FOUND', false, note);
          this.addAudit({ userId: 'PUBLIC', nama: email }, 'Users', 'RESET_NOT_FOUND', '-', note);
          this.persist();
        }
        return {
          accepted: true,
          message: isSmtpConfigured()
            ? 'Jika email terdaftar dan berstatus aktif, kode verifikasi 6 digit sedang dikirim ke email Anda melalui Gmail SMTP. Periksa kotak masuk maupun folder Spam/Promosi.'
            : 'Permintaan reset kata sandi telah dicatat, namun Gmail SMTP belum dikonfigurasi di server (SMTP_USER / SMTP_APP_PASSWORD). Hubungi Admin untuk mengaktifkan pengiriman email atau reset melalui User & Audit.',
        };
      }

      case 'confirmReset': {
        const email = String(payload.email || '').trim().toLowerCase();
        const code = String(payload.code || '').trim();
        const newPassword = String(payload.newPassword || '');
        if (newPassword.length < 6) throw new Error('Kata sandi baru minimal 6 karakter.');
        const user = this.state.snapshot.users.find(
          (u) => String(u.email || '').trim().toLowerCase() === email,
        );
        const cred = user ? this.state.credentials[user.userId] : undefined;
        if (!user || String(user.statusAkun || '').trim() !== 'Aktif' || !cred) {
          throw new Error('Kode verifikasi tidak valid atau sudah kedaluwarsa.');
        }
        if (cred.resetLockedUntil && Date.now() < cred.resetLockedUntil) {
          throw new Error('Terlalu banyak percobaan kode salah. Minta kode baru setelah 15 menit.');
        }
        const expectedHash = cred.resetCode || '';
        const providedHash = cred.resetSalt ? hashResetCode(code, cred.resetSalt) : '';
        const isValidCode =
          Boolean(expectedHash && cred.resetExpiry && Date.now() <= cred.resetExpiry) &&
          constantTimeEqualStr(providedHash, expectedHash);
        if (!isValidCode) {
          const attempts = (cred.resetAttempts || 0) + 1;
          cred.resetAttempts = attempts;
          if (attempts >= 5) {
            cred.resetCode = undefined;
            cred.resetSalt = undefined;
            cred.resetExpiry = undefined;
            cred.resetLockedUntil = Date.now() + 15 * 60 * 1000;
            this.addAuthLog(user.username, 'RESET_BLOCKED', false, 'Reset diblokir setelah 5 percobaan kode salah');
            this.addAudit({ userId: user.userId, nama: user.nama || user.username }, 'Users', 'RESET_BLOCKED', user.userId, 'Reset kata sandi diblokir setelah 5 percobaan kode salah');
          } else {
            this.addAuthLog(user.username, 'RESET_FAILED', false, 'Kode verifikasi reset tidak sesuai');
            this.addAudit({ userId: user.userId, nama: user.nama || user.username }, 'Users', 'RESET_FAILED', user.userId, 'Percobaan konfirmasi reset gagal: kode tidak sesuai');
          }
          this.persist();
          throw new Error('Kode verifikasi tidak valid atau sudah kedaluwarsa.');
        }
        const salt = crypto.randomBytes(16).toString('hex');
        cred.salt = salt;
        cred.hash = hashPassword(newPassword, salt);
        cred.resetCode = undefined;
        cred.resetSalt = undefined;
        cred.resetExpiry = undefined;
        cred.resetAttempts = undefined;
        cred.resetLockedUntil = undefined;
        this.addAuthLog(user.username, 'RESET_CONFIRM', true, 'Kata sandi diperbarui via lupa password');
        this.addAudit({ userId: user.userId, nama: user.nama || user.username }, 'Users', 'RESET_CONFIRM', user.userId, 'Kata sandi berhasil diperbarui melalui fitur Lupa Password');
        this.persist();
        return true;
      }

      case 'updateProfile': {
        if (!actor) throw new Error('Sesi tidak valid.');
        const user = this.state.snapshot.users.find((u) => u.userId === actor.userId);
        if (!user) throw new Error('Pengguna tidak ditemukan.');

        const changedFields: string[] = [];
        const authChanges: string[] = [];

        if (payload.username !== undefined) {
          const nextUsername = String(payload.username ?? '').trim().toLowerCase();
          if (!/^[a-z0-9._-]{3,40}$/.test(nextUsername)) {
            throw new Error('Username hanya boleh berisi huruf kecil, angka, titik, garis bawah, atau tanda hubung (3–40 karakter).');
          }
          const dupUsername = this.state.snapshot.users.some(
            (u) =>
              u.userId !== actor.userId &&
              String(u.username || '').trim().toLowerCase() === nextUsername,
          );
          if (dupUsername) {
            throw new Error('Username sudah digunakan oleh akun lain.');
          }
          const prevUsername = String(user.username || '').trim().toLowerCase();
          if (nextUsername !== prevUsername) {
            user.username = nextUsername;
            changedFields.push('username');
            authChanges.push(`username: ${prevUsername || '-'} → ${nextUsername}`);
          }
        }

        if (payload.email !== undefined) {
          const nextEmail = String(payload.email ?? '').trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
            throw new Error('Format email tidak valid.');
          }
          const dupEmail = this.state.snapshot.users.some(
            (u) =>
              u.userId !== actor.userId &&
              String(u.email || '').trim().toLowerCase() === nextEmail,
          );
          if (dupEmail) {
            throw new Error('Email sudah digunakan oleh akun lain.');
          }
          const prevEmail = String(user.email || '').trim().toLowerCase();
          if (nextEmail !== prevEmail) {
            user.email = nextEmail;
            changedFields.push('email');
            authChanges.push(`email: ${prevEmail || '-'} → ${nextEmail}`);
          }
        }

        if (payload.noWa !== undefined) {
          const rawWa = String(payload.noWa ?? '').trim();
          let nextWa = '';
          if (rawWa) {
            const cleanedWa = rawWa.replace(/[\s\-()+]/g, '');
            if (!/^\d{8,16}$/.test(cleanedWa)) {
              throw new Error('Nomor WhatsApp harus berisi 8–16 digit angka.');
            }
            nextWa = cleanedWa;
          }
          const prevWa = String(user.noWa ?? '').trim();
          if (nextWa !== prevWa) {
            user.noWa = nextWa;
            changedFields.push('nomor WhatsApp');
          }
        }

        if (payload.avatarUrl !== undefined) {
          const nextAvatar = this.sanitizeAvatarUrlInput(payload.avatarUrl);
          if (nextAvatar !== String(user.avatarUrl || '')) {
            user.avatarUrl = nextAvatar;
            changedFields.push('foto profil');
          }
        }

        if (changedFields.length > 0) {
          this.addAudit(
            { userId: actor.userId, nama: user.nama || actor.nama },
            'Profil',
            'UPDATE',
            actor.userId,
            `Pembaruan profil mandiri: ${changedFields.join(', ')}`,
          );
          if (authChanges.length > 0) {
            this.addAuthLog(user.username, 'PROFILE_UPDATE', true, `Perubahan ${authChanges.join('; ')}`);
          }
          this.persist();
        }

        return { ...user, roles: actor.roles, availableRoles: [...user.roles] };
      }

      case 'changePassword': {
        if (!actor) throw new Error('Sesi tidak valid.');
        const oldPassword = String(payload.oldPassword || '');
        const newPassword = String(payload.newPassword || '');
        if (newPassword.length < 6) throw new Error('Kata sandi baru minimal 6 karakter.');
        const cred = this.state.credentials[actor.userId];
        if (!cred || hashPassword(oldPassword, cred.salt) !== cred.hash) {
          throw new Error('Kata sandi lama tidak sesuai.');
        }
        const salt = crypto.randomBytes(16).toString('hex');
        cred.salt = salt;
        cred.hash = hashPassword(newPassword, salt);
        this.addAuthLog(actor.username, 'CHANGE_PASSWORD', true, 'Pengguna mengganti kata sandi');
        this.persist();
        return true;
      }

      case 'saveAgenda': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Sekretaris Pimpinan Tingkat 1',
          'Sekretaris Pimpinan Tingkat 2',
        ]);
        const scopedAgendaUnitId = this.getSekpim2ScopedUnitId(user, [
          'Admin',
          'Sekretaris Pimpinan Tingkat 1',
        ]);
        const editingId = payload.agendaId ? String(payload.agendaId) : undefined;
        const tanggalMulai = String(payload.tanggalMulai || payload.tanggal);
        const tanggalSelesai = String(payload.tanggalSelesai || tanggalMulai);
        const dates = editingId ? [tanggalMulai] : dateRangeDays(tanggalMulai, tanggalSelesai);

        const jamMulai = String(payload.jamMulai);
        const jamSelesai = String(payload.jamSelesai);
        if (toMinutes(jamSelesai) <= toMinutes(jamMulai)) {
          throw new Error('Jam selesai harus lebih besar dari jam mulai.');
        }

        const lokasi = String(payload.lokasi || '');
        const isVirt = Boolean(payload.isVirtual) || isVirtualLocation(lokasi);
        let pimpinanId = String(payload.pimpinanId || '').trim();
        let unitId = String(payload.unitId || pimpinanId || '').trim();
        let namaPimpinan = String(payload.namaPimpinan || '').trim();
        const ruanganId = String(payload.ruanganId);

        if (scopedAgendaUnitId) {
          if (editingId) {
            const existingTarget = this.state.snapshot.agenda.find((a) => a.agendaId === editingId);
            if (!existingTarget) throw new Error('Agenda tidak ditemukan.');
            if (!this.isAgendaInUnit(existingTarget, scopedAgendaUnitId)) {
              throw new Error('Akses ditolak: Anda hanya dapat mengubah agenda bagian/bidang Anda sendiri.');
            }
          }
          if (
            (pimpinanId && pimpinanId !== scopedAgendaUnitId) ||
            (unitId && unitId !== scopedAgendaUnitId)
          ) {
            throw new Error('Akses ditolak: Sekretaris Pimpinan Tingkat 2 hanya dapat merekam agenda bagian/bidangnya sendiri.');
          }
          const ownUnitObj = this.state.snapshot.unitKerja.find((u) => u.unitId === scopedAgendaUnitId);
          pimpinanId = scopedAgendaUnitId;
          unitId = scopedAgendaUnitId;
          if (ownUnitObj?.namaPimpinan) {
            namaPimpinan = ownUnitObj.namaPimpinan;
          }
        }

        const selectedRoomObj = this.state.snapshot.ruangan.find((r) => r.ruanganId === ruanganId);
        const isFlexibleSelected = !ruanganId || isFlexibleExternalRoom(selectedRoomObj);

        for (const tgl of dates) {
          for (const existing of this.state.snapshot.agenda) {
            if (editingId && existing.agendaId === editingId) continue;
            if (existing.tanggal !== tgl) continue;
            if (existing.status === 'Dibatalkan' || existing.status === 'Ditunda') continue;
            if (timeOverlaps(jamMulai, jamSelesai, existing.jamMulai, existing.jamSelesai)) {
              if (existing.pimpinanId === pimpinanId) {
                throw new Error(
                  `Bentrok jadwal pimpinan pada ${tgl} (${existing.jamMulai}–${existing.jamSelesai}): "${existing.judul}"`,
                );
              }
              const existingRoomObj = this.state.snapshot.ruangan.find(
                (r) => r.ruanganId === existing.ruanganId,
              );
              const isFlexibleExisting =
                !existing.ruanganId || isFlexibleExternalRoom(existingRoomObj);
              if (
                !isVirt &&
                !isVirtualLocation(existing.lokasi) &&
                !isFlexibleSelected &&
                !isFlexibleExisting &&
                existing.ruanganId === ruanganId
              ) {
                throw new Error(
                  `Bentrok penggunaan ruangan ${existing.lokasi} pada ${tgl} (${existing.jamMulai}–${existing.jamSelesai})`,
                );
              }
            }
          }
        }

        const cleanLinkMeeting = sanitizeOptionalHttpUrl(payload.linkMeeting, 'Tautan Meeting');
        const cleanLinkBahan = sanitizeOptionalHttpUrl(payload.linkBahan, 'Tautan Bahan Rapat');

        if (editingId) {
          const target = this.state.snapshot.agenda.find((a) => a.agendaId === editingId);
          if (!target) throw new Error('Agenda tidak ditemukan.');
          Object.assign(target, {
            tanggal: tanggalMulai,
            jamMulai,
            jamSelesai,
            judul: String(payload.judul),
            kategoriId: String(payload.kategoriId),
            pimpinanId,
            namaPimpinan: namaPimpinan || String(payload.namaPimpinan),
            unitId,
            ruanganId,
            lokasi,
            isVirtual: isVirt,
            linkMeeting: cleanLinkMeeting,
            linkBahan: cleanLinkBahan,
            prioritas: payload.prioritas as AgendaItem['prioritas'],
            catatanDisposisi:
              payload.catatanDisposisi !== undefined
                ? String(payload.catatanDisposisi || '').trim() || undefined
                : target.catatanDisposisi,
            butuhMobil: Boolean(payload.butuhMobil),
          });
          this.addAudit(user, 'Agenda', 'UPDATE', editingId, `Ubah agenda "${target.judul}"`);
          this.persist();
          return [target];
        }

        const batchId = dates.length > 1 ? `BATCH-AGD-${Date.now()}` : undefined;
        const created: AgendaItem[] = [];

        for (let idx = 0; idx < dates.length; idx++) {
          const tgl = dates[idx];
          let pinjamMobilId: string | undefined;

          if (payload.butuhMobil) {
            const loanDetails = (payload.loanDetails || null) as {
              jenisAset?: 'Kendaraan' | 'Peralatan';
              asetId?: string;
              namaAset?: string;
              tanggalMulai?: string;
              tanggalSelesai?: string;
              jamMulai?: string;
              jamSelesai?: string;
              tujuan?: string;
              penumpang?: number;
              keperluan?: string;
            } | null;

            if (loanDetails && loanDetails.asetId && idx === 0) {
              const lJenis = loanDetails.jenisAset === 'Peralatan' ? 'Peralatan' : 'Kendaraan';
              const lTglMulai = String(loanDetails.tanggalMulai || tgl);
              const lTglSelesai = String(loanDetails.tanggalSelesai || lTglMulai);
              const lJamMulai = String(loanDetails.jamMulai || jamMulai);
              const lJamSelesai = String(loanDetails.jamSelesai || jamSelesai);

              if (toMinutes(lJamSelesai) <= toMinutes(lJamMulai)) {
                throw new Error('Jam selesai peminjaman harus lebih besar dari jam mulai.');
              }
              if (lTglSelesai < lTglMulai) {
                throw new Error('Tanggal selesai peminjaman tidak boleh sebelum tanggal mulai.');
              }

              if (lJenis === 'Kendaraan') {
                const chosenVeh = this.state.snapshot.kendaraan.find((k) => k.kendaraanId === loanDetails.asetId);
                if (!chosenVeh) {
                  throw new Error('Unit kendaraan dinas yang dipilih tidak ditemukan.');
                }
                if (chosenVeh.status === 'Perawatan') {
                  throw new Error(`${chosenVeh.merkJenis} (${chosenVeh.nopol}) sedang dalam status Perawatan.`);
                }
              } else {
                const chosenEq = this.state.snapshot.peralatan.find((e) => e.alatId === loanDetails.asetId);
                if (!chosenEq) {
                  throw new Error('Unit peralatan yang dipilih tidak ditemukan.');
                }
                if (chosenEq.kondisi === 'Perbaikan') {
                  throw new Error(`${chosenEq.namaAlat} sedang dalam kondisi Perbaikan.`);
                }
                const sipConflict = (this.state.snapshot.sipLaptop || []).find((s) => {
                  if (s.alatId !== loanDetails.asetId || s.status !== 'Aktif') return false;
                  const sipStart = s.tanggalMulai || '1900-01-01';
                  const sipEnd = s.tanggalBerakhir || '9999-12-31';
                  return lTglMulai <= sipEnd && lTglSelesai >= sipStart;
                });
                if (sipConflict) {
                  throw new Error(
                    `${chosenEq.namaAlat} sedang dipinjam melalui SIP Laptop aktif oleh ${sipConflict.namaPeminjam}.`,
                  );
                }
              }

              const overlap = this.state.snapshot.peminjaman.find((ln) => {
                if (ln.jenisAset !== lJenis || ln.asetId !== loanDetails.asetId) return false;
                if (['Ditolak', 'Dibatalkan', 'Selesai'].includes(ln.status)) return false;
                const dOverlap = lTglMulai <= ln.tanggalSelesai && lTglSelesai >= ln.tanggalMulai;
                return dOverlap && timeOverlaps(lJamMulai, lJamSelesai, ln.jamMulai, ln.jamSelesai);
              });
              if (overlap) {
                throw new Error(
                  `Aset ${loanDetails.namaAset || loanDetails.asetId} bentrok jadwal peminjaman (${overlap.tanggalMulai} ${overlap.jamMulai}–${overlap.jamSelesai}).`,
                );
              }

              pinjamMobilId = `PJM-AUTO-${Date.now()}-${idx}`;
              const loan: PeminjamanAset = {
                pinjamId: pinjamMobilId,
                jenisAset: lJenis,
                asetId: loanDetails.asetId,
                namaAset: loanDetails.namaAset || loanDetails.asetId,
                pemohonId: user.userId,
                namaPemohon: user.nama,
                noWaPemohon: user.noWa,
                unitId,
                tanggalMulai: lTglMulai,
                tanggalSelesai: lTglSelesai,
                jamMulai: lJamMulai,
                jamSelesai: lJamSelesai,
                tujuan: String(loanDetails.tujuan || lokasi),
                keperluan: String(loanDetails.keperluan || `Alokasi Agenda: ${String(payload.judul)}`),
                penumpang: Math.max(1, Number(loanDetails.penumpang || 3)),
                status: 'Disetujui',
                approverId: user.userId,
                namaApprover: user.nama,
                createdAt: new Date().toISOString(),
              };
              this.state.snapshot.peminjaman.unshift(loan);

              if (lJenis === 'Kendaraan') {
                const chosenVeh = this.state.snapshot.kendaraan.find((k) => k.kendaraanId === loanDetails.asetId);
                if (chosenVeh && chosenVeh.status !== 'Perawatan') chosenVeh.status = 'Digunakan';
              } else {
                this.syncEquipmentStatus(loanDetails.asetId);
              }
            } else if (loanDetails && loanDetails.asetId && idx > 0) {
              pinjamMobilId = created[0]?.peminjamanMobilId;
            } else {
              const availVehicle = this.state.snapshot.kendaraan.find((veh) => {
                if (veh.status === 'Perawatan') return false;
                const overlap = this.state.snapshot.peminjaman.some((ln) => {
                  if (ln.jenisAset !== 'Kendaraan' || ln.asetId !== veh.kendaraanId) return false;
                  if (['Ditolak', 'Dibatalkan', 'Selesai'].includes(ln.status)) return false;
                  return (
                    tgl >= ln.tanggalMulai &&
                    tgl <= ln.tanggalSelesai &&
                    timeOverlaps(jamMulai, jamSelesai, ln.jamMulai, ln.jamSelesai)
                  );
                });
                return !overlap;
              });

              if (!availVehicle) {
                throw new Error(`Tidak ada mobil dinas tersedia pada ${tgl} pukul ${jamMulai}–${jamSelesai}.`);
              }

              pinjamMobilId = `PJM-AUTO-${Date.now()}-${idx}`;
              const loan: PeminjamanAset = {
                pinjamId: pinjamMobilId,
                jenisAset: 'Kendaraan',
                asetId: availVehicle.kendaraanId,
                namaAset: `${availVehicle.merkJenis} (${availVehicle.nopol})`,
                pemohonId: user.userId,
                namaPemohon: user.nama,
                noWaPemohon: user.noWa,
                unitId,
                tanggalMulai: tgl,
                tanggalSelesai: tgl,
                jamMulai,
                jamSelesai,
                tujuan: lokasi,
                keperluan: `Alokasi Otomatis Agenda: ${String(payload.judul)}`,
                penumpang: 3,
                status: 'Disetujui',
                approverId: user.userId,
                namaApprover: user.nama,
                createdAt: new Date().toISOString(),
              };
              this.state.snapshot.peminjaman.unshift(loan);
              availVehicle.status = 'Digunakan';
            }
          }

          const newItem: AgendaItem = {
            agendaId: `AGD-${Date.now()}-${idx}`,
            tanggal: tgl,
            jamMulai,
            jamSelesai,
            judul: String(payload.judul),
            kategoriId: String(payload.kategoriId),
            pimpinanId,
            namaPimpinan: namaPimpinan || String(payload.namaPimpinan),
            unitId,
            ruanganId,
            lokasi,
            isVirtual: isVirt,
            linkMeeting: cleanLinkMeeting,
            linkBahan: cleanLinkBahan,
            prioritas: (payload.prioritas as AgendaItem['prioritas']) || 'Sedang',
            status: 'Terjadwal',
            catatanDisposisi: payload.catatanDisposisi ? String(payload.catatanDisposisi).trim() : undefined,
            butuhMobil: Boolean(payload.butuhMobil),
            peminjamanMobilId: pinjamMobilId,
            batchMultiHariId: batchId,
            createdBy: user.userId,
            createdByName: user.nama,
            createdAt: new Date().toISOString(),
          };
          this.state.snapshot.agenda.unshift(newItem);
          created.push(newItem);
        }

        this.addNotification(
          ['Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 1', 'Pelaksana TURT', 'Pegawai'],
          'Agenda Baru Direkam',
          `${String(payload.judul)} (${dates.length} hari)`,
          'dashboard',
          created[0].agendaId,
        );
        this.addAudit(user, 'Agenda', 'CREATE', created[0].agendaId, `Rekam agenda "${String(payload.judul)}"`);
        this.persist();
        return created;
      }

      case 'updateAgendaStatus': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Sekretaris Pimpinan Tingkat 1',
          'Sekretaris Pimpinan Tingkat 2',
          'Pimpinan Tingkat 1',
          'Pimpinan Tingkat 2',
        ]);
        const updates = (payload.updates || {}) as Record<string, unknown>;
        const target = this.state.snapshot.agenda.find((a) => a.agendaId === String(payload.agendaId));
        if (!target) throw new Error('Agenda tidak ditemukan.');
        const scopedStatusUnitId = this.getSekpim2ScopedUnitId(user, [
          'Admin',
          'Sekretaris Pimpinan Tingkat 1',
          'Pimpinan Tingkat 1',
          'Pimpinan Tingkat 2',
        ]);
        if (scopedStatusUnitId && !this.isAgendaInUnit(target, scopedStatusUnitId)) {
          throw new Error('Akses ditolak: Anda hanya dapat memperbarui agenda bagian/bidang Anda sendiri.');
        }
        const vehicleAction = String(payload.vehicleAction || 'keep').trim();
        const isDelegationUpdate = 'delegasiUnitId' in updates || 'delegasiNama' in updates;
        if (isDelegationUpdate || vehicleAction === 'change' || vehicleAction === 'cancel') {
          this.requireRoles(actor, ['Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 1', 'Admin']);
          const tier1UnitIds = new Set(
            this.state.snapshot.unitKerja.filter((u) => u.tingkatPimpinan === 1).map((u) => u.unitId),
          );
          const tier1Users = this.state.snapshot.users.filter((u) => u.roles.includes('Pimpinan Tingkat 1'));
          const tier1UserIds = new Set(tier1Users.map((u) => u.userId));
          const tier1Names = new Set([
            ...this.state.snapshot.unitKerja
              .filter((u) => u.tingkatPimpinan === 1)
              .map((u) => u.namaPimpinan.trim().toLowerCase()),
            ...tier1Users.map((u) => u.nama.trim().toLowerCase()),
          ]);
          const isTier1Agenda =
            tier1UnitIds.has(target.pimpinanId) ||
            tier1UserIds.has(target.pimpinanId) ||
            tier1Names.has(target.namaPimpinan.trim().toLowerCase());
          if (!isTier1Agenda) {
            throw new Error('Delegasi hanya dapat dilakukan pada agenda yang dipimpin langsung oleh Pimpinan Tingkat 1.');
          }
        }

        const vehicleNoteRaw = String(payload.vehicleNote || '').trim();
        const noteSuffix = vehicleNoteRaw ? ` (Catatan: ${vehicleNoteRaw})` : '';
        const delegasiLabelForLoan =
          String(updates.delegasiNama || target.delegasiNama || '').trim() ||
          String(updates.delegasiUnitId || target.delegasiUnitId || '').trim() ||
          'Pimpinan Tingkat 2';
        let vehicleSummaryForAudit = '';

        const syncVehicleStatusLocal = (kendaraanId?: string) => {
          if (!kendaraanId) return;
          const veh = this.state.snapshot.kendaraan.find((k) => k.kendaraanId === kendaraanId);
          if (veh && veh.status !== 'Perawatan') {
            const hasActive = this.state.snapshot.peminjaman.some(
              (ln) =>
                ln.jenisAset === 'Kendaraan' &&
                ln.asetId === kendaraanId &&
                (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
            );
            veh.status = hasActive ? 'Digunakan' : 'Tersedia';
          }
        };

        const syncDriverStatusLocal = (driverId?: string) => {
          if (!driverId) return;
          const drv = this.state.snapshot.drivers.find((d) => d.driverId === driverId);
          if (drv && drv.status !== 'Izin') {
            const hasActive = this.state.snapshot.peminjaman.some(
              (ln) =>
                ln.driverId === driverId &&
                (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
            );
            drv.status = hasActive ? 'Bertugas' : 'Siaga';
          }
        };

        if (vehicleAction === 'cancel') {
          if (!target.peminjamanMobilId) {
            throw new Error('Agenda ini tidak memiliki peminjaman kendaraan terkait.');
          }
          const linkedLoan = this.state.snapshot.peminjaman.find(
            (ln) => ln.pinjamId === target.peminjamanMobilId && ln.jenisAset === 'Kendaraan',
          );
          if (!linkedLoan) {
            throw new Error('Data peminjaman kendaraan terkait tidak ditemukan.');
          }
          if (['Ditolak', 'Dibatalkan', 'Selesai'].includes(linkedLoan.status)) {
            throw new Error(`Peminjaman kendaraan sudah berstatus ${linkedLoan.status} dan tidak dapat dibatalkan.`);
          }
          const oldVehicleId = linkedLoan.asetId;
          const oldDriverId = linkedLoan.driverId;
          const oldDriverName = linkedLoan.namaDriver;
          const oldVehicleName = linkedLoan.namaAset;

          linkedLoan.status = 'Dibatalkan';
          linkedLoan.driverId = undefined;
          linkedLoan.namaDriver = undefined;
          const cancelNote = `Dibatalkan oleh ${user.nama} saat delegasi agenda "${target.judul}" ke ${delegasiLabelForLoan}${noteSuffix}.`;
          linkedLoan.catatanApprover = linkedLoan.catatanApprover
            ? `${linkedLoan.catatanApprover} | ${cancelNote}`
            : cancelNote;

          for (const ag of this.state.snapshot.agenda) {
            if (ag.peminjamanMobilId === linkedLoan.pinjamId) {
              ag.butuhMobil = false;
              ag.peminjamanMobilId = undefined;
            }
          }

          syncVehicleStatusLocal(oldVehicleId);
          syncDriverStatusLocal(oldDriverId);

          const driverInfo = oldDriverName ? ` (supir sebelumnya: ${oldDriverName})` : '';
          this.addNotification(
            ['Pelaksana TURT', 'Admin'],
            'Pembatalan Kendaraan (Delegasi)',
            `${user.nama} membatalkan peminjaman ${oldVehicleName}${driverInfo} pada ${linkedLoan.tanggalMulai} (${linkedLoan.jamMulai}–${linkedLoan.jamSelesai} WIB) karena agenda "${target.judul}" didelegasikan ke ${delegasiLabelForLoan}${noteSuffix}.`,
            'peminjaman',
            linkedLoan.pinjamId,
          );
          this.addAudit(
            user,
            'PeminjamanAset',
            'UPDATE',
            linkedLoan.pinjamId,
            `Batalkan ${oldVehicleName} saat delegasi agenda "${target.judul}" ke ${delegasiLabelForLoan}`,
          );
          vehicleSummaryForAudit = ` | Batal kendaraan: ${oldVehicleName}`;
        } else if (vehicleAction === 'change') {
          if (!target.peminjamanMobilId) {
            throw new Error('Agenda ini tidak memiliki peminjaman kendaraan terkait.');
          }
          const linkedLoan = this.state.snapshot.peminjaman.find(
            (ln) => ln.pinjamId === target.peminjamanMobilId && ln.jenisAset === 'Kendaraan',
          );
          if (!linkedLoan) {
            throw new Error('Data peminjaman kendaraan terkait tidak ditemukan.');
          }
          if (['Ditolak', 'Dibatalkan', 'Selesai'].includes(linkedLoan.status)) {
            throw new Error(`Peminjaman kendaraan sudah berstatus ${linkedLoan.status} dan tidak dapat diganti.`);
          }
          const newKendaraanId = String(payload.newKendaraanId || '').trim();
          if (!newKendaraanId) {
            throw new Error('Pilih kendaraan dinas pengganti.');
          }
          if (newKendaraanId === linkedLoan.asetId) {
            throw new Error('Kendaraan pengganti sama dengan kendaraan saat ini.');
          }
          const newVehicle = this.state.snapshot.kendaraan.find((k) => k.kendaraanId === newKendaraanId);
          if (!newVehicle) {
            throw new Error('Kendaraan pengganti tidak ditemukan.');
          }
          if (newVehicle.status === 'Perawatan') {
            throw new Error(`${newVehicle.merkJenis} (${newVehicle.nopol}) sedang dalam status Perawatan.`);
          }
          const overlap = this.state.snapshot.peminjaman.find((ln) => {
            if (ln.pinjamId === linkedLoan.pinjamId) return false;
            if (ln.jenisAset !== 'Kendaraan' || ln.asetId !== newKendaraanId) return false;
            if (['Ditolak', 'Dibatalkan', 'Selesai'].includes(ln.status)) return false;
            const dOverlap =
              linkedLoan.tanggalMulai <= ln.tanggalSelesai && linkedLoan.tanggalSelesai >= ln.tanggalMulai;
            return dOverlap && timeOverlaps(linkedLoan.jamMulai, linkedLoan.jamSelesai, ln.jamMulai, ln.jamSelesai);
          });
          if (overlap) {
            throw new Error(
              `${newVehicle.merkJenis} (${newVehicle.nopol}) bentrok jadwal peminjaman (${overlap.tanggalMulai} ${overlap.jamMulai}–${overlap.jamSelesai}).`,
            );
          }

          const oldVehicleId = linkedLoan.asetId;
          const oldVehicleName = linkedLoan.namaAset;
          const newVehicleName = `${newVehicle.merkJenis} (${newVehicle.nopol})`;

          linkedLoan.asetId = newVehicle.kendaraanId;
          linkedLoan.namaAset = newVehicleName;
          const swapNote = `Unit diganti dari ${oldVehicleName} ke ${newVehicleName} oleh ${user.nama} saat delegasi agenda "${target.judul}" ke ${delegasiLabelForLoan}${noteSuffix}.`;
          linkedLoan.catatanApprover = linkedLoan.catatanApprover
            ? `${linkedLoan.catatanApprover} | ${swapNote}`
            : swapNote;

          syncVehicleStatusLocal(oldVehicleId);
          syncVehicleStatusLocal(newVehicle.kendaraanId);

          this.addNotification(
            ['Pelaksana TURT', 'Admin'],
            'Penggantian Kendaraan (Delegasi)',
            `${user.nama} mengganti kendaraan agenda "${target.judul}" (${linkedLoan.tanggalMulai}, ${linkedLoan.jamMulai}–${linkedLoan.jamSelesai} WIB) dari ${oldVehicleName} ke ${newVehicleName} karena delegasi ke ${delegasiLabelForLoan}${noteSuffix}. Mohon penyesuaian supir bila diperlukan.`,
            'peminjaman',
            linkedLoan.pinjamId,
          );
          this.addAudit(
            user,
            'PeminjamanAset',
            'UPDATE',
            linkedLoan.pinjamId,
            `Ganti kendaraan dari ${oldVehicleName} ke ${newVehicleName} saat delegasi agenda "${target.judul}" ke ${delegasiLabelForLoan}`,
          );
          vehicleSummaryForAudit = ` | Ganti kendaraan: ${oldVehicleName} → ${newVehicleName}`;
        }

        const prevStatus = target.status;
        Object.assign(target, updates);
        if ('status' in updates && target.status && target.status !== prevStatus) {
          this.addNotification(
            ['Sekretaris Pimpinan Tingkat 1', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Pegawai'],
            `Status Agenda: ${target.status}`,
            `"${target.judul}" (${target.tanggal}, ${target.jamMulai}–${target.jamSelesai} WIB) diubah dari ${prevStatus} menjadi ${target.status}.`,
            'dashboard',
            target.agendaId,
          );
        }
        if ('delegasiUnitId' in updates) {
          const nextUnitId = String(updates.delegasiUnitId || '').trim();
          if (nextUnitId) {
            const unit = this.state.snapshot.unitKerja.find((u) => u.unitId === nextUnitId);
            const recipients = this.state.snapshot.users.filter(
              (u) =>
                u.roles.includes('Pimpinan Tingkat 2') &&
                (u.unitId === nextUnitId ||
                  (unit ? u.nama.trim().toLowerCase() === unit.namaPimpinan.trim().toLowerCase() : false)),
            );
            const title = 'Delegasi Kehadiran Agenda';
            const message = `${user.nama} mendelegasikan agenda "${target.judul}" (${target.tanggal}, ${target.jamMulai}–${target.jamSelesai} WIB) kepada ${target.delegasiNama || unit?.jabatanPimpinan || nextUnitId}.${vehicleSummaryForAudit}`;
            if (recipients.length > 0) {
              for (const rec of recipients) {
                this.addNotification([], title, message, 'dashboard', target.agendaId, rec.userId);
              }
            } else {
              this.addNotification(['Pimpinan Tingkat 2'], title, message, 'dashboard', target.agendaId);
            }
          }
        }
        this.addAudit(
          user,
          'Agenda',
          'UPDATE',
          target.agendaId,
          `Perbarui agenda "${target.judul}"${vehicleSummaryForAudit}`,
        );
        this.persist();
        return target;
      }

      case 'duplicateAgendaTomorrow': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Sekretaris Pimpinan Tingkat 1',
          'Sekretaris Pimpinan Tingkat 2',
        ]);
        const src = this.state.snapshot.agenda.find((a) => a.agendaId === String(payload.agendaId));
        if (!src) throw new Error('Agenda sumber tidak ditemukan.');
        const scopedDupUnitId = this.getSekpim2ScopedUnitId(user, [
          'Admin',
          'Sekretaris Pimpinan Tingkat 1',
        ]);
        if (scopedDupUnitId && !this.isAgendaInUnit(src, scopedDupUnitId)) {
          throw new Error('Akses ditolak: Anda hanya dapat menduplikasi agenda bagian/bidang Anda sendiri.');
        }
        const dt = new Date(`${src.tanggal}T00:00:00Z`);
        dt.setUTCDate(dt.getUTCDate() + 1);
        const nextDate = dt.toISOString().slice(0, 10);
        return this.dispatch(
          'saveAgenda',
          {
            ...src,
            agendaId: undefined,
            tanggal: nextDate,
            tanggalMulai: nextDate,
            tanggalSelesai: nextDate,
            butuhMobil: false,
          },
          token,
        );
      }

      case 'deleteAgenda': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Sekretaris Pimpinan Tingkat 1',
          'Sekretaris Pimpinan Tingkat 2',
        ]);
        const id = String(payload.agendaId);
        const idx = this.state.snapshot.agenda.findIndex((a) => a.agendaId === id);
        if (idx === -1) throw new Error('Agenda tidak ditemukan.');
        const scopedDelUnitId = this.getSekpim2ScopedUnitId(user, [
          'Admin',
          'Sekretaris Pimpinan Tingkat 1',
        ]);
        if (scopedDelUnitId && !this.isAgendaInUnit(this.state.snapshot.agenda[idx], scopedDelUnitId)) {
          throw new Error('Akses ditolak: Anda hanya dapat menghapus agenda bagian/bidang Anda sendiri.');
        }
        const [removed] = this.state.snapshot.agenda.splice(idx, 1);
        this.addAudit(user, 'Agenda', 'DELETE', id, `Hapus agenda "${removed.judul}"`);
        this.persist();
        return true;
      }

      case 'createLoan': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Pegawai',
          'Pimpinan Tingkat 1',
          'Pimpinan Tingkat 2',
          'Sekretaris Pimpinan Tingkat 1',
          'Sekretaris Pimpinan Tingkat 2',
          'Pelaksana TURT',
        ]);
        const tanggalMulai = String(payload.tanggalMulai);
        const tanggalSelesai = String(payload.tanggalSelesai || tanggalMulai);
        const dates = dateRangeDays(tanggalMulai, tanggalSelesai);
        const jamMulai = String(payload.jamMulai);
        const jamSelesai = String(payload.jamSelesai);
        if (toMinutes(jamSelesai) <= toMinutes(jamMulai)) {
          throw new Error('Jam selesai harus lebih besar dari jam mulai.');
        }

        const isBatchPayload = Array.isArray(payload.asetItems) && payload.asetItems.length > 0;
        const rawItems: Array<{ asetId: string; namaAset: string }> = isBatchPayload
          ? (payload.asetItems as Array<Record<string, unknown>>).map((it) => ({
              asetId: String(it?.asetId || '').trim(),
              namaAset: String(it?.namaAset || it?.asetId || '').trim(),
            }))
          : [
              {
                asetId: String(payload.asetId || '').trim(),
                namaAset: String(payload.namaAset || payload.asetId || '').trim(),
              },
            ];

        const seenIds = new Set<string>();
        const itemsToCreate: Array<{ asetId: string; namaAset: string }> = [];
        for (const it of rawItems) {
          if (!it.asetId || seenIds.has(it.asetId)) continue;
          seenIds.add(it.asetId);
          itemsToCreate.push(it);
        }
        if (itemsToCreate.length === 0) {
          throw new Error('Pilih minimal 1 aset yang akan dipinjam.');
        }

        for (const item of itemsToCreate) {
          if (payload.jenisAset === 'Peralatan') {
            const sipConflict = (this.state.snapshot.sipLaptop || []).find((s) => {
              if (s.alatId !== item.asetId || s.status !== 'Aktif') return false;
              const sipStart = s.tanggalMulai || '1900-01-01';
              const sipEnd = s.tanggalBerakhir || '9999-12-31';
              return tanggalMulai <= sipEnd && tanggalSelesai >= sipStart;
            });
            if (sipConflict) {
              throw new Error(
                `${item.namaAset} sedang dipinjam melalui SIP Laptop aktif oleh ${sipConflict.namaPeminjam}${sipConflict.nomorSip ? ` (${sipConflict.nomorSip})` : ''}.`,
              );
            }
          }
          for (const tgl of dates) {
            for (const ln of this.state.snapshot.peminjaman) {
              if (ln.asetId !== item.asetId) continue;
              if (['Ditolak', 'Dibatalkan', 'Selesai'].includes(ln.status)) continue;
              if (
                tgl >= ln.tanggalMulai &&
                tgl <= ln.tanggalSelesai &&
                timeOverlaps(jamMulai, jamSelesai, ln.jamMulai, ln.jamSelesai)
              ) {
                throw new Error(
                  `Bentrok peminjaman ${item.namaAset} pada ${tgl} (${ln.jamMulai}–${ln.jamSelesai}) oleh ${ln.namaPemohon}`,
                );
              }
            }
          }
        }

        const baseTs = Date.now();
        const nowIso = new Date().toISOString();
        const sharedBatchId = dates.length > 1 || itemsToCreate.length > 1 ? `BATCH-PJM-${baseTs}` : undefined;
        const isKendaraanLoan = payload.jenisAset === 'Kendaraan';
        const perluSupirVal = isKendaraanLoan
          ? !(
              payload.perluSupir === false ||
              String(payload.perluSupir || '').trim().toUpperCase() === 'FALSE' ||
              String(payload.perluSupir || '').trim() === '0'
            )
          : undefined;
        const createdLoans: PeminjamanAset[] = itemsToCreate.map((item, idx) => ({
          pinjamId: itemsToCreate.length > 1 ? `PJM-${baseTs}-${idx}` : `PJM-${baseTs}`,
          jenisAset: payload.jenisAset as PeminjamanAset['jenisAset'],
          asetId: item.asetId,
          namaAset: item.namaAset,
          pemohonId: user.userId,
          namaPemohon: user.nama,
          noWaPemohon: payload.noWaPemohon ? String(payload.noWaPemohon) : user.noWa,
          unitId: user.unitId,
          tanggalMulai,
          tanggalSelesai,
          jamMulai,
          jamSelesai,
          tujuan: String(payload.tujuan),
          keperluan: String(payload.keperluan),
          penumpang: Number(payload.penumpang || 1),
          ...(isKendaraanLoan ? { perluSupir: perluSupirVal } : {}),
          status: 'Menunggu',
          batchMultiHariId: sharedBatchId,
          createdAt: nowIso,
        }));

        for (let i = createdLoans.length - 1; i >= 0; i--) {
          this.state.snapshot.peminjaman.unshift(createdLoans[i]);
        }

        const summaryNames = createdLoans.map((l) => l.namaAset).join(', ');
        const supirTag = isKendaraanLoan && perluSupirVal === false ? ' (Tanpa Supir)' : '';
        this.addNotification(
          ['Pelaksana TURT', 'Admin'],
          `Permohonan Peminjaman ${createdLoans[0].jenisAset}`,
          createdLoans.length > 1
            ? `${user.nama} mengajukan ${createdLoans.length} peralatan (${summaryNames}) pada ${tanggalMulai}`
            : `${user.nama} mengajukan ${createdLoans[0].namaAset}${supirTag} (${tanggalMulai})`,
          'peminjaman',
          createdLoans[0].pinjamId,
        );
        this.addAudit(
          user,
          'PeminjamanAset',
          'CREATE',
          createdLoans[0].pinjamId,
          createdLoans.length > 1
            ? `Pengajuan ${createdLoans.length} peralatan: ${summaryNames}`
            : `Pengajuan ${createdLoans[0].namaAset}${supirTag}`,
        );
        this.persist();
        return isBatchPayload ? createdLoans : createdLoans[0];
      }

      case 'approveLoan': {
        const user = this.requireRoles(actor, ['Pelaksana TURT']);
        const loan = this.state.snapshot.peminjaman.find((l) => l.pinjamId === String(payload.pinjamId));
        if (!loan) throw new Error('Data peminjaman tidak ditemukan.');
        const updates = (payload.updates || {}) as Partial<PeminjamanAset>;
        const prevDriverId = loan.driverId;
        Object.assign(loan, updates, { approverId: user.userId, namaApprover: user.nama });
        if (updates.driverId !== undefined) {
          const cleanDriverId = String(updates.driverId || '').trim();
          if (!cleanDriverId) {
            loan.driverId = undefined;
            loan.namaDriver = undefined;
          } else {
            const drv = this.state.snapshot.drivers.find((d) => d.driverId === cleanDriverId);
            loan.driverId = cleanDriverId;
            if (drv) {
              loan.namaDriver = drv.nama;
            }
          }
        }
        if (loan.jenisAset === 'Kendaraan' && loan.asetId) {
          const veh = this.state.snapshot.kendaraan.find((k) => k.kendaraanId === loan.asetId);
          if (veh && veh.status !== 'Perawatan') {
            const hasActiveVeh = this.state.snapshot.peminjaman.some(
              (ln) =>
                ln.jenisAset === 'Kendaraan' &&
                ln.asetId === loan.asetId &&
                (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
            );
            veh.status = hasActiveVeh ? 'Digunakan' : 'Tersedia';
          }
        } else if (loan.jenisAset === 'Peralatan' && loan.asetId) {
          this.syncEquipmentStatus(loan.asetId);
        }
        const affectedDrivers = new Set(
          [prevDriverId, loan.driverId].filter((id): id is string => Boolean(id && id.trim())),
        );
        for (const drvId of affectedDrivers) {
          const drv = this.state.snapshot.drivers.find((d) => d.driverId === drvId);
          if (drv && drv.status !== 'Izin') {
            const hasActiveDrv = this.state.snapshot.peminjaman.some(
              (ln) =>
                ln.driverId === drvId &&
                (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
            );
            drv.status = hasActiveDrv ? 'Bertugas' : 'Siaga';
          }
        }
        this.addNotification(
          ['Pegawai', 'Pelaksana TURT'],
          `Pembaruan Peminjaman: ${loan.status}`,
          `${loan.namaAset} kini berstatus ${loan.status} (oleh ${user.nama}).`,
          'peminjaman',
          loan.pinjamId,
          loan.pemohonId,
        );
        this.addAudit(user, 'PeminjamanAset', 'UPDATE', loan.pinjamId, `Status peminjaman -> ${loan.status}`);
        this.persist();
        return loan;
      }

      case 'savePemeliharaanKendaraan': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana TURT']);
        const kendaraanId = String(payload.kendaraanId || '').trim();
        const veh = this.state.snapshot.kendaraan.find((k) => k.kendaraanId === kendaraanId);
        if (!veh) throw new Error('Data kendaraan dinas tidak ditemukan.');

        const jenisKegiatan = String(payload.jenisKegiatan || 'Pengisian BBM') as PemeliharaanJenis;
        const tanggal = String(payload.tanggal || '').trim();
        if (!tanggal) throw new Error('Tanggal pemeliharaan / pengisian BBM wajib diisi.');

        const odometerKm = Number(payload.odometerKm || 0);
        const biayaRp = Number(payload.biayaRp || 0);
        const literBbm = payload.literBbm !== undefined && payload.literBbm !== '' ? Number(payload.literBbm) : undefined;
        const servisBerikutnyaKm =
          payload.servisBerikutnyaKm !== undefined && payload.servisBerikutnyaKm !== ''
            ? Number(payload.servisBerikutnyaKm)
            : undefined;
        const namaKendaraan = `${veh.merkJenis} (${veh.nopol})`;

        const editId = payload.maintenanceId ? String(payload.maintenanceId) : '';
        let saved: PemeliharaanKendaraanBbm;

        if (editId) {
          const existing = this.state.snapshot.pemeliharaanKendaraan.find((m) => m.maintenanceId === editId);
          if (!existing) throw new Error('Catatan pemeliharaan tidak ditemukan.');
          Object.assign(existing, {
            kendaraanId: veh.kendaraanId,
            namaKendaraan,
            tanggal,
            jenisKegiatan,
            odometerKm,
            literBbm,
            jenisBbm: payload.jenisBbm ? String(payload.jenisBbm) : undefined,
            biayaRp,
            bengkelAtauSpbu: String(payload.bengkelAtauSpbu || '-'),
            servisBerikutnyaKm,
            keterangan: String(payload.keterangan || ''),
          });
          saved = existing;
          this.addAudit(user, 'PemeliharaanKendaraan', 'UPDATE', editId, `Ubah ${jenisKegiatan} ${namaKendaraan}`);
        } else {
          saved = {
            maintenanceId: `MNT-${Date.now()}`,
            kendaraanId: veh.kendaraanId,
            namaKendaraan,
            tanggal,
            jenisKegiatan,
            odometerKm,
            literBbm,
            jenisBbm: payload.jenisBbm ? String(payload.jenisBbm) : undefined,
            biayaRp,
            bengkelAtauSpbu: String(payload.bengkelAtauSpbu || '-'),
            servisBerikutnyaKm,
            keterangan: String(payload.keterangan || ''),
            dicatatOleh: user.nama,
            createdAt: new Date().toISOString(),
          };
          this.state.snapshot.pemeliharaanKendaraan.unshift(saved);
          this.addAudit(user, 'PemeliharaanKendaraan', 'CREATE', saved.maintenanceId, `Catat ${jenisKegiatan} ${namaKendaraan}`);
        }

        const nextVehStatus = String(payload.statusKendaraan || '');
        if (nextVehStatus === 'Tersedia' || nextVehStatus === 'Digunakan' || nextVehStatus === 'Perawatan') {
          veh.status = nextVehStatus;
        }

        if (servisBerikutnyaKm && servisBerikutnyaKm > 0 && odometerKm > 0 && servisBerikutnyaKm - odometerKm <= 300) {
          const remKm = servisBerikutnyaKm - odometerKm;
          this.addNotification(
            ['Admin', 'Pelaksana TURT'],
            'Pengingat Servis Berkala · Kendaraan',
            `${namaKendaraan}: ${remKm <= 0 ? `lewat ${Math.abs(remKm).toLocaleString('id-ID')} km` : `sisa ${remKm.toLocaleString('id-ID')} km`} menuju target ${servisBerikutnyaKm.toLocaleString('id-ID')} km.`,
            'peminjaman',
            veh.kendaraanId,
          );
        }

        this.persist();
        return saved;
      }

      case 'deletePemeliharaanKendaraan': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana TURT']);
        const maintenanceId = String(payload.maintenanceId || '');
        const idx = this.state.snapshot.pemeliharaanKendaraan.findIndex((m) => m.maintenanceId === maintenanceId);
        if (idx === -1) throw new Error('Catatan pemeliharaan tidak ditemukan.');
        const [removed] = this.state.snapshot.pemeliharaanKendaraan.splice(idx, 1);
        this.addAudit(
          user,
          'PemeliharaanKendaraan',
          'DELETE',
          maintenanceId,
          `Hapus catatan ${removed.jenisKegiatan} ${removed.namaKendaraan}`,
        );
        this.persist();
        return true;
      }

      case 'saveSipLaptop': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana TURT']);
        if (!Array.isArray(this.state.snapshot.sipLaptop)) {
          this.state.snapshot.sipLaptop = [];
        }
        const editId = payload.sipId ? String(payload.sipId).trim() : '';
        const existing = editId
          ? this.state.snapshot.sipLaptop.find((s) => s.sipId === editId)
          : undefined;
        if (editId && !existing) {
          throw new Error('Data Riwayat SIP Laptop tidak ditemukan.');
        }

        const rawAlatId = String(payload.alatId || '').trim();
        const masterLaptop = rawAlatId
          ? this.state.snapshot.peralatan.find((p) => p.alatId === rawAlatId)
          : undefined;
        const namaLaptop = (masterLaptop?.namaAlat || String(payload.namaLaptop || '')).trim();
        if (!namaLaptop) {
          throw new Error('Pilih atau masukkan nama perangkat laptop terlebih dahulu.');
        }
        const kodeAset = (masterLaptop?.kode || String(payload.kodeAset || '')).trim() || undefined;
        const alatId = masterLaptop ? masterLaptop.alatId : rawAlatId || `MANUAL-${Date.now()}`;

        const namaPeminjam = String(payload.namaPeminjam || '').trim();
        if (!namaPeminjam) {
          throw new Error('Nama pegawai pemegang laptop wajib diisi.');
        }

        const tanggalMulai = String(payload.tanggalMulai || '').trim();
        if (!tanggalMulai) {
          throw new Error('Tanggal mulai berlaku SIP laptop wajib diisi.');
        }
        const tanggalBerakhir = String(payload.tanggalBerakhir || '').trim() || undefined;
        if (tanggalBerakhir && tanggalBerakhir < tanggalMulai) {
          throw new Error('Tanggal berakhir SIP tidak boleh lebih awal dari tanggal mulai.');
        }

        const rawStatus = String(payload.status || 'Aktif').trim();
        const status: SipLaptopStatus =
          rawStatus === 'Dikembalikan' || rawStatus === 'Berakhir' ? rawStatus : 'Aktif';
        const tanggalKembaliInput = String(payload.tanggalKembali || '').trim();
        const tanggalKembali =
          status === 'Dikembalikan'
            ? tanggalKembaliInput || new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
            : tanggalKembaliInput || undefined;

        if (status === 'Aktif' && masterLaptop) {
          const checkEnd = tanggalBerakhir || '9999-12-31';
          const sipClash = this.state.snapshot.sipLaptop.find((s) => {
            if (s.sipId === editId || s.status !== 'Aktif' || s.alatId !== masterLaptop.alatId) return false;
            const sStart = s.tanggalMulai || '1900-01-01';
            const sEnd = s.tanggalBerakhir || '9999-12-31';
            return tanggalMulai <= sEnd && checkEnd >= sStart;
          });
          if (sipClash) {
            throw new Error(
              `Laptop "${masterLaptop.namaAlat}" sedang memiliki SIP aktif atas nama ${sipClash.namaPeminjam}.`,
            );
          }

          const loanClash = this.state.snapshot.peminjaman.find((ln) => {
            if (ln.jenisAset !== 'Peralatan' || ln.asetId !== masterLaptop.alatId) return false;
            if (!['Disetujui', 'Digunakan'].includes(ln.status)) return false;
            return tanggalMulai <= ln.tanggalSelesai && checkEnd >= ln.tanggalMulai;
          });
          if (loanClash) {
            throw new Error(
              `Laptop "${masterLaptop.namaAlat}" sedang dipinjam aktif oleh ${loanClash.namaPemohon} (${loanClash.tanggalMulai}).`,
            );
          }
        }

        const keperluan = String(payload.keperluan || '').trim() || 'Penggunaan laptop dinas jangka panjang';
        const nowIso = new Date().toISOString();
        const prevAlatId = existing?.alatId;

        const nextDocDataUrl =
          payload.docDataUrlSip !== undefined
            ? String(payload.docDataUrlSip || '').trim() || undefined
            : existing?.docDataUrlSip;
        const nextDocName =
          payload.namaDokumenSip !== undefined
            ? String(payload.namaDokumenSip || '').trim() || undefined
            : existing?.namaDokumenSip;

        let saved: SipLaptopRecord;
        if (existing) {
          Object.assign(existing, {
            alatId,
            kodeAset,
            namaLaptop,
            spesifikasiAtauSn: String(payload.spesifikasiAtauSn || '').trim() || undefined,
            peminjamId: String(payload.peminjamId || existing.peminjamId || '').trim(),
            namaPeminjam,
            nipPeminjam: String(payload.nipPeminjam || '-').trim() || '-',
            jabatanPeminjam: String(payload.jabatanPeminjam || '').trim() || undefined,
            unitId: String(payload.unitId || existing.unitId || 'UNIT-UMUM').trim(),
            nomorSip: String(payload.nomorSip || '').trim() || undefined,
            tanggalMulai,
            tanggalBerakhir,
            tanggalKembali,
            keperluan,
            kondisiPinjam: payload.kondisiPinjam === 'Perbaikan' ? 'Perbaikan' : 'Baik',
            kondisiKembali: String(payload.kondisiKembali || '').trim() || undefined,
            status,
            namaDokumenSip: nextDocName,
            docDataUrlSip: nextDocDataUrl,
            catatan: String(payload.catatan || '').trim() || undefined,
            updatedAt: nowIso,
          });
          saved = existing;
          this.addAudit(
            user,
            'SipLaptop',
            'UPDATE',
            existing.sipId,
            `Ubah SIP Laptop ${namaLaptop} (${namaPeminjam}) [${status}]`,
          );
        } else {
          saved = {
            sipId: `SIP-LTP-${Date.now()}`,
            alatId,
            kodeAset,
            namaLaptop,
            spesifikasiAtauSn: String(payload.spesifikasiAtauSn || '').trim() || undefined,
            peminjamId: String(payload.peminjamId || '').trim() || `PGW-MAN-${Date.now()}`,
            namaPeminjam,
            nipPeminjam: String(payload.nipPeminjam || '-').trim() || '-',
            jabatanPeminjam: String(payload.jabatanPeminjam || '').trim() || undefined,
            unitId: String(payload.unitId || 'UNIT-UMUM').trim(),
            nomorSip: String(payload.nomorSip || '').trim() || undefined,
            tanggalMulai,
            tanggalBerakhir,
            tanggalKembali,
            keperluan,
            kondisiPinjam: payload.kondisiPinjam === 'Perbaikan' ? 'Perbaikan' : 'Baik',
            kondisiKembali: String(payload.kondisiKembali || '').trim() || undefined,
            status,
            namaDokumenSip: nextDocName,
            docDataUrlSip: nextDocDataUrl,
            catatan: String(payload.catatan || '').trim() || undefined,
            dicatatOleh: user.nama,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          this.state.snapshot.sipLaptop.unshift(saved);
          this.addAudit(
            user,
            'SipLaptop',
            'CREATE',
            saved.sipId,
            `Rekam SIP Laptop ${namaLaptop} -> ${namaPeminjam}`,
          );
        }

        if (prevAlatId && prevAlatId !== alatId) {
          this.syncEquipmentStatus(prevAlatId);
        }
        this.syncEquipmentStatus(alatId);

        if (status === 'Aktif' && tanggalBerakhir) {
          const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const daysLeft = diffDaysIsoServer(todayWib, tanggalBerakhir);
          if (daysLeft !== null && daysLeft <= 7) {
            this.addNotification(
              ['Admin', 'Pelaksana TURT'],
              'Pengingat Masa Berlaku · SIP Laptop',
              `${namaLaptop}${saved.nomorSip ? ` · ${saved.nomorSip}` : ''} (${namaPeminjam}): ${formatExpiryDaysText(daysLeft)} (batas ${tanggalBerakhir}).`,
              'peminjaman',
              saved.sipId,
            );
          }
        }

        this.persist();
        return saved;
      }

      case 'returnSipLaptop': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana TURT']);
        const sipId = String(payload.sipId || '').trim();
        const rec = (this.state.snapshot.sipLaptop || []).find((s) => s.sipId === sipId);
        if (!rec) throw new Error('Data Riwayat SIP Laptop tidak ditemukan.');

        const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const tanggalKembali = String(payload.tanggalKembali || todayWib).trim();
        if (tanggalKembali < rec.tanggalMulai) {
          throw new Error('Tanggal pengembalian tidak boleh lebih awal dari tanggal mulai SIP.');
        }

        const kondisiKembali = String(payload.kondisiKembali || 'Baik').trim();
        const catatanTambahan = String(payload.catatan || '').trim();

        rec.status = 'Dikembalikan';
        rec.tanggalKembali = tanggalKembali;
        rec.kondisiKembali = kondisiKembali;
        if (catatanTambahan) {
          rec.catatan = rec.catatan ? `${rec.catatan} · Kembali: ${catatanTambahan}` : catatanTambahan;
        }
        rec.updatedAt = new Date().toISOString();

        const eq = this.state.snapshot.peralatan.find((a) => a.alatId === rec.alatId);
        if (eq && kondisiKembali === 'Perbaikan') {
          eq.kondisi = 'Perbaikan';
        }
        this.syncEquipmentStatus(rec.alatId);
        this.addAudit(
          user,
          'SipLaptop',
          'RETURN',
          rec.sipId,
          `Pengembalian SIP Laptop ${rec.namaLaptop} dari ${rec.namaPeminjam} (${kondisiKembali})`,
        );
        this.persist();
        return rec;
      }

      case 'deleteSipLaptop': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana TURT']);
        const sipId = String(payload.sipId || '').trim();
        const list = this.state.snapshot.sipLaptop || [];
        const idx = list.findIndex((s) => s.sipId === sipId);
        if (idx === -1) throw new Error('Data Riwayat SIP Laptop tidak ditemukan.');
        const [removed] = list.splice(idx, 1);
        this.syncEquipmentStatus(removed.alatId);
        this.addAudit(
          user,
          'SipLaptop',
          'DELETE',
          sipId,
          `Hapus riwayat SIP Laptop ${removed.namaLaptop} (${removed.namaPeminjam})`,
        );
        this.persist();
        return true;
      }

      case 'createAtkRequest': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Pegawai',
          'Pimpinan Tingkat 1',
          'Pimpinan Tingkat 2',
          'Sekretaris Pimpinan Tingkat 1',
          'Sekretaris Pimpinan Tingkat 2',
          'Pelaksana TURT',
        ]);
        const items = (payload.items || []) as PermintaanATK['items'];
        if (items.length === 0) throw new Error('Pilih minimal 1 item ATK.');
        const req: PermintaanATK = {
          reqId: `REQ-ATK-${Date.now()}`,
          pemohonId: user.userId,
          namaPemohon: user.nama,
          unitId: user.unitId,
          tanggal: new Date().toISOString().slice(0, 10),
          items,
          keperluan: String(payload.keperluan || ''),
          status: 'Menunggu',
          createdAt: new Date().toISOString(),
        };
        this.state.snapshot.permintaanAtk.unshift(req);
        this.addNotification(
          ['Pelaksana TURT', 'Admin'],
          'Permintaan ATK Baru',
          `${user.nama} mengajukan ${items.length} jenis ATK.`,
          'atk',
          req.reqId,
        );
        this.addAudit(user, 'PermintaanATK', 'CREATE', req.reqId, `Permohonan ATK oleh ${user.nama}`);
        this.persist();
        return req;
      }

      case 'approveAtkRequest': {
        const user = this.requireRoles(actor, ['Pelaksana TURT']);
        const req = this.state.snapshot.permintaanAtk.find((r) => r.reqId === String(payload.reqId));
        if (!req) throw new Error('Permohonan ATK tidak ditemukan.');
        const decision = String(payload.decision) as PermintaanATK['status'];
        if (req.status !== 'Menunggu' && decision === 'Disetujui') {
          throw new Error('Permohonan ATK sudah disetujui sebelumnya.');
        }

        if (decision === 'Disetujui') {
          for (const item of req.items) {
            const master = this.state.snapshot.atkMaster.find((m) => m.atkId === item.atkId);
            if (!master || master.stokSaatIni < item.jumlah) {
              throw new Error(`Stok "${item.namaBarang}" tidak mencukupi (tersedia ${master?.stokSaatIni ?? 0}).`);
            }
          }
          for (const item of req.items) {
            const master = this.state.snapshot.atkMaster.find((m) => m.atkId === item.atkId);
            if (master) master.stokSaatIni -= item.jumlah;
          }
        }

        req.status = decision;
        req.approverId = user.userId;
        req.catatanApprover = payload.catatan ? String(payload.catatan) : undefined;
        this.addNotification(
          ['Pegawai', 'Pelaksana TURT'],
          `Permintaan ATK ${decision}`,
          `Permohonan ${req.reqId} telah ${decision}.`,
          'atk',
          req.reqId,
          req.pemohonId,
        );
        this.addAudit(user, 'PermintaanATK', decision.toUpperCase(), req.reqId, `ATK ${req.reqId} -> ${decision}`);
        this.persist();
        return req;
      }

      case 'createRumdinRequest': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Pegawai',
          'Pimpinan Tingkat 1',
          'Pimpinan Tingkat 2',
          'Pelaksana TURT',
          'Sekretaris Pimpinan Tingkat 1',
          'Sekretaris Pimpinan Tingkat 2',
        ]);
        const rumdin = this.state.snapshot.rumahDinas.find((r) => r.rumdinId === String(payload.rumdinId));
        if (!rumdin) throw new Error('Unit Rumah Dinas tidak ditemukan.');
        if (rumdin.statusKondisi === 'Renovasi' || rumdin.statusKondisi === 'Rusak Berat') {
          throw new Error(`Rumah Dinas "${rumdin.namaRumah}" sedang dalam status ${rumdin.statusKondisi}.`);
        }
        const tanggalMasuk = String(payload.tanggalMasuk);
        const tanggalKeluar = String(payload.tanggalKeluar);
        if (tanggalKeluar < tanggalMasuk) throw new Error('Tanggal keluar tidak boleh sebelum tanggal masuk.');

        // Pra-validasi bentrok hunian aktif
        const clash = this.state.snapshot.hunianRumdin.find(
          (h) =>
            h.rumdinId === rumdin.rumdinId &&
            h.status === 'Aktif' &&
            !(tanggalKeluar < h.tanggalMasuk || tanggalMasuk > h.tanggalKeluar),
        );
        if (clash) {
          throw new Error(
            `Rumah Dinas "${rumdin.namaRumah}" masih aktif ditempati oleh ${clash.namaPenghuni} pada periode tersebut.`,
          );
        }

        const hunian: HunianRumdin = {
          hunianId: `HUN-${Date.now()}`,
          rumdinId: rumdin.rumdinId,
          namaRumah: rumdin.namaRumah,
          penghuniId: user.userId,
          namaPenghuni: user.nama,
          nipPenghuni: user.nip,
          unitId: user.unitId,
          tanggalMasuk,
          tanggalKeluar,
          keperluan: String(payload.keperluan || ''),
          status: 'Menunggu',
          createdAt: new Date().toISOString(),
        };
        this.state.snapshot.hunianRumdin.unshift(hunian);
        this.addNotification(
          ['Pelaksana TURT', 'Admin'],
          'Permohonan Rumah Dinas',
          `${user.nama} mengajukan penempatan ${rumdin.namaRumah}.`,
          'rumah-dinas',
          hunian.hunianId,
        );
        this.addAudit(user, 'HunianRumdin', 'CREATE', hunian.hunianId, `Pengajuan ${rumdin.namaRumah}`);
        this.persist();
        return hunian;
      }

      case 'approveRumdin': {
        const user = this.requireRoles(actor, ['Pelaksana TURT']);
        const hunian = this.state.snapshot.hunianRumdin.find((h) => h.hunianId === String(payload.hunianId));
        if (!hunian) throw new Error('Data hunian tidak ditemukan.');
        const decision = String(payload.decision) as HunianRumdin['status'];

        if (decision === 'Aktif') {
          const clash = this.state.snapshot.hunianRumdin.find(
            (h) =>
              h.hunianId !== hunian.hunianId &&
              h.rumdinId === hunian.rumdinId &&
              h.status === 'Aktif' &&
              !(hunian.tanggalKeluar < h.tanggalMasuk || hunian.tanggalMasuk > h.tanggalKeluar),
          );
          if (clash) {
            throw new Error(
              `Bentrok hunian: "${hunian.namaRumah}" masih aktif dihuni oleh ${clash.namaPenghuni} (${clash.tanggalMasuk} s.d. ${clash.tanggalKeluar}).`,
            );
          }
        }

        hunian.status = decision;
        hunian.approverId = user.userId;
        hunian.namaApprover = user.nama;
        hunian.catatanApprover = payload.catatan ? String(payload.catatan) : undefined;
        this.addNotification(
          ['Pegawai', 'Pelaksana TURT'],
          `Status Rumah Dinas: ${decision}`,
          `${hunian.namaRumah} (${hunian.namaPenghuni}) -> ${decision} (oleh ${user.nama}).`,
          'rumah-dinas',
          hunian.hunianId,
          hunian.penghuniId,
        );
        this.addAudit(user, 'HunianRumdin', decision.toUpperCase(), hunian.hunianId, `Hunian -> ${decision}`);
        this.persist();
        return hunian;
      }

      case 'recordRumdinHistory': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana TURT']);
        const rumdin = this.state.snapshot.rumahDinas.find((r) => r.rumdinId === String(payload.rumdinId));
        if (!rumdin) throw new Error('Unit Rumah Dinas tidak ditemukan.');

        const sumberPenghuni = String(payload.sumberPenghuni || 'pegawai') === 'eksternal' ? 'eksternal' : 'pegawai';
        const namaPenghuni = String(payload.namaPenghuni || '').trim();
        if (!namaPenghuni) throw new Error('Nama penghuni rumah dinas wajib diisi.');

        const sipBerlakuMulai = String(payload.sipBerlakuMulai || payload.tanggalMasuk || '').trim();
        const sipBerlakuSampai = String(payload.sipBerlakuSampai || payload.tanggalKeluar || '').trim();
        if (!sipBerlakuMulai || !sipBerlakuSampai || sipBerlakuSampai < sipBerlakuMulai) {
          throw new Error('Masa berlaku SIP tidak valid (tanggal berakhir tidak boleh sebelum tanggal mulai).');
        }

        const status: HunianRumdin['status'] = String(payload.status || 'Aktif') === 'Selesai' ? 'Selesai' : 'Aktif';
        if (status === 'Aktif') {
          const clash = this.state.snapshot.hunianRumdin.find(
            (h) =>
              h.rumdinId === rumdin.rumdinId &&
              h.status === 'Aktif' &&
              !(sipBerlakuSampai < h.tanggalMasuk || sipBerlakuMulai > h.tanggalKeluar),
          );
          if (clash) {
            throw new Error(
              `Rumah Dinas "${rumdin.namaRumah}" masih aktif ditempati oleh ${clash.namaPenghuni} pada periode tersebut.`,
            );
          }
        }

        const nomorSip = String(payload.nomorSip || '').trim();
        const hunian: HunianRumdin = {
          hunianId: `HUN-${Date.now()}`,
          rumdinId: rumdin.rumdinId,
          namaRumah: rumdin.namaRumah,
          penghuniId: String(payload.penghuniId || (sumberPenghuni === 'eksternal' ? `EXT-${Date.now()}` : '')),
          namaPenghuni,
          nipPenghuni: String(payload.nipPenghuni || '-').trim() || '-',
          unitId: String(payload.unitId || (sumberPenghuni === 'eksternal' ? 'EKSTERNAL' : 'UNIT-UMUM')),
          tanggalMasuk: sipBerlakuMulai,
          tanggalKeluar: sipBerlakuSampai,
          keperluan:
            String(payload.keperluan || '').trim() ||
            `Penghunian Rumah Dinas${nomorSip ? ` (SIP ${nomorSip})` : ''}`,
          status,
          approverId: user.userId,
          namaApprover: user.nama,
          catatanApprover: `Direkam oleh ${user.nama}`,
          sumberPenghuni,
          instansiPenghuni: payload.instansiPenghuni ? String(payload.instansiPenghuni).trim() : undefined,
          nomorSip: nomorSip || undefined,
          sipBerlakuMulai,
          sipBerlakuSampai,
          namaDokumenSip: payload.namaDokumenSip ? String(payload.namaDokumenSip).trim() : undefined,
          docDataUrlSip: payload.docDataUrlSip ? String(payload.docDataUrlSip) : undefined,
          dicatatOleh: user.nama,
          createdAt: new Date().toISOString(),
        };
        this.state.snapshot.hunianRumdin.unshift(hunian);
        this.addAudit(
          user,
          'HunianRumdin',
          'CREATE',
          hunian.hunianId,
          `Rekam riwayat hunian ${rumdin.namaRumah} (${namaPenghuni})`,
        );

        if (status === 'Aktif') {
          const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const daysLeft = diffDaysIsoServer(todayWib, sipBerlakuSampai);
          if (daysLeft !== null && daysLeft <= 7) {
            this.addNotification(
              ['Admin', 'Pelaksana TURT'],
              'Pengingat Masa Berlaku · Rumah Dinas',
              `${rumdin.namaRumah}${nomorSip ? ` · ${nomorSip}` : ''} (${namaPenghuni}): ${formatExpiryDaysText(daysLeft)} (s.d. ${sipBerlakuSampai}).`,
              'rumah-dinas',
              hunian.hunianId,
            );
          }
        }

        this.persist();
        return hunian;
      }

      case 'updateRumdinRecord': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana TURT']);
        const hunianId = String(payload.hunianId || '').trim();
        const hunian = this.state.snapshot.hunianRumdin.find((h) => h.hunianId === hunianId);
        if (!hunian) throw new Error('Data permohonan atau riwayat rumah dinas tidak ditemukan.');

        const rumdin = this.state.snapshot.rumahDinas.find((r) => r.rumdinId === String(payload.rumdinId));
        if (!rumdin) throw new Error('Unit Rumah Dinas tidak ditemukan.');

        const sumberPenghuni =
          String(payload.sumberPenghuni || hunian.sumberPenghuni || 'pegawai') === 'eksternal'
            ? 'eksternal'
            : 'pegawai';
        const namaPenghuni = String(payload.namaPenghuni || '').trim();
        if (!namaPenghuni) throw new Error('Nama penghuni rumah dinas wajib diisi.');

        const sipBerlakuMulai = String(payload.sipBerlakuMulai || payload.tanggalMasuk || '').trim();
        const sipBerlakuSampai = String(payload.sipBerlakuSampai || payload.tanggalKeluar || '').trim();
        if (!sipBerlakuMulai || !sipBerlakuSampai || sipBerlakuSampai < sipBerlakuMulai) {
          throw new Error('Masa berlaku SIP / periode tidak valid (tanggal berakhir tidak boleh sebelum tanggal mulai).');
        }

        const VALID_STATUSES: HunianRumdin['status'][] = ['Menunggu', 'Aktif', 'Selesai', 'Ditolak'];
        const requestedStatus = String(payload.status || hunian.status) as HunianRumdin['status'];
        const status: HunianRumdin['status'] = VALID_STATUSES.includes(requestedStatus)
          ? requestedStatus
          : hunian.status;

        if (status === 'Aktif') {
          const clash = this.state.snapshot.hunianRumdin.find(
            (h) =>
              h.hunianId !== hunian.hunianId &&
              h.rumdinId === rumdin.rumdinId &&
              h.status === 'Aktif' &&
              !(sipBerlakuSampai < h.tanggalMasuk || sipBerlakuMulai > h.tanggalKeluar),
          );
          if (clash) {
            throw new Error(
              `Bentrok hunian: "${rumdin.namaRumah}" masih aktif ditempati oleh ${clash.namaPenghuni} pada periode tersebut.`,
            );
          }
        }

        const nomorSip = String(payload.nomorSip ?? hunian.nomorSip ?? '').trim();
        const removeSipDoc = Boolean(payload.removeSipDoc);
        const newDocDataUrl = payload.docDataUrlSip ? String(payload.docDataUrlSip) : '';

        hunian.rumdinId = rumdin.rumdinId;
        hunian.namaRumah = rumdin.namaRumah;
        hunian.penghuniId = String(payload.penghuniId ?? hunian.penghuniId ?? '');
        hunian.namaPenghuni = namaPenghuni;
        hunian.nipPenghuni = String(payload.nipPenghuni ?? hunian.nipPenghuni ?? '-').trim() || '-';
        hunian.unitId = String(
          payload.unitId || hunian.unitId || (sumberPenghuni === 'eksternal' ? 'EKSTERNAL' : 'UNIT-UMUM'),
        );
        hunian.tanggalMasuk = sipBerlakuMulai;
        hunian.tanggalKeluar = sipBerlakuSampai;
        hunian.keperluan =
          String(payload.keperluan ?? '').trim() ||
          `Penghunian Rumah Dinas${nomorSip ? ` (SIP ${nomorSip})` : ''}`;
        hunian.status = status;
        hunian.sumberPenghuni = sumberPenghuni;
        hunian.instansiPenghuni =
          sumberPenghuni === 'eksternal'
            ? String(payload.instansiPenghuni ?? '').trim() || undefined
            : undefined;
        hunian.nomorSip = nomorSip || undefined;
        hunian.sipBerlakuMulai = sipBerlakuMulai;
        hunian.sipBerlakuSampai = sipBerlakuSampai;

        if (removeSipDoc) {
          hunian.namaDokumenSip = undefined;
          hunian.docDataUrlSip = undefined;
          hunian.docDriveIdSip = undefined;
        } else if (newDocDataUrl) {
          hunian.namaDokumenSip = payload.namaDokumenSip
            ? String(payload.namaDokumenSip).trim()
            : hunian.namaDokumenSip;
          hunian.docDataUrlSip = newDocDataUrl;
          hunian.docDriveIdSip = undefined;
        }

        this.addAudit(
          user,
          'HunianRumdin',
          'UPDATE',
          hunian.hunianId,
          `Ubah data hunian ${rumdin.namaRumah} (${namaPenghuni})`,
        );
        this.persist();
        return hunian;
      }

      case 'deleteRumdinRecord': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana TURT']);
        const hunianId = String(payload.hunianId || '').trim();
        const idx = this.state.snapshot.hunianRumdin.findIndex((h) => h.hunianId === hunianId);
        if (idx === -1) throw new Error('Data permohonan atau riwayat rumah dinas tidak ditemukan.');
        const removed = this.state.snapshot.hunianRumdin.splice(idx, 1)[0];
        this.addAudit(
          user,
          'HunianRumdin',
          'DELETE',
          hunianId,
          `Hapus data hunian ${removed.namaRumah} (${removed.namaPenghuni})`,
        );
        this.persist();
        return { deleted: true, hunianId };
      }

      case 'createHelpdeskSarpras': {
        const user = this.requireRoles(actor, ['Pegawai', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2']);
        if (!Array.isArray(this.state.snapshot.helpdeskSarpras)) {
          this.state.snapshot.helpdeskSarpras = [];
        }
        const VALID_CATEGORIES: HelpdeskKategori[] = [
          'Gedung & Bangunan',
          'AC & Pendingin',
          'Listrik & Penerangan',
          'Rumah Dinas',
          'Air & Sanitasi',
          'Jaringan & Sarana Lainnya',
        ];
        const rawKat = String(payload.kategori || 'Gedung & Bangunan').trim() as HelpdeskKategori;
        const kategori: HelpdeskKategori = VALID_CATEGORIES.includes(rawKat) ? rawKat : 'Gedung & Bangunan';
        const rawPrioritas = String(payload.prioritas || 'Normal').trim() as HelpdeskPrioritas;
        const prioritas: HelpdeskPrioritas =
          rawPrioritas === 'Darurat' || rawPrioritas === 'Mendesak' ? rawPrioritas : 'Normal';

        const lokasi = String(payload.lokasi || '').trim();
        if (!lokasi) throw new Error('Lokasi kerusakan (ruangan, lantai, atau rumah dinas) wajib diisi.');
        const judul = String(payload.judul || '').trim();
        if (!judul) throw new Error('Judul ringkas keluhan atau kerusakan wajib diisi.');
        const deskripsi = String(payload.deskripsi || '').trim();
        if (!deskripsi) throw new Error('Deskripsi detail kerusakan wajib diisi.');

        const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const ymPrefix = todayWib.slice(0, 7).replace('-', '');
        const seqNum =
          this.state.snapshot.helpdeskSarpras.filter((t) => String(t.nomorTiket || '').includes(ymPrefix)).length + 1;
        const nomorTiket = `HLP-${ymPrefix}-${String(seqNum).padStart(3, '0')}`;
        const nowIso = new Date().toISOString();

        const rawFoto = payload.fotoDataUrl ? String(payload.fotoDataUrl).trim() : '';
        let validatedFoto: string | undefined;
        if (rawFoto) {
          if (!/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rawFoto)) {
            throw new Error('Format lampiran foto harus berupa gambar JPG, PNG, WebP, atau GIF yang valid.');
          }
          if (rawFoto.length > 3_000_000) {
            throw new Error('Ukuran lampiran foto terlalu besar (maksimal ~2 MB).');
          }
          validatedFoto = rawFoto;
        }

        const tiket: HelpdeskSarprasTicket = {
          tiketId: `HLP-${Date.now()}`,
          nomorTiket,
          pelaporId: user.userId,
          namaPelapor: user.nama,
          nipPelapor: user.nip && user.nip !== '-' ? user.nip : undefined,
          unitId: user.unitId || 'UNIT-UMUM',
          noWaPelapor: String(payload.noWaPelapor || user.noWa || '').trim() || undefined,
          kategori,
          lokasi,
          rumdinId: payload.rumdinId ? String(payload.rumdinId).trim() : undefined,
          prioritas,
          judul,
          deskripsi,
          fotoNama: payload.fotoNama ? String(payload.fotoNama).trim() : undefined,
          fotoDataUrl: validatedFoto,
          status: 'Baru',
          tanggalLapor: todayWib,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        this.state.snapshot.helpdeskSarpras.unshift(tiket);
        this.addNotification(
          ['Pelaksana TURT'],
          `Laporan Helpdesk Sarpras Baru (${prioritas})`,
          `${nomorTiket} · ${kategori} (${lokasi}): ${judul} — oleh ${user.nama}.`,
          'helpdesk-sarpras',
          tiket.tiketId,
        );
        this.addAudit(
          user,
          'HelpdeskSarpras',
          'CREATE',
          tiket.tiketId,
          `${nomorTiket} [${kategori}/${prioritas}] ${judul} @ ${lokasi}`,
        );
        this.persist();
        return tiket;
      }

      case 'updateHelpdeskSarprasStatus': {
        const user = this.requireRoles(actor, ['Pelaksana TURT']);
        if (!Array.isArray(this.state.snapshot.helpdeskSarpras)) {
          this.state.snapshot.helpdeskSarpras = [];
        }
        const tiketId = String(payload.tiketId || '').trim();
        const tiket = this.state.snapshot.helpdeskSarpras.find((t) => t.tiketId === tiketId);
        if (!tiket) throw new Error('Tiket Helpdesk Sarpras tidak ditemukan.');

        const VALID_STATUS: HelpdeskStatus[] = ['Baru', 'Diproses', 'Menunggu Suku Cadang', 'Selesai', 'Ditolak'];
        const nextStatus = String(payload.status || tiket.status).trim() as HelpdeskStatus;
        if (!VALID_STATUS.includes(nextStatus)) {
          throw new Error('Status tindak lanjut Helpdesk Sarpras tidak valid.');
        }

        const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const nowIso = new Date().toISOString();

        tiket.status = nextStatus;
        tiket.petugasId = user.userId;
        tiket.namaPetugas = String(payload.namaPetugas || user.nama).trim() || user.nama;
        if (payload.catatanPenanganan !== undefined) {
          tiket.catatanPenanganan = String(payload.catatanPenanganan || '').trim() || undefined;
        }
        if (payload.estimasiSelesai !== undefined) {
          tiket.estimasiSelesai = String(payload.estimasiSelesai || '').trim() || undefined;
        }
        if (nextStatus === 'Selesai') {
          tiket.tanggalSelesai = String(payload.tanggalSelesai || todayWib).trim() || todayWib;
        } else if (nextStatus === 'Baru' || nextStatus === 'Diproses' || nextStatus === 'Menunggu Suku Cadang') {
          tiket.tanggalSelesai = undefined;
        }
        tiket.updatedAt = nowIso;

        this.addNotification(
          ['Pegawai', 'Pelaksana TURT'],
          `Update Helpdesk ${tiket.nomorTiket}: ${nextStatus}`,
          `${tiket.judul} (${tiket.lokasi}) kini berstatus ${nextStatus}${tiket.catatanPenanganan ? ` — ${tiket.catatanPenanganan}` : ''}.`,
          'helpdesk-sarpras',
          tiket.tiketId,
          tiket.pelaporId,
        );
        this.addAudit(
          user,
          'HelpdeskSarpras',
          'UPDATE',
          tiket.tiketId,
          `${tiket.nomorTiket} -> ${nextStatus}`,
        );
        this.persist();
        return tiket;
      }

      case 'deleteHelpdeskSarpras': {
        if (!actor) throw new Error('Silakan login terlebih dahulu.');
        if (!Array.isArray(this.state.snapshot.helpdeskSarpras)) {
          this.state.snapshot.helpdeskSarpras = [];
        }
        const tiketId = String(payload.tiketId || '').trim();
        const idx = this.state.snapshot.helpdeskSarpras.findIndex((t) => t.tiketId === tiketId);
        if (idx === -1) throw new Error('Tiket Helpdesk Sarpras tidak ditemukan.');
        const target = this.state.snapshot.helpdeskSarpras[idx];
        const isTurt = actor.roles.includes('Pelaksana TURT');
        const isOwnNew =
          (actor.roles.includes('Pegawai') ||
            actor.roles.includes('Pimpinan Tingkat 1') ||
            actor.roles.includes('Pimpinan Tingkat 2')) &&
          target.pelaporId === actor.userId &&
          target.status === 'Baru';
        if (!isTurt && !isOwnNew) {
          throw new Error(
            'Hanya Pelaksana TURT atau pelapor (Pegawai/Pimpinan Tingkat 1 & 2) saat status masih Baru yang dapat menghapus tiket.',
          );
        }
        this.state.snapshot.helpdeskSarpras.splice(idx, 1);
        this.addAudit(actor, 'HelpdeskSarpras', 'DELETE', tiketId, `Hapus tiket ${target.nomorTiket}`);
        this.persist();
        return true;
      }

      case 'createPengumuman': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Pelaksana TURT',
          'Pelaksana Keuangan',
          'Pelaksana SDM dan Kinerja',
        ]);
        if (!Array.isArray(this.state.snapshot.pengumuman)) {
          this.state.snapshot.pengumuman = [];
        }
        const VALID_KAT: PengumumanKategori[] = [
          'Pengumuman Resmi',
          'Himbauan',
          'Agenda Penting',
          'Info Kepegawaian',
          'Informasi Layanan',
          'Urgent',
        ];
        const rawKatInput = String(payload.kategori || 'Pengumuman Resmi').trim();
        const mappedKat = (
          rawKatInput === 'Pengumuman' ? 'Pengumuman Resmi' : rawKatInput
        ) as PengumumanKategori;
        const kategori: PengumumanKategori = VALID_KAT.includes(mappedKat)
          ? mappedKat
          : 'Pengumuman Resmi';
        const judul = String(payload.judul || '').trim().slice(0, 140);
        if (!judul) throw new Error('Judul pengumuman wajib diisi.');
        const isi = String(payload.isi || '').trim().slice(0, 3000);
        if (!isi) throw new Error('Isi pengumuman atau himbauan wajib diisi.');

        const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const tanggalMulai = String(payload.tanggalMulai || todayWib).trim() || todayWib;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalMulai)) {
          throw new Error('Format tanggal mulai tayang tidak valid.');
        }
        const rawEnd = String(payload.tanggalSelesai || '').trim();
        let tanggalSelesai: string | undefined;
        if (rawEnd) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(rawEnd)) {
            throw new Error('Format tanggal selesai tayang tidak valid.');
          }
          if (rawEnd < tanggalMulai) {
            throw new Error('Tanggal berakhir tayang tidak boleh lebih awal dari tanggal mulai.');
          }
          tanggalSelesai = rawEnd;
        }

        const rawLink = String(payload.tautanLampiran || '').trim();
        let tautanLampiran: string | undefined;
        if (rawLink) {
          try {
            const parsedUrl = new URL(rawLink);
            if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
              tautanLampiran = parsedUrl.toString();
            }
          } catch {
            tautanLampiran = undefined;
          }
          if (!tautanLampiran) {
            throw new Error('Tautan lampiran harus diawali https:// atau http:// yang valid.');
          }
        }
        const labelLampiran = String(payload.labelLampiran || '').trim().slice(0, 60) || undefined;
        const disematkan = Boolean(payload.disematkan);
        const aktif = payload.aktif !== false;
        const kirimNotifikasi = payload.kirimNotifikasi !== false;
        const nowIso = new Date().toISOString();

        const item: PengumumanItem = {
          pengumumanId: `PNG-${Date.now()}`,
          judul,
          isi,
          kategori,
          tanggalMulai,
          tanggalSelesai,
          disematkan,
          tautanLampiran,
          labelLampiran,
          aktif,
          kirimNotifikasi,
          dibuatOlehId: user.userId,
          dibuatOlehNama: user.nama,
          dibuatOlehRole: user.roles?.[0] || 'Admin',
          unitId: user.unitId || 'UNIT-UMUM',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        this.state.snapshot.pengumuman.unshift(item);

        const isLiveToday =
          aktif && tanggalMulai <= todayWib && (!tanggalSelesai || tanggalSelesai >= todayWib);
        if (kirimNotifikasi && isLiveToday) {
          const internalTargetRoles: UserRole[] = [
            'Admin',
            'Pimpinan Tingkat 1',
            'Pimpinan Tingkat 2',
            'Sekretaris Pimpinan Tingkat 1',
            'Sekretaris Pimpinan Tingkat 2',
            'Pelaksana TURT',
            'Pelaksana SDM dan Kinerja',
            'Pelaksana Keuangan',
            'Pegawai',
          ];
          const excerpt = isi.replace(/\s+/g, ' ').slice(0, 140);
          this.addNotification(
            internalTargetRoles,
            `${kategori}: ${judul}`,
            `${excerpt}${isi.length > 140 ? '…' : ''} — oleh ${user.nama}.`,
            'dashboard',
            item.pengumumanId,
          );
        }

        this.addAudit(user, 'Pengumuman', 'CREATE', item.pengumumanId, `[${kategori}] ${judul}`);
        this.persist();
        return item;
      }

      case 'updatePengumuman': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Pelaksana TURT',
          'Pelaksana Keuangan',
          'Pelaksana SDM dan Kinerja',
        ]);
        if (!Array.isArray(this.state.snapshot.pengumuman)) {
          this.state.snapshot.pengumuman = [];
        }
        const pengumumanId = String(payload.pengumumanId || '').trim();
        const item = this.state.snapshot.pengumuman.find((p) => p.pengumumanId === pengumumanId);
        if (!item) throw new Error('Pengumuman tidak ditemukan.');

        const VALID_KAT: PengumumanKategori[] = [
          'Pengumuman Resmi',
          'Himbauan',
          'Agenda Penting',
          'Info Kepegawaian',
          'Informasi Layanan',
          'Urgent',
        ];
        if (payload.kategori !== undefined) {
          const rawKatInput = String(payload.kategori || item.kategori).trim();
          const mappedKat = (
            rawKatInput === 'Pengumuman' ? 'Pengumuman Resmi' : rawKatInput
          ) as PengumumanKategori;
          if (VALID_KAT.includes(mappedKat)) item.kategori = mappedKat;
        }
        if (payload.judul !== undefined) {
          const judul = String(payload.judul || '').trim().slice(0, 140);
          if (!judul) throw new Error('Judul pengumuman wajib diisi.');
          item.judul = judul;
        }
        if (payload.isi !== undefined) {
          const isi = String(payload.isi || '').trim().slice(0, 3000);
          if (!isi) throw new Error('Isi pengumuman atau himbauan wajib diisi.');
          item.isi = isi;
        }
        if (payload.tanggalMulai !== undefined) {
          const mulai = String(payload.tanggalMulai || '').trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(mulai)) {
            throw new Error('Format tanggal mulai tayang tidak valid.');
          }
          item.tanggalMulai = mulai;
        }
        if (payload.tanggalSelesai !== undefined) {
          const rawEnd = String(payload.tanggalSelesai || '').trim();
          if (!rawEnd) {
            item.tanggalSelesai = undefined;
          } else {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(rawEnd)) {
              throw new Error('Format tanggal selesai tayang tidak valid.');
            }
            item.tanggalSelesai = rawEnd;
          }
        }
        if (item.tanggalSelesai && item.tanggalSelesai < item.tanggalMulai) {
          throw new Error('Tanggal berakhir tayang tidak boleh lebih awal dari tanggal mulai.');
        }
        if (payload.tautanLampiran !== undefined) {
          const rawLink = String(payload.tautanLampiran || '').trim();
          if (!rawLink) {
            item.tautanLampiran = undefined;
          } else {
            let safeUrl = '';
            try {
              const parsedUrl = new URL(rawLink);
              if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
                safeUrl = parsedUrl.toString();
              }
            } catch {
              safeUrl = '';
            }
            if (!safeUrl) {
              throw new Error('Tautan lampiran harus diawali https:// atau http:// yang valid.');
            }
            item.tautanLampiran = safeUrl;
          }
        }
        if (payload.labelLampiran !== undefined) {
          item.labelLampiran = String(payload.labelLampiran || '').trim().slice(0, 60) || undefined;
        }
        if (payload.disematkan !== undefined) {
          item.disematkan = Boolean(payload.disematkan);
        }
        if (payload.aktif !== undefined) {
          item.aktif = Boolean(payload.aktif);
        }
        if (payload.kirimNotifikasi !== undefined) {
          item.kirimNotifikasi = Boolean(payload.kirimNotifikasi);
        }
        item.updatedAt = new Date().toISOString();

        const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const isLiveToday =
          item.aktif &&
          item.tanggalMulai <= todayWib &&
          (!item.tanggalSelesai || item.tanggalSelesai >= todayWib);
        if (payload.kirimNotifikasi === true && isLiveToday) {
          const internalTargetRoles: UserRole[] = [
            'Admin',
            'Pimpinan Tingkat 1',
            'Pimpinan Tingkat 2',
            'Sekretaris Pimpinan Tingkat 1',
            'Sekretaris Pimpinan Tingkat 2',
            'Pelaksana TURT',
            'Pelaksana SDM dan Kinerja',
            'Pelaksana Keuangan',
            'Pegawai',
          ];
          const excerpt = item.isi.replace(/\s+/g, ' ').slice(0, 140);
          this.addNotification(
            internalTargetRoles,
            `${item.kategori} (Diperbarui): ${item.judul}`,
            `${excerpt}${item.isi.length > 140 ? '…' : ''} — oleh ${user.nama}.`,
            'dashboard',
            item.pengumumanId,
          );
        }

        this.addAudit(user, 'Pengumuman', 'UPDATE', item.pengumumanId, `[${item.kategori}] ${item.judul}`);
        this.persist();
        return item;
      }

      case 'deletePengumuman': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Pelaksana TURT',
          'Pelaksana Keuangan',
          'Pelaksana SDM dan Kinerja',
        ]);
        if (!Array.isArray(this.state.snapshot.pengumuman)) {
          this.state.snapshot.pengumuman = [];
        }
        const pengumumanId = String(payload.pengumumanId || '').trim();
        const idx = this.state.snapshot.pengumuman.findIndex((p) => p.pengumumanId === pengumumanId);
        if (idx === -1) throw new Error('Pengumuman tidak ditemukan.');
        const target = this.state.snapshot.pengumuman[idx];
        this.state.snapshot.pengumuman.splice(idx, 1);
        this.addAudit(user, 'Pengumuman', 'DELETE', pengumumanId, `Hapus ${target.kategori}: ${target.judul}`);
        this.persist();
        return true;
      }

      case 'createKetidakhadiran': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana SDM dan Kinerja']);
        const item = {
          absenId: `ABS-${Date.now()}`,
          pegawaiId: String(payload.pegawaiId),
          namaPegawai: String(payload.namaPegawai),
          nip: String(payload.nip || '-'),
          unitId: String(payload.unitId),
          jenis: payload.jenis as 'Cuti' | 'Izin' | 'Diklat' | 'Dinas Luar',
          tanggalMulai: String(payload.tanggalMulai),
          tanggalSelesai: String(payload.tanggalSelesai),
          lokasiTujuan: String(payload.lokasiTujuan || '-'),
          keterangan: String(payload.keterangan || ''),
          namaDokumen: payload.namaDokumen ? String(payload.namaDokumen) : undefined,
          docDataUrl: payload.docDataUrl ? String(payload.docDataUrl) : undefined,
          createdBy: user.userId,
          createdAt: new Date().toISOString(),
        };
        this.state.snapshot.ketidakhadiran.unshift(item);
        this.addAudit(user, 'Ketidakhadiran', 'CREATE', item.absenId, `${item.jenis}: ${item.namaPegawai}`);
        this.persist();
        return item;
      }

      case 'createPlh': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana SDM dan Kinerja']);
        const item = {
          plhId: `PLH-${Date.now()}`,
          pejabatDefinitifId: String(payload.pejabatDefinitifId),
          namaPejabatDefinitif: String(payload.namaPejabatDefinitif),
          jabatanDefinitif: String(payload.jabatanDefinitif),
          pejabatPlhId: String(payload.pejabatPlhId),
          namaPejabatPlh: String(payload.namaPejabatPlh),
          jenis: (payload.jenis as 'Plh' | 'Plt') || 'Plh',
          unitId: String(payload.unitId),
          tanggalMulai: String(payload.tanggalMulai),
          tanggalSelesai: String(payload.tanggalSelesai),
          nomorSurat: String(payload.nomorSurat),
          namaDokumen: payload.namaDokumen ? String(payload.namaDokumen) : undefined,
          docDataUrl: payload.docDataUrl ? String(payload.docDataUrl) : undefined,
          catatan: payload.catatan ? String(payload.catatan) : undefined,
          createdAt: new Date().toISOString(),
        };
        this.state.snapshot.penunjukanPlh.unshift(item);
        this.addNotification(
          ['Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 1'],
          `Penunjukan ${item.jenis} Baru`,
          `${item.namaPejabatPlh} ditunjuk sebagai ${item.jenis} ${item.jabatanDefinitif}.`,
          'kehadiran-plh',
          item.plhId,
        );
        this.addAudit(user, 'PenunjukanPlh', 'CREATE', item.plhId, `${item.jenis} ${item.namaPejabatPlh}`);
        this.persist();
        return item;
      }

      case 'createLembur': {
        const user = this.requireRoles(actor, [
          'Pegawai',
          'Pimpinan Tingkat 1',
          'Pimpinan Tingkat 2',
          'Admin',
          'Pelaksana TURT',
          'Sekretaris Pimpinan Tingkat 1',
          'Sekretaris Pimpinan Tingkat 2',
          'Pelaksana SDM dan Kinerja',
        ]);
        const tanggal = String(payload.tanggal || '').trim();
        const jamMulai = String(payload.jamMulai || '').trim();
        const jamSelesai = String(payload.jamSelesai || '').trim();
        const uraianTugas = String(payload.uraianTugas || '').trim();
        if (!tanggal || !jamMulai || !jamSelesai || !uraianTugas) {
          throw new Error('Tanggal, jam mulai, jam selesai, dan uraian tugas lembur wajib diisi.');
        }
        const diffMin = toMinutes(jamSelesai) - toMinutes(jamMulai);
        if (diffMin <= 0) {
          throw new Error('Jam selesai lembur harus lebih besar dari jam mulai.');
        }
        const durasiJam = Number((diffMin / 60).toFixed(2));
        const normNipLembur = (raw?: string) => {
          const s = String(raw || '').trim().replace(/^'+/, '');
          if (!s || s === '-') return '';
          const digits = s.replace(/[\s.\-/]/g, '');
          return /^\d{8,24}$/.test(digits) ? digits : '';
        };
        const pegawaiList = Array.isArray(this.state.snapshot.dataPegawai) ? this.state.snapshot.dataPegawai : [];
        const unitList = Array.isArray(this.state.snapshot.unitKerja) ? this.state.snapshot.unitKerja : [];
        const resolveLemburUnitId = (pgw: PegawaiRecord, fallbackUnitId: string): string => {
          if (pgw.unitId && unitList.some((uk) => uk.unitId === pgw.unitId)) return pgw.unitId;
          const rawName = String(pgw.unitKerja || '').trim().toLowerCase();
          if (rawName) {
            const matchedUnit =
              unitList.find((uk) => uk.namaUnit.trim().toLowerCase() === rawName || uk.kodeUnit.trim().toLowerCase() === rawName) ||
              unitList.find((uk) => rawName.includes(uk.namaUnit.trim().toLowerCase()) || uk.namaUnit.trim().toLowerCase().includes(rawName));
            if (matchedUnit) return matchedUnit.unitId;
          }
          return pgw.unitId || fallbackUnitId;
        };

        const canPickOther = user.roles.includes('Admin') || user.roles.includes('Pelaksana SDM dan Kinerja');
        const requestedId = canPickOther && payload.pegawaiId ? String(payload.pegawaiId).trim() : '';

        let resolvedPegawaiId = user.userId;
        let resolvedNama = user.nama;
        let resolvedNip = user.nip || '-';
        let resolvedUnitId = user.unitId;

        if (requestedId) {
          const matchedPgw = pegawaiList.find((p) => p.pegawaiId === requestedId);
          if (matchedPgw) {
            const pgwNipKey = normNipLembur(matchedPgw.nip);
            const linkedUser = pgwNipKey
              ? this.state.snapshot.users.find((u) => normNipLembur(u.nip) === pgwNipKey)
              : undefined;
            resolvedPegawaiId = linkedUser ? linkedUser.userId : matchedPgw.pegawaiId;
            resolvedNama = matchedPgw.nama;
            resolvedNip = matchedPgw.nip || '-';
            resolvedUnitId = resolveLemburUnitId(matchedPgw, linkedUser?.unitId || user.unitId);
          } else {
            const matchedUser = this.state.snapshot.users.find((u) => u.userId === requestedId);
            if (matchedUser) {
              const userNipKey = normNipLembur(matchedUser.nip);
              const matchedPgwByNip = userNipKey
                ? pegawaiList.find((p) => normNipLembur(p.nip) === userNipKey)
                : undefined;
              resolvedPegawaiId = matchedUser.userId;
              resolvedNama = matchedPgwByNip?.nama || matchedUser.nama;
              resolvedNip = matchedPgwByNip?.nip || matchedUser.nip || '-';
              resolvedUnitId = matchedPgwByNip
                ? resolveLemburUnitId(matchedPgwByNip, matchedUser.unitId)
                : matchedUser.unitId;
            }
          }
        } else {
          const selfNipKey = normNipLembur(user.nip);
          const selfPgw = selfNipKey
            ? pegawaiList.find((p) => normNipLembur(p.nip) === selfNipKey)
            : undefined;
          if (selfPgw) {
            resolvedNama = selfPgw.nama;
            resolvedNip = selfPgw.nip || resolvedNip;
            resolvedUnitId = resolveLemburUnitId(selfPgw, user.unitId);
          }
        }

        const item: PengajuanLembur = {
          lemburId: `LMB-${Date.now()}`,
          pegawaiId: resolvedPegawaiId,
          namaPegawai: resolvedNama,
          nip: resolvedNip,
          unitId: resolvedUnitId,
          tanggal,
          jamMulai,
          jamSelesai,
          durasiJam,
          uraianTugas,
          outputLembur: payload.outputLembur ? String(payload.outputLembur).trim() : undefined,
          namaDokumen: payload.namaDokumen ? String(payload.namaDokumen) : undefined,
          docDataUrl: payload.docDataUrl ? String(payload.docDataUrl) : undefined,
          status: 'Diajukan',
          createdAt: new Date().toISOString(),
        };
        this.state.snapshot.pengajuanLembur.unshift(item);
        this.addNotification(
          ['Pelaksana SDM dan Kinerja', 'Admin'],
          'Pengajuan Lembur Pegawai',
          `${item.namaPegawai} mengajukan lembur pada ${item.tanggal} (${item.jamMulai}–${item.jamSelesai} WIB).`,
          'kehadiran-lembur',
          item.lemburId,
        );
        this.addAudit(user, 'PengajuanLembur', 'CREATE', item.lemburId, `Pengajuan lembur ${item.namaPegawai} (${item.tanggal})`);
        this.persist();
        return item;
      }

      case 'confirmLembur': {
        const user = this.requireRoles(actor, ['Pelaksana SDM dan Kinerja', 'Admin']);
        const lembur = this.state.snapshot.pengajuanLembur.find((l) => l.lemburId === String(payload.lemburId));
        if (!lembur) {
          throw new Error('Data pengajuan lembur tidak ditemukan.');
        }
        if (lembur.status === 'Terkonfirmasi') {
          throw new Error('Pengajuan lembur ini sudah terkonfirmasi.');
        }
        lembur.status = 'Terkonfirmasi';
        lembur.konfirmatorId = user.userId;
        lembur.namaKonfirmator = user.nama;
        lembur.confirmedAt = new Date().toISOString();
        this.addNotification(
          ['Pegawai'],
          'Pengajuan Lembur Terkonfirmasi',
          `Pengajuan lembur Anda tanggal ${lembur.tanggal} (${lembur.jamMulai}–${lembur.jamSelesai}) telah dikonfirmasi oleh ${user.nama}.`,
          'kehadiran-lembur',
          lembur.lemburId,
          lembur.pegawaiId,
        );
        this.addAudit(user, 'PengajuanLembur', 'CONFIRM', lembur.lemburId, `Konfirmasi lembur ${lembur.namaPegawai} (${lembur.tanggal})`);
        this.persist();
        return lembur;
      }

      case 'savePegawaiBatch': {
        const user = this.requireRoles(actor, ['Pelaksana SDM dan Kinerja', 'Admin']);
        return this.executePegawaiAction('savePegawaiBatch', payload, user);
      }

      case 'updatePegawai': {
        const user = this.requireRoles(actor, ['Pelaksana SDM dan Kinerja', 'Admin']);
        return this.executePegawaiAction('updatePegawai', payload, user);
      }

      case 'deletePegawai': {
        const user = this.requireRoles(actor, ['Pelaksana SDM dan Kinerja', 'Admin']);
        return this.executePegawaiAction('deletePegawai', payload, user);
      }

      case 'saveRencanaBelanja': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan', 'Sekretaris Pimpinan Tingkat 2']);
        const scopedRencanaUnitId = this.getSekpim2ScopedUnitId(user, ['Admin', 'Pelaksana Keuangan']);
        const requestedUnitId = String(payload.unitId || '').trim();
        if (scopedRencanaUnitId && requestedUnitId && requestedUnitId !== scopedRencanaUnitId) {
          throw new Error('Akses ditolak: Anda hanya dapat merekam rencana belanja untuk unit kerja Anda sendiri.');
        }
        const resolvedUnitId = scopedRencanaUnitId || requestedUnitId;
        const akunStr = String(payload.akunBelanja || '').trim();
        const inferredJenis = /^5[123]/.test(akunStr) ? akunStr.slice(0, 2) : '52';
        const jenisBelanja = String(payload.jenisBelanja || inferredJenis);
        const rawBulan = Number(payload.bulan);
        const bulan = rawBulan >= 1 && rawBulan <= 12 ? Math.round(rawBulan) : undefined;
        const derivedTw = bulan ? Math.ceil(bulan / 3) : Number(payload.triwulan) || 1;
        const triwulan = (derivedTw >= 1 && derivedTw <= 4 ? derivedTw : 1) as 1 | 2 | 3 | 4;
        const item = {
          rencanaId: `RNC-${Date.now()}`,
          tahun: Number(payload.tahun),
          triwulan,
          ...(bulan ? { bulan } : {}),
          unitId: resolvedUnitId,
          jenisBelanja,
          akunBelanja: akunStr,
          uraian: String(payload.uraian),
          pagu: Number(payload.pagu),
          targetRealisasi: Number(payload.targetRealisasi),
          updatedAt: new Date().toISOString(),
        };
        this.state.snapshot.rencanaBelanja.unshift(item);
        this.addAudit(
          user,
          'RencanaBelanja',
          'CREATE',
          item.rencanaId,
          `${item.jenisBelanja} · ${item.akunBelanja} (${item.unitId}${bulan ? ` · Bln ${bulan}` : ''})`,
        );
        this.persist();
        return item;
      }

      case 'updateRencanaBelanja': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan', 'Sekretaris Pimpinan Tingkat 2']);
        const scopedRencanaUnitId = this.getSekpim2ScopedUnitId(user, ['Admin', 'Pelaksana Keuangan']);
        const rencanaId = String(payload.rencanaId || '').trim();
        if (!rencanaId) {
          throw new Error('ID rencana belanja wajib diisi.');
        }
        const target = this.state.snapshot.rencanaBelanja.find((r) => r.rencanaId === rencanaId);
        if (!target) {
          throw new Error('Data rencana belanja tidak ditemukan.');
        }
        if (scopedRencanaUnitId && target.unitId !== scopedRencanaUnitId) {
          throw new Error('Akses ditolak: Anda hanya dapat mengubah rencana belanja unit kerja Anda sendiri.');
        }
        const nextUnitId = String(payload.unitId || target.unitId).trim();
        if (scopedRencanaUnitId && nextUnitId !== scopedRencanaUnitId) {
          throw new Error('Akses ditolak: rencana belanja tidak dapat dipindahkan ke unit kerja lain.');
        }
        const validUnit = this.state.snapshot.unitKerja.find((u) => u.unitId === nextUnitId);
        if (!validUnit) {
          throw new Error('Unit kerja tujuan tidak ditemukan.');
        }
        const akunStr = String(payload.akunBelanja ?? target.akunBelanja).trim();
        const uraianStr = String(payload.uraian ?? target.uraian).trim();
        if (!akunStr || !uraianStr) {
          throw new Error('Akun belanja dan uraian kegiatan wajib diisi.');
        }
        const inferredJenis = /^5[123]/.test(akunStr) ? akunStr.slice(0, 2) : '52';
        const jenisBelanja = String(payload.jenisBelanja || inferredJenis);
        const rawBulan = payload.bulan !== undefined ? Number(payload.bulan) : Number(target.bulan);
        const bulan = rawBulan >= 1 && rawBulan <= 12 ? Math.round(rawBulan) : undefined;
        const derivedTw = bulan ? Math.ceil(bulan / 3) : Number(payload.triwulan || target.triwulan) || 1;
        const triwulan = (derivedTw >= 1 && derivedTw <= 4 ? derivedTw : 1) as 1 | 2 | 3 | 4;

        target.tahun = Number(payload.tahun || target.tahun);
        target.triwulan = triwulan;
        if (bulan) {
          target.bulan = bulan;
        } else {
          delete target.bulan;
        }
        target.unitId = nextUnitId;
        target.jenisBelanja = jenisBelanja;
        target.akunBelanja = akunStr;
        target.uraian = uraianStr;
        target.pagu = Math.max(0, Number(payload.pagu ?? target.pagu) || 0);
        target.targetRealisasi = Math.max(0, Number(payload.targetRealisasi ?? target.targetRealisasi) || 0);
        target.updatedAt = new Date().toISOString();

        for (const rls of this.state.snapshot.realisasiBelanja) {
          if (rls.rencanaId === rencanaId) {
            rls.unitId = nextUnitId;
          }
        }

        this.addAudit(
          user,
          'RencanaBelanja',
          'UPDATE',
          rencanaId,
          `Ubah rencana ${target.jenisBelanja} · ${target.akunBelanja} (${target.unitId}${bulan ? ` · Bln ${bulan}` : ''})`,
        );
        this.persist();
        return target;
      }

      case 'deleteRencanaBelanja': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan', 'Sekretaris Pimpinan Tingkat 2']);
        const scopedRencanaUnitId = this.getSekpim2ScopedUnitId(user, ['Admin', 'Pelaksana Keuangan']);
        const rencanaId = String(payload.rencanaId || '').trim();
        const idx = this.state.snapshot.rencanaBelanja.findIndex((r) => r.rencanaId === rencanaId);
        if (idx === -1) {
          throw new Error('Data rencana belanja tidak ditemukan.');
        }
        if (scopedRencanaUnitId && this.state.snapshot.rencanaBelanja[idx].unitId !== scopedRencanaUnitId) {
          throw new Error('Akses ditolak: Anda hanya dapat menghapus rencana belanja unit kerja Anda sendiri.');
        }
        const [removed] = this.state.snapshot.rencanaBelanja.splice(idx, 1);
        this.addAudit(
          user,
          'RencanaBelanja',
          'DELETE',
          rencanaId,
          `Hapus rencana ${removed.akunBelanja} (${removed.uraian || '-'})`,
        );
        this.persist();
        return true;
      }

      case 'updateRencanaBelanjaUnit': {
        const user = this.requireRoles(actor, ['Pelaksana Keuangan']);
        const rencanaId = String(payload.rencanaId || '').trim();
        const nextUnitId = String(payload.unitId || '').trim();
        if (!rencanaId || !nextUnitId) {
          throw new Error('ID rencana belanja dan unit kerja tujuan wajib diisi.');
        }
        const validUnit = this.state.snapshot.unitKerja.find((u) => u.unitId === nextUnitId);
        if (!validUnit) {
          throw new Error('Unit kerja tujuan tidak ditemukan.');
        }
        const target = this.state.snapshot.rencanaBelanja.find((r) => r.rencanaId === rencanaId);
        if (!target) {
          throw new Error('Data rencana belanja tidak ditemukan.');
        }
        const prevUnitId = target.unitId;
        target.unitId = nextUnitId;
        target.updatedAt = new Date().toISOString();
        for (const rls of this.state.snapshot.realisasiBelanja) {
          if (rls.rencanaId === rencanaId) {
            rls.unitId = nextUnitId;
          }
        }
        this.addAudit(
          user,
          'RencanaBelanja',
          'UPDATE',
          rencanaId,
          `Ubah unit kerja ${prevUnitId} -> ${nextUnitId} (${target.akunBelanja})`,
        );
        this.persist();
        return target;
      }

      case 'updatePaguBelanjaUnit': {
        const user = this.requireRoles(actor, ['Pelaksana Keuangan']);
        const nextUnitId = String(payload.unitId || '').trim();
        const paguIds = Array.isArray(payload.paguIds)
          ? payload.paguIds.map((id) => String(id || '').trim()).filter(Boolean)
          : [];
        const rencanaIds = Array.isArray(payload.rencanaIds)
          ? payload.rencanaIds.map((id) => String(id || '').trim()).filter(Boolean)
          : [];
        const revisiIds = Array.isArray(payload.revisiIds)
          ? payload.revisiIds.map((id) => String(id || '').trim()).filter(Boolean)
          : [];
        if (!nextUnitId || (paguIds.length === 0 && rencanaIds.length === 0 && revisiIds.length === 0)) {
          throw new Error('Unit kerja tujuan dan referensi item pagu wajib diisi.');
        }
        const validUnit = this.state.snapshot.unitKerja.find((u) => u.unitId === nextUnitId);
        if (!validUnit) {
          throw new Error('Unit kerja tujuan tidak ditemukan.');
        }

        const paguSet = new Set(paguIds);
        const rencanaSet = new Set(rencanaIds);
        const revisiSet = new Set(revisiIds);
        const nowIso = new Date().toISOString();
        const updatedPaguIds: string[] = [];
        const updatedRencanaIds: string[] = [];
        const updatedRevisiIds: string[] = [];
        let sampleAkun = String(payload.label || '');

        for (const p of this.state.snapshot.paguBelanja || []) {
          if (paguSet.has(p.paguId)) {
            p.unitId = nextUnitId;
            p.updatedAt = nowIso;
            updatedPaguIds.push(p.paguId);
            if (!sampleAkun) sampleAkun = p.akunBelanja;
          }
        }
        for (const r of this.state.snapshot.rencanaBelanja) {
          if (rencanaSet.has(r.rencanaId)) {
            r.unitId = nextUnitId;
            r.updatedAt = nowIso;
            updatedRencanaIds.push(r.rencanaId);
            if (!sampleAkun) sampleAkun = r.akunBelanja;
          }
        }
        for (const rev of this.state.snapshot.revisiBelanja || []) {
          if (revisiSet.has(rev.revisiId)) {
            rev.unitId = nextUnitId;
            updatedRevisiIds.push(rev.revisiId);
            if (!sampleAkun) sampleAkun = rev.akunBelanja;
          }
        }
        for (const rls of this.state.snapshot.realisasiBelanja) {
          if (rencanaSet.has(rls.rencanaId) || paguSet.has(rls.rencanaId) || revisiSet.has(rls.rencanaId)) {
            rls.unitId = nextUnitId;
          }
        }

        if (updatedPaguIds.length === 0 && updatedRencanaIds.length === 0 && updatedRevisiIds.length === 0) {
          throw new Error('Data pagu belanja yang akan diubah tidak ditemukan.');
        }

        this.addAudit(
          user,
          'PaguBelanja',
          'UPDATE_UNIT',
          updatedPaguIds[0] || updatedRencanaIds[0] || updatedRevisiIds[0],
          `Ubah unit kerja pagu -> ${nextUnitId} (${sampleAkun || '-'})`,
        );
        this.persist();
        return {
          unitId: nextUnitId,
          updatedPaguIds,
          updatedRencanaIds,
          updatedRevisiIds,
          updatedAt: nowIso,
        };
      }

      case 'saveRealisasiBelanja': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan']);
        const refId = String(payload.rencanaId || '');
        const refRencana = this.state.snapshot.rencanaBelanja.find((r) => r.rencanaId === refId);
        const refPagu = (this.state.snapshot.paguBelanja || []).find((p) => p.paguId === refId);
        const refRevisi = (this.state.snapshot.revisiBelanja || []).find((rev) => rev.revisiId === refId);
        const refSource = refRencana || refPagu || refRevisi;
        const akunBelanja = String(payload.akunBelanja || refSource?.akunBelanja || '');
        const inferredJenis = /^5[123]/.test(akunBelanja) ? akunBelanja.slice(0, 2) : '52';
        const jenisBelanja = String(payload.jenisBelanja || refSource?.jenisBelanja || inferredJenis);
        const item: RealisasiBelanja = {
          realisasiId: `RLS-${Date.now()}`,
          rencanaId: refId,
          tahun: Number(payload.tahun || refSource?.tahun || new Date().getFullYear()),
          triwulan: Number(payload.triwulan || refSource?.triwulan || 1) as 1 | 2 | 3 | 4,
          bulan: Number(payload.bulan),
          unitId: String(payload.unitId || refSource?.unitId || ''),
          jenisBelanja,
          akunBelanja,
          uraian: String(payload.uraian || refSource?.uraian || '').trim(),
          nominalRealisasi: Number(payload.nominalRealisasi),
          keterangan: String(payload.keterangan || ''),
          sourceType: payload.sourceType === 'fa-detail-16' ? 'fa-detail-16' : 'manual',
          createdBy: user.userId,
          createdAt: new Date().toISOString(),
        };
        this.state.snapshot.realisasiBelanja.unshift(item);
        this.addAudit(user, 'RealisasiBelanja', 'CREATE', item.realisasiId, `Realisasi Rp ${item.nominalRealisasi}`);
        this.persist();
        return item;
      }

      case 'updateRealisasiBelanja': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan']);
        const realisasiId = String(payload.realisasiId || '').trim();
        if (!realisasiId) {
          throw new Error('ID transaksi realisasi wajib diisi.');
        }
        const target = this.state.snapshot.realisasiBelanja.find((r) => r.realisasiId === realisasiId);
        if (!target) {
          throw new Error('Data transaksi realisasi belanja tidak ditemukan.');
        }
        const refId = String(payload.rencanaId ?? target.rencanaId ?? '');
        const refRencana = this.state.snapshot.rencanaBelanja.find((r) => r.rencanaId === refId);
        const refPagu = (this.state.snapshot.paguBelanja || []).find((p) => p.paguId === refId);
        const refRevisi = (this.state.snapshot.revisiBelanja || []).find((rev) => rev.revisiId === refId);
        const refSource = refRencana || refPagu || refRevisi;
        const akunBelanja = String(payload.akunBelanja || refSource?.akunBelanja || target.akunBelanja || '');
        const inferredJenis = /^5[123]/.test(akunBelanja) ? akunBelanja.slice(0, 2) : '52';
        const jenisBelanja = String(payload.jenisBelanja || refSource?.jenisBelanja || target.jenisBelanja || inferredJenis);
        const rawBulan = Number(payload.bulan ?? target.bulan);
        const bulan = Math.min(12, Math.max(1, Math.round(rawBulan || 1)));
        const rawTw = Number(payload.triwulan ?? target.triwulan ?? Math.ceil(bulan / 3));
        const triwulan = (rawTw >= 1 && rawTw <= 4 ? rawTw : Math.ceil(bulan / 3)) as 1 | 2 | 3 | 4;
        const nominalRealisasi = Math.round(Number(payload.nominalRealisasi ?? target.nominalRealisasi) || 0);
        if (nominalRealisasi <= 0) {
          throw new Error('Nominal realisasi harus lebih besar dari Rp 0.');
        }

        target.rencanaId = refId;
        target.tahun = Number(payload.tahun || refSource?.tahun || target.tahun);
        target.triwulan = triwulan;
        target.bulan = bulan;
        target.unitId = String(payload.unitId || refSource?.unitId || target.unitId);
        target.jenisBelanja = jenisBelanja;
        target.akunBelanja = akunBelanja;
        target.uraian = String(payload.uraian ?? target.uraian ?? refSource?.uraian ?? '').trim();
        target.nominalRealisasi = nominalRealisasi;
        target.keterangan = String(payload.keterangan ?? target.keterangan ?? '').trim();

        this.addAudit(
          user,
          'RealisasiBelanja',
          'UPDATE',
          realisasiId,
          `Ubah realisasi Rp ${target.nominalRealisasi} (${target.akunBelanja || '-'})`,
        );
        this.persist();
        return target;
      }

      case 'deleteRealisasiBelanja': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan']);
        const realisasiId = String(payload.realisasiId || '').trim();
        const idx = this.state.snapshot.realisasiBelanja.findIndex((r) => r.realisasiId === realisasiId);
        if (idx === -1) {
          throw new Error('Data transaksi realisasi belanja tidak ditemukan.');
        }
        const [removed] = this.state.snapshot.realisasiBelanja.splice(idx, 1);
        this.addAudit(
          user,
          'RealisasiBelanja',
          'DELETE',
          realisasiId,
          `Hapus realisasi Rp ${removed.nominalRealisasi} (${removed.akunBelanja || '-'})`,
        );
        this.persist();
        return true;
      }

      case 'importFaRealisasi': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan']);
        const tahun = Math.round(Number(payload.tahun || new Date().getFullYear()));
        const bulanRaw = Math.round(Number(payload.bulan || 0));
        if (!Number.isFinite(tahun) || tahun < 2000 || bulanRaw < 1 || bulanRaw > 12) {
          throw new Error('Tahun dan bulan periode realisasi FA Detail wajib valid (1-12).');
        }
        const bulan = bulanRaw;
        const triwulan = Math.ceil(bulan / 3) as 1 | 2 | 3 | 4;
        const rawItems = Array.isArray(payload.items) ? (payload.items as Array<Record<string, unknown>>) : [];
        const validItems = rawItems
          .map((item) => ({
            rencanaId: String(item.rencanaId || '').trim(),
            unitId: String(item.unitId || 'UNIT-UMUM').trim() || 'UNIT-UMUM',
            akunBelanja: String(item.akunBelanja || '').trim(),
            jenisBelanja: String(item.jenisBelanja || '').trim(),
            uraian: String(item.uraian || '').trim(),
            nominalRealisasi: Math.round(Number(item.nominalRealisasi) || 0),
            keterangan: String(item.keterangan || '').trim(),
          }))
          .filter((item) => item.nominalRealisasi > 0 && item.akunBelanja.length > 0);

        if (validItems.length === 0) {
          throw new Error('Tidak ada baris realisasi FA Detail bernilai lebih dari Rp 0 yang dipilih.');
        }

        const isFaRealisasiRow = (r: RealisasiBelanja): boolean =>
          r.sourceType === 'fa-detail-16' ||
          String(r.batchId || '').startsWith('RLS-FA-') ||
          String(r.realisasiId || '').startsWith('RLS-FA-');
        const resolveBulanRow = (r: RealisasiBelanja): number => {
          const b = Number(r.bulan);
          if (Number.isFinite(b) && b >= 1 && b <= 12) return Math.round(b);
          const tw = Number(r.triwulan);
          return tw >= 1 && tw <= 4 ? (tw - 1) * 3 + 1 : 1;
        };

        const removedIds: string[] = [];
        this.state.snapshot.realisasiBelanja = this.state.snapshot.realisasiBelanja.filter((r) => {
          const matchReplace =
            Number(r.tahun) === tahun && resolveBulanRow(r) === bulan && isFaRealisasiRow(r);
          if (matchReplace) {
            removedIds.push(r.realisasiId);
            return false;
          }
          return true;
        });

        const nowIso = new Date().toISOString();
        const ts = Date.now();
        const batchId = `RLS-FA-${ts}`;
        const createdRealisasi: RealisasiBelanja[] = validItems.map((item, idx) => {
          const inferredJenis = /^5[123]/.test(item.akunBelanja) ? item.akunBelanja.slice(0, 2) : '52';
          const jenisBelanja = item.jenisBelanja || inferredJenis;
          return {
            realisasiId: `${batchId}-${idx}`,
            rencanaId: item.rencanaId,
            tahun,
            triwulan,
            bulan,
            unitId: item.unitId,
            jenisBelanja,
            akunBelanja: item.akunBelanja,
            uraian: item.uraian,
            nominalRealisasi: item.nominalRealisasi,
            keterangan: item.keterangan,
            batchId,
            sourceType: 'fa-detail-16',
            createdBy: user.userId,
            createdAt: nowIso,
          };
        });

        this.state.snapshot.realisasiBelanja.unshift(...createdRealisasi);
        const totalNominal = createdRealisasi.reduce((sum, r) => sum + r.nominalRealisasi, 0);
        this.addAudit(
          user,
          'RealisasiBelanja',
          'IMPORT_FA_REALISASI',
          batchId,
          `Impor FA Detail Realisasi TA ${tahun} Bulan ${bulan}: ${createdRealisasi.length} akun (Rp ${totalNominal}), ganti ${removedIds.length} data batch sebelumnya`,
        );
        this.persist();
        return {
          tahun,
          bulan,
          triwulan,
          batchId,
          insertedCount: createdRealisasi.length,
          replacedCount: removedIds.length,
          removedIds,
          totalNominal,
          createdRealisasi,
        };
      }

      case 'saveRevisiBelanja': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan']);
        const akunStr = String(payload.akunBelanja || '').trim();
        const inferredJenis = /^5[123]/.test(akunStr) ? akunStr.slice(0, 2) : '52';
        const jenisBelanja = String(payload.jenisBelanja || inferredJenis);
        const jenisRevisi = payload.jenisRevisi === 'Pengurangan' ? 'Pengurangan' : 'Penambahan';
        const nominalRevisi = Math.round(Number(payload.nominalRevisi) || 0);
        if (nominalRevisi <= 0) {
          throw new Error('Nominal revisi harus lebih besar dari Rp 0.');
        }
        const twRaw = Number(payload.triwulan);
        const triwulan = (twRaw >= 1 && twRaw <= 4 ? twRaw : 1) as 1 | 2 | 3 | 4;
        const blnRaw = Number(payload.bulan);
        const bulan = blnRaw >= 1 && blnRaw <= 12 ? Math.round(blnRaw) : undefined;
        const revKeRaw = Number(payload.revisiKe);
        const revisiKe = Number.isFinite(revKeRaw) && revKeRaw > 0 ? Math.round(revKeRaw) : undefined;
        const kategoriRevisi = payload.kategoriRevisi ? String(payload.kategoriRevisi).trim() : undefined;
        const item: RevisiBelanja = {
          revisiId: `REV-${Date.now()}`,
          tahun: Number(payload.tahun || new Date().getFullYear()),
          triwulan,
          ...(bulan ? { bulan } : {}),
          tanggalRevisi: String(payload.tanggalRevisi || new Date().toISOString().slice(0, 10)),
          unitId: String(payload.unitId || 'UNIT-UMUM'),
          jenisBelanja,
          akunBelanja: akunStr || `${jenisBelanja}1111 - Akun Belanja`,
          uraian: payload.uraian ? String(payload.uraian).trim() : undefined,
          jenisRevisi: jenisRevisi as 'Penambahan' | 'Pengurangan',
          nominalRevisi,
          ...(revisiKe ? { revisiKe } : {}),
          ...(kategoriRevisi ? { kategoriRevisi } : {}),
          nomorDokumen: String(payload.nomorDokumen || '').trim(),
          keterangan: String(payload.keterangan || '').trim(),
          createdBy: user.userId,
          createdAt: new Date().toISOString(),
        };
        if (!Array.isArray(this.state.snapshot.revisiBelanja)) {
          this.state.snapshot.revisiBelanja = [];
        }
        this.state.snapshot.revisiBelanja.unshift(item);
        const sign = item.jenisRevisi === 'Pengurangan' ? '-' : '+';
        this.addAudit(
          user,
          'RevisiBelanja',
          'CREATE',
          item.revisiId,
          `Revisi TW ${item.triwulan} ${sign}Rp ${item.nominalRevisi} (${item.jenisBelanja} · ${item.unitId})`,
        );
        this.persist();
        return item;
      }

      case 'deleteRevisiBelanja': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan']);
        const revisiId = String(payload.revisiId || '');
        const list = this.state.snapshot.revisiBelanja || [];
        const idx = list.findIndex((r) => r.revisiId === revisiId);
        if (idx === -1) throw new Error('Data revisi anggaran tidak ditemukan.');
        const [removed] = list.splice(idx, 1);
        this.state.snapshot.revisiBelanja = list;
        this.addAudit(user, 'RevisiBelanja', 'DELETE', revisiId, `Hapus revisi ${removed.akunBelanja}`);
        this.persist();
        return true;
      }

      case 'deletePaguDokumen': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan']);
        const dokumenId = String(payload.dokumenId || '').trim();
        const paguIds = new Set(Array.isArray(payload.paguIds) ? payload.paguIds.map(String) : []);
        const rencanaIds = new Set(
          Array.isArray(payload.rencanaIds) ? payload.rencanaIds.map(String) : [],
        );
        const revisiIds = new Set(
          Array.isArray(payload.revisiIds) ? payload.revisiIds.map(String) : [],
        );
        const docs = this.state.snapshot.paguDokumen || [];
        const docIdx = dokumenId ? docs.findIndex((d) => String(d.dokumenId || '').trim() === dokumenId) : -1;
        const hasMemberIds = paguIds.size > 0 || rencanaIds.size > 0 || revisiIds.size > 0;
        if (docIdx === -1 && !hasMemberIds) {
          throw new Error('Dokumen riwayat pagu tidak ditemukan.');
        }

        const removedDoc = docIdx !== -1 ? docs.splice(docIdx, 1)[0] : null;
        this.state.snapshot.paguDokumen = docs;
        this.state.snapshot.paguBelanja = (this.state.snapshot.paguBelanja || []).filter(
          (p) =>
            !(
              (dokumenId && String(p.batchId || '').trim() === dokumenId) ||
              paguIds.has(p.paguId)
            ),
        );
        this.state.snapshot.rencanaBelanja = this.state.snapshot.rencanaBelanja.filter(
          (r) =>
            !(
              (dokumenId && String(r.batchId || '').trim() === dokumenId) ||
              rencanaIds.has(r.rencanaId)
            ),
        );
        this.state.snapshot.revisiBelanja = (this.state.snapshot.revisiBelanja || []).filter(
          (r) =>
            !(
              (dokumenId && String(r.batchId || '').trim() === dokumenId) ||
              revisiIds.has(r.revisiId)
            ),
        );
        const defMap = { ...(this.state.snapshot.config.defaultPaguByYear || {}) };
        if (removedDoc && defMap[String(removedDoc.tahun)] === dokumenId) {
          delete defMap[String(removedDoc.tahun)];
          this.state.snapshot.config.defaultPaguByYear = defMap;
        } else if (dokumenId) {
          for (const [yrKey, valId] of Object.entries(defMap)) {
            if (valId === dokumenId) {
              delete defMap[yrKey];
            }
          }
          this.state.snapshot.config.defaultPaguByYear = defMap;
        }
        const auditLabel = removedDoc
          ? `Hapus dokumen ${removedDoc.jenisData} TA ${removedDoc.tahun} (${removedDoc.nomorDokumen || '-'})`
          : `Hapus riwayat pagu legacy (${String(payload.label || dokumenId || '-')})`;
        this.addAudit(
          user,
          'PaguDokumen',
          'DELETE',
          dokumenId || Array.from(revisiIds)[0] || Array.from(paguIds)[0] || 'LEGACY',
          auditLabel,
        );
        this.persist();
        return { dokumenId, defaultPaguByYear: defMap };
      }

      case 'setDefaultPagu': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana Keuangan']);
        const tahun = Number(payload.tahun);
        const dokumenId = String(payload.dokumenId || '').trim();
        if (!tahun || tahun < 2000 || !dokumenId) {
          throw new Error('Tahun dan dokumen pagu default wajib dipilih.');
        }
        const nextMap = {
          ...(this.state.snapshot.config.defaultPaguByYear || {}),
          [String(tahun)]: dokumenId,
        };
        this.state.snapshot.config.defaultPaguByYear = nextMap;
        this.addAudit(
          user,
          'Config',
          'SET_DEFAULT_PAGU',
          dokumenId,
          `Tetapkan pagu default TA ${tahun}: ${String(payload.label || dokumenId)}`,
        );
        this.persist();
        return { tahun, dokumenId, defaultPaguByYear: nextMap };
      }

      case 'importPokBelanja': {
        const importMode = payload.importMode === 'revisi' ? 'revisi' : 'rencana';
        const user = this.requireRoles(
          actor,
          importMode === 'revisi'
            ? ['Admin', 'Pelaksana Keuangan']
            : ['Admin', 'Pelaksana Keuangan', 'Sekretaris Pimpinan Tingkat 2'],
        );
        const tahun = Number(payload.tahun || new Date().getFullYear());
        const blnRaw = Number(payload.bulan);
        const bulan = blnRaw >= 1 && blnRaw <= 12 ? Math.round(blnRaw) : undefined;
        const twRaw = Number(payload.triwulan);
        const triwulan = (
          twRaw >= 1 && twRaw <= 4
            ? twRaw
            : bulan
              ? Math.ceil(bulan / 3)
              : 1
        ) as 1 | 2 | 3 | 4;
        const tanggalRevisi = String(payload.tanggalRevisi || new Date().toISOString().slice(0, 10));
        const tanggalDokumen = String(payload.tanggalDokumen || tanggalRevisi || '').trim();
        const nomorDokumen = String(payload.nomorDokumen || '').trim();
        const sourceType = String(payload.sourceType || '').trim();
        const revKeRaw = Number(payload.revisiKe);
        const revisiKe = Number.isFinite(revKeRaw) && revKeRaw > 0 ? Math.round(revKeRaw) : undefined;
        const kategoriRevisi = payload.kategoriRevisi ? String(payload.kategoriRevisi).trim() : undefined;
        const duplicateStrategy = payload.duplicateStrategy === 'append' ? 'append' : 'upsert';
        const rawItems = Array.isArray(payload.items) ? payload.items : [];
        if (rawItems.length === 0) {
          throw new Error('Tidak ada baris data POK yang dipilih untuk diimpor.');
        }

        const nowIso = new Date().toISOString();
        const ts = Date.now();
        const dokumenId = `PAGU-DOC-${ts}`;
        if (!Array.isArray(this.state.snapshot.paguDokumen)) {
          this.state.snapshot.paguDokumen = [];
        }
        if (!Array.isArray(this.state.snapshot.paguBelanja)) {
          this.state.snapshot.paguBelanja = [];
        }
        let insertedCount = 0;
        let updatedCount = 0;
        let totalNominal = 0;

        if (importMode === 'rencana') {
          if (sourceType === 'fa-detail-16') {
            const createdPaguItems: PaguBelanjaItem[] = [];
            for (let i = 0; i < rawItems.length; i++) {
              const row = rawItems[i] as Record<string, unknown>;
              const akunStr = String(row.akunBelanja || '').trim();
              const uraianStr = String(row.uraian || '').trim();
              const paguVal = Math.round(Number(row.pagu) || 0);
              if (!akunStr || !uraianStr || paguVal <= 0) continue;

              const inferredJenis = /^5[123]/.test(akunStr) ? akunStr.slice(0, 2) : '52';
              const jenisBelanja = String(row.jenisBelanja || inferredJenis);
              const rowUnitId = String(row.unitId || payload.defaultUnitId || 'UNIT-UMUM');

              createdPaguItems.push({
                paguId: `PAGU-${ts}-${i}`,
                tahun,
                triwulan,
                ...(bulan ? { bulan } : {}),
                unitId: rowUnitId,
                jenisBelanja,
                akunBelanja: akunStr,
                uraian: uraianStr,
                pagu: paguVal,
                ...(tanggalDokumen ? { tanggalDokumen } : {}),
                ...(nomorDokumen ? { nomorDokumen } : {}),
                batchId: dokumenId,
                sourceType: 'fa-detail-16',
                updatedAt: nowIso,
              });
              insertedCount++;
              totalNominal += paguVal;
            }

            if (insertedCount === 0) {
              throw new Error('Tidak ada baris FA Detail 16 yang valid untuk disimpan ke Daftar Pagu Belanja.');
            }

            this.state.snapshot.paguBelanja.unshift(...createdPaguItems.reverse());
            const createdDoc: PaguDokumenRecord = {
              dokumenId,
              tahun,
              bulan: bulan || (triwulan - 1) * 3 + 1,
              tanggal: tanggalDokumen || nowIso.slice(0, 10),
              nomorDokumen: nomorDokumen || '-',
              jenisData: 'Pagu Awal',
              jenisRevisi: '-',
              paguTotal: Math.round(Number(payload.paguTotalDokumen) || totalNominal),
              jumlahAkun: insertedCount,
              createdBy: user.userId,
              createdAt: nowIso,
            };
            this.state.snapshot.paguDokumen.unshift(createdDoc);
            this.addAudit(
              user,
              'PaguBelanja',
              'IMPORT_FA_DETAIL',
              `FA-PAGU-${tahun}-TW${triwulan}`,
              `Impor FA Detail 16 (Pagu Awal) TA ${tahun}${nomorDokumen ? ` (${nomorDokumen})` : ''}: ${insertedCount} akun masuk ke Daftar Pagu Belanja (Total Rp ${totalNominal})`,
            );
            this.persist();
            return {
              importMode,
              sourceType,
              insertedCount,
              updatedCount: 0,
              totalNominal,
              dokumen: createdDoc,
              createdPagu: createdPaguItems,
            };
          }

          const normKey = (v: unknown) =>
            String(v || '')
              .toLowerCase()
              .replace(/\s+/g, ' ')
              .trim();
          const extractCode = (v: string) => {
            const m = v.match(/\b(5[123]\d{4})\b/);
            return m ? m[1] : normKey(v);
          };

          const createdItems: RencanaBelanja[] = [];
          for (let i = 0; i < rawItems.length; i++) {
            const row = rawItems[i] as Record<string, unknown>;
            const akunStr = String(row.akunBelanja || '').trim();
            const uraianStr = String(row.uraian || '').trim();
            const paguVal = Math.round(Number(row.pagu) || 0);
            if (!akunStr || !uraianStr || paguVal <= 0) continue;

            const inferredJenis = /^5[123]/.test(akunStr) ? akunStr.slice(0, 2) : '52';
            const jenisBelanja = String(row.jenisBelanja || inferredJenis);
            const rowUnitId = String(row.unitId || payload.defaultUnitId || 'UNIT-UMUM');
            const targetVal = Math.round(Number(row.targetRealisasi) || paguVal);

            let matchedExisting: RencanaBelanja | undefined;
            if (duplicateStrategy === 'upsert') {
              const rowAkunKey = extractCode(akunStr);
              const rowUraianKey = normKey(uraianStr);
              matchedExisting = this.state.snapshot.rencanaBelanja.find((existing) => {
                if (Number(existing.tahun) !== tahun) return false;
                if (existing.unitId !== rowUnitId) return false;
                if (extractCode(existing.akunBelanja) !== rowAkunKey) return false;
                if (normKey(existing.uraian) !== rowUraianKey) return false;
                return Number(existing.triwulan) === triwulan;
              });
            }

            if (matchedExisting) {
              matchedExisting.triwulan = triwulan;
              if (bulan) matchedExisting.bulan = bulan;
              matchedExisting.jenisBelanja = jenisBelanja;
              matchedExisting.akunBelanja = akunStr;
              matchedExisting.uraian = uraianStr;
              matchedExisting.pagu = paguVal;
              matchedExisting.targetRealisasi = targetVal;
              if (tanggalDokumen) matchedExisting.tanggalDokumen = tanggalDokumen;
              if (nomorDokumen) matchedExisting.nomorDokumen = nomorDokumen;
              matchedExisting.updatedAt = nowIso;
              updatedCount++;
            } else {
              const item: RencanaBelanja = {
                rencanaId: `RNC-POK-${ts}-${i}`,
                tahun,
                triwulan,
                ...(bulan ? { bulan } : {}),
                unitId: rowUnitId,
                jenisBelanja,
                akunBelanja: akunStr,
                uraian: uraianStr,
                pagu: paguVal,
                targetRealisasi: targetVal,
                ...(tanggalDokumen ? { tanggalDokumen } : {}),
                ...(nomorDokumen ? { nomorDokumen } : {}),
                sourceType: 'pok',
                updatedAt: nowIso,
              };
              createdItems.push(item);
              insertedCount++;
            }
            totalNominal += paguVal;
          }

          if (insertedCount === 0 && updatedCount === 0) {
            throw new Error('Tidak ada baris POK rencana yang valid untuk disimpan.');
          }
          if (createdItems.length > 0) {
            this.state.snapshot.rencanaBelanja.unshift(...createdItems.reverse());
          }
          this.addAudit(
            user,
            'RencanaBelanja',
            'IMPORT_POK',
            `POK-RNC-${tahun}-TW${triwulan}`,
            `Impor POK Rencana TA ${tahun} TW ${triwulan}${nomorDokumen ? ` (${nomorDokumen})` : ''}: ${insertedCount} baru, ${updatedCount} diperbarui (Total Rp ${totalNominal})`,
          );
          this.persist();
          return {
            importMode,
            insertedCount,
            updatedCount,
            totalNominal,
            createdRencana: createdItems,
          };
        }

        // importMode === 'revisi'
        if (!Array.isArray(this.state.snapshot.revisiBelanja)) {
          this.state.snapshot.revisiBelanja = [];
        }
        if (sourceType === 'fa-detail-16') {
          const createdRevisiItems: RevisiBelanja[] = [];
          let netNominal = 0;

          for (let i = 0; i < rawItems.length; i++) {
            const row = rawItems[i] as Record<string, unknown>;
            const akunStr = String(row.akunBelanja || '').trim();
            const uraianStr = String(row.uraian || '').trim();
            const hasExplicitPagu = row.pagu !== undefined || row.paguRevisi !== undefined;
            const paguVal = Math.max(
              0,
              Math.round(Number(hasExplicitPagu ? (row.pagu ?? row.paguRevisi) : row.nominalRevisi) || 0),
            );
            const infoDelta = Math.max(0, Math.round(Number(row.nominalRevisi) || 0));
            if (!akunStr || !uraianStr || (paguVal <= 0 && infoDelta <= 0)) continue;

            const inferredJenis = /^5[123]/.test(akunStr) ? akunStr.slice(0, 2) : '52';
            const jenisBelanja = String(row.jenisBelanja || inferredJenis);
            const rowUnitId = String(row.unitId || payload.defaultUnitId || 'UNIT-UMUM');
            const infoJenisRev: 'Penambahan' | 'Pengurangan' =
              row.jenisRevisi === 'Pengurangan' ? 'Pengurangan' : 'Penambahan';
            const rowRevKeRaw = Number(row.revisiKe);
            const rowRevisiKe =
              Number.isFinite(rowRevKeRaw) && rowRevKeRaw > 0 ? Math.round(rowRevKeRaw) : revisiKe;
            const rowKategoriRevisi = row.kategoriRevisi
              ? String(row.kategoriRevisi).trim()
              : kategoriRevisi;
            const ketStr = String(
              row.keterangan ||
                `${rowKategoriRevisi || 'Revisi Pagu'}${rowRevisiKe ? ` Ke-${rowRevisiKe}` : ''} · ${uraianStr}`,
            ).trim();

            createdRevisiItems.push({
              revisiId: `REV-FA-${ts}-${i}`,
              tahun,
              triwulan,
              ...(bulan ? { bulan } : {}),
              tanggalRevisi: tanggalDokumen || tanggalRevisi,
              unitId: rowUnitId,
              jenisBelanja,
              akunBelanja: akunStr,
              uraian: uraianStr,
              jenisRevisi: infoJenisRev,
              nominalRevisi: infoDelta,
              pagu: paguVal,
              ...(rowRevisiKe ? { revisiKe: rowRevisiKe } : {}),
              ...(rowKategoriRevisi ? { kategoriRevisi: rowKategoriRevisi } : {}),
              ...(nomorDokumen ? { nomorDokumen } : {}),
              batchId: dokumenId,
              sourceType: 'fa-detail-16',
              keterangan: ketStr,
              createdBy: user.userId,
              createdAt: nowIso,
            });
            insertedCount++;
            totalNominal += paguVal;
            netNominal += infoJenisRev === 'Pengurangan' ? -infoDelta : infoDelta;
          }

          if (insertedCount === 0) {
            throw new Error(
              'Tidak ada baris FA Detail 16 revisi yang valid untuk disimpan ke RevisiBelanja.',
            );
          }

          this.state.snapshot.revisiBelanja.unshift(...createdRevisiItems.reverse());
          const paguTotalDokumen = Math.round(Number(payload.paguTotalDokumen) || totalNominal);
          const resolvedNet =
            payload.netRevisiDokumen !== undefined
              ? Math.round(Number(payload.netRevisiDokumen) || 0)
              : netNominal;
          const createdDoc: PaguDokumenRecord = {
            dokumenId,
            tahun,
            bulan: bulan || (triwulan - 1) * 3 + 1,
            tanggal: tanggalDokumen || tanggalRevisi || nowIso.slice(0, 10),
            nomorDokumen: nomorDokumen || '-',
            jenisData: 'Revisi',
            jenisRevisi: kategoriRevisi || (resolvedNet < 0 ? 'Pengurangan' : 'Revisi DIPA'),
            ...(revisiKe ? { revisiKe } : {}),
            paguTotal: paguTotalDokumen,
            netRevisi: resolvedNet,
            jumlahAkun: insertedCount,
            createdBy: user.userId,
            createdAt: nowIso,
          };
          this.state.snapshot.paguDokumen.unshift(createdDoc);

          const revTag = `${revisiKe ? ` Rev ke-${revisiKe}` : ''}${kategoriRevisi ? ` (${kategoriRevisi})` : ''}${nomorDokumen ? ` · ${nomorDokumen}` : ''}`;
          this.addAudit(
            user,
            'RevisiBelanja',
            'IMPORT_FA_DETAIL',
            `FA-REV-${tahun}-TW${triwulan}`,
            `Impor FA Detail 16 (Revisi Pagu) TA ${tahun}${revTag}: ${insertedCount} akun masuk ke RevisiBelanja (Total Rp ${paguTotalDokumen})`,
          );
          this.persist();
          return {
            importMode,
            sourceType,
            insertedCount,
            updatedCount: 0,
            totalNominal,
            netNominal: resolvedNet,
            dokumen: createdDoc,
            createdRevisi: createdRevisiItems,
          };
        }

        if (!Array.isArray(this.state.snapshot.revisiBelanja)) {
          this.state.snapshot.revisiBelanja = [];
        }
        const createdRevisi: RevisiBelanja[] = [];
        let netNominal = 0;

        for (let i = 0; i < rawItems.length; i++) {
          const row = rawItems[i] as Record<string, unknown>;
          const akunStr = String(row.akunBelanja || '').trim();
          const nominalRevisi = Math.round(Number(row.nominalRevisi) || 0);
          if (!akunStr || nominalRevisi <= 0) continue;

          const inferredJenis = /^5[123]/.test(akunStr) ? akunStr.slice(0, 2) : '52';
          const jenisBelanja = String(row.jenisBelanja || inferredJenis);
          const jenisRevisi: 'Penambahan' | 'Pengurangan' =
            row.jenisRevisi === 'Pengurangan' ? 'Pengurangan' : 'Penambahan';
          const rowUnitId = String(row.unitId || payload.defaultUnitId || 'UNIT-UMUM');
          const uraianStr = row.uraian ? String(row.uraian).trim() : '';
          const rowRevKeRaw = Number(row.revisiKe);
          const rowRevisiKe =
            Number.isFinite(rowRevKeRaw) && rowRevKeRaw > 0 ? Math.round(rowRevKeRaw) : revisiKe;
          const rowKategoriRevisi = row.kategoriRevisi
            ? String(row.kategoriRevisi).trim()
            : kategoriRevisi;
          const ketStr = String(
            row.keterangan || (uraianStr ? `Revisi POK: ${uraianStr}` : 'Impor Revisi POK'),
          ).trim();

          const revItem: RevisiBelanja = {
            revisiId: `REV-POK-${ts}-${i}`,
            tahun,
            triwulan,
            ...(bulan ? { bulan } : {}),
            tanggalRevisi,
            unitId: rowUnitId,
            jenisBelanja,
            akunBelanja: akunStr,
            uraian: uraianStr || undefined,
            jenisRevisi,
            nominalRevisi,
            ...(rowRevisiKe ? { revisiKe: rowRevisiKe } : {}),
            ...(rowKategoriRevisi ? { kategoriRevisi: rowKategoriRevisi } : {}),
            nomorDokumen: nomorDokumen || (row.nomorDokumen ? String(row.nomorDokumen).trim() : ''),
            batchId: dokumenId,
            keterangan: ketStr,
            createdBy: user.userId,
            createdAt: nowIso,
          };
          createdRevisi.push(revItem);
          insertedCount++;
          netNominal += jenisRevisi === 'Pengurangan' ? -nominalRevisi : nominalRevisi;
        }

        if (insertedCount === 0) {
          throw new Error('Tidak ada baris POK revisi yang valid untuk disimpan.');
        }

        if (createdRevisi.length > 0) {
          this.state.snapshot.revisiBelanja.unshift(...createdRevisi.reverse());
        }
        const paguTotalDokumen = Math.round(Number(payload.paguTotalDokumen) || 0);
        const createdDoc: PaguDokumenRecord = {
          dokumenId,
          tahun,
          bulan: bulan || (triwulan - 1) * 3 + 1,
          tanggal: tanggalDokumen || tanggalRevisi || nowIso.slice(0, 10),
          nomorDokumen: nomorDokumen || '-',
          jenisData: 'Revisi',
          jenisRevisi: kategoriRevisi || (netNominal < 0 ? 'Pengurangan' : 'Penambahan'),
          ...(revisiKe ? { revisiKe } : {}),
          paguTotal: paguTotalDokumen,
          netRevisi: netNominal,
          jumlahAkun: insertedCount,
          createdBy: user.userId,
          createdAt: nowIso,
        };
        this.state.snapshot.paguDokumen.unshift(createdDoc);

        const sign = netNominal < 0 ? '-' : '+';
        const revTag = `${revisiKe ? ` Rev ke-${revisiKe}` : ''}${kategoriRevisi ? ` (${kategoriRevisi})` : ''}${nomorDokumen ? ` · ${nomorDokumen}` : ''}`;
        this.addAudit(
          user,
          'RevisiBelanja',
          'IMPORT_POK',
          `POK-REV-${tahun}-TW${triwulan}`,
          `Impor Revisi Pagu TA ${tahun} TW ${triwulan}${revTag}: ${insertedCount} akun (Neto ${sign}Rp ${Math.abs(netNominal)})`,
        );
        this.persist();
        return {
          importMode,
          insertedCount,
          updatedCount: 0,
          netNominal,
          dokumen: createdDoc,
          createdRevisi,
        };
      }

      case 'importRencanaExcel': {
        const user = this.requireRoles(actor, [
          'Admin',
          'Pelaksana Keuangan',
          'Sekretaris Pimpinan Tingkat 2',
        ]);
        const scopedImportUnitId = this.getSekpim2ScopedUnitId(user, ['Admin', 'Pelaksana Keuangan']);
        const defaultTahun = Math.round(Number(payload.tahun || new Date().getFullYear()));
        if (!Number.isFinite(defaultTahun) || defaultTahun < 2000) {
          throw new Error('Tahun Anggaran wajib valid.');
        }
        const duplicateStrategy = payload.duplicateStrategy === 'append' ? 'append' : 'upsert';
        const rawItems = Array.isArray(payload.items)
          ? (payload.items as Array<Record<string, unknown>>)
          : [];
        if (rawItems.length === 0) {
          throw new Error('Tidak ada baris rencana belanja Excel yang dipilih.');
        }

        const normKey = (v: unknown) =>
          String(v || '')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
        const extractCode = (v: unknown) => {
          const s = String(v || '');
          const m = s.match(/\b(5[123]\d{4})\b/);
          return m ? m[1] : normKey(s);
        };
        const isFaRow = (r: RencanaBelanja) =>
          r.sourceType === 'fa-detail-16' || String(r.batchId || '').startsWith('PAGU-DOC-');
        const resolveBulan = (r: Pick<RencanaBelanja, 'bulan' | 'triwulan'>) => {
          const b = Number(r.bulan);
          if (Number.isFinite(b) && b >= 1 && b <= 12) return Math.round(b);
          const tw = Number(r.triwulan);
          return tw >= 1 && tw <= 4 ? (tw - 1) * 3 + 1 : 1;
        };

        const nowIso = new Date().toISOString();
        const ts = Date.now();
        const createdRencana: RencanaBelanja[] = [];
        const updatedRencana: RencanaBelanja[] = [];
        let insertedCount = 0;
        let updatedCount = 0;
        let totalTarget = 0;
        let totalPagu = 0;

        for (let i = 0; i < rawItems.length; i++) {
          const row = rawItems[i];
          const akunStr = String(row.akunBelanja || '').trim();
          const uraianStr = String(row.uraian || '').trim();
          const targetVal = Math.round(Number(row.targetRealisasi) || 0);
          if (!akunStr || !uraianStr || targetVal <= 0) continue;

          const itemTahun = Math.round(Number(row.tahun || defaultTahun));
          const bulanRaw = Math.round(Number(row.bulan || 0));
          if (!Number.isFinite(itemTahun) || itemTahun < 2000 || bulanRaw < 1 || bulanRaw > 12) {
            continue;
          }
          const bulan = bulanRaw;
          const triwulan = Math.ceil(bulan / 3) as 1 | 2 | 3 | 4;
          const requestedRowUnit = String(row.unitId || payload.defaultUnitId || '').trim();
          if (scopedImportUnitId && requestedRowUnit && requestedRowUnit !== scopedImportUnitId) {
            throw new Error(
              `Akses ditolak: baris impor "${uraianStr}" berada di luar unit kerja Anda (${scopedImportUnitId}).`,
            );
          }
          const rowUnitId = scopedImportUnitId || requestedRowUnit || 'UNIT-UMUM';
          const inferredJenis = /^5[123]/.test(akunStr) ? akunStr.slice(0, 2) : '52';
          const jenisBelanja = String(row.jenisBelanja || inferredJenis);
          const paguVal = Math.max(0, Math.round(Number(row.pagu) || targetVal));

          const rowAkunKey = extractCode(akunStr);
          const rowUraianKey = normKey(uraianStr);

          let matchedExisting: RencanaBelanja | undefined;
          if (duplicateStrategy === 'upsert') {
            matchedExisting =
              this.state.snapshot.rencanaBelanja.find((ex) => {
                if (isFaRow(ex)) return false;
                if (Number(ex.tahun) !== itemTahun) return false;
                if (resolveBulan(ex) !== bulan) return false;
                if (ex.unitId !== rowUnitId) return false;
                return (
                  extractCode(ex.akunBelanja) === rowAkunKey &&
                  normKey(ex.uraian) === rowUraianKey
                );
              }) ||
              createdRencana.find((ex) => {
                if (Number(ex.tahun) !== itemTahun) return false;
                if (resolveBulan(ex) !== bulan) return false;
                if (ex.unitId !== rowUnitId) return false;
                return (
                  extractCode(ex.akunBelanja) === rowAkunKey &&
                  normKey(ex.uraian) === rowUraianKey
                );
              });
          }

          if (matchedExisting) {
            matchedExisting.triwulan = triwulan;
            matchedExisting.bulan = bulan;
            matchedExisting.jenisBelanja = jenisBelanja;
            matchedExisting.akunBelanja = akunStr;
            matchedExisting.uraian = uraianStr;
            matchedExisting.pagu = paguVal;
            matchedExisting.targetRealisasi = targetVal;
            matchedExisting.sourceType = 'excel';
            matchedExisting.updatedAt = nowIso;
            if (!updatedRencana.some((u) => u.rencanaId === matchedExisting!.rencanaId) &&
                !createdRencana.some((c) => c.rencanaId === matchedExisting!.rencanaId)) {
              updatedRencana.push({ ...matchedExisting });
              updatedCount++;
            }
          } else {
            const newItem: RencanaBelanja = {
              rencanaId: `RNC-XLS-${ts}-${i}`,
              tahun: itemTahun,
              triwulan,
              bulan,
              unitId: rowUnitId,
              jenisBelanja,
              akunBelanja: akunStr,
              uraian: uraianStr,
              pagu: paguVal,
              targetRealisasi: targetVal,
              sourceType: 'excel',
              updatedAt: nowIso,
            };
            createdRencana.push(newItem);
            insertedCount++;
          }
          totalTarget += targetVal;
          totalPagu += paguVal;
        }

        if (insertedCount === 0 && updatedCount === 0) {
          throw new Error(
            'Tidak ada baris rencana belanja Excel yang valid (> Rp 0) untuk disimpan.',
          );
        }

        if (createdRencana.length > 0) {
          this.state.snapshot.rencanaBelanja.unshift(...createdRencana);
        }

        this.addAudit(
          user,
          'RencanaBelanja',
          'IMPORT_RENCANA_EXCEL',
          `RNC-XLS-${defaultTahun}-${ts}`,
          `Impor Rencana Belanja Excel TA ${defaultTahun}: ${insertedCount} baru, ${updatedCount} diperbarui (Total Target Rp ${totalTarget})`,
        );
        this.persist();
        return {
          tahun: defaultTahun,
          insertedCount,
          updatedCount,
          totalTarget,
          totalPagu,
          createdRencana,
          updatedRencana,
        };
      }

      case 'manageUser': {
        const admin = this.requireRoles(actor, ['Admin']);
        const mode = String(payload.mode || '');
        const validRoles: UserRole[] = [
          'Admin',
          'Pimpinan Tingkat 1',
          'Pimpinan Tingkat 2',
          'Sekretaris Pimpinan Tingkat 1',
          'Sekretaris Pimpinan Tingkat 2',
          'Pelaksana TURT',
          'Pelaksana SDM dan Kinerja',
          'Pelaksana Keuangan',
          'Pegawai',
        ];
        const validStatuses: UserAccount['statusAkun'][] = ['Aktif', 'Menunggu Persetujuan', 'Nonaktif'];

        if (mode === 'create') {
          const nama = String(payload.nama || '').trim();
          const email = String(payload.email || '').trim().toLowerCase();
          const username = String(payload.username || email.split('@')[0] || '').trim().toLowerCase();
          const password = String(payload.password || '');
          const nip = String(payload.nip || '-').trim() || '-';
          const rawJenis = String(payload.jenisKepegawaian || '').trim();
          const nipDigits = nip.replace(/^'+/, '').replace(/[\s.\-/]/g, '');
          const jenisKepegawaian: JenisKepegawaian =
            rawJenis === 'Non-ASN / Honorer'
              ? 'Non-ASN / Honorer'
              : rawJenis === 'ASN'
                ? 'ASN'
                : /^\d{15,24}$/.test(nipDigits)
                  ? 'ASN'
                  : 'Non-ASN / Honorer';
          const jabatan = String(payload.jabatan || 'Pegawai').trim() || 'Pegawai';
          const unitId = String(payload.unitId || 'UNIT-UMUM').trim() || 'UNIT-UMUM';
          const noWa = payload.noWa ? String(payload.noWa).trim() : undefined;
          const requestedRoles = Array.isArray(payload.roles)
            ? normalizeUserRolesList(payload.roles, []).filter((r): r is UserRole => validRoles.includes(r))
            : [];
          const roles: UserRole[] = requestedRoles.length > 0 ? requestedRoles : ['Pegawai'];
          const statusAkun: UserAccount['statusAkun'] = validStatuses.includes(payload.statusAkun as UserAccount['statusAkun'])
            ? (payload.statusAkun as UserAccount['statusAkun'])
            : 'Aktif';

          if (!nama || !email || !username) {
            throw new Error('Nama, username, dan email wajib diisi.');
          }
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw new Error('Format email tidak valid.');
          }
          if (password.length < 6) {
            throw new Error('Kata sandi minimal 6 karakter.');
          }
          const duplicate = this.state.snapshot.users.some(
            (u) => u.email.toLowerCase() === email || u.username.toLowerCase() === username,
          );
          if (duplicate) {
            throw new Error('Username atau email sudah terdaftar.');
          }

          const userId = `USR-${Date.now()}`;
          const salt = crypto.randomBytes(16).toString('hex');
          const newUser: UserAccount = {
            userId,
            username,
            email,
            nama,
            nip,
            jabatan,
            unitId,
            jenisKepegawaian,
            roles,
            statusAkun,
            noWa,
            createdAt: new Date().toISOString(),
          };
          this.state.snapshot.users.push(newUser);
          this.state.credentials[userId] = {
            userId,
            salt,
            hash: hashPassword(password, salt),
          };
          this.addAudit(admin, 'Users', 'CREATE', userId, `Rekam akun ${newUser.username} (${roles.join(', ')})`);
          this.persist();
          return newUser;
        }

        const targetId = String(payload.userId || '');
        const idx = this.state.snapshot.users.findIndex((u) => u.userId === targetId);
        if (idx === -1) throw new Error('User tidak ditemukan.');

        if (mode === 'delete') {
          if (targetId === admin.userId) throw new Error('Tidak dapat menghapus akun Anda sendiri.');
          const [removed] = this.state.snapshot.users.splice(idx, 1);
          delete this.state.credentials[targetId];
          this.addAudit(admin, 'Users', 'DELETE', targetId, `Hapus akun ${removed.username}`);
          this.persist();
          return true;
        }

        if (mode !== 'update') {
          throw new Error('Mode pengelolaan user tidak valid.');
        }

        const target = this.state.snapshot.users[idx];
        const previousStatus = target.statusAkun;
        if (payload.nama !== undefined) {
          const nama = String(payload.nama).trim();
          if (!nama) throw new Error('Nama pegawai tidak boleh kosong.');
          target.nama = nama;
        }
        if (payload.username !== undefined) {
          const username = String(payload.username).trim().toLowerCase();
          if (!username) throw new Error('Username tidak boleh kosong.');
          const dupUser = this.state.snapshot.users.some(
            (u) => u.userId !== targetId && u.username.toLowerCase() === username,
          );
          if (dupUser) throw new Error('Username sudah digunakan oleh akun lain.');
          target.username = username;
        }
        if (payload.email !== undefined) {
          const email = String(payload.email).trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Format email tidak valid.');
          const dupEmail = this.state.snapshot.users.some(
            (u) => u.userId !== targetId && u.email.toLowerCase() === email,
          );
          if (dupEmail) throw new Error('Email sudah digunakan oleh akun lain.');
          target.email = email;
        }
        if (payload.nip !== undefined) target.nip = String(payload.nip).trim() || '-';
        if (payload.jenisKepegawaian !== undefined) {
          const jRaw = String(payload.jenisKepegawaian || '').trim();
          if (jRaw === 'ASN' || jRaw === 'Non-ASN / Honorer') {
            target.jenisKepegawaian = jRaw;
          }
        }
        if (payload.jabatan !== undefined) target.jabatan = String(payload.jabatan).trim() || 'Pegawai';
        if (payload.noWa !== undefined) target.noWa = String(payload.noWa).trim() || undefined;
        if (payload.statusAkun !== undefined) {
          if (!validStatuses.includes(payload.statusAkun as UserAccount['statusAkun'])) {
            throw new Error('Status akun tidak valid.');
          }
          if (targetId === admin.userId && payload.statusAkun === 'Nonaktif') {
            throw new Error('Tidak dapat menonaktifkan akun Anda sendiri.');
          }
          target.statusAkun = payload.statusAkun as UserAccount['statusAkun'];
        }
        if (payload.roles !== undefined) {
          const filteredRoles = Array.isArray(payload.roles)
            ? normalizeUserRolesList(payload.roles, []).filter((r): r is UserRole => validRoles.includes(r))
            : [];
          if (filteredRoles.length === 0) throw new Error('Setiap pengguna minimal harus memiliki 1 peran.');
          if (targetId === admin.userId && !filteredRoles.includes('Admin')) {
            throw new Error('Tidak dapat mencabut peran Admin dari akun Anda sendiri.');
          }
          target.roles = filteredRoles;
        }
        if (payload.unitId) target.unitId = String(payload.unitId);
        if (payload.newPassword !== undefined && String(payload.newPassword).length > 0) {
          if (String(payload.newPassword).length < 6) {
            throw new Error('Kata sandi baru minimal 6 karakter.');
          }
          const salt = crypto.randomBytes(16).toString('hex');
          this.state.credentials[targetId] = {
            userId: targetId,
            salt,
            hash: hashPassword(String(payload.newPassword), salt),
          };
        }
        const isPendingApproved = previousStatus === 'Menunggu Persetujuan' && target.statusAkun === 'Aktif';
        if (isPendingApproved) {
          this.addNotification(
            [],
            'Akun Anda Telah Disetujui',
            `Selamat datang! Akun PINTU Anda telah disetujui dan diaktifkan oleh ${admin.nama}.`,
            'dashboard',
            targetId,
            targetId,
          );
          this.addAuthLog(target.username, 'ACCOUNT_APPROVED', true, `Akun disetujui oleh ${admin.nama}`);
          this.addAudit(admin, 'Users', 'APPROVE', targetId, `Setujui akun ${target.username}`);
          const smtpReady = isSmtpConfigured();
          if (smtpReady) {
            const cfg = this.state.snapshot.config;
            const unitObj = this.state.snapshot.unitKerja.find((uk) => uk.unitId === target.unitId);
            const unitLabel = unitObj ? `${unitObj.kodeUnit ? `[${unitObj.kodeUnit}] ` : ''}${unitObj.namaUnit}` : target.unitId;
            this.pendingEmailQueue.push(
              buildAccountApprovalEmailItem({
                to: target.email,
                nama: target.nama,
                username: target.username,
                userId: target.userId,
                unitLabel,
                roles: target.roles,
                approverName: admin.nama,
                appOrigin: String(payload.appOrigin || ''),
                appName: cfg.namaAplikasi,
                instansiName: cfg.namaInstansi,
                alamatKantor: cfg.alamatKantor,
                primaryColor: cfg.warnaUtama,
                accentColor: cfg.warnaAksen,
              }),
            );
          }
          this.persist();
          return {
            ...target,
            approvalEmailSent: false,
            approvalEmailRecipient: target.email,
            ...(smtpReady
              ? {}
              : {
                  approvalEmailSkippedReason:
                    'Gmail SMTP belum dikonfigurasi di server (tambahkan SMTP_USER dan SMTP_APP_PASSWORD pada Environment Variables).',
                }),
          };
        }
        this.addAudit(admin, 'Users', 'UPDATE', targetId, `Perbarui akun ${target.username}`);
        this.persist();
        return target;
      }

      case 'syncUsersFromPegawai': {
        const admin = this.requireRoles(actor, ['Admin']);
        const normNip = (raw?: string) => {
          const s = String(raw || '').trim().replace(/^'+/, '');
          if (!s || s === '-') return '';
          const digits = s.replace(/[\s.\-/]/g, '');
          return /^\d{8,24}$/.test(digits) ? digits : '';
        };
        const getJenis = (u: UserAccount): JenisKepegawaian => {
          if (u.jenisKepegawaian === 'Non-ASN / Honorer') return 'Non-ASN / Honorer';
          if (u.jenisKepegawaian === 'ASN') return 'ASN';
          return normNip(u.nip).length >= 15 ? 'ASN' : 'Non-ASN / Honorer';
        };
        const pegawaiList = Array.isArray(this.state.snapshot.dataPegawai) ? this.state.snapshot.dataPegawai : [];
        const unitList = Array.isArray(this.state.snapshot.unitKerja) ? this.state.snapshot.unitKerja : [];
        const pgwByNip = new Map<string, PegawaiRecord>();
        for (const p of pegawaiList) {
          const key = normNip(p.nip);
          if (key && !pgwByNip.has(key)) pgwByNip.set(key, p);
        }
        const filterIds = Array.isArray(payload.userIds)
          ? new Set((payload.userIds as unknown[]).map((id) => String(id || '').trim()).filter(Boolean))
          : null;

        let syncedCount = 0;
        let skippedNonAsnCount = 0;
        let skippedUnmatchedCount = 0;
        const updatedUsers: UserAccount[] = [];

        for (const user of this.state.snapshot.users) {
          if (filterIds && !filterIds.has(user.userId)) continue;
          if (getJenis(user) === 'Non-ASN / Honorer') {
            skippedNonAsnCount += 1;
            continue;
          }
          const key = normNip(user.nip);
          const matched = key ? pgwByNip.get(key) : undefined;
          if (!matched) {
            skippedUnmatchedCount += 1;
            continue;
          }
          let changed = false;
          const nextNama = String(matched.nama || '').trim();
          if (nextNama && nextNama !== user.nama) {
            user.nama = nextNama;
            changed = true;
          }
          const nextJabatan = String(matched.jabatan || '').trim();
          if (nextJabatan && nextJabatan !== user.jabatan) {
            user.jabatan = nextJabatan;
            changed = true;
          }
          let resolvedUnitId: string | null = null;
          if (matched.unitId && unitList.some((uk) => uk.unitId === matched.unitId)) {
            resolvedUnitId = matched.unitId;
          } else {
            const rawUnitName = String(matched.unitKerja || '').trim().toLowerCase();
            if (rawUnitName) {
              const found =
                unitList.find(
                  (uk) =>
                    uk.namaUnit.trim().toLowerCase() === rawUnitName ||
                    uk.kodeUnit.trim().toLowerCase() === rawUnitName,
                ) ||
                unitList.find(
                  (uk) =>
                    rawUnitName.includes(uk.namaUnit.trim().toLowerCase()) ||
                    uk.namaUnit.trim().toLowerCase().includes(rawUnitName),
                );
              resolvedUnitId = found ? found.unitId : null;
            }
          }
          if (resolvedUnitId && resolvedUnitId !== user.unitId) {
            user.unitId = resolvedUnitId;
            changed = true;
          }
          if (changed) {
            syncedCount += 1;
            updatedUsers.push(structuredClone(user));
          }
        }

        if (syncedCount > 0) {
          this.addAudit(
            admin,
            'Users',
            'SYNC',
            'PEGAWAI_SYNC',
            `Sinkron profil ${syncedCount} akun ASN dari Data Pegawai (${skippedNonAsnCount} Non-ASN dilewati)`,
          );
          this.persist();
        }
        return {
          syncedCount,
          skippedNonAsnCount,
          skippedUnmatchedCount,
          updatedUsers,
        };
      }

      case 'saveMasterRecord': {
        const collection = String(payload.collection) as
          | 'unitKerja'
          | 'kategoriKegiatan'
          | 'ruangan'
          | 'kendaraan'
          | 'peralatan'
          | 'drivers'
          | 'atkMaster'
          | 'rumahDinas';
        const user =
          collection === 'unitKerja'
            ? this.requireRoles(actor, ['Admin'])
            : this.requireRoles(actor, ['Admin', 'Pelaksana TURT']);
        const op = String(payload.op);
        const idField = String(payload.idField);
        const record = (payload.record || {}) as Record<string, unknown>;
        const list = this.state.snapshot[collection] as unknown as Array<Record<string, unknown>>;
        if (!Array.isArray(list)) throw new Error('Koleksi master tidak valid.');

        if (collection === 'unitKerja') {
          if (op === 'add') {
            const unitId = String(record.unitId || `UNIT-${Date.now()}`).trim();
            const kodeUnit = String(record.kodeUnit || '').trim();
            const namaUnit = String(record.namaUnit || '').trim();
            const namaPimpinan = String(record.namaPimpinan || '').trim();
            const jabatanPimpinan = String(record.jabatanPimpinan || '').trim() || namaUnit;
            const nipPimpinan = String(record.nipPimpinan || '-').trim() || '-';
            const tingkatRaw = Number(record.tingkatPimpinan);
            const tingkatPimpinan = tingkatRaw === 1 ? 1 : 2;
            if (!kodeUnit || !namaUnit || !namaPimpinan) {
              throw new Error('Kode unit, nama unit kerja, dan nama pimpinan aktif wajib diisi.');
            }
            const dup = this.state.snapshot.unitKerja.some(
              (u) => u.unitId === unitId || u.kodeUnit.toLowerCase() === kodeUnit.toLowerCase(),
            );
            if (dup) {
              throw new Error('Kode unit atau ID unit kerja sudah terdaftar.');
            }
            const newUnit = {
              unitId,
              kodeUnit,
              namaUnit,
              tingkatPimpinan: tingkatPimpinan as 1 | 2,
              namaPimpinan,
              nipPimpinan,
              jabatanPimpinan,
            };
            this.state.snapshot.unitKerja.push(newUnit);
            this.addAudit(user, 'unitKerja', 'CREATE', unitId, `Rekam unit ${kodeUnit} (${namaPimpinan})`);
            this.persist();
            return this.state.snapshot.unitKerja;
          }
          if (op === 'update') {
            const idVal = String(payload.idValue || '');
            const idx = this.state.snapshot.unitKerja.findIndex((u) => u.unitId === idVal);
            if (idx === -1) throw new Error('Unit kerja tidak ditemukan.');
            const current = this.state.snapshot.unitKerja[idx];
            const kodeUnit = record.kodeUnit !== undefined ? String(record.kodeUnit).trim() : current.kodeUnit;
            const namaUnit = record.namaUnit !== undefined ? String(record.namaUnit).trim() : current.namaUnit;
            const namaPimpinan =
              record.namaPimpinan !== undefined ? String(record.namaPimpinan).trim() : current.namaPimpinan;
            const jabatanPimpinan =
              record.jabatanPimpinan !== undefined
                ? String(record.jabatanPimpinan).trim() || namaUnit
                : current.jabatanPimpinan;
            const nipPimpinan =
              record.nipPimpinan !== undefined ? String(record.nipPimpinan).trim() || '-' : current.nipPimpinan;
            const tingkatPimpinan =
              record.tingkatPimpinan !== undefined
                ? (Number(record.tingkatPimpinan) === 1 ? 1 : 2)
                : current.tingkatPimpinan;

            if (!kodeUnit || !namaUnit || !namaPimpinan) {
              throw new Error('Kode unit, nama unit kerja, dan nama pimpinan aktif wajib diisi.');
            }
            const dupKode = this.state.snapshot.unitKerja.some(
              (u) => u.unitId !== idVal && u.kodeUnit.toLowerCase() === kodeUnit.toLowerCase(),
            );
            if (dupKode) {
              throw new Error('Kode unit sudah digunakan oleh unit kerja lain.');
            }
            this.state.snapshot.unitKerja[idx] = {
              ...current,
              kodeUnit,
              namaUnit,
              tingkatPimpinan: tingkatPimpinan as 1 | 2,
              namaPimpinan,
              nipPimpinan,
              jabatanPimpinan,
            };
            this.addAudit(user, 'unitKerja', 'UPDATE', idVal, `Perbarui unit ${kodeUnit} (${namaPimpinan})`);
            this.persist();
            return this.state.snapshot.unitKerja;
          }
          if (op === 'delete') {
            const idVal = String(payload.idValue || '');
            const idx = this.state.snapshot.unitKerja.findIndex((u) => u.unitId === idVal);
            if (idx === -1) throw new Error('Unit kerja tidak ditemukan.');
            if (this.state.snapshot.unitKerja.length <= 1) {
              throw new Error('Minimal harus tersisa 1 unit kerja aktif dalam struktur organisasi.');
            }
            const [removed] = this.state.snapshot.unitKerja.splice(idx, 1);
            this.addAudit(user, 'unitKerja', 'DELETE', idVal, `Hapus unit ${removed.kodeUnit} (${removed.namaUnit})`);
            this.persist();
            return this.state.snapshot.unitKerja;
          }
          throw new Error('Operasi unit kerja tidak valid.');
        }

        if (op === 'add') {
          list.push(record);
          this.addAudit(user, collection, 'CREATE', String(record[idField] || '-'), `Tambah data ${collection}`);
        } else if (op === 'update') {
          const idVal = String(payload.idValue);
          const idx = list.findIndex((item) => String(item[idField]) === idVal);
          if (idx === -1) throw new Error('Data tidak ditemukan.');
          list[idx] = { ...list[idx], ...record };
          this.addAudit(user, collection, 'UPDATE', idVal, `Ubah data ${collection}`);
        } else if (op === 'delete') {
          const idVal = String(payload.idValue);
          const idx = list.findIndex((item) => String(item[idField]) === idVal);
          if (idx !== -1) list.splice(idx, 1);
          this.addAudit(user, collection, 'DELETE', idVal, `Hapus data ${collection}`);
        }
        this.persist();
        return list;
      }

      case 'bulkImportAtkMaster': {
        const user = this.requireRoles(actor, ['Admin', 'Pelaksana TURT']);
        const rawItems = Array.isArray(payload.items) ? payload.items : [];
        if (rawItems.length === 0) {
          throw new Error('Tidak ada baris data ATK untuk diimpor.');
        }
        if (rawItems.length > 500) {
          throw new Error('Maksimal 500 baris item ATK per unggahan Excel.');
        }
        const stockMode: 'set' | 'add' = String(payload.stockMode || 'set') === 'add' ? 'add' : 'set';
        const list = this.state.snapshot.atkMaster;
        const byKode = new Map<string, number>();
        const byNama = new Map<string, number>();
        const usedCodes = new Set<string>();
        list.forEach((m, idx) => {
          const k = String(m.kode ?? '').trim().toLowerCase();
          const n = String(m.namaBarang ?? '').trim().toLowerCase();
          if (k) {
            byKode.set(k, idx);
            usedCodes.add(k);
          }
          if (n) byNama.set(n, idx);
        });
        for (const raw of rawItems) {
          const explicitK = String((raw as Record<string, unknown>)?.kode ?? '').trim().toLowerCase();
          if (explicitK) usedCodes.add(explicitK);
        }

        let addedCount = 0;
        let updatedCount = 0;
        let skippedCount = 0;
        let nextKodeNum = list.length + 1;
        const nowStamp = Date.now();

        for (let i = 0; i < rawItems.length; i++) {
          const raw = (rawItems[i] || {}) as Record<string, unknown>;
          const namaBarang = String(raw.namaBarang ?? '').trim().slice(0, 200);
          if (!namaBarang) {
            skippedCount++;
            continue;
          }
          const rawKode = String(raw.kode ?? '').trim().toUpperCase().slice(0, 60);
          const satuan = String(raw.satuan ?? '').trim().slice(0, 40) || 'Pcs';
          const parsedStok = Number(raw.stokSaatIni);
          const stokVal = Number.isFinite(parsedStok) && parsedStok >= 0 ? Math.round(parsedStok) : 0;
          const hasMin = raw.hasStokMinimal === true || (raw.stokMinimal !== undefined && raw.stokMinimal !== null && String(raw.stokMinimal).trim() !== '');
          const parsedMin = Number(raw.stokMinimal);
          const minVal = hasMin && Number.isFinite(parsedMin) && parsedMin >= 0 ? Math.round(parsedMin) : undefined;

          const matchedIdx =
            (rawKode && byKode.has(rawKode.toLowerCase()) ? byKode.get(rawKode.toLowerCase()) : undefined) ??
            (!rawKode && byNama.has(namaBarang.toLowerCase()) ? byNama.get(namaBarang.toLowerCase()) : undefined);

          if (matchedIdx !== undefined && list[matchedIdx]) {
            const cur = list[matchedIdx];
            const prevKode = String(cur.kode ?? '').trim().toLowerCase();
            const prevNama = String(cur.namaBarang ?? '').trim().toLowerCase();
            const nextStok =
              stockMode === 'add'
                ? Math.max(0, (Number(cur.stokSaatIni) || 0) + stokVal)
                : Math.max(0, stokVal);
            cur.namaBarang = namaBarang;
            cur.satuan = satuan || cur.satuan || 'Pcs';
            cur.stokSaatIni = nextStok;
            if (minVal !== undefined) cur.stokMinimal = minVal;
            if (prevKode) byKode.set(prevKode, matchedIdx);
            if (prevNama && prevNama !== namaBarang.toLowerCase()) byNama.delete(prevNama);
            byNama.set(namaBarang.toLowerCase(), matchedIdx);
            updatedCount++;
          } else {
            let finalKode = rawKode;
            if (!finalKode) {
              while (nextKodeNum < list.length + 5000) {
                const candidate = `ATK-${String(nextKodeNum++).padStart(3, '0')}`;
                if (!usedCodes.has(candidate.toLowerCase())) {
                  finalKode = candidate;
                  break;
                }
              }
              if (!finalKode) finalKode = `ATK-${nowStamp}-${i + 1}`;
            }
            usedCodes.add(finalKode.toLowerCase());
            const newItem: ATKMasterItem = {
              atkId: `ATK-${nowStamp}-${i + 1}`,
              kode: finalKode,
              namaBarang,
              satuan,
              stokSaatIni: stokVal,
              stokMinimal: minVal ?? 0,
            };
            const newIdx = list.push(newItem) - 1;
            byKode.set(finalKode.toLowerCase(), newIdx);
            byNama.set(namaBarang.toLowerCase(), newIdx);
            addedCount++;
          }
        }

        this.addAudit(
          user,
          'atkMaster',
          'BULK_IMPORT',
          `ATK-EXCEL-${nowStamp}`,
          `Impor Excel ATK (mode ${stockMode === 'add' ? 'Tambah' : 'Set Saldo'}): ${addedCount} baru, ${updatedCount} diperbarui, ${skippedCount} dilewati.`,
        );
        this.persist();
        return { atkMaster: list, addedCount, updatedCount, skippedCount };
      }

      case 'updateConfig': {
        const updateKeys = Object.keys(payload || {}).filter(
          (k) => payload[k] !== undefined && k !== 'action' && k !== 'token',
        );
        const isOnlyKinerjaOrNkoUpdate =
          updateKeys.length > 0 &&
          updateKeys.every(
            (k) =>
              k === 'kinerjaLinks' ||
              k === 'nkoRecords' ||
              k === 'mtlDamsRecords' ||
              k === 'mtlDkroRecords' ||
              k === 'prestasiUnitRecords',
          );
        const isOnlyNkoUpdate = updateKeys.length === 1 && updateKeys[0] === 'nkoRecords';
        const isOnlyKinerjaLinksUpdate = updateKeys.length === 1 && updateKeys[0] === 'kinerjaLinks';
        const isOnlyMtlDamsUpdate = updateKeys.length === 1 && updateKeys[0] === 'mtlDamsRecords';
        const isOnlyMtlDkroUpdate = updateKeys.length === 1 && updateKeys[0] === 'mtlDkroRecords';
        const isOnlyPrestasiUnitUpdate =
          updateKeys.length === 1 && updateKeys[0] === 'prestasiUnitRecords';
        const isOnlyMediaUpdate =
          updateKeys.length > 0 &&
          updateKeys.every((k) => k === 'mediaBeritaRecords' || k === 'kontenRencanaRecords');
        const isOnlyMediaBeritaUpdate = updateKeys.length === 1 && updateKeys[0] === 'mediaBeritaRecords';
        const isOnlyKontenUpdate = updateKeys.length === 1 && updateKeys[0] === 'kontenRencanaRecords';
        const isOnlyRssFeedsUpdate =
          updateKeys.length > 0 &&
          updateKeys.every(
            (k) =>
              k === 'googleAlertsRssFeeds' ||
              k === 'mediaRssAutoSync' ||
              k === 'mediaAiNarratives',
          );
        const configEditor = this.requireRoles(
          actor,
          isOnlyRssFeedsUpdate || isOnlyMediaBeritaUpdate
            ? ['Admin', 'Pelaksana TURT']
            : isOnlyMediaUpdate
              ? ['Pelaksana TURT']
              : isOnlyKinerjaOrNkoUpdate
                ? ['Admin', 'Pelaksana SDM dan Kinerja']
                : ['Admin'],
        );
        const cfgUpdates = { ...(payload as Partial<AppConfiguration>) };
        if (cfgUpdates.gasWebAppUrl !== undefined && String(cfgUpdates.gasWebAppUrl).trim() !== '') {
          if (!isValidGasWebAppUrl(String(cfgUpdates.gasWebAppUrl))) {
            throw new Error('URL Google Apps Script harus diawali https://script.google.com/macros/s/...');
          }
          cfgUpdates.gasWebAppUrl = String(cfgUpdates.gasWebAppUrl).trim();
        }
        if (cfgUpdates.portalAplikasi !== undefined) {
          const rawApps = Array.isArray(cfgUpdates.portalAplikasi) ? cfgUpdates.portalAplikasi : [];
          cfgUpdates.portalAplikasi = rawApps.map((item, idx) => {
            const nama = String(item?.nama || '').trim();
            const rawUrl = String(item?.url || '').trim();
            if (!nama) {
              throw new Error('Nama aplikasi pada Portal Aplikasi Terkait wajib diisi.');
            }
            let validUrl = '';
            try {
              const parsed = new URL(rawUrl);
              if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                validUrl = parsed.toString();
              }
            } catch {
              validUrl = '';
            }
            if (!validUrl) {
              throw new Error(`URL untuk "${nama}" harus diawali https:// atau http://.`);
            }
            return {
              id: String(item?.id || `APP-${Date.now()}-${idx}`).trim(),
              nama: nama.slice(0, 80),
              deskripsi: String(item?.deskripsi || '').trim().slice(0, 160),
              url: validUrl,
              kategori: item?.kategori || 'Layanan Internal',
              ikon: item?.ikon || 'auto',
              warna: item?.warna || 'auto',
              tampilUntukTamu: Boolean(item?.tampilUntukTamu),
              aktif: item?.aktif !== false,
            };
          });
        }
        if (cfgUpdates.kinerjaLinks !== undefined) {
          const validKinerjaSubmenus: KinerjaSubmenuKey[] = [
            'dokumen-kinerja',
            'laporan',
            'mtl-dams',
            'mtl-dkro',
            'prestasi-unit',
          ];
          const validKinerjaCategories: KinerjaLinkKategori[] = [
            'Eviden IKU',
            'SKP & e-Kinerja',
            'Perjanjian Kinerja',
            'Laporan Kinerja',
            'Dialog Kinerja',
            'MTL DAMS',
            'MTL DKRO',
            'Prestasi Unit',
            'Referensi & Template',
            'Lainnya',
          ];
          const validPegawaiSubkategori = [
            'Manual IKU/IKI Utama',
            'Katalog dan Manual IKI Tambahan',
            'SKP',
            'HEK/DEK',
            'Laporan Capaian Kinerja',
            'Individual Performance Report',
          ] as const;
          const rawLinks = Array.isArray(cfgUpdates.kinerjaLinks) ? cfgUpdates.kinerjaLinks : [];
          cfgUpdates.kinerjaLinks = rawLinks.map((item, idx) => {
            const nama = String(item?.nama || '').trim();
            const rawUrl = String(item?.url || '').trim();
            if (!nama) {
              throw new Error('Nama kartu tautan pada Manajemen Kinerja wajib diisi.');
            }
            let validUrl = '';
            try {
              const parsed = new URL(rawUrl);
              if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                validUrl = parsed.toString();
              }
            } catch {
              validUrl = '';
            }
            if (!validUrl) {
              throw new Error(`Tautan SharePoint/OneDrive/URL untuk "${nama}" harus diawali https:// atau http://.`);
            }
            const rawKat = String(item?.kategori || '').trim() as KinerjaLinkKategori;
            const resolvedKat: KinerjaLinkKategori = validKinerjaCategories.includes(rawKat) ? rawKat : 'Eviden IKU';
            const rawSub = String(item?.submenu || '').trim() as KinerjaSubmenuKey;
            const resolvedSub: KinerjaSubmenuKey = validKinerjaSubmenus.includes(rawSub)
              ? rawSub
              : 'dokumen-kinerja';
            const rawBag = String(item?.bagian || '').trim() as KinerjaDokumenBagian;
            const resolvedBag: KinerjaDokumenBagian | undefined =
              resolvedSub === 'dokumen-kinerja'
                ? rawBag === 'organisasi' || rawBag === 'pegawai'
                  ? rawBag
                  : resolvedKat === 'SKP & e-Kinerja'
                    ? 'pegawai'
                    : 'organisasi'
                : undefined;
            const rawSubkat = String(item?.subkategori || '').trim();
            const resolvedSubkat =
              resolvedSub === 'dokumen-kinerja' && resolvedBag === 'pegawai'
                ? (validPegawaiSubkategori as readonly string[]).includes(rawSubkat)
                  ? (rawSubkat as (typeof validPegawaiSubkategori)[number])
                  : resolvedKat === 'Dialog Kinerja'
                    ? 'HEK/DEK'
                    : resolvedKat === 'Laporan Kinerja'
                      ? 'Laporan Capaian Kinerja'
                      : 'SKP'
                : undefined;
            const rawCover = String(item?.coverUrl || '').trim();
            let validCover: string | undefined;
            if (rawCover) {
              if (
                /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rawCover) ||
                rawCover.startsWith('drive:') ||
                (rawCover.startsWith('/') && !rawCover.startsWith('//'))
              ) {
                validCover = rawCover;
              } else if (!rawCover.startsWith('data:')) {
                try {
                  const parsedCover = new URL(rawCover);
                  if (parsedCover.protocol === 'http:' || parsedCover.protocol === 'https:') {
                    validCover = parsedCover.toString();
                  }
                } catch {
                  validCover = undefined;
                }
              }
            }
            const cleanPeriode = String(item?.periode || '').trim().slice(0, 60);
            return {
              id: String(item?.id || `KNR-${Date.now()}-${idx}`).trim(),
              nama: nama.slice(0, 90),
              deskripsi: String(item?.deskripsi || '').trim().slice(0, 200),
              url: validUrl,
              submenu: resolvedSub,
              ...(resolvedBag ? { bagian: resolvedBag } : {}),
              ...(resolvedSubkat ? { subkategori: resolvedSubkat } : {}),
              ...(validCover ? { coverUrl: validCover } : {}),
              ...(cleanPeriode ? { periode: cleanPeriode } : {}),
              kategori: resolvedKat,
              ikon: item?.ikon || 'auto',
              warna: item?.warna || 'auto',
              aktif: item?.aktif !== false,
            };
          });
        }
        if (cfgUpdates.nkoRecords !== undefined) {
          const validTw: NkoTriwulan[] = ['TW I', 'TW II', 'TW III', 'TW IV'];
          const validJenis: NkoUnitJenis[] = ['Kanwil', 'KPPN'];
          const NKO_MAX = 120;
          const PERSP_MAX = {
            stakeholder: 36,
            customer: 24,
            internalProcess: 30,
            learningGrowth: 30,
          };
          const toOptionalScore = (raw: unknown, max: number, label: string): number | null => {
            if (raw === null || raw === undefined || String(raw).trim() === '') return null;
            const n = Number(String(raw).replace(',', '.'));
            if (!Number.isFinite(n) || n < 0 || n > max) {
              throw new Error(`${label} harus berupa angka antara 0 hingga ${max}.`);
            }
            return Math.round(n * 100) / 100;
          };
          const rawNko = Array.isArray(cfgUpdates.nkoRecords) ? cfgUpdates.nkoRecords : [];
          const dedup = new Map<string, NkoRecord>();
          for (let idx = 0; idx < rawNko.length; idx++) {
            const item = rawNko[idx];
            if (!item || typeof item !== 'object') continue;
            const tahun = Number(item.tahun);
            const triwulanRaw = String(item.triwulan || '').trim().toUpperCase().replace(/\s+/g, ' ') as NkoTriwulan;
            const jenisRaw = String(item.jenisUnit || '').trim().toLowerCase();
            const jenisUnit: NkoUnitJenis | null =
              jenisRaw === 'kanwil' ? 'Kanwil' : jenisRaw === 'kppn' ? 'KPPN' : null;
            const namaUnit = String(item.namaUnit || '').trim().slice(0, 100);
            const skorNko = toOptionalScore(item.skorNko, NKO_MAX, `Data NKO baris ${idx + 1} (Skor NKO)`);
            if (
              !Number.isInteger(tahun) ||
              tahun < 2000 ||
              tahun > 2100 ||
              !validTw.includes(triwulanRaw) ||
              !jenisUnit ||
              !validJenis.includes(jenisUnit) ||
              !namaUnit ||
              skorNko === null
            ) {
              throw new Error(`Data NKO baris ${idx + 1} tidak valid. Periksa tahun, triwulan, unit, dan skor (0–${NKO_MAX}).`);
            }
            const rawTarget = toOptionalScore(item.target, NKO_MAX, `Data NKO baris ${idx + 1} (Target)`);
            const target = rawTarget !== null && rawTarget > 0 ? rawTarget : 100;
            const rawPersp: Partial<NkoRecord['perspektif']> =
              item.perspektif && typeof item.perspektif === 'object' ? item.perspektif : {};
            const catatan = String(item.catatan || '').trim().slice(0, 240);
            const key = `${tahun}|${triwulanRaw}|${jenisUnit}|${namaUnit.toLowerCase()}`;
            dedup.set(key, {
              id: String(item.id || `NKO-${tahun}-${triwulanRaw.replace(/\s+/g, '')}-${jenisUnit.toUpperCase()}-${idx + 1}`).trim(),
              tahun,
              triwulan: triwulanRaw,
              jenisUnit,
              namaUnit,
              skorNko,
              target,
              perspektif: {
                stakeholder: toOptionalScore(
                  rawPersp.stakeholder,
                  PERSP_MAX.stakeholder,
                  `Data NKO baris ${idx + 1} (Stakeholder)`,
                ),
                customer: toOptionalScore(
                  rawPersp.customer,
                  PERSP_MAX.customer,
                  `Data NKO baris ${idx + 1} (Customer)`,
                ),
                internalProcess: toOptionalScore(
                  rawPersp.internalProcess,
                  PERSP_MAX.internalProcess,
                  `Data NKO baris ${idx + 1} (Internal Process)`,
                ),
                learningGrowth: toOptionalScore(
                  rawPersp.learningGrowth,
                  PERSP_MAX.learningGrowth,
                  `Data NKO baris ${idx + 1} (Learning and Growth)`,
                ),
              },
              ...(catatan ? { catatan } : {}),
              updatedAt: new Date().toISOString(),
            });
          }
          cfgUpdates.nkoRecords = Array.from(dedup.values());
        }
        if (cfgUpdates.mtlDamsRecords !== undefined) {
          const rawMtl = Array.isArray(cfgUpdates.mtlDamsRecords) ? cfgUpdates.mtlDamsRecords : [];
          const dedupMtl = new Map<string, MtlDamsRecord>();
          const nowIso = new Date().toISOString();
          for (let idx = 0; idx < rawMtl.length; idx++) {
            const item = rawMtl[idx];
            if (!item || typeof item !== 'object') continue;
            const idMtl = String(item.idMtl || '').trim().slice(0, 80);
            const sumberMtl = String(item.sumberMtl || '').trim().slice(0, 120);
            const perihalMtl = String(item.perihalMtl || '').trim().slice(0, 250);
            if (!idMtl || !sumberMtl || !perihalMtl) {
              throw new Error(
                `Data MTL DAMS baris ${idx + 1} tidak valid. ID MTL, Sumber MTL, dan Perihal MTL wajib diisi.`,
              );
            }
            const rawBatas = String(item.batasWaktu || '').trim();
            let cleanBatas = '';
            if (rawBatas && rawBatas !== '-') {
              if (/^\d{4}-\d{2}-\d{2}$/.test(rawBatas)) {
                cleanBatas = rawBatas;
              } else if (/^\d{4}-\d{2}-\d{2}T/.test(rawBatas)) {
                cleanBatas = rawBatas.slice(0, 10);
              } else {
                const dmy = rawBatas.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
                if (dmy) {
                  const d = Number(dmy[1]);
                  const m = Number(dmy[2]);
                  const y = Number(dmy[3]);
                  if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100) {
                    cleanBatas = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                  }
                }
              }
              if (!cleanBatas) {
                throw new Error(
                  `Batas Waktu pada MTL DAMS "${idMtl}" tidak valid (gunakan format YYYY-MM-DD).`,
                );
              }
            }
            const rawTautan = String(item.tautanDokumen || '').trim();
            let validTautan = '';
            if (rawTautan && rawTautan !== '-') {
              try {
                const parsedUrl = new URL(rawTautan);
                if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
                  validTautan = parsedUrl.toString();
                }
              } catch {
                validTautan = '';
              }
              if (!validTautan) {
                throw new Error(
                  `Tautan Dokumen Pendukung pada MTL DAMS "${idMtl}" harus diawali https:// atau http://.`,
                );
              }
            }
            const uicPendukung = String(item.uicPendukung || '').trim().slice(0, 240);
            const progress = String(item.progress || 'Belum Dimulai').trim().slice(0, 120) || 'Belum Dimulai';
            dedupMtl.set(idMtl.toLowerCase(), {
              id: String(item.id || `MTL-${idMtl.replace(/[^a-zA-Z0-9_-]/g, '') || idx + 1}`).trim(),
              idMtl,
              sumberMtl,
              perihalMtl,
              uraianMtl: String(item.uraianMtl || '').trim().slice(0, 2000),
              parameterPenyelesaian: String(item.parameterPenyelesaian || '').trim().slice(0, 1000),
              uicUtama: String(item.uicUtama || '').trim().slice(0, 120),
              ...(uicPendukung ? { uicPendukung } : {}),
              ...(cleanBatas ? { batasWaktu: cleanBatas } : {}),
              progress,
              ...(validTautan ? { tautanDokumen: validTautan } : {}),
              updatedAt: nowIso,
            });
          }
          cfgUpdates.mtlDamsRecords = Array.from(dedupMtl.values());
        }
        if (cfgUpdates.mtlDkroRecords !== undefined) {
          const rawDkro = Array.isArray(cfgUpdates.mtlDkroRecords) ? cfgUpdates.mtlDkroRecords : [];
          const dedupDkro = new Map<string, MtlDkroRecord>();
          const nowIso = new Date().toISOString();
          for (let idx = 0; idx < rawDkro.length; idx++) {
            const item = rawDkro[idx];
            if (!item || typeof item !== 'object') continue;
            const idMtl = String(item.idMtl || '').trim().slice(0, 80);
            const sumberMtl = String(item.sumberMtl || '').trim().slice(0, 120);
            const perihalMtl = String(item.perihalMtl || '').trim().slice(0, 250);
            if (!idMtl || !sumberMtl || !perihalMtl) {
              throw new Error(
                `Data MTL DKRO baris ${idx + 1} tidak valid. ID MTL, Sumber MTL, dan Perihal MTL wajib diisi.`,
              );
            }
            const rawBatas = String(item.batasWaktu || '').trim();
            let cleanBatas = '';
            if (rawBatas && rawBatas !== '-') {
              if (/^\d{4}-\d{2}-\d{2}$/.test(rawBatas)) {
                cleanBatas = rawBatas;
              } else if (/^\d{4}-\d{2}-\d{2}T/.test(rawBatas)) {
                cleanBatas = rawBatas.slice(0, 10);
              } else {
                const dmy = rawBatas.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
                if (dmy) {
                  const d = Number(dmy[1]);
                  const m = Number(dmy[2]);
                  const y = Number(dmy[3]);
                  if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100) {
                    cleanBatas = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                  }
                }
              }
              if (!cleanBatas) {
                throw new Error(
                  `Batas Waktu pada MTL DKRO "${idMtl}" tidak valid (gunakan format YYYY-MM-DD).`,
                );
              }
            }
            const rawTautan = String(item.tautanDokumen || '').trim();
            let validTautan = '';
            if (rawTautan && rawTautan !== '-') {
              try {
                const parsedUrl = new URL(rawTautan);
                if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
                  validTautan = parsedUrl.toString();
                }
              } catch {
                validTautan = '';
              }
              if (!validTautan) {
                throw new Error(
                  `Tautan URL Dokumen Pendukung pada MTL DKRO "${idMtl}" harus diawali https:// atau http://.`,
                );
              }
            }
            const uicPendukung = String(item.uicPendukung || '').trim().slice(0, 240);
            const progress = String(item.progress || 'Belum Dimulai').trim().slice(0, 120) || 'Belum Dimulai';
            dedupDkro.set(idMtl.toLowerCase(), {
              id: String(item.id || `DKRO-${idMtl.replace(/[^a-zA-Z0-9_-]/g, '') || idx + 1}`).trim(),
              idMtl,
              sumberMtl,
              perihalMtl,
              tindakLanjutMtl: String(item.tindakLanjutMtl || '').trim().slice(0, 2000),
              parameterPenyelesaian: String(item.parameterPenyelesaian || '').trim().slice(0, 1000),
              uicUtama: String(item.uicUtama || '').trim().slice(0, 120),
              ...(uicPendukung ? { uicPendukung } : {}),
              ...(cleanBatas ? { batasWaktu: cleanBatas } : {}),
              progress,
              ...(validTautan ? { tautanDokumen: validTautan } : {}),
              updatedAt: nowIso,
            });
          }
          cfgUpdates.mtlDkroRecords = Array.from(dedupDkro.values());
        }
        if (cfgUpdates.prestasiUnitRecords !== undefined) {
          const rawPrestasi = Array.isArray(cfgUpdates.prestasiUnitRecords)
            ? cfgUpdates.prestasiUnitRecords
            : [];
          const dedupPrestasi = new Map<string, PrestasiUnitRecord>();
          const nowIso = new Date().toISOString();
          for (let idx = 0; idx < rawPrestasi.length; idx++) {
            const item = rawPrestasi[idx];
            if (!item || typeof item !== 'object') continue;
            const tahunNum = Number(item.tahun);
            const namaPrestasi = String(item.namaPrestasi || '').trim().slice(0, 200);
            const peringkat = String(item.peringkat || '').trim().slice(0, 100);
            const tingkat = String(item.tingkat || '').trim().slice(0, 80);
            const kategori = String(item.kategori || '').trim().slice(0, 100);
            if (
              !Number.isInteger(tahunNum) ||
              tahunNum < 2000 ||
              tahunNum > 2100 ||
              !namaPrestasi ||
              !peringkat ||
              !tingkat ||
              !kategori
            ) {
              throw new Error(
                `Data Prestasi Unit baris ${idx + 1} tidak valid. Tahun (2000–2100), Nama Prestasi, Peringkat, Tingkat, dan Kategori wajib diisi.`,
              );
            }
            const rawBukti = String(item.tautanBuktiDukung || '').trim();
            let validBukti = '';
            if (rawBukti) {
              try {
                const parsedUrl = new URL(rawBukti);
                if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
                  throw new Error('protocol');
                }
                validBukti = parsedUrl.toString().slice(0, 1000);
              } catch {
                throw new Error(
                  `Tautan bukti dukung Prestasi Unit "${namaPrestasi}" harus berupa URL https:// atau http:// yang valid.`,
                );
              }
            }
            const id =
              String(item.id || `PRST-${Date.now()}-${idx + 1}`)
                .trim()
                .slice(0, 80) || `PRST-${Date.now()}-${idx + 1}`;
            dedupPrestasi.set(id, {
              id,
              tahun: tahunNum,
              namaPrestasi,
              peringkat,
              tingkat,
              kategori,
              ...(validBukti ? { tautanBuktiDukung: validBukti } : {}),
              updatedAt: nowIso,
            });
          }
          cfgUpdates.prestasiUnitRecords = Array.from(dedupPrestasi.values()).sort((a, b) => {
            if (b.tahun !== a.tahun) return b.tahun - a.tahun;
            return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
          });
        }
        const prevMediaList = this.state.snapshot.config.mediaBeritaRecords || [];
        const prevHighRiskMap = new Set(
          prevMediaList
            .filter((b) => b.sentimenFinal === 'Negatif' && b.tingkatRisiko === 'Tinggi')
            .map((b) => b.id),
        );
        if (cfgUpdates.mediaBeritaRecords !== undefined) {
          cfgUpdates.mediaBeritaRecords = sanitizeMediaBeritaRecords(cfgUpdates.mediaBeritaRecords);
        }
        const prevKontenMap = new Map(
          (this.state.snapshot.config.kontenRencanaRecords || []).map((k) => [k.id, k]),
        );
        if (cfgUpdates.kontenRencanaRecords !== undefined) {
          cfgUpdates.kontenRencanaRecords = sanitizeKontenRencanaRecords(cfgUpdates.kontenRencanaRecords);
        }
        if (cfgUpdates.googleAlertsRssFeeds !== undefined) {
          cfgUpdates.googleAlertsRssFeeds = sanitizeGoogleAlertsRssFeeds(cfgUpdates.googleAlertsRssFeeds);
        }
        if (cfgUpdates.mediaRssAutoSync !== undefined) {
          const prevSync = sanitizeMediaRssAutoSyncConfig(this.state.snapshot.config.mediaRssAutoSync);
          const incoming = sanitizeMediaRssAutoSyncConfig(cfgUpdates.mediaRssAutoSync);
          cfgUpdates.mediaRssAutoSync = {
            ...prevSync,
            enabled: incoming.enabled,
            intervalHours: incoming.intervalHours,
            lampungOnly: incoming.lampungOnly,
            autoAnalyzeNlp: incoming.autoAnalyzeNlp,
            updatedAt: new Date().toISOString(),
          };
        }
        if (cfgUpdates.mediaAiNarratives !== undefined) {
          const prevNarratives = sanitizeMediaAiNarrativesMap(
            this.state.snapshot.config.mediaAiNarratives,
          );
          const incomingNarratives = sanitizeMediaAiNarrativesMap(cfgUpdates.mediaAiNarratives);
          cfgUpdates.mediaAiNarratives = sanitizeMediaAiNarrativesMap({
            ...prevNarratives,
            ...incomingNarratives,
          });
        }
        this.state.snapshot.config = {
          ...this.state.snapshot.config,
          ...cfgUpdates,
        };
        if (cfgUpdates.kontenRencanaRecords !== undefined) {
          for (const nextK of cfgUpdates.kontenRencanaRecords) {
            const prevK = prevKontenMap.get(nextK.id);
            if (!nextK.pengusulUserId || !prevK) continue;
            if (prevK.status !== nextK.status) {
              const statusTitle =
                nextK.status === 'Perlu Revisi'
                  ? 'Usulan Konten Perlu Revisi'
                  : nextK.status === 'Tayang'
                    ? 'Usulan Konten Sudah Tayang'
                    : `Status Usulan Konten: ${nextK.status}`;
              const statusMsg =
                nextK.status === 'Perlu Revisi' && nextK.catatanRevisi
                  ? `"${nextK.judul.slice(0, 100)}" — Catatan TURT: ${nextK.catatanRevisi.slice(0, 120)}`
                  : `"${nextK.judul.slice(0, 120)}" kini berstatus ${nextK.status}.`;
              this.addNotification(
                [],
                statusTitle,
                statusMsg,
                'usulan-konten',
                nextK.id,
                nextK.pengusulUserId,
              );
            }
          }
        }
        if (cfgUpdates.mediaBeritaRecords !== undefined) {
          const newHighRiskItems = cfgUpdates.mediaBeritaRecords.filter(
            (b) =>
              b.sentimenFinal === 'Negatif' &&
              b.tingkatRisiko === 'Tinggi' &&
              !prevHighRiskMap.has(b.id),
          );
          if (newHighRiskItems.length > 0) {
            const first = newHighRiskItems[0];
            const title =
              newHighRiskItems.length === 1
                ? 'Peringatan Berita Negatif Risiko Tinggi'
                : `${newHighRiskItems.length} Berita Negatif Risiko Tinggi Terdeteksi`;
            const message =
              newHighRiskItems.length === 1
                ? `${first.sumberMedia}: "${first.judul.slice(0, 140)}"`
                : `Contoh: ${first.sumberMedia} — "${first.judul.slice(0, 110)}" (+${newHighRiskItems.length - 1} berita lainnya).`;
            this.addNotification(
              ['Pimpinan Tingkat 1', 'Pimpinan Tingkat 2'],
              title,
              message,
              'ruang-pimpinan',
              first.id,
            );
            this.addNotification(
              ['Pelaksana TURT'],
              title,
              message,
              'analisis-media',
              first.id,
            );
          }
        }
        this.addAudit(
          configEditor,
          'Config',
          'UPDATE',
          isOnlyRssFeedsUpdate
            ? 'GOOGLE_ALERTS_RSS_FEEDS'
            : isOnlyMediaBeritaUpdate
              ? 'MEDIA_BERITA_RECORDS'
              : isOnlyKontenUpdate
                ? 'KONTEN_RENCANA_RECORDS'
                : isOnlyMediaUpdate
                  ? 'MEDIA_CONFIG'
                : isOnlyNkoUpdate
                  ? 'NKO_RECORDS'
                  : isOnlyMtlDamsUpdate
                    ? 'MTL_DAMS_RECORDS'
                    : isOnlyMtlDkroUpdate
                      ? 'MTL_DKRO_RECORDS'
                      : isOnlyPrestasiUnitUpdate
                        ? 'PRESTASI_UNIT_RECORDS'
                        : isOnlyKinerjaLinksUpdate
                          ? 'KINERJA_LINKS'
                          : isOnlyKinerjaOrNkoUpdate
                            ? 'KINERJA_CONFIG'
                            : 'APP_CONFIG',
          isOnlyMediaBeritaUpdate
            ? 'Pembaruan data kliping & analisis sentimen berita media'
            : isOnlyKontenUpdate
              ? 'Pembaruan kalender rencana konten bulanan'
              : isOnlyMediaUpdate
                ? 'Pembaruan data analisis media dan kalender konten'
                : isOnlyNkoUpdate
                  ? 'Pembaruan data Nilai Kinerja Organisasi (NKO)'
                  : isOnlyMtlDamsUpdate
                    ? 'Pembaruan data Monitor MTL DAMS'
                    : isOnlyMtlDkroUpdate
                      ? 'Pembaruan data Monitor MTL DKRO'
                      : isOnlyPrestasiUnitUpdate
                        ? 'Pembaruan data Prestasi Unit'
                        : isOnlyKinerjaLinksUpdate
                          ? 'Pembaruan daftar tautan SharePoint Manajemen Kinerja'
                          : isOnlyKinerjaOrNkoUpdate
                            ? 'Pembaruan data Manajemen Kinerja, MTL, dan NKO'
                            : 'Pembaruan konfigurasi aplikasi',
        );
        this.persist();
        return this.state.snapshot.config;
      }

      case 'markNotificationsRead': {
        if (!actor) return false;
        const notifIds = (payload.notifIds || []) as string[];
        for (const n of this.state.snapshot.notifications) {
          if (notifIds.length === 0 || notifIds.includes(n.notifId)) {
            if (!n.isReadBy.includes(actor.userId)) {
              n.isReadBy.push(actor.userId);
            }
          }
        }
        this.persist();
        return true;
      }

      case 'savePushSubscription': {
        if (!actor) throw new Error('Silakan login terlebih dahulu untuk mengaktifkan notifikasi perangkat.');
        return this.savePushSubscription(actor, payload);
      }

      case 'removePushSubscription': {
        if (!actor) return false;
        return this.removePushSubscription(actor, String(payload.endpoint || ''));
      }

      case 'getMyPushSubscriptions': {
        if (!actor) throw new Error('Silakan login terlebih dahulu.');
        return this.getActivePushSubscriptions().filter((s) => s.userId === actor.userId);
      }

      case 'getPrivateFile': {
        const fileId = String(payload.fileId || '').trim();
        if (!fileId) throw new Error('Parameter fileId wajib diisi.');
        const sipOwnerMatch = actor
          ? (this.state.snapshot.sipLaptop || []).some(
              (s) =>
                (s.sipId === fileId || s.docDriveIdSip === fileId) &&
                (s.peminjamId === actor.userId || (actor.nip && actor.nip !== '-' && s.nipPeminjam === actor.nip)),
            )
          : false;
        const helpdeskOwnerMatch =
          actor && (actor.roles.includes('Pegawai') || actor.roles.includes('Pimpinan Tingkat 1'))
            ? (this.state.snapshot.helpdeskSarpras || []).some(
                (h) => (h.tiketId === fileId || h.fotoDriveId === fileId) && h.pelaporId === actor.userId,
              )
            : false;
        const fromHelpdesk = (this.state.snapshot.helpdeskSarpras || []).find(
          (h) => (h.tiketId === fileId || h.fotoDriveId === fileId) && h.fotoDataUrl,
        );
        if (fromHelpdesk?.fotoDataUrl) {
          if (!helpdeskOwnerMatch) {
            this.requireRoles(actor, ['Pelaksana TURT']);
          }
          return {
            fileName: fromHelpdesk.fotoNama || `Foto_${fileId}.jpg`,
            mimeType: 'application/octet-stream',
            dataUrl: fromHelpdesk.fotoDataUrl,
          };
        }
        if (!sipOwnerMatch && !helpdeskOwnerMatch) {
          this.requireRoles(actor, [
            'Admin',
            'Pimpinan Tingkat 1',
            'Pelaksana SDM dan Kinerja',
            'Pelaksana TURT',
          ]);
        }
        const fromAbs = this.state.snapshot.ketidakhadiran.find((k) => k.absenId === fileId && k.docDataUrl);
        if (fromAbs?.docDataUrl) {
          return { fileName: fromAbs.namaDokumen || `${fileId}.pdf`, mimeType: 'application/octet-stream', dataUrl: fromAbs.docDataUrl };
        }
        const fromPlh = this.state.snapshot.penunjukanPlh.find((p) => p.plhId === fileId && p.docDataUrl);
        if (fromPlh?.docDataUrl) {
          return { fileName: fromPlh.namaDokumen || `${fileId}.pdf`, mimeType: 'application/octet-stream', dataUrl: fromPlh.docDataUrl };
        }
        const fromLmb = this.state.snapshot.pengajuanLembur.find((l) => l.lemburId === fileId && l.docDataUrl);
        if (fromLmb?.docDataUrl) {
          return { fileName: fromLmb.namaDokumen || `${fileId}.pdf`, mimeType: 'application/octet-stream', dataUrl: fromLmb.docDataUrl };
        }
        const fromHun = this.state.snapshot.hunianRumdin.find((h) => h.hunianId === fileId && h.docDataUrlSip);
        if (fromHun?.docDataUrlSip) {
          return { fileName: fromHun.namaDokumenSip || `SIP_${fileId}.pdf`, mimeType: 'application/octet-stream', dataUrl: fromHun.docDataUrlSip };
        }
        const fromSipLaptop = (this.state.snapshot.sipLaptop || []).find(
          (s) => (s.sipId === fileId || s.docDriveIdSip === fileId) && s.docDataUrlSip,
        );
        if (fromSipLaptop?.docDataUrlSip) {
          return {
            fileName: fromSipLaptop.namaDokumenSip || `SIP_Laptop_${fileId}.pdf`,
            mimeType: 'application/octet-stream',
            dataUrl: fromSipLaptop.docDataUrlSip,
          };
        }
        throw new Error('Berkas privat hanya tersedia saat terhubung ke Google Drive GAS.');
      }

      case 'submitKontenUsulan': {
        const proposer = this.requireRoles(actor, ['Sekretaris Pimpinan Tingkat 2']);
        const inp = (payload || {}) as Record<string, unknown>;
        const judul = String(inp.judul || '').trim().slice(0, 240);
        const tanggalRencana = String(inp.tanggalRencana || '').trim().slice(0, 10);
        const rawKanal = String(inp.kanal || 'Instagram').trim();
        const validChannels = ['Instagram', 'TikTok', 'YouTube', 'Website', 'Press Release', 'Lainnya'] as const;
        const kanal = validChannels.includes(rawKanal as (typeof validChannels)[number])
          ? (rawKanal as (typeof validChannels)[number])
          : 'Instagram';
        if (!judul || !/^\d{4}-\d{2}-\d{2}$/.test(tanggalRencana)) {
          throw new Error('Judul konten dan usulan tanggal tayang wajib diisi.');
        }
        const rawBahan = String(inp.tautanBahan || '').trim();
        let tautanBahan = '';
        if (rawBahan) {
          try {
            const parsed = new URL(rawBahan);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
              tautanBahan = parsed.toString();
            }
          } catch {
            tautanBahan = '';
          }
          if (!tautanBahan) {
            throw new Error('Tautan bahan konten harus diawali https:// atau http:// yang valid.');
          }
        }
        const catatan = String(inp.catatan || '').trim().slice(0, 1500);
        const linkedAgendaId = String(inp.linkedAgendaId || '').trim().slice(0, 80);
        const scopedProposalUnitId = this.getSekpim2ScopedUnitId(proposer, []);
        if (linkedAgendaId && scopedProposalUnitId) {
          const linkedAg = this.state.snapshot.agenda.find((a) => a.agendaId === linkedAgendaId);
          if (linkedAg && !this.isAgendaInUnit(linkedAg, scopedProposalUnitId)) {
            throw new Error('Akses ditolak: tautan agenda pada usulan konten harus berasal dari bagian/bidang Anda sendiri.');
          }
        }
        const unitObj = this.state.snapshot.unitKerja.find((u) => u.unitId === proposer.unitId);
        const pengusulUnit = unitObj?.namaUnit || proposer.jabatan || 'Sekretaris Pimpinan Tingkat 2';
        const list = this.state.snapshot.config.kontenRencanaRecords || [];
        const requestedId = String(inp.id || '').trim().slice(0, 80);
        const existing = requestedId ? list.find((k) => k.id === requestedId) : undefined;
        if (existing) {
          if (existing.pengusulUserId !== proposer.userId) {
            throw new Error('Anda hanya dapat mengubah usulan konten milik sendiri.');
          }
          if (existing.status !== 'Usulan' && existing.status !== 'Perlu Revisi') {
            throw new Error('Usulan yang sudah dijadwalkan atau diproses TURT tidak dapat diubah.');
          }
        }
        const recordId = existing ? existing.id : `KTN-USL-${Date.now()}`;
        const nowIso = new Date().toISOString();
        const saved = sanitizeKontenRencanaRecords([
          {
            ...(existing || {}),
            id: recordId,
            judul,
            kanal,
            tanggalRencana,
            status: 'Usulan',
            picNama: existing?.picNama || proposer.nama,
            picUnit: existing?.picUnit || pengusulUnit,
            ...(tautanBahan ? { tautanBahan } : { tautanBahan: '' }),
            ...(catatan ? { catatan } : { catatan: '' }),
            ...(linkedAgendaId ? { linkedAgendaId } : { linkedAgendaId: '' }),
            catatanRevisi: '',
            pengusulUserId: proposer.userId,
            pengusulNama: proposer.nama,
            pengusulUnit,
            createdBy: existing?.createdBy || proposer.nama,
            updatedAt: nowIso,
          },
        ])[0];
        const nextList = existing
          ? list.map((k) => (k.id === existing.id ? saved : k))
          : [...list, saved];
        this.state.snapshot.config.kontenRencanaRecords = sanitizeKontenRencanaRecords(nextList);
        this.addAudit(
          proposer,
          'Config',
          existing ? 'UPDATE' : 'CREATE',
          recordId,
          existing
            ? `Pengiriman ulang usulan konten medsos: ${judul}`
            : `Usulan konten medsos baru: ${judul}`,
        );
        this.addNotification(
          ['Pelaksana TURT'],
          existing ? 'Usulan Konten Diperbarui' : 'Usulan Konten Medsos Baru',
          `${proposer.nama} (${pengusulUnit}) mengusulkan "${judul.slice(0, 120)}" untuk ${kanal}.`,
          'analisis-media',
          recordId,
        );
        this.persist();
        return saved;
      }

      case 'deleteKontenUsulan': {
        const proposer = this.requireRoles(actor, ['Sekretaris Pimpinan Tingkat 2']);
        const targetId = String((payload as Record<string, unknown>)?.id || '').trim();
        if (!targetId) {
          throw new Error('ID usulan konten tidak valid.');
        }
        const list = this.state.snapshot.config.kontenRencanaRecords || [];
        const target = list.find((k) => k.id === targetId);
        if (!target) {
          throw new Error('Usulan konten tidak ditemukan.');
        }
        if (target.pengusulUserId !== proposer.userId) {
          throw new Error('Anda hanya dapat menghapus usulan konten milik sendiri.');
        }
        if (target.status !== 'Usulan' && target.status !== 'Perlu Revisi') {
          throw new Error('Usulan yang sudah dijadwalkan atau diproses TURT tidak dapat dihapus.');
        }
        this.state.snapshot.config.kontenRencanaRecords = list.filter((k) => k.id !== targetId);
        this.addAudit(proposer, 'Config', 'DELETE', targetId, `Hapus usulan konten medsos: ${target.judul}`);
        this.persist();
        return { deletedId: targetId };
      }

      default:
        throw new Error(`Aksi tidak dikenali: ${action}`);
      }
    } finally {
      this.activePushActorId = '';
    }
  }

  private syncEquipmentStatus(alatId: string): void {
    if (!alatId) return;
    const eq = this.state.snapshot.peralatan.find((a) => a.alatId === alatId);
    if (!eq) return;
    const hasActiveLoan = this.state.snapshot.peminjaman.some(
      (ln) =>
        ln.jenisAset === 'Peralatan' &&
        ln.asetId === alatId &&
        (ln.status === 'Disetujui' || ln.status === 'Digunakan'),
    );
    const hasActiveSip = (this.state.snapshot.sipLaptop || []).some(
      (s) => s.alatId === alatId && s.status === 'Aktif',
    );
    eq.status = hasActiveLoan || hasActiveSip ? 'Dipinjam' : 'Tersedia';
  }

  private sanitizeAvatarUrlInput(raw: unknown): string {
    if (raw === undefined || raw === null) return '';
    const val = String(raw).trim();
    if (!val) return '';
    if (val.startsWith('data:image/')) {
      if (!/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
        throw new Error('Format gambar profil tidak valid. Gunakan JPG, PNG, atau WebP.');
      }
      if (val.length > 600000) {
        throw new Error('Ukuran foto profil terlalu besar setelah dipotong.');
      }
      return val;
    }
    if (
      val.startsWith('https://') ||
      val.startsWith('http://') ||
      (val.startsWith('/') && !val.startsWith('//'))
    ) {
      return val;
    }
    throw new Error('Format URL foto profil tidak valid.');
  }

  public applyVerifiedConfig(
    payload: Partial<AppConfiguration>,
    actor?: { userId: string; nama: string },
  ): AppConfiguration {
    this.state.snapshot.config = {
      ...this.state.snapshot.config,
      ...payload,
    };
    this.addAudit(
      actor || { userId: 'GAS-ADMIN', nama: 'Admin (GAS)' },
      'Config',
      'UPDATE',
      'APP_CONFIG',
      'Pembaruan konfigurasi aplikasi (sinkron GAS)',
    );
    this.persist();
    return this.state.snapshot.config;
  }

  public getDataPegawai(): PegawaiRecord[] {
    if (!Array.isArray(this.state.snapshot.dataPegawai)) {
      this.state.snapshot.dataPegawai = [];
    }
    return structuredClone(this.state.snapshot.dataPegawai);
  }

  public executePegawaiAction(
    action: 'savePegawaiBatch' | 'updatePegawai' | 'deletePegawai',
    payload: Record<string, unknown>,
    actor: { userId: string; nama: string },
  ): unknown {
    if (!Array.isArray(this.state.snapshot.dataPegawai)) {
      this.state.snapshot.dataPegawai = [];
    }
    const list = this.state.snapshot.dataPegawai;

    if (action === 'savePegawaiBatch') {
      const items = Array.isArray(payload.items) ? (payload.items as Array<Record<string, unknown>>) : [];
      if (items.length === 0) throw new Error('Tidak ada data pegawai untuk disimpan.');
      const nowIso = new Date().toISOString();
      const ts = Date.now();
      let insertedCount = 0;
      let updatedCount = 0;

      items.forEach((row, idx) => {
        const nama = String(row.nama || '').trim();
        const nip = String(row.nip || '').trim();
        if (!nama || !nip) return;

        const existingIdx = list.findIndex((p) => String(p.nip).trim() === nip);
        const normalized: Omit<PegawaiRecord, 'pegawaiId' | 'createdAt' | 'createdBy'> = {
          nama,
          nip,
          tanggalLahir: String(row.tanggalLahir || '').trim(),
          pangkatGol: String(row.pangkatGol || '').trim(),
          unitId: String(row.unitId || '').trim(),
          unitKerja: String(row.unitKerja || '').trim(),
          pendidikanTerakhir: String(row.pendidikanTerakhir || '').trim(),
          eselon: String(row.eselon || 'Non-Eselon').trim(),
          jabatan: String(row.jabatan || '').trim(),
          updatedAt: nowIso,
        };

        if (existingIdx !== -1) {
          list[existingIdx] = { ...list[existingIdx], ...normalized };
          updatedCount += 1;
        } else {
          list.push({
            pegawaiId: `PGW-${ts}-${idx}`,
            createdBy: actor.userId,
            createdAt: nowIso,
            ...normalized,
          });
          insertedCount += 1;
        }
      });

      if (insertedCount === 0 && updatedCount === 0) {
        throw new Error('Tidak ada baris data pegawai yang valid (Nama dan NIP wajib diisi).');
      }

      this.addAudit(
        actor,
        'DataPegawai',
        'IMPORT',
        `PGW-${ts}`,
        `Simpan ${insertedCount} baru & perbarui ${updatedCount} pegawai`,
      );
      this.persist();
      return {
        insertedCount,
        updatedCount,
        items: structuredClone(list),
      };
    }

    if (action === 'updatePegawai') {
      const pegawaiId = String(payload.pegawaiId || '');
      const idx = list.findIndex((p) => p.pegawaiId === pegawaiId);
      if (idx === -1) throw new Error('Data pegawai tidak ditemukan.');
      const updates = (payload.updates || {}) as Partial<PegawaiRecord>;
      list[idx] = {
        ...list[idx],
        ...updates,
        pegawaiId: list[idx].pegawaiId,
        updatedAt: new Date().toISOString(),
      };
      this.addAudit(actor, 'DataPegawai', 'UPDATE', pegawaiId, `Perbarui data pegawai ${list[idx].nama}`);
      this.persist();
      return structuredClone(list[idx]);
    }

    const pegawaiId = String(payload.pegawaiId || '');
    const idx = list.findIndex((p) => p.pegawaiId === pegawaiId);
    if (idx === -1) return false;
    const [removed] = list.splice(idx, 1);
    this.addAudit(actor, 'DataPegawai', 'DELETE', pegawaiId, `Hapus data pegawai ${removed.nama}`);
    this.persist();
    return true;
  }
}
