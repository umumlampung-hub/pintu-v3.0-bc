/**
 * PINTU v3.0 — Google Apps Script Backend
 * File: 07_SetupSheets.gs
 * Jalankan fungsi setupAllDatabases() SATU KALI di editor Apps Script untuk membuat
 * 6 Google Spreadsheet + Folder Drive Privat + Data Awal Kanwil DJPb Provinsi Lampung.
 */

function setupAllDatabases() {
  var props = PropertiesService.getScriptProperties();
  var rootFolders = DriveApp.getFoldersByName('PINTU_Kanwil_DJPb_Lampung_Storage');
  var rootFolder = rootFolders.hasNext() ? rootFolders.next() : DriveApp.createFolder('PINTU_Kanwil_DJPb_Lampung_Storage');
  rootFolder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  props.setProperty('DRIVE_FOLDER_ID', rootFolder.getId());

  if (!props.getProperty('HMAC_SECRET')) {
    props.setProperty('HMAC_SECRET', generateRandomHex_(32));
  }

  var dbKeys = Object.keys(SHEET_SCHEMAS);
  var summary = {};

  dbKeys.forEach(function (dbKey) {
    var existingId = props.getProperty(dbKey + '_ID');
    var ss;
    if (existingId) {
      ss = SpreadsheetApp.openById(existingId);
    } else {
      ss = SpreadsheetApp.create('PINTU_' + dbKey);
      DriveApp.getFileById(ss.getId()).moveTo(rootFolder);
      props.setProperty(dbKey + '_ID', ss.getId());
    }
    summary[dbKey] = ss.getUrl();

    var sheetsMap = SHEET_SCHEMAS[dbKey];
    var sheetNames = Object.keys(sheetsMap);
    sheetNames.forEach(function (sheetName, idx) {
      var sheet = ss.getSheetByName(sheetName);
      if (!sheet) {
        if (idx === 0 && ss.getSheets().length === 1 && ss.getSheets()[0].getName() === 'Sheet1') {
          sheet = ss.getSheets()[0];
          sheet.setName(sheetName);
        } else {
          sheet = ss.insertSheet(sheetName);
        }
      }
      if (sheet.getLastRow() === 0) {
        sheet.appendRow(sheetsMap[sheetName]);
        sheet.getRange(1, 1, 1, sheetsMap[sheetName].length).setFontWeight('bold').setBackground('#092653').setFontColor('#FFFFFF');
        sheet.setFrozenRows(1);
      }
    });
  });

  seedInitialDataIfEmpty_();
  Logger.log('=== PINTU SETUP SELESAI ===');
  Logger.log(JSON.stringify(summary, null, 2));
  return summary;
}

function seedInitialDataIfEmpty_() {
  var users = readTable_('DB_CORE', 'Users');
  if (users.length > 0) return;

  var nowIso = new Date().toISOString();
  var units = [
    ['UNIT-KANWIL', 'KANWIL', 'Kepala Kantor Wilayah DJPb Provinsi Lampung', 1, 'Mohammad Dody Fachrudin, S.E., M.M.', '196908121995031001', 'Kepala Kanwil DJPb Provinsi Lampung'],
    ['UNIT-UMUM', 'UMUM', 'Bagian Umum', 2, 'Drs. Muhammad Dody, M.Si.', '197205141998031002', 'Kepala Bagian Umum'],
    ['UNIT-PPA1', 'PPA-I', 'Bidang Pembinaan Pelaksanaan Anggaran I (PPA I)', 2, 'Rina Kusumawati, S.E., M.Ak.', '197503212000032001', 'Kepala Bidang PPA I'],
    ['UNIT-PPA2', 'PPA-II', 'Bidang Pembinaan Pelaksanaan Anggaran II (PPA II)', 2, 'Hendra Gunawan, S.E., M.Si.', '197611082001121003', 'Kepala Bidang PPA II'],
    ['UNIT-PAPK', 'PAPK', 'Bidang Pembinaan Akuntansi dan Pelaporan Keuangan (PAPK)', 2, 'Siti Aminah, S.E., Ak., M.Fin.', '197804172002122002', 'Kepala Bidang PAPK'],
    ['UNIT-SKKI', 'SKKI', 'Bidang Supervisi KPPN dan Kepatuhan Internal (SKKI)', 2, 'Ahmad Fauzi, S.H., M.H.', '197909252003121001', 'Kepala Bidang SKKI']
  ];
  units.forEach(function (u) {
    appendRecord_('DB_CORE', 'UnitKerja', {
      unitId: u[0], kodeUnit: u[1], namaUnit: u[2], tingkatPimpinan: u[3],
      namaPimpinan: u[4], nipPimpinan: u[5], jabatanPimpinan: u[6]
    });
  });

  // Seed akun Admin awal: gunakan ScriptProperty INITIAL_ADMIN_PASSWORD jika disetel,
  // atau biarkan kosong agar dapat diklaim sekali pakai melalui form Aktivasi Awal Admin.
  var envAdminPass = String(PropertiesService.getScriptProperties().getProperty('INITIAL_ADMIN_PASSWORD') || '').trim();
  var adminSalt = envAdminPass.length >= 6 ? generateRandomHex_(16) : '';
  var adminHash = envAdminPass.length >= 6 ? hashPasswordKdf_(envAdminPass, adminSalt) : '';
  appendRecord_('DB_CORE', 'Users', {
    userId: 'USR-01',
    username: 'admin',
    email: 'admin.lampung@kemenkeu.go.id',
    nama: 'Fajar Ramadhan',
    nip: '199104122015021001',
    jabatan: 'Administrator Sistem TIK',
    unitId: 'UNIT-UMUM',
    rolesJson: JSON.stringify(['Admin']),
    passwordHash: adminHash,
    salt: adminSalt,
    statusAkun: 'Aktif',
    avatarUrl: '',
    noWa: '6281271110001',
    resetCode: '',
    resetExpiry: '',
    createdAt: nowIso,
    lastLoginAt: ''
  });

  var configs = [
    ['namaAplikasi', 'PINTU'],
    ['tagline', 'Satu Pintu, Semua Terbantu'],
    ['namaInstansi', 'Kantor Wilayah DJPb Provinsi Lampung'],
    ['pejabatPenandatanganNama', 'Drs. Muhammad Dody, M.Si.'],
    ['pejabatPenandatanganNip', '197205141998031002'],
    ['pejabatPenandatanganJabatan', 'Kepala Bagian Umum']
  ];
  configs.forEach(function (c) {
    appendRecord_('DB_CORE', 'Config', { key: c[0], value: c[1] });
  });
}
