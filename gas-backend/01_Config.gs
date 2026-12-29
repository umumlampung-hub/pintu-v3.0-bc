/**
 * PINTU v3.0 — Google Apps Script Backend
 * File: 01_Config.gs
 * Konfigurasi ID 6 Google Spreadsheet, Google Drive Folder, dan Matriks RBAC.
 */

var PINTU_CONFIG = {
  APP_NAME: 'PINTU',
  VERSION: 'v3.0',
  INSTANSI: 'Kantor Wilayah DJPb Provinsi Lampung',
  SESSION_TTL_HOURS: 12,
  MAX_LOGIN_ATTEMPTS: 5,
  LOCKOUT_MINUTES: 15,
  PBKDF2_ITERATIONS: 1000,
  FAST_KDF_ITERATIONS: 64,
  CACHE_TTL_SECONDS: 300
};

function ensureHmacSecret_(props) {
  var existing = props.getProperty('HMAC_SECRET');
  if (existing && String(existing).length >= 32) {
    return existing;
  }
  var seed = Utilities.getUuid() + '|' + Utilities.getUuid() + '|' + Date.now();
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed);
  var hex = bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
  props.setProperty('HMAC_SECRET', hex);
  return hex;
}

/**
 * Mengambil ID Database & Folder dari ScriptProperties (diisi otomatis oleh setupAllDatabases()).
 */
function getDbIds_() {
  var props = PropertiesService.getScriptProperties();
  return {
    DB_CORE: props.getProperty('DB_CORE_ID') || '',
    DB_OPERATIONAL: props.getProperty('DB_OPERATIONAL_ID') || '',
    DB_SUPPORT: props.getProperty('DB_SUPPORT_ID') || '',
    DB_KEPEGAWAIAN: props.getProperty('DB_KEPEGAWAIAN_ID') || '',
    DB_RUMDIN: props.getProperty('DB_RUMDIN_ID') || '',
    DB_AUDIT: props.getProperty('DB_AUDIT_ID') || '',
    DRIVE_FOLDER_ID: props.getProperty('DRIVE_FOLDER_ID') || '',
    HMAC_SECRET: ensureHmacSecret_(props),
    API_SECRET: props.getProperty('GAS_API_SECRET') || ''
  };
}

var SHEET_SCHEMAS = {
  DB_CORE: {
    Config: ['key', 'value'],
    UnitKerja: ['unitId', 'kodeUnit', 'namaUnit', 'tingkatPimpinan', 'namaPimpinan', 'nipPimpinan', 'jabatanPimpinan'],
    Users: ['userId', 'username', 'email', 'nama', 'nip', 'jabatan', 'unitId', 'jenisKepegawaian', 'rolesJson', 'passwordHash', 'salt', 'statusAkun', 'avatarUrl', 'noWa', 'resetCode', 'resetExpiry', 'createdAt', 'lastLoginAt'],
    KategoriKegiatan: ['kategoriId', 'namaKategori', 'kodeWarna', 'deskripsi'],
    Ruangan: ['ruanganId', 'namaRuangan', 'kapasitas', 'lokasi', 'isVirtualDefault'],
    Kendaraan: ['kendaraanId', 'kode', 'nopol', 'merkJenis', 'kapasitas', 'status', 'konsumsiBbmKmPerLiter'],
    Peralatan: ['alatId', 'kode', 'namaAlat', 'kategori', 'kondisi', 'status'],
    Drivers: ['driverId', 'nama', 'noWa', 'status']
  },
  DB_OPERATIONAL: {
    Agenda: ['agendaId', 'tanggal', 'jamMulai', 'jamSelesai', 'judul', 'kategoriId', 'pimpinanId', 'namaPimpinan', 'unitId', 'ruanganId', 'lokasi', 'isVirtual', 'linkMeeting', 'linkBahan', 'prioritas', 'status', 'butuhMobil', 'peminjamanMobilId', 'batchMultiHariId', 'delegasiUnitId', 'delegasiNama', 'notulensi', 'tindakLanjut', 'statusTindakLanjut', 'createdBy', 'createdByName', 'createdAt', 'catatanDisposisi'],
    PeminjamanAset: ['pinjamId', 'jenisAset', 'asetId', 'namaAset', 'pemohonId', 'namaPemohon', 'noWaPemohon', 'unitId', 'tanggalMulai', 'tanggalSelesai', 'jamMulai', 'jamSelesai', 'tujuan', 'keperluan', 'penumpang', 'perluSupir', 'driverId', 'namaDriver', 'status', 'approverId', 'catatanApprover', 'kmAwal', 'kmAkhir', 'bbmLiter', 'batchMultiHariId', 'createdAt', 'namaApprover'],
    PemeliharaanKendaraan: ['maintenanceId', 'kendaraanId', 'namaKendaraan', 'tanggal', 'jenisKegiatan', 'odometerKm', 'literBbm', 'jenisBbm', 'biayaRp', 'bengkelAtauSpbu', 'servisBerikutnyaKm', 'keterangan', 'dicatatOleh', 'createdAt'],
    SipLaptop: ['sipId', 'alatId', 'kodeAset', 'namaLaptop', 'spesifikasiAtauSn', 'peminjamId', 'namaPeminjam', 'nipPeminjam', 'jabatanPeminjam', 'unitId', 'nomorSip', 'tanggalMulai', 'tanggalBerakhir', 'tanggalKembali', 'keperluan', 'kondisiPinjam', 'kondisiKembali', 'status', 'namaDokumenSip', 'docDriveIdSip', 'catatan', 'dicatatOleh', 'createdAt', 'updatedAt'],
    HelpdeskSarpras: ['tiketId', 'nomorTiket', 'pelaporId', 'namaPelapor', 'nipPelapor', 'unitId', 'noWaPelapor', 'kategori', 'lokasi', 'rumdinId', 'prioritas', 'judul', 'deskripsi', 'fotoNama', 'fotoDriveId', 'status', 'petugasId', 'namaPetugas', 'catatanPenanganan', 'estimasiSelesai', 'tanggalLapor', 'tanggalSelesai', 'createdAt', 'updatedAt'],
    Pengumuman: ['pengumumanId', 'judul', 'isi', 'kategori', 'tanggalMulai', 'tanggalSelesai', 'disematkan', 'tautanLampiran', 'labelLampiran', 'aktif', 'kirimNotifikasi', 'dibuatOlehId', 'dibuatOlehNama', 'dibuatOlehRole', 'unitId', 'createdAt', 'updatedAt']
  },
  DB_SUPPORT: {
    ATKMaster: ['atkId', 'kode', 'namaBarang', 'satuan', 'stokSaatIni', 'stokMinimal'],
    PermintaanATK: ['reqId', 'pemohonId', 'namaPemohon', 'unitId', 'tanggal', 'itemsJson', 'keperluan', 'status', 'approverId', 'catatanApprover', 'createdAt'],
    RencanaBelanja: ['rencanaId', 'tahun', 'triwulan', 'bulan', 'unitId', 'akunBelanja', 'uraian', 'pagu', 'targetRealisasi', 'updatedAt', 'jenisBelanja', 'tanggalDokumen', 'nomorDokumen', 'batchId', 'sourceType'],
    PaguBelanja: ['paguId', 'tahun', 'triwulan', 'bulan', 'unitId', 'jenisBelanja', 'akunBelanja', 'uraian', 'pagu', 'tanggalDokumen', 'nomorDokumen', 'batchId', 'sourceType', 'updatedAt'],
    RevisiBelanja: ['revisiId', 'tahun', 'triwulan', 'tanggalRevisi', 'unitId', 'jenisBelanja', 'akunBelanja', 'uraian', 'jenisRevisi', 'nominalRevisi', 'nomorDokumen', 'keterangan', 'createdBy', 'createdAt', 'bulan', 'revisiKe', 'kategoriRevisi', 'batchId'],
    PaguDokumen: ['dokumenId', 'tahun', 'bulan', 'tanggal', 'nomorDokumen', 'jenisData', 'jenisRevisi', 'revisiKe', 'paguTotal', 'netRevisi', 'jumlahAkun', 'createdBy', 'createdAt'],
    RealisasiBelanja: ['realisasiId', 'rencanaId', 'tahun', 'triwulan', 'bulan', 'unitId', 'nominalRealisasi', 'keterangan', 'createdBy', 'createdAt', 'jenisBelanja', 'akunBelanja', 'uraian', 'batchId', 'sourceType']
  },
  DB_KEPEGAWAIAN: {
    Ketidakhadiran: ['absenId', 'pegawaiId', 'namaPegawai', 'nip', 'unitId', 'jenis', 'tanggalMulai', 'tanggalSelesai', 'lokasiTujuan', 'keterangan', 'namaDokumen', 'docDriveId', 'createdBy', 'createdAt'],
    PenunjukanPlh: ['plhId', 'pejabatDefinitifId', 'namaPejabatDefinitif', 'jabatanDefinitif', 'pejabatPlhId', 'namaPejabatPlh', 'jenis', 'unitId', 'tanggalMulai', 'tanggalSelesai', 'nomorSurat', 'namaDokumen', 'docDriveId', 'catatan', 'createdAt'],
    PengajuanLembur: ['lemburId', 'pegawaiId', 'namaPegawai', 'nip', 'unitId', 'tanggal', 'jamMulai', 'jamSelesai', 'durasiJam', 'uraianTugas', 'outputLembur', 'namaDokumen', 'docDriveId', 'status', 'konfirmatorId', 'namaKonfirmator', 'confirmedAt', 'createdAt'],
    DataPegawai: ['pegawaiId', 'nama', 'nip', 'tanggalLahir', 'pangkatGol', 'unitId', 'unitKerja', 'pendidikanTerakhir', 'eselon', 'jabatan', 'createdBy', 'createdAt', 'updatedAt']
  },
  DB_RUMDIN: {
    RumahDinas: ['rumdinId', 'kodeRumah', 'namaRumah', 'alamat', 'tipe', 'statusKondisi'],
    HunianRumdin: ['hunianId', 'rumdinId', 'namaRumah', 'penghuniId', 'namaPenghuni', 'nipPenghuni', 'unitId', 'tanggalMasuk', 'tanggalKeluar', 'keperluan', 'status', 'approverId', 'catatanApprover', 'createdAt', 'sumberPenghuni', 'instansiPenghuni', 'nomorSip', 'sipBerlakuMulai', 'sipBerlakuSampai', 'namaDokumenSip', 'docDriveIdSip', 'dicatatOleh', 'namaApprover']
  },
  DB_AUDIT: {
    AuditLog: ['logId', 'timestamp', 'actorId', 'actorName', 'module', 'action', 'targetId', 'summary'],
    AuthLog: ['authId', 'timestamp', 'username', 'event', 'success', 'note'],
    Notifications: ['notifId', 'targetRolesJson', 'targetUserId', 'title', 'message', 'targetTab', 'targetRecordId', 'isReadByJson', 'createdAt'],
    PushSubscriptions: ['subId', 'userId', 'unitId', 'rolesJson', 'endpoint', 'p256dh', 'auth', 'deviceLabel', 'isActive', 'createdAt', 'updatedAt'],
    AgendaReminderLog: ['remKey', 'agendaId', 'reminderType', 'sentAt']
  }
};
