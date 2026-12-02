/**
 * PINTU v3.0 — Google Apps Script Backend
 * File: 05_WorkflowAndAudit.gs
 * Layanan Audit Trail, Auth Log, In-App Notification, dan Bootstrap Snapshot.
 */

function recordAudit_(actorId, actorName, moduleName, action, targetId, summary) {
  try {
    appendRecord_('DB_AUDIT', 'AuditLog', {
      logId: 'LOG-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorId: actorId || 'SYSTEM',
      actorName: actorName || 'Sistem',
      module: moduleName,
      action: action,
      targetId: targetId || '-',
      summary: summary || ''
    });
  } catch (e) {}
}

function recordAuthLog_(username, event, success, note) {
  try {
    appendRecord_('DB_AUDIT', 'AuthLog', {
      authId: 'AUTH-' + Date.now(),
      timestamp: new Date().toISOString(),
      username: username || '-',
      event: event,
      success: Boolean(success),
      note: note || ''
    });
  } catch (e) {}
}

function createNotification_(targetRoles, targetUserId, title, message, targetTab, targetRecordId) {
  try {
    appendRecord_('DB_AUDIT', 'Notifications', {
      notifId: 'NTF-' + Date.now() + '-' + Math.floor(Math.random() * 100),
      targetRolesJson: JSON.stringify(targetRoles || []),
      targetUserId: targetUserId || '',
      title: title,
      message: message,
      targetTab: targetTab || 'dashboard',
      targetRecordId: targetRecordId || '',
      isReadByJson: JSON.stringify([]),
      createdAt: new Date().toISOString()
    });
  } catch (e) {}
}

function getBootstrapSnapshot_(actor) {
  var roles = actor && actor.roles ? actor.roles : ['Sekelik'];
  var isPublicOnly = roles.length === 0 || (roles.length === 1 && roles[0] === 'Sekelik');
  var wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  var todayWib = wibNow.toISOString().slice(0, 10);
  var maxUpcomingDate = new Date(new Date(todayWib + 'T00:00:00Z').getTime() + 7 * 86400000).toISOString().slice(0, 10);

  var cfgRows = readTable_('DB_CORE', 'Config');
  var cfgObj = {};
  cfgRows.forEach(function (r) { cfgObj[r.key] = r.value; });

  var config = {
    namaAplikasi: cfgObj.namaAplikasi || 'PINTU',
    tagline: cfgObj.tagline || 'Satu Pintu, Semua Terbantu',
    namaInstansi: cfgObj.namaInstansi || 'Kantor Wilayah DJPb Provinsi Lampung',
    namaKementerian: cfgObj.namaKementerian || 'KEMENTERIAN KEUANGAN REPUBLIK INDONESIA',
    namaEselon1: cfgObj.namaEselon1 || 'DIREKTORAT JENDERAL PERBENDAHARAAN',
    alamatKantor: cfgObj.alamatKantor || 'Jl. Cut Meutia No. 23, Bandar Lampung',
    warnaUtama: cfgObj.warnaUtama || '#092653',
    warnaSekunder: cfgObj.warnaSekunder || '#183D6B',
    warnaAksen: cfgObj.warnaAksen || '#D9AA43',
    temaWarna: cfgObj.temaWarna || 'navy-gold',
    gasWebAppUrl: cfgObj.gasWebAppUrl || '',
    modeKoneksi: 'gas',
    pejabatPenandatanganNama: cfgObj.pejabatPenandatanganNama || 'Kepala Bagian Umum',
    pejabatPenandatanganNip: cfgObj.pejabatPenandatanganNip || '-',
    pejabatPenandatanganJabatan: cfgObj.pejabatPenandatanganJabatan || 'Kepala Bagian Umum',
    waContacts: cfgObj.waContactsJson ? JSON.parse(cfgObj.waContactsJson) : [],
    defaultPaguByYear: cfgObj.defaultPaguByYearJson ? JSON.parse(cfgObj.defaultPaguByYearJson) : {},
    versiAplikasi: 'PINTU v3.0'
  };

  var rawAgenda = readTable_('DB_OPERATIONAL', 'Agenda');
  var agendaData = isPublicOnly
    ? rawAgenda
        .filter(function (a) { return a.tanggal >= todayWib && a.tanggal <= maxUpcomingDate; })
        .map(function (a) {
          return Object.assign({}, a, {
            linkMeeting: '',
            linkBahan: '',
            catatanDisposisi: '',
            notulensi: '',
            tindakLanjut: '',
            statusTindakLanjut: '',
            peminjamanMobilId: ''
          });
        })
    : rawAgenda;

  var snapshot = {
    config: config,
    unitKerja: readTable_('DB_CORE', 'UnitKerja'),
    kategoriKegiatan: readTable_('DB_CORE', 'KategoriKegiatan'),
    ruangan: isPublicOnly ? [] : readTable_('DB_CORE', 'Ruangan'),
    kendaraan: isPublicOnly ? [] : readTable_('DB_CORE', 'Kendaraan'),
    peralatan: isPublicOnly ? [] : readTable_('DB_CORE', 'Peralatan'),
    drivers: isPublicOnly ? [] : readTable_('DB_CORE', 'Drivers'),
    agenda: agendaData,
    peminjaman: isPublicOnly ? [] : readTable_('DB_OPERATIONAL', 'PeminjamanAset'),
    pemeliharaanKendaraan: (roles.indexOf('Admin') !== -1 || roles.indexOf('Pelaksana TURT') !== -1)
      ? readTable_('DB_OPERATIONAL', 'PemeliharaanKendaraan')
      : [],
    atkMaster: isPublicOnly ? [] : readTable_('DB_SUPPORT', 'ATKMaster'),
    permintaanAtk: isPublicOnly ? [] : readTable_('DB_SUPPORT', 'PermintaanATK').map(function (r) {
      r.items = JSON.parse(r.itemsJson || '[]');
      return r;
    }),
    rencanaBelanja: isPublicOnly ? [] : readTable_('DB_SUPPORT', 'RencanaBelanja'),
    paguBelanja: isPublicOnly ? [] : readTable_('DB_SUPPORT', 'PaguBelanja'),
    revisiBelanja: isPublicOnly ? [] : readTable_('DB_SUPPORT', 'RevisiBelanja'),
    paguDokumen: isPublicOnly ? [] : readTable_('DB_SUPPORT', 'PaguDokumen'),
    realisasiBelanja: isPublicOnly ? [] : readTable_('DB_SUPPORT', 'RealisasiBelanja'),
    ketidakhadiran: isPublicOnly ? [] : readTable_('DB_KEPEGAWAIAN', 'Ketidakhadiran'),
    penunjukanPlh: isPublicOnly ? [] : readTable_('DB_KEPEGAWAIAN', 'PenunjukanPlh'),
    pengajuanLembur: isPublicOnly ? [] : readTable_('DB_KEPEGAWAIAN', 'PengajuanLembur'),
    dataPegawai: isPublicOnly ? [] : readTable_('DB_KEPEGAWAIAN', 'DataPegawai'),
    rumahDinas: isPublicOnly ? [] : readTable_('DB_RUMDIN', 'RumahDinas'),
    hunianRumdin: isPublicOnly ? [] : readTable_('DB_RUMDIN', 'HunianRumdin'),
    users: roles.indexOf('Admin') !== -1 || roles.indexOf('Pelaksana SDM') !== -1 ? readTable_('DB_CORE', 'Users').map(sanitizeUser_) : [],
    auditLogs: roles.indexOf('Admin') !== -1 ? readTable_('DB_AUDIT', 'AuditLog').slice(-200).reverse() : [],
    authLogs: roles.indexOf('Admin') !== -1 ? readTable_('DB_AUDIT', 'AuthLog').slice(-100).reverse() : [],
    notifications: isPublicOnly ? [] : readTable_('DB_AUDIT', 'Notifications').map(function (n) {
      return {
        notifId: n.notifId,
        targetRoles: JSON.parse(n.targetRolesJson || '[]'),
        targetUserId: n.targetUserId,
        title: n.title,
        message: n.message,
        targetTab: n.targetTab,
        targetRecordId: n.targetRecordId,
        isReadBy: JSON.parse(n.isReadByJson || '[]'),
        createdAt: n.createdAt
      };
    }).reverse(),
    sessionValid: Boolean(actor && !isPublicOnly),
    sessionUser: actor && !isPublicOnly ? actor : null,
    needsAdminSetup: typeof hasInitialAdminSetupPending_ === 'function' ? hasInitialAdminSetupPending_() : false,
    lastSyncedAt: new Date().toISOString()
  };
  return snapshot;
}

function markNotificationsRead_(actor, notifIds) {
  if (!actor) return false;
  var ids = Array.isArray(notifIds) ? notifIds : [];
  var list = readTable_('DB_AUDIT', 'Notifications');
  for (var i = 0; i < list.length; i++) {
    var n = list[i];
    if (ids.length === 0 || ids.indexOf(n.notifId) !== -1) {
      var readBy = [];
      try { readBy = JSON.parse(n.isReadByJson || '[]'); } catch (e) {}
      if (readBy.indexOf(actor.userId) === -1) {
        readBy.push(actor.userId);
        updateRecordById_('DB_AUDIT', 'Notifications', 'notifId', n.notifId, {
          isReadByJson: JSON.stringify(readBy)
        });
      }
    }
  }
  return true;
}
