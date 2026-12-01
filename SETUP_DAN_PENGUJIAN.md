# Panduan Setup & Pengujian Aplikasi PINTU v3.0
**Kantor Wilayah DJPb Provinsi Lampung — Satu Pintu, Semua Terbantu**

---

## Bagian 1: Arsitektur Singkat
- **Frontend (React + TypeScript + Tailwind CSS + VitePWA)**: Antarmuka web responsif (*Desktop-First*) dan Progressive Web App (dapat dipasang di Android, iPhone, dan Desktop).
- **Gateway & Proxy (`/api/gas`)**: Server Express Node.js yang meneruskan permintaan langsung ke Google Apps Script Web App Anda tanpa hambatan CORS, sekaligus menyediakan engine bawaan agar aplikasi langsung bisa diuji sebelum/sesudah GAS terhubung.
- **Backend Google Apps Script (`/gas-backend/*.gs`)**: Enjin bisnis, hashing kata sandi KDF (PBKDF2/HMAC-SHA256 + salt), RBAC 11 peran, `LockService` anti-bentrok, serta akses dokumen Google Drive privat.
- **6 Google Spreadsheet + Google Drive**: `DB_CORE`, `DB_OPERATIONAL`, `DB_SUPPORT`, `DB_KEPEGAWAIAN`, `DB_RUMDIN`, dan `DB_AUDIT`.

---

## Bagian 2: Panduan Setup untuk Non-Programmer

### Langkah 1 — Menyiapkan 6 Google Spreadsheet & Google Apps Script
1. Buka **https://script.google.com** dan login dengan akun Google instansi/pribadi Anda.
2. Klik **New Project**, beri nama `PINTU_Backend_Kanwil_Lampung`.
3. Di aplikasi PINTU, buka menu **Masuk → Aktivasi Awal Admin** pada saat pertama kali aplikasi dijalankan untuk menentukan kata sandi `admin` (atau atur `PINTU_BOOTSTRAP_ADMIN_PASSWORD` / `GAS_API_SECRET` di `.env` dan Script Properties Apps Script), lalu buka menu **Pengaturan → Konfigurasi & GAS**.
4. Salin 7 file kode dari panel **Kode Google Apps Script Siap Salin** ke editor Apps Script dengan nama file yang sama:
   - `01_Config`
   - `02_DatabaseRepo`
   - `03_AuthService`
   - `04_ConflictAndBusiness`
   - `05_WorkflowAndAudit`
   - `06_Code`
   - `07_SetupSheets`
5. Pada dropdown fungsi di bagian atas editor Apps Script, pilih **`setupAllDatabases`**, lalu klik **Run**.
6. Jika muncul jendela *Authorization Required*, klik **Review Permissions → Pilih Akun → Advanced → Go to PINTU_Backend (unsafe) → Allow**.
7. Tunggu beberapa detik. Script akan otomatis membuat **6 file Google Spreadsheet** dan **1 folder Google Drive privat** (`PINTU_Kanwil_DJPb_Lampung_Storage`) lengkap dengan header kolom dan data awal!

### Langkah 2 — Deploy Web App & Menghubungkan ke Aplikasi PINTU
1. Di pojok kanan atas editor Apps Script, klik **Deploy → New deployment**.
2. Pilih ikon roda gigi (*Select type*) → **Web app**.
3. Isi:
   - *Description*: `PINTU v3.0 Production`
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
4. Klik **Deploy**, lalu salin **Web app URL** (`https://script.google.com/macros/s/.../exec`).
5. Buka kembali aplikasi PINTU → **Pengaturan → Konfigurasi & GAS**, tempel URL tersebut ke kolom **URL Web App Google Apps Script**, klik **Uji Koneksi Endpoint GAS**, ubah mode ke **Langsung Koneksi Endpoint Google Apps Script**, lalu klik **Simpan Konfigurasi**.

### Langkah 3 — Memasang PINTU ke Layar Utama HP (PWA)
- **Android (Chrome)**: Buka link aplikasi PINTU → ketuk tombol emas **Pasang PINTU di Perangkat** di sidebar (atau ketuk menu `⋮` → *Tambahkan ke Layar Utama*).
- **iPhone / iPad (Safari)**: Buka link aplikasi PINTU di Safari → ketuk tombol **Bagikan (Share)** → pilih **Tambah ke Layar Utama (Add to Home Screen)**.

---

## Bagian 3: Checklist Pengujian & Akun Awal
Akun awal dibuat tanpa kata sandi bawaan yang tertanam di kode. Pada pemakaian perdana, aktivasi Admin dilakukan melalui form **Aktivasi Awal Admin** (atau variabel lingkungan `PINTU_BOOTSTRAP_ADMIN_PASSWORD` / `INITIAL_ADMIN_PASSWORD`), lalu akun lainnya dibuat/diaktifkan melalui menu **Pengaturan → User & Audit**.

- `admin` (Admin) · `kakanwil` (Pimpinan Tk 1) · `kabagumum` (Pimpinan Tk 2 + Approver)
- `sespri1` (Sekretaris Tk 1) · `sespri2` (Sekretaris Tk 2) · `turt` (Pelaksana TURT)
- `sdm` (Pelaksana SDM) · `keuangan` (Pelaksana Keuangan) · `pegawai` (Pegawai)

1. [ ] Splash screen logo oktagonal emas tampil saat aplikasi dibuka, lalu masuk Mode Tamu **Sekelik**.
2. [ ] Jam WIB (`HH:MM:SS`) berjalan real-time dan mode Terang/Gelap berfungsi mulus.
3. [ ] Login, Daftar Mandiri (menunggu persetujuan Admin), dan Lupa Password (kode rahasia) berjalan <10 detik.
4. [ ] Rekam Agenda mendeteksi bentrok jadwal pimpinan/ruangan fisik (kecuali Zoom/Virtual) dan dapat mengalokasikan mobil dinas otomatis.
5. [ ] Detail Agenda Modal menampilkan link rapat/bahan serta tombol cepat Sekretaris (Selesai/Tunda/Batal/Reset/Duplikasi/Edit/Hapus).
6. [ ] Peminjaman Kendaraan & Peralatan mendukung multi-hari, anti-bentrok, penugasan driver, KM/BBM, dan tombol WhatsApp (`wa.me`).
7. [ ] Permintaan ATK otomatis memotong stok master saat disetujui Approver.
8. [ ] Permohonan Rumah Dinas memblokir persetujuan ganda pada rumah & periode aktif yang sama.
9. [ ] Manajemen Kehadiran (Cuti/Diklat/DL & Plh/Plt) terhubung dengan Kartu Ketersediaan Pegawai di Dashboard.
10. [ ] Rencana & Realisasi Belanja Triwulanan tampil pada grafik serapan per unit kerja di Dashboard.
11. [ ] Ruang Pimpinan menampilkan Morning Brief hari ini & H+1, Delegasi Hadir, dan Notulensi Tindak Lanjut.
12. [ ] Analitik Beban Waktu, Notifikasi lonceng, Cetak PDF Kop Kemenkeu (20 baris/halaman), dan Ekspor CSV/JSON berfungsi lengkap.
