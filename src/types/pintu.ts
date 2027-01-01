export type UserRole =
  | 'Admin'
  | 'Pimpinan Tingkat 1'
  | 'Pimpinan Tingkat 2'
  | 'Sekretaris Pimpinan Tingkat 1'
  | 'Sekretaris Pimpinan Tingkat 2'
  | 'Pelaksana TURT'
  | 'Pelaksana SDM dan Kinerja'
  | 'Pelaksana Keuangan'
  | 'Pegawai'
  | 'Sekelik';

export type PermissionAction =
  | 'VIEW'
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'SUBMIT'
  | 'VERIFY'
  | 'APPROVE'
  | 'REJECT'
  | 'ASSIGN'
  | 'PROCESS'
  | 'COMPLETE'
  | 'EXPORT'
  | 'MANAGE';

export type PermissionScope = 'own' | 'unit' | 'module' | 'office';

export type AccountStatus = 'Aktif' | 'Menunggu Persetujuan' | 'Nonaktif';

export type MenuId =
  | 'dashboard'
  | 'kalender'
  | 'ruang-pimpinan'
  | 'analitik'
  | 'rekam-agenda'
  | 'peminjaman'
  | 'atk'
  | 'kehadiran-cuti'
  | 'kehadiran-plh'
  | 'kehadiran-lembur'
  | 'kehadiran-pegawai'
  | 'manajemen-kinerja'
  | 'kinerja-dokumen'
  | 'kinerja-laporan'
  | 'kinerja-mtl-dams'
  | 'kinerja-mtl-dkro'
  | 'kinerja-prestasi'
  | 'belanja-ringkasan'
  | 'belanja-rencana'
  | 'belanja-revisi'
  | 'belanja-realisasi'
  | 'rumah-dinas'
  | 'helpdesk-sarpras'
  | 'analisis-media'
  | 'usulan-konten'
  | 'laporan'
  | 'pengaturan';

export type PengaturanSubmenuId =
  | 'konfigurasi'
  | 'user-audit'
  | 'kendaraan-peralatan'
  | 'stok-atk'
  | 'rumah-dinas-master'
  | 'kategori-agenda'
  | 'daftar-ruangan'
  | 'wa-organisasi'
  | 'portal-aplikasi'
  | 'google-alerts-rss'
  | 'backup-data'
  | 'panduan-setup';

export type JenisKepegawaian = 'ASN' | 'Non-ASN / Honorer';

export interface UserAccount {
  userId: string;
  username: string;
  email: string;
  nama: string;
  nip: string;
  jabatan: string;
  unitId: string;
  jenisKepegawaian?: JenisKepegawaian;
  roles: UserRole[];
  availableRoles?: UserRole[];
  statusAkun: AccountStatus;
  avatarUrl?: string;
  noWa?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface UnitKerja {
  unitId: string;
  kodeUnit: string;
  namaUnit: string;
  tingkatPimpinan: 1 | 2;
  namaPimpinan: string;
  nipPimpinan: string;
  jabatanPimpinan: string;
}

export interface KategoriKegiatan {
  kategoriId: string;
  namaKategori: string;
  kodeWarna: string;
  deskripsi: string;
}

export interface Ruangan {
  ruanganId: string;
  namaRuangan: string;
  kapasitas: number;
  lokasi: string;
  isVirtualDefault: boolean;
}

export interface Kendaraan {
  kendaraanId: string;
  kode: string;
  nopol: string;
  merkJenis: string;
  kapasitas: number;
  status: 'Tersedia' | 'Digunakan' | 'Perawatan';
  konsumsiBbmKmPerLiter: number;
}

export interface PeralatanElektronik {
  alatId: string;
  kode: string;
  namaAlat: string;
  kategori: 'Laptop' | 'Kamera' | 'Proyektor' | 'Audio' | 'Lainnya';
  kondisi: 'Baik' | 'Perbaikan';
  status: 'Tersedia' | 'Dipinjam';
}

export interface Driver {
  driverId: string;
  nama: string;
  noWa: string;
  status: 'Siaga' | 'Bertugas' | 'Izin';
}

export type AgendaStatus = 'Terjadwal' | 'Berlangsung' | 'Selesai' | 'Ditunda' | 'Dibatalkan';
export type AgendaPrioritas = 'Tinggi' | 'Sedang' | 'Rendah';

export interface AgendaItem {
  agendaId: string;
  tanggal: string; // YYYY-MM-DD
  jamMulai: string; // HH:MM
  jamSelesai: string; // HH:MM
  judul: string;
  kategoriId: string;
  pimpinanId: string; // unitId atau userId pimpinan
  namaPimpinan: string;
  unitId: string;
  ruanganId: string;
  lokasi: string;
  isVirtual: boolean;
  linkMeeting?: string;
  linkBahan?: string;
  prioritas: AgendaPrioritas;
  status: AgendaStatus;
  butuhMobil: boolean;
  peminjamanMobilId?: string;
  batchMultiHariId?: string;
  delegasiUnitId?: string;
  delegasiNama?: string;
  catatanDisposisi?: string;
  notulensi?: string;
  tindakLanjut?: string;
  statusTindakLanjut?: 'Belum' | 'Proses' | 'Selesai';
  createdBy: string;
  createdByName?: string;
  createdAt: string;
}

export type PinjamStatus = 'Menunggu' | 'Disetujui' | 'Ditolak' | 'Digunakan' | 'Selesai' | 'Dibatalkan';

export interface PeminjamanAset {
  pinjamId: string;
  jenisAset: 'Kendaraan' | 'Peralatan';
  asetId: string;
  namaAset: string;
  pemohonId: string;
  namaPemohon: string;
  noWaPemohon?: string;
  unitId: string;
  tanggalMulai: string; // YYYY-MM-DD
  tanggalSelesai: string; // YYYY-MM-DD
  jamMulai: string; // HH:MM
  jamSelesai: string; // HH:MM
  tujuan: string;
  keperluan: string;
  penumpang: number;
  perluSupir?: boolean;
  driverId?: string;
  namaDriver?: string;
  status: PinjamStatus;
  approverId?: string;
  namaApprover?: string;
  catatanApprover?: string;
  kmAwal?: number;
  kmAkhir?: number;
  bbmLiter?: number;
  batchMultiHariId?: string;
  createdAt: string;
}

export type PemeliharaanJenis =
  | 'Pengisian BBM'
  | 'Servis Berkala'
  | 'Perbaikan'
  | 'Pajak / KIR'
  | 'Cuci & Kebersihan';

export interface PemeliharaanKendaraanBbm {
  maintenanceId: string;
  kendaraanId: string;
  namaKendaraan: string;
  tanggal: string; // YYYY-MM-DD
  jenisKegiatan: PemeliharaanJenis;
  odometerKm: number;
  literBbm?: number;
  jenisBbm?: string;
  biayaRp: number;
  bengkelAtauSpbu: string;
  servisBerikutnyaKm?: number;
  keterangan: string;
  dicatatOleh: string;
  createdAt: string;
}

export type SipLaptopStatus = 'Aktif' | 'Dikembalikan' | 'Berakhir';

export interface SipLaptopRecord {
  sipId: string;
  alatId: string;
  kodeAset?: string;
  namaLaptop: string;
  spesifikasiAtauSn?: string;
  peminjamId: string;
  namaPeminjam: string;
  nipPeminjam?: string;
  jabatanPeminjam?: string;
  unitId: string;
  nomorSip?: string;
  tanggalMulai: string; // YYYY-MM-DD
  tanggalBerakhir?: string; // YYYY-MM-DD
  tanggalKembali?: string; // YYYY-MM-DD
  keperluan: string;
  kondisiPinjam?: 'Baik' | 'Perbaikan';
  kondisiKembali?: string;
  status: SipLaptopStatus;
  namaDokumenSip?: string;
  docDataUrlSip?: string;
  docDriveIdSip?: string;
  catatan?: string;
  dicatatOleh?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ATKMasterItem {
  atkId: string;
  kode: string;
  namaBarang: string;
  satuan: string;
  stokSaatIni: number;
  stokMinimal: number;
}

export interface PermintaanATKItem {
  atkId: string;
  namaBarang: string;
  satuan: string;
  jumlah: number;
}

export interface PermintaanATK {
  reqId: string;
  pemohonId: string;
  namaPemohon: string;
  unitId: string;
  tanggal: string;
  items: PermintaanATKItem[];
  keperluan: string;
  status: 'Menunggu' | 'Disetujui' | 'Ditolak' | 'Selesai';
  approverId?: string;
  catatanApprover?: string;
  createdAt: string;
}

export type JenisBelanjaKode = '51' | '52' | '53';

export interface RencanaBelanja {
  rencanaId: string;
  tahun: number;
  triwulan: 1 | 2 | 3 | 4;
  bulan?: number; // 1-12
  unitId: string;
  jenisBelanja?: JenisBelanjaKode | string;
  akunBelanja: string;
  uraian: string;
  pagu: number;
  targetRealisasi: number;
  tanggalDokumen?: string; // YYYY-MM-DD
  nomorDokumen?: string; // Nomor SP DIPA
  batchId?: string; // ID dokumen perekaman FA Detail 16 / POK
  sourceType?: 'fa-detail-16' | 'pok' | 'excel' | 'manual';
  updatedAt: string;
}

export interface PaguBelanjaItem {
  paguId: string;
  tahun: number;
  triwulan: 1 | 2 | 3 | 4;
  bulan?: number; // 1-12
  unitId: string;
  jenisBelanja?: JenisBelanjaKode | string;
  akunBelanja: string;
  uraian: string;
  pagu: number;
  tanggalDokumen?: string; // YYYY-MM-DD
  nomorDokumen?: string; // Nomor SP DIPA
  batchId?: string; // ID dokumen perekaman FA Detail 16 / POK
  sourceType?: 'fa-detail-16' | 'pok';
  updatedAt: string;
}

export interface RealisasiBelanja {
  realisasiId: string;
  rencanaId: string;
  tahun: number;
  triwulan: 1 | 2 | 3 | 4;
  bulan: number; // 1-12
  unitId: string;
  jenisBelanja?: JenisBelanjaKode | string;
  akunBelanja?: string;
  uraian?: string;
  nominalRealisasi: number;
  keterangan: string;
  batchId?: string;
  sourceType?: 'fa-detail-16' | 'manual';
  createdBy: string;
  createdAt: string;
}

export type JenisRevisiBelanja = 'Penambahan' | 'Pengurangan';

export interface RevisiBelanja {
  revisiId: string;
  tahun: number;
  triwulan: 1 | 2 | 3 | 4;
  bulan?: number; // 1-12
  tanggalRevisi: string; // YYYY-MM-DD
  unitId: string;
  jenisBelanja: JenisBelanjaKode | string;
  akunBelanja: string;
  uraian?: string;
  jenisRevisi: JenisRevisiBelanja;
  nominalRevisi: number; // nilai absolut positif; bertanda (+) untuk Penambahan, (-) untuk Pengurangan
  revisiKe?: number;
  kategoriRevisi?: string; // e.g., Revisi DIPA, Revisi POK, Penambahan, Pengurangan, Pergeseran
  nomorDokumen?: string;
  batchId?: string; // ID dokumen perekaman FA Detail 16 / POK
  pagu?: number; // Nominal pagu terbaru hasil PDF FA Detail 16 Revisi (menggantikan Pagu Awal per akun)
  sourceType?: 'fa-detail-16' | 'pok' | 'manual';
  keterangan: string;
  createdBy: string;
  createdAt: string;
}

export interface PaguDokumenRecord {
  dokumenId: string;
  tahun: number;
  bulan: number;
  tanggal: string; // YYYY-MM-DD
  nomorDokumen: string;
  jenisData: 'Pagu Awal' | 'Revisi';
  jenisRevisi?: string;
  revisiKe?: number;
  paguTotal: number;
  netRevisi?: number;
  jumlahAkun?: number;
  createdBy?: string;
  createdAt: string;
}

export interface Ketidakhadiran {
  absenId: string;
  pegawaiId: string;
  namaPegawai: string;
  nip: string;
  unitId: string;
  jenis: 'Cuti' | 'Izin' | 'Diklat' | 'Dinas Luar';
  tanggalMulai: string;
  tanggalSelesai: string;
  lokasiTujuan: string;
  keterangan: string;
  namaDokumen?: string;
  docDataUrl?: string;
  createdBy: string;
  createdAt: string;
}

export interface PenunjukanPlh {
  plhId: string;
  pejabatDefinitifId: string;
  namaPejabatDefinitif: string;
  jabatanDefinitif: string;
  pejabatPlhId: string;
  namaPejabatPlh: string;
  jenis: 'Plh' | 'Plt';
  unitId: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  nomorSurat: string;
  namaDokumen?: string;
  docDataUrl?: string;
  catatan?: string;
  createdAt: string;
}

export interface PengajuanLembur {
  lemburId: string;
  pegawaiId: string;
  namaPegawai: string;
  nip: string;
  unitId: string;
  tanggal: string; // YYYY-MM-DD
  jamMulai: string; // HH:MM
  jamSelesai: string; // HH:MM
  durasiJam: number;
  uraianTugas: string;
  outputLembur?: string;
  namaDokumen?: string;
  docDataUrl?: string;
  status: 'Diajukan' | 'Terkonfirmasi';
  konfirmatorId?: string;
  namaKonfirmator?: string;
  confirmedAt?: string;
  createdAt: string;
}

export interface PegawaiRecord {
  pegawaiId: string;
  nama: string;
  nip: string;
  tanggalLahir: string; // YYYY-MM-DD
  pangkatGol: string;
  unitId?: string;
  unitKerja: string;
  pendidikanTerakhir: string;
  eselon: string;
  jabatan: string;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface RumahDinas {
  rumdinId: string;
  kodeRumah: string;
  namaRumah: string;
  alamat: string;
  tipe: string;
  statusKondisi: 'Baik/Layak Huni' | 'Rusak Ringan' | 'Rusak Berat' | 'Layak Huni' | 'Renovasi';
}

export interface HunianRumdin {
  hunianId: string;
  rumdinId: string;
  namaRumah: string;
  penghuniId: string;
  namaPenghuni: string;
  nipPenghuni: string;
  unitId: string;
  tanggalMasuk: string;
  tanggalKeluar: string;
  keperluan: string;
  status: 'Menunggu' | 'Aktif' | 'Selesai' | 'Ditolak';
  approverId?: string;
  namaApprover?: string;
  catatanApprover?: string;
  sumberPenghuni?: 'pegawai' | 'eksternal';
  instansiPenghuni?: string;
  nomorSip?: string;
  sipBerlakuMulai?: string;
  sipBerlakuSampai?: string;
  namaDokumenSip?: string;
  docDataUrlSip?: string;
  docDriveIdSip?: string;
  dicatatOleh?: string;
  createdAt: string;
}

export type HelpdeskKategori =
  | 'Gedung & Bangunan'
  | 'AC & Pendingin'
  | 'Listrik & Penerangan'
  | 'Rumah Dinas'
  | 'Air & Sanitasi'
  | 'Jaringan & Sarana Lainnya';

export type HelpdeskPrioritas = 'Normal' | 'Mendesak' | 'Darurat';

export type HelpdeskStatus = 'Baru' | 'Diproses' | 'Menunggu Suku Cadang' | 'Selesai' | 'Ditolak';

export interface HelpdeskSarprasTicket {
  tiketId: string;
  nomorTiket: string;
  pelaporId: string;
  namaPelapor: string;
  nipPelapor?: string;
  unitId: string;
  noWaPelapor?: string;
  kategori: HelpdeskKategori;
  lokasi: string;
  rumdinId?: string;
  prioritas: HelpdeskPrioritas;
  judul: string;
  deskripsi: string;
  fotoNama?: string;
  fotoDataUrl?: string;
  fotoDriveId?: string;
  status: HelpdeskStatus;
  petugasId?: string;
  namaPetugas?: string;
  catatanPenanganan?: string;
  estimasiSelesai?: string;
  tanggalLapor: string;
  tanggalSelesai?: string;
  createdAt: string;
  updatedAt: string;
}

export type PengumumanKategori =
  | 'Pengumuman Resmi'
  | 'Himbauan'
  | 'Agenda Penting'
  | 'Info Kepegawaian'
  | 'Informasi Layanan'
  | 'Urgent'
  | 'Pengumuman';

export interface PengumumanItem {
  pengumumanId: string;
  judul: string;
  isi: string;
  kategori: PengumumanKategori;
  tanggalMulai: string; // YYYY-MM-DD
  tanggalSelesai?: string; // YYYY-MM-DD (kosong = tanpa batas akhir)
  disematkan: boolean;
  tautanLampiran?: string;
  labelLampiran?: string;
  aktif: boolean;
  kirimNotifikasi?: boolean;
  dibuatOlehId: string;
  dibuatOlehNama: string;
  dibuatOlehRole?: string;
  unitId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  logId: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  module: string;
  action: string;
  targetId: string;
  summary: string;
}

export interface AuthLogEntry {
  authId: string;
  timestamp: string;
  username: string;
  event: string;
  success: boolean;
  note: string;
}

export interface AppNotification {
  notifId: string;
  targetRoles: UserRole[];
  targetUserId?: string;
  title: string;
  message: string;
  targetTab: MenuId;
  targetRecordId?: string;
  isReadBy: string[];
  createdAt: string;
}

export interface WaContactConfig {
  id: string;
  nama: string;
  jabatan: string;
  peran: 'Pelaksana TURT';
  noWa: string; // format 628xxx
}

export type PortalAppKategori =
  | 'Persuratan & Tata Usaha'
  | 'Keuangan & Anggaran'
  | 'Kepegawaian & Kinerja'
  | 'Layanan Internal'
  | 'Aplikasi Lainnya';

export type PortalAppIconKey =
  | 'auto'
  | 'file-text'
  | 'landmark'
  | 'users'
  | 'layers'
  | 'globe'
  | 'book-open'
  | 'shield-check'
  | 'briefcase'
  | 'wrench'
  | 'bar-chart';

export type PortalAppColorKey =
  | 'auto'
  | 'blue'
  | 'emerald'
  | 'amber'
  | 'indigo'
  | 'teal'
  | 'rose'
  | 'slate';

export interface PortalAppLink {
  id: string;
  nama: string;
  deskripsi: string;
  url: string;
  kategori: PortalAppKategori;
  ikon?: PortalAppIconKey;
  warna?: PortalAppColorKey;
  tampilUntukTamu?: boolean;
  aktif: boolean;
}

export type KinerjaSubmenuKey =
  | 'dokumen-kinerja'
  | 'laporan'
  | 'mtl-dams'
  | 'mtl-dkro'
  | 'prestasi-unit';

export type KinerjaDokumenBagian = 'organisasi' | 'pegawai';

export type KinerjaPegawaiSubkategori =
  | 'Manual IKU/IKI Utama'
  | 'Katalog dan Manual IKI Tambahan'
  | 'SKP'
  | 'HEK/DEK'
  | 'Laporan Capaian Kinerja'
  | 'Individual Performance Report';

export type KinerjaLinkKategori =
  | 'Eviden IKU'
  | 'SKP & e-Kinerja'
  | 'Perjanjian Kinerja'
  | 'Laporan Kinerja'
  | 'Dialog Kinerja'
  | 'MTL DAMS'
  | 'MTL DKRO'
  | 'Prestasi Unit'
  | 'Referensi & Template'
  | 'Lainnya';

export interface KinerjaSharepointLink {
  id: string;
  nama: string;
  deskripsi: string;
  url: string;
  submenu?: KinerjaSubmenuKey;
  bagian?: KinerjaDokumenBagian;
  subkategori?: KinerjaPegawaiSubkategori;
  coverUrl?: string;
  periode?: string;
  kategori: KinerjaLinkKategori;
  ikon?: PortalAppIconKey;
  warna?: PortalAppColorKey;
  aktif: boolean;
}

export type NkoTriwulan = 'TW I' | 'TW II' | 'TW III' | 'TW IV';

export type NkoUnitJenis = 'Kanwil' | 'KPPN';

export interface NkoPerspectiveScores {
  stakeholder: number | null;
  customer: number | null;
  internalProcess: number | null;
  learningGrowth: number | null;
}

export interface NkoRecord {
  id: string;
  tahun: number;
  triwulan: NkoTriwulan;
  jenisUnit: NkoUnitJenis;
  namaUnit: string;
  skorNko: number;
  target: number;
  perspektif: NkoPerspectiveScores;
  catatan?: string;
  updatedAt: string;
}

export interface MtlDamsRecord {
  id: string;
  idMtl: string;
  sumberMtl: string;
  perihalMtl: string;
  uraianMtl: string;
  parameterPenyelesaian: string;
  uicUtama: string;
  uicPendukung?: string;
  batasWaktu?: string; // YYYY-MM-DD
  progress: string;
  tautanDokumen?: string;
  updatedAt: string;
}

export interface MtlDkroRecord {
  id: string;
  idMtl: string;
  sumberMtl: string;
  perihalMtl: string;
  tindakLanjutMtl: string;
  parameterPenyelesaian: string;
  uicUtama: string;
  uicPendukung?: string;
  batasWaktu?: string; // YYYY-MM-DD
  progress: string;
  tautanDokumen?: string;
  updatedAt: string;
}

export interface PrestasiUnitRecord {
  id: string;
  tahun: number;
  namaPrestasi: string;
  peringkat: string;
  tingkat: string;
  kategori: string;
  tautanBuktiDukung?: string;
  updatedAt: string;
}

export type MediaSentiment = 'Positif' | 'Netral' | 'Negatif';
export type MediaRiskLevel = 'Rendah' | 'Sedang' | 'Tinggi';
export type MediaTopic =
  | 'APBN & TKD'
  | 'KUR & UMi'
  | 'Kinerja Layanan'
  | 'Opini & RCE'
  | 'Isu & Keluhan'
  | 'Lainnya';

export interface MediaBeritaRecord {
  id: string;
  judul: string;
  sumberMedia: string;
  tanggal: string; // YYYY-MM-DD
  linkBerita?: string;
  cuplikan?: string;
  topik: MediaTopic;
  sentimenOtomatis: MediaSentiment;
  sentimenFinal: MediaSentiment;
  dikoreksiManual: boolean;
  tingkatRisiko: MediaRiskLevel;
  catatanAnalisis?: string;
  metodeAnalisis?: 'NLP' | 'Lokal';
  skorKeyakinan?: number;
  createdBy?: string;
  updatedAt: string;
}

export type KontenChannel =
  | 'Instagram'
  | 'TikTok'
  | 'YouTube'
  | 'Website'
  | 'Press Release'
  | 'Lainnya';

export type KontenStatus =
  | 'Usulan'
  | 'Perlu Revisi'
  | 'Rencana'
  | 'Produksi'
  | 'Review'
  | 'Tayang';

export interface KontenRencanaRecord {
  id: string;
  judul: string;
  kanal: KontenChannel;
  tanggalRencana: string; // YYYY-MM-DD
  status: KontenStatus;
  picPegawaiId?: string;
  picNama: string;
  picNip?: string;
  picUnit?: string;
  linkedBeritaId?: string;
  linkedAgendaId?: string;
  tautanBahan?: string;
  catatan?: string;
  catatanRevisi?: string;
  pengusulUserId?: string;
  pengusulNama?: string;
  pengusulUnit?: string;
  tautanPublikasi?: string;
  createdBy?: string;
  updatedAt: string;
}

export interface GoogleAlertsRssFeed {
  id: string;
  nama: string;
  kataKunci: string;
  kataKunciList?: string[];
  rssUrl?: string;
  aktif: boolean;
  updatedAt: string;
}

export type MediaRssSyncIntervalHours = 1 | 3 | 6 | 12 | 24;

export interface MediaRssAutoSyncConfig {
  enabled: boolean;
  intervalHours: MediaRssSyncIntervalHours;
  lampungOnly: boolean;
  autoAnalyzeNlp: boolean;
  lastRunAt?: string;
  lastRunStatus?: 'success' | 'partial' | 'error';
  lastRunSummary?: string;
  lastAddedCount?: number;
  lastDuplicateCount?: number;
  lastFilteredOutCount?: number;
  lastError?: string;
  updatedAt?: string;
}

export interface MediaAiNarrativeRecommendation {
  id: string;
  prioritas: 'Tinggi' | 'Sedang' | 'Rendah';
  pilar: string;
  judul: string;
  alasanData: string;
  formatKanal: string;
  kanalUtama?: KontenChannel;
  sudutPesan: string;
  targetWaktu: string;
  tujuanKomunikasi?: string;
  audiensSasaran?: string;
  pesanUtama?: string[];
  kpiKeberhasilan?: string;
  risikoJikaDiabaikan?: string;
  mitraDisarankan?: string;
}

export interface MediaAiNarrativeRecord {
  monthKey: string; // YYYY-MM or ALL
  generatedAt: string; // ISO string
  generatedBy: string;
  modelLabel: string;
  sourceBeritaCount: number;
  sourceKontenCount: number;
  dataFingerprint: string;
  ringkasanEksekutif: string;
  narasiSentimen: string;
  catatanTriangulasi: string;
  sorotanLintasMedia: string[];
  modeLabel: string;
  ringkasanArah: string;
  nadaKomunikasi: string;
  ritmeMingguan: string;
  fokusAudiens: string;
  celahKomunikasi: string[];
  holdingStatement?: string;
  prioritasTujuhHari: string[];
  rekomendasiStrategi: MediaAiNarrativeRecommendation[];
}

export type ThemeMode = 'light' | 'dark' | 'system';

export interface AppConfiguration {
  namaAplikasi: string;
  tagline: string;
  namaInstansi: string;
  namaKementerian: string;
  namaEselon1: string;
  alamatKantor: string;
  warnaUtama: string;
  warnaSekunder?: string;
  warnaAksen: string;
  temaWarna?: string;
  gasWebAppUrl: string;
  modeKoneksi: 'sandbox' | 'gas';
  pejabatPenandatanganNama: string;
  pejabatPenandatanganNip: string;
  pejabatPenandatanganJabatan: string;
  waContacts: WaContactConfig[];
  portalAplikasi?: PortalAppLink[];
  kinerjaLinks?: KinerjaSharepointLink[];
  nkoRecords?: NkoRecord[];
  mtlDamsRecords?: MtlDamsRecord[];
  mtlDkroRecords?: MtlDkroRecord[];
  prestasiUnitRecords?: PrestasiUnitRecord[];
  mediaBeritaRecords?: MediaBeritaRecord[];
  kontenRencanaRecords?: KontenRencanaRecord[];
  googleAlertsRssFeeds?: GoogleAlertsRssFeed[];
  mediaRssAutoSync?: MediaRssAutoSyncConfig;
  mediaAiNarratives?: Record<string, MediaAiNarrativeRecord>;
  defaultPaguByYear?: Record<string, string>;
  versiAplikasi: string;
}

export interface PintuDatabaseSnapshot {
  config: AppConfiguration;
  users: UserAccount[];
  unitKerja: UnitKerja[];
  kategoriKegiatan: KategoriKegiatan[];
  ruangan: Ruangan[];
  kendaraan: Kendaraan[];
  peralatan: PeralatanElektronik[];
  drivers: Driver[];
  agenda: AgendaItem[];
  peminjaman: PeminjamanAset[];
  pemeliharaanKendaraan: PemeliharaanKendaraanBbm[];
  sipLaptop?: SipLaptopRecord[];
  atkMaster: ATKMasterItem[];
  permintaanAtk: PermintaanATK[];
  rencanaBelanja: RencanaBelanja[];
  paguBelanja?: PaguBelanjaItem[];
  revisiBelanja?: RevisiBelanja[];
  paguDokumen?: PaguDokumenRecord[];
  realisasiBelanja: RealisasiBelanja[];
  ketidakhadiran: Ketidakhadiran[];
  penunjukanPlh: PenunjukanPlh[];
  pengajuanLembur: PengajuanLembur[];
  dataPegawai?: PegawaiRecord[];
  rumahDinas: RumahDinas[];
  hunianRumdin: HunianRumdin[];
  helpdeskSarpras?: HelpdeskSarprasTicket[];
  pengumuman?: PengumumanItem[];
  auditLogs: AuditLogEntry[];
  authLogs: AuthLogEntry[];
  notifications: AppNotification[];
  sessionValid?: boolean;
  sessionUser?: UserAccount | null;
  needsAdminSetup?: boolean;
  bootstrapStage?: 'core' | 'rest' | 'full';
  lastSyncedAt: string;
}
