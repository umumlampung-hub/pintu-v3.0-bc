import nodemailer from 'nodemailer';

export interface SmtpStatusSummary {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  senderMasked: string;
  fromName: string;
  missingVars: string[];
}

export interface EmailDispatchItem {
  kind: 'reset_password' | 'account_approved' | 'test';
  to: string;
  subject: string;
  text: string;
  html: string;
  fromName?: string;
  meta?: {
    userId?: string;
    username?: string;
    nama?: string;
    email?: string;
  };
}

export interface EmailSendResult {
  sent: boolean;
  to: string;
  error?: string;
  skippedReason?: string;
  messageId?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeEmailHtml(val: unknown): string {
  return String(val === undefined || val === null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeOrigin(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

function sanitizeHexColor(raw: string | undefined, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(String(raw || '').trim()) ? String(raw).trim() : fallback;
}

function maskEmail(email: string): string {
  const clean = email.trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx);
  if (local.length <= 2) return `${local[0] || '*'}***${domain}`;
  return `${local.slice(0, 2)}***${local.slice(-1)}${domain}`;
}

function readSmtpEnv() {
  const host = String(process.env.SMTP_HOST || 'smtp.gmail.com').trim() || 'smtp.gmail.com';
  const rawPort = Number(process.env.SMTP_PORT || 465);
  const port = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 465;
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_APP_PASSWORD || '').replace(/\s+/g, '');
  const fromName = String(process.env.SMTP_FROM_NAME || '').trim();
  const secure = port === 465;
  const missingVars: string[] = [];
  if (!user) missingVars.push('SMTP_USER');
  if (!pass) missingVars.push('SMTP_APP_PASSWORD');
  return { host, port, secure, user, pass, fromName, missingVars };
}

export function isSmtpConfigured(): boolean {
  const env = readSmtpEnv();
  return env.missingVars.length === 0 && EMAIL_RE.test(env.user);
}

export function getSmtpStatusSummary(): SmtpStatusSummary {
  const env = readSmtpEnv();
  return {
    configured: env.missingVars.length === 0 && EMAIL_RE.test(env.user),
    host: env.host,
    port: env.port,
    secure: env.secure,
    senderMasked: env.user ? maskEmail(env.user) : '',
    fromName: env.fromName,
    missingVars: env.missingVars,
  };
}

function createTransporter() {
  const env = readSmtpEnv();
  if (env.missingVars.length > 0) {
    throw new Error(`Konfigurasi Gmail SMTP belum lengkap (${env.missingVars.join(', ')})`);
  }
  if (!EMAIL_RE.test(env.user)) {
    throw new Error('Format SMTP_USER pada Environment Variables server tidak valid.');
  }
  return {
    env,
    transporter: nodemailer.createTransport({
      host: env.host,
      port: env.port,
      secure: env.secure,
      auth: {
        user: env.user,
        pass: env.pass,
      },
      connectionTimeout: 12000,
      greetingTimeout: 12000,
      socketTimeout: 15000,
    }),
  };
}

export function formatFriendlySmtpError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Gagal mengirim email via Gmail SMTP.');
  if (/EAUTH|535|Username and Password not accepted|Invalid login/i.test(raw)) {
    return 'Autentikasi Gmail SMTP ditolak. Pastikan Verifikasi 2 Langkah aktif dan gunakan App Password 16 karakter pada SMTP_APP_PASSWORD.';
  }
  if (/ECONNECTION|ETIMEDOUT|ENOTFOUND|ECONNREFUSED/i.test(raw)) {
    return `Tidak dapat terhubung ke server Gmail SMTP (${readSmtpEnv().host}:${readSmtpEnv().port}). Periksa koneksi jaringan hosting atau SMTP_HOST/SMTP_PORT.`;
  }
  return raw;
}

export async function sendEmailViaSmtp(item: EmailDispatchItem): Promise<EmailSendResult> {
  const to = String(item.to || '').trim().toLowerCase();
  if (!EMAIL_RE.test(to)) {
    return { sent: false, to, error: 'Alamat email penerima tidak valid.' };
  }
  if (!isSmtpConfigured()) {
    const missing = readSmtpEnv().missingVars.join(', ') || 'SMTP_USER/SMTP_APP_PASSWORD';
    return {
      sent: false,
      to,
      skippedReason: `Gmail SMTP belum dikonfigurasi di server (${missing}).`,
    };
  }

  try {
    const { env, transporter } = createTransporter();
    const displayName = String(item.fromName || env.fromName || 'PINTU — Kanwil DJPb Provinsi Lampung').trim();
    const safeName = displayName.replace(/[\r\n"]/g, '');
    const info = await transporter.sendMail({
      from: `"${safeName}" <${env.user}>`,
      to,
      subject: String(item.subject || 'Notifikasi PINTU').replace(/[\r\n]+/g, ' ').trim(),
      text: String(item.text || ''),
      html: String(item.html || ''),
    });
    return {
      sent: true,
      to,
      messageId: info.messageId,
    };
  } catch (err) {
    return {
      sent: false,
      to,
      error: formatFriendlySmtpError(err),
    };
  }
}

export async function sendTestSmtpEmail(toEmail: string, appName: string, instansiName: string): Promise<EmailSendResult> {
  const cleanTo = String(toEmail || '').trim().toLowerCase();
  const safeApp = String(appName || 'PINTU').trim();
  const safeInstansi = String(instansiName || 'Kantor Wilayah DJPb Provinsi Lampung').trim();
  const nowStr = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
  return sendEmailViaSmtp({
    kind: 'test',
    to: cleanTo,
    subject: `[${safeApp}] Uji Pengiriman Email Gmail SMTP Berhasil`,
    fromName: `${safeApp} — ${safeInstansi}`,
    text: `Halo,\n\nEmail ini merupakan pengujian koneksi Gmail SMTP dari aplikasi ${safeApp} (${safeInstansi}).\nWaktu kirim: ${nowStr} WIB.\n\nJika email ini masuk ke inbox Anda, fitur lupa password dan persetujuan akun sudah siap mengirim email secara otomatis.`,
    html:
      `<div style="font-family:Arial,Helvetica,sans-serif;background:#f4f6f9;padding:24px;color:#1e293b;">` +
      `<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">` +
      `<div style="background:#092653;padding:18px 24px;border-bottom:4px solid #D9AA43;">` +
      `<div style="font-size:17px;font-weight:700;color:#ffffff;">${escapeEmailHtml(safeApp)}</div>` +
      `<div style="font-size:12px;color:#e2e8f0;margin-top:2px;">${escapeEmailHtml(safeInstansi)}</div>` +
      `</div>` +
      `<div style="padding:24px;font-size:13px;line-height:1.6;">` +
      `<p style="margin:0 0 12px 0;"><strong>Uji koneksi Gmail SMTP berhasil.</strong></p>` +
      `<p style="margin:0 0 12px 0;">Email ini dikirim otomatis oleh server ${escapeEmailHtml(safeApp)} pada <strong>${escapeEmailHtml(nowStr)} WIB</strong>.</p>` +
      `<p style="margin:0;color:#475569;font-size:12px;">Fitur <strong>Lupa Password</strong> dan <strong>Email Persetujuan Akun</strong> sudah siap mengirim email ke pengguna.</p>` +
      `</div>` +
      `</div></div>`,
  });
}

export function buildPasswordResetEmailItem(params: {
  to: string;
  nama: string;
  username?: string;
  userId?: string;
  code: string;
  appName?: string;
  instansiName?: string;
  primaryColor?: string;
  accentColor?: string;
}): EmailDispatchItem {
  const appName = String(params.appName || 'PINTU').trim() || 'PINTU';
  const instansiName = String(params.instansiName || 'Kantor Wilayah DJPb Provinsi Lampung').trim();
  const primaryColor = sanitizeHexColor(params.primaryColor, '#092653');
  const accentColor = sanitizeHexColor(params.accentColor, '#D9AA43');
  const nama = String(params.nama || 'Pengguna').trim();
  const code = String(params.code || '').trim();

  const text =
    `Yth. ${nama},\n\n` +
    `Kode verifikasi reset kata sandi akun ${appName} Anda adalah: ${code}\n` +
    `Kode ini berlaku selama 15 menit. Jangan bagikan kode ini kepada siapa pun.\n\n` +
    `Jika Anda tidak meminta reset kata sandi, abaikan email ini.\n\n` +
    `${appName} — ${instansiName}`;

  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;background-color:#f4f6f9;padding:24px;color:#1e293b;">` +
    `<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">` +
    `<div style="background-color:${primaryColor};padding:18px 24px;border-bottom:4px solid ${accentColor};">` +
    `<div style="font-size:17px;font-weight:700;color:#ffffff;">${escapeEmailHtml(appName)}</div>` +
    `<div style="font-size:12px;color:#e2e8f0;margin-top:2px;">${escapeEmailHtml(instansiName)}</div>` +
    `</div>` +
    `<div style="padding:24px;font-size:13px;line-height:1.6;">` +
    `<p style="margin:0 0 12px 0;">Yth. <strong>${escapeEmailHtml(nama)}</strong>,</p>` +
    `<p style="margin:0 0 16px 0;">Gunakan kode verifikasi 6 digit berikut untuk mengatur ulang kata sandi akun ${escapeEmailHtml(appName)} Anda:</p>` +
    `<div style="margin:16px 0;padding:14px 20px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;text-align:center;font-family:monospace;font-size:26px;font-weight:700;letter-spacing:6px;color:${primaryColor};">${escapeEmailHtml(code)}</div>` +
    `<p style="margin:16px 0 0 0;color:#475569;font-size:12px;">Kode ini berlaku selama <strong>15 menit</strong>. Jangan bagikan kode ini kepada siapa pun. Jika Anda tidak meminta reset kata sandi, abaikan email ini.</p>` +
    `</div>` +
    `<div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 24px;font-size:11px;color:#64748b;">` +
    `${escapeEmailHtml(appName)} — ${escapeEmailHtml(instansiName)}` +
    `</div></div></div>`;

  return {
    kind: 'reset_password',
    to: String(params.to || '').trim().toLowerCase(),
    subject: `[${appName}] Kode Verifikasi Reset Kata Sandi`,
    fromName: `${appName} — ${instansiName}`,
    text,
    html,
    meta: {
      userId: params.userId,
      username: params.username,
      nama,
      email: String(params.to || '').trim().toLowerCase(),
    },
  };
}

export function buildAccountApprovalEmailItem(params: {
  to: string;
  nama: string;
  username: string;
  userId?: string;
  unitLabel: string;
  roles: string[];
  approverName: string;
  appOrigin?: string;
  appName?: string;
  instansiName?: string;
  alamatKantor?: string;
  primaryColor?: string;
  accentColor?: string;
}): EmailDispatchItem {
  const appName = String(params.appName || 'PINTU').trim() || 'PINTU';
  const instansiName = String(params.instansiName || 'Kantor Wilayah DJPb Provinsi Lampung').trim();
  const alamatKantor = String(params.alamatKantor || '').trim();
  const primaryColor = sanitizeHexColor(params.primaryColor, '#092653');
  const accentColor = sanitizeHexColor(params.accentColor, '#D9AA43');
  const toEmail = String(params.to || '').trim().toLowerCase();
  const safeOrigin = sanitizeSafeOrigin(params.appOrigin);
  const rolesText = (params.roles && params.roles.length > 0 ? params.roles : ['Pegawai']).join(', ');

  const textLines = [
    `Yth. ${params.nama || 'Pengguna'},`,
    '',
    `Pendaftaran akun Anda pada aplikasi ${appName} (${instansiName}) telah DISETUJUI dan DIAKTIFKAN oleh ${params.approverName || 'Administrator'}.`,
    '',
    'Rincian Akun Terdaftar:',
    `- Nama Lengkap   : ${params.nama || '-'}`,
    `- Username       : ${params.username || '-'}`,
    `- Email Terdaftar: ${toEmail}`,
    `- Unit Kerja     : ${params.unitLabel || '-'}`,
    `- Peran Aktif    : ${rolesText}`,
    '- Status Akun    : Aktif',
    '',
    'Anda sekarang dapat masuk menggunakan email/username dan kata sandi yang didaftarkan.',
  ];
  if (safeOrigin) {
    textLines.push(`Tautan Aplikasi  : ${safeOrigin}`);
  }
  textLines.push('', 'Hormat kami,', `Pengelola ${appName} — ${instansiName}`);
  if (alamatKantor) textLines.push(alamatKantor);

  const ctaBlock = safeOrigin
    ? `<p style="margin:24px 0 16px 0;"><a href="${escapeEmailHtml(safeOrigin)}" style="display:inline-block;background-color:${primaryColor};color:#ffffff;text-decoration:none;font-weight:600;font-size:13px;padding:10px 20px;border-radius:8px;">Buka Aplikasi ${escapeEmailHtml(appName)}</a></p>`
    : '';

  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;background-color:#f4f6f9;padding:24px;color:#1e293b;">` +
    `<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">` +
    `<div style="background-color:${primaryColor};padding:20px 24px;border-bottom:4px solid ${accentColor};">` +
    `<div style="font-size:18px;font-weight:700;color:#ffffff;letter-spacing:0.3px;">${escapeEmailHtml(appName)}</div>` +
    `<div style="font-size:12px;color:#e2e8f0;margin-top:4px;">${escapeEmailHtml(instansiName)}</div>` +
    `</div>` +
    `<div style="padding:24px;font-size:13px;line-height:1.6;">` +
    `<p style="margin:0 0 12px 0;">Yth. <strong>${escapeEmailHtml(params.nama || 'Pengguna')}</strong>,</p>` +
    `<p style="margin:0 0 16px 0;">Selamat! Pendaftaran akun Anda pada aplikasi <strong>${escapeEmailHtml(appName)}</strong> telah <span style="color:#047857;font-weight:700;">disetujui dan diaktifkan</span> oleh <strong>${escapeEmailHtml(params.approverName || 'Administrator')}</strong>.</p>` +
    `<table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:12px;">` +
    `<tr><td style="padding:8px 12px;color:#64748b;width:130px;">Nama Lengkap</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${escapeEmailHtml(params.nama || '-')}</td></tr>` +
    `<tr><td style="padding:8px 12px;color:#64748b;border-top:1px solid #e2e8f0;">Username</td><td style="padding:8px 12px;font-family:monospace;border-top:1px solid #e2e8f0;">${escapeEmailHtml(params.username || '-')}</td></tr>` +
    `<tr><td style="padding:8px 12px;color:#64748b;border-top:1px solid #e2e8f0;">Email</td><td style="padding:8px 12px;font-family:monospace;border-top:1px solid #e2e8f0;">${escapeEmailHtml(toEmail)}</td></tr>` +
    `<tr><td style="padding:8px 12px;color:#64748b;border-top:1px solid #e2e8f0;">Unit Kerja</td><td style="padding:8px 12px;border-top:1px solid #e2e8f0;">${escapeEmailHtml(params.unitLabel || '-')}</td></tr>` +
    `<tr><td style="padding:8px 12px;color:#64748b;border-top:1px solid #e2e8f0;">Peran Aktif</td><td style="padding:8px 12px;font-weight:600;border-top:1px solid #e2e8f0;">${escapeEmailHtml(rolesText)}</td></tr>` +
    `<tr><td style="padding:8px 12px;color:#64748b;border-top:1px solid #e2e8f0;">Status Akun</td><td style="padding:8px 12px;font-weight:700;color:#047857;border-top:1px solid #e2e8f0;">Aktif</td></tr>` +
    `</table>` +
    ctaBlock +
    `<p style="margin:12px 0 0 0;color:#475569;font-size:12px;">Anda kini dapat masuk menggunakan email atau username serta kata sandi yang Anda daftarkan.</p>` +
    `</div>` +
    `<div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;font-size:11px;color:#64748b;">` +
    `${escapeEmailHtml(appName)} — ${escapeEmailHtml(instansiName)}` +
    (alamatKantor ? `<br/>${escapeEmailHtml(alamatKantor)}` : '') +
    `</div></div></div>`;

  return {
    kind: 'account_approved',
    to: toEmail,
    subject: `[${appName}] Pendaftaran Akun Anda Telah Disetujui`,
    fromName: `${appName} — ${instansiName}`,
    text: textLines.join('\n'),
    html,
    meta: {
      userId: params.userId,
      username: params.username,
      nama: params.nama,
      email: toEmail,
    },
  };
}
