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

var _PUSH_QUEUE_ = [];
var _CURRENT_PUSH_ACTOR_ID_ = '';

function createNotification_(targetRoles, targetUserId, title, message, targetTab, targetRecordId) {
  try {
    var notifId = 'NTF-' + Date.now() + '-' + Math.floor(Math.random() * 100);
    var createdAt = new Date().toISOString();
    var rolesArr = Array.isArray(targetRoles) ? targetRoles : [];
    var recUserId = targetUserId || '';
    var resolvedTab = targetTab || 'dashboard';
    var resolvedRecId = targetRecordId || '';
    appendRecord_('DB_AUDIT', 'Notifications', {
      notifId: notifId,
      targetRolesJson: JSON.stringify(rolesArr),
      targetUserId: recUserId,
      title: title,
      message: message,
      targetTab: resolvedTab,
      targetRecordId: resolvedRecId,
      isReadByJson: JSON.stringify([]),
      createdAt: createdAt
    });
    _PUSH_QUEUE_.push({
      notifId: notifId,
      targetRoles: rolesArr,
      targetUserId: recUserId,
      excludeUserId: _CURRENT_PUSH_ACTOR_ID_ || '',
      title: String(title || ''),
      message: String(message || ''),
      targetTab: resolvedTab,
      targetRecordId: resolvedRecId,
      createdAt: createdAt
    });
  } catch (e) {}
}

function buildGasConfigObject_() {
  var cfgRows = readTable_('DB_CORE', 'Config');
  var cfgObj = {};
  cfgRows.forEach(function (r) { cfgObj[r.key] = r.value; });

  return {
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
}

function buildBootstrapAgenda_(isPublicOnly) {
  var wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  var todayWib = wibNow.toISOString().slice(0, 10);
  var maxUpcomingDate = new Date(new Date(todayWib + 'T00:00:00Z').getTime() + 7 * 86400000).toISOString().slice(0, 10);
  var rawAgenda = readTable_('DB_OPERATIONAL', 'Agenda');
  if (!isPublicOnly) {
    return rawAgenda;
  }
  return rawAgenda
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
    });
}

function buildBootstrapRestTables_(roles, isPublicOnly) {
  return {
    ruangan: isPublicOnly ? [] : readTable_('DB_CORE', 'Ruangan'),
    kendaraan: isPublicOnly ? [] : readTable_('DB_CORE', 'Kendaraan'),
    peralatan: isPublicOnly ? [] : readTable_('DB_CORE', 'Peralatan'),
    drivers: isPublicOnly ? [] : readTable_('DB_CORE', 'Drivers'),
    peminjaman: isPublicOnly ? [] : readTable_('DB_OPERATIONAL', 'PeminjamanAset'),
    pemeliharaanKendaraan: (roles.indexOf('Admin') !== -1 || roles.indexOf('Pelaksana TURT') !== -1)
      ? readTable_('DB_OPERATIONAL', 'PemeliharaanKendaraan')
      : [],
    sipLaptop: isPublicOnly ? [] : readTable_('DB_OPERATIONAL', 'SipLaptop'),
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
    }).reverse()
  };
}

function getBootstrapCoreSnapshot_(actor) {
  var roles = actor && actor.roles ? actor.roles : ['Sekelik'];
  var isPublicOnly = roles.length === 0 || (roles.length === 1 && roles[0] === 'Sekelik');
  return {
    config: buildGasConfigObject_(),
    unitKerja: readTable_('DB_CORE', 'UnitKerja'),
    kategoriKegiatan: readTable_('DB_CORE', 'KategoriKegiatan'),
    agenda: buildBootstrapAgenda_(isPublicOnly),
    sessionValid: Boolean(actor && !isPublicOnly),
    sessionUser: actor && !isPublicOnly ? actor : null,
    needsAdminSetup: typeof hasInitialAdminSetupPending_ === 'function' ? hasInitialAdminSetupPending_() : false,
    bootstrapStage: 'core',
    lastSyncedAt: new Date().toISOString()
  };
}

function getBootstrapRestSnapshot_(actor) {
  var roles = actor && actor.roles ? actor.roles : ['Sekelik'];
  var isPublicOnly = roles.length === 0 || (roles.length === 1 && roles[0] === 'Sekelik');
  var rest = buildBootstrapRestTables_(roles, isPublicOnly);
  rest.sessionValid = Boolean(actor && !isPublicOnly);
  rest.sessionUser = actor && !isPublicOnly ? actor : null;
  rest.needsAdminSetup = typeof hasInitialAdminSetupPending_ === 'function' ? hasInitialAdminSetupPending_() : false;
  rest.bootstrapStage = 'rest';
  rest.lastSyncedAt = new Date().toISOString();
  return rest;
}

function getBootstrapSnapshot_(actor) {
  var roles = actor && actor.roles ? actor.roles : ['Sekelik'];
  var isPublicOnly = roles.length === 0 || (roles.length === 1 && roles[0] === 'Sekelik');
  var core = {
    config: buildGasConfigObject_(),
    unitKerja: readTable_('DB_CORE', 'UnitKerja'),
    kategoriKegiatan: readTable_('DB_CORE', 'KategoriKegiatan'),
    agenda: buildBootstrapAgenda_(isPublicOnly),
    sessionValid: Boolean(actor && !isPublicOnly),
    sessionUser: actor && !isPublicOnly ? actor : null,
    needsAdminSetup: typeof hasInitialAdminSetupPending_ === 'function' ? hasInitialAdminSetupPending_() : false,
    bootstrapStage: 'full',
    lastSyncedAt: new Date().toISOString()
  };
  return Object.assign({}, core, buildBootstrapRestTables_(roles, isPublicOnly));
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

function readActivePushSubscriptions_() {
  var rows = readTable_('DB_AUDIT', 'PushSubscriptions');
  var result = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var activeVal = r.isActive;
    var isAct = activeVal === true || activeVal === 'true' || activeVal === 'TRUE' || activeVal === 1;
    if (!isAct || !r.endpoint || !r.p256dh || !r.auth) continue;
    var parsedRoles = [];
    try { parsedRoles = JSON.parse(r.rolesJson || '[]'); } catch (e) {}
    result.push({
      subId: String(r.subId || ''),
      userId: String(r.userId || ''),
      unitId: String(r.unitId || ''),
      roles: Array.isArray(parsedRoles) ? parsedRoles : [],
      endpoint: String(r.endpoint || ''),
      p256dh: String(r.p256dh || ''),
      auth: String(r.auth || ''),
      deviceLabel: String(r.deviceLabel || ''),
      isActive: true,
      createdAt: String(r.createdAt || ''),
      updatedAt: String(r.updatedAt || '')
    });
  }
  return result;
}

function savePushSubscription_(actor, payload) {
  if (!actor) throw new Error('Silakan login terlebih dahulu.');
  var endpoint = String((payload && payload.endpoint) || '').trim();
  var p256dh = String((payload && (payload.p256dh || (payload.keys && payload.keys.p256dh))) || '').trim();
  var auth = String((payload && (payload.auth || (payload.keys && payload.keys.auth))) || '').trim();
  if (!endpoint || endpoint.indexOf('https://') !== 0 || !p256dh || !auth) {
    throw new Error('Data langganan Web Push (endpoint HTTPS dan keys) tidak valid.');
  }
  var deviceLabel = String((payload && payload.deviceLabel) || 'Browser/PWA').trim().slice(0, 120);
  var activeRoles = Array.isArray(actor.roles) && actor.roles.length > 0 ? actor.roles : ['Pegawai'];
  var nowIso = new Date().toISOString();
  var rows = readTable_('DB_AUDIT', 'PushSubscriptions');
  var existing = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].endpoint || '') === endpoint) {
      existing = rows[i];
      break;
    }
  }
  if (existing) {
    var upd = updateRecordById_('DB_AUDIT', 'PushSubscriptions', 'subId', existing.subId, {
      userId: actor.userId,
      unitId: actor.unitId || '',
      rolesJson: JSON.stringify(activeRoles),
      p256dh: p256dh,
      auth: auth,
      deviceLabel: deviceLabel,
      isActive: true,
      updatedAt: nowIso
    });
    return {
      subId: upd.subId,
      userId: upd.userId,
      roles: activeRoles,
      isActive: true,
      updatedAt: nowIso
    };
  }
  var rec = {
    subId: 'PSUB-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    userId: actor.userId,
    unitId: actor.unitId || '',
    rolesJson: JSON.stringify(activeRoles),
    endpoint: endpoint,
    p256dh: p256dh,
    auth: auth,
    deviceLabel: deviceLabel,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso
  };
  appendRecord_('DB_AUDIT', 'PushSubscriptions', rec);
  return {
    subId: rec.subId,
    userId: rec.userId,
    roles: activeRoles,
    isActive: true,
    updatedAt: nowIso
  };
}

function deactivatePushSubscription_(actor, payload) {
  var endpoint = String((payload && payload.endpoint) || '').trim();
  if (!endpoint) return false;
  var rows = readTable_('DB_AUDIT', 'PushSubscriptions');
  var changed = false;
  var nowIso = new Date().toISOString();
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (String(r.endpoint || '') !== endpoint) continue;
    if (actor && String(r.userId || '') !== String(actor.userId)) {
      continue;
    }
    updateRecordById_('DB_AUDIT', 'PushSubscriptions', 'subId', r.subId, {
      isActive: false,
      updatedAt: nowIso
    });
    changed = true;
  }
  return changed;
}

function deactivatePushEndpointsBatch_(endpoints) {
  if (!Array.isArray(endpoints) || endpoints.length === 0) return 0;
  var rows = readTable_('DB_AUDIT', 'PushSubscriptions');
  var nowIso = new Date().toISOString();
  var count = 0;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (endpoints.indexOf(String(r.endpoint || '')) !== -1 && (r.isActive === true || r.isActive === 'true' || r.isActive === 1)) {
      updateRecordById_('DB_AUDIT', 'PushSubscriptions', 'subId', r.subId, {
        isActive: false,
        updatedAt: nowIso
      });
      count += 1;
    }
  }
  return count;
}

function collectPendingAgendaReminders_() {
  var wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  var todayWib = wibNow.toISOString().slice(0, 10);
  var tomorrowDt = new Date(new Date(todayWib + 'T00:00:00Z').getTime() + 86400000);
  var tomorrowWib = tomorrowDt.toISOString().slice(0, 10);
  var wibMinutesNow = wibNow.getUTCHours() * 60 + wibNow.getUTCMinutes();

  var agendas = readTable_('DB_OPERATIONAL', 'Agenda');
  var units = readTable_('DB_CORE', 'UnitKerja');
  var sentLogs = readTable_('DB_AUDIT', 'AgendaReminderLog');
  var sentMap = {};
  for (var si = 0; si < sentLogs.length; si++) {
    if (sentLogs[si].remKey) sentMap[String(sentLogs[si].remKey)] = true;
  }

  var unitMap = {};
  for (var ui = 0; ui < units.length; ui++) {
    unitMap[String(units[ui].unitId || '')] = units[ui];
  }

  var items = [];
  var newLogs = [];
  var nowIso = new Date().toISOString();

  for (var i = 0; i < agendas.length; i++) {
    var ag = agendas[i];
    if (!ag || ag.status === 'Dibatalkan' || ag.status === 'Ditunda') continue;
    var agDate = String(ag.tanggal || '').slice(0, 10);
    if (agDate !== todayWib && agDate !== tomorrowWib) continue;

    var unitInfo = unitMap[String(ag.pimpinanId || '')] || unitMap[String(ag.unitId || '')] || null;
    var isEselon1 = (unitInfo && Number(unitInfo.tingkatPimpinan) === 1) ||
      String(ag.pimpinanId || '').indexOf('KANWIL') !== -1 ||
      String(ag.namaPimpinan || '').toLowerCase().indexOf('kepala kantor wilayah') !== -1;

    var targetRoles = isEselon1
      ? ['Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 1']
      : ['Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 2'];
    var unitScopedRoles = isEselon1
      ? []
      : ['Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 2'];
    var scopedUnitIds = [];
    if (ag.unitId) scopedUnitIds.push(String(ag.unitId));
    if (ag.delegasiUnitId) scopedUnitIds.push(String(ag.delegasiUnitId));

    var needsVehicle = ag.butuhMobil === true || ag.butuhMobil === 'true' || Boolean(ag.peminjamanMobilId);
    if (needsVehicle) {
      targetRoles.push('Pelaksana TURT');
    }

    var jamMulai = String(ag.jamMulai || '08:00').slice(0, 5);
    var jamSelesai = String(ag.jamSelesai || '').slice(0, 5);
    var lokasiStr = String(ag.lokasi || '-');

    // 1. Pengingat H-1 pukul 16:00 WIB ke atas
    if (agDate === tomorrowWib && wibMinutesNow >= 16 * 60) {
      var h1Key = String(ag.agendaId) + '_H1';
      if (!sentMap[h1Key]) {
        sentMap[h1Key] = true;
        items.push({
          notifId: 'REM-' + h1Key,
          targetRoles: targetRoles.slice(),
          unitScopedRoles: unitScopedRoles.slice(),
          scopedUnitIds: scopedUnitIds.slice(),
          title: 'Pengingat H-1 Agenda Pimpinan',
          message: 'Besok (' + tomorrowWib + ') ' + jamMulai + ' WIB: ' + ag.judul + ' · ' + lokasiStr + (needsVehicle ? ' (Perlu Armada Dinas)' : ''),
          targetTab: 'dashboard',
          targetRecordId: String(ag.agendaId),
          tag: 'agenda-h1-' + ag.agendaId,
          createdAt: nowIso
        });
        newLogs.push({
          remKey: h1Key,
          agendaId: String(ag.agendaId),
          reminderType: 'H1',
          sentAt: nowIso
        });
      }
    }

    // 2. Pengingat menjelang acara (rentang 30–60 menit, target ~45 menit sebelum jam mulai)
    if (agDate === todayWib) {
      var parts = jamMulai.match(/(\d{1,2})[:.](\d{2})/);
      if (parts) {
        var startMin = Number(parts[1]) * 60 + Number(parts[2]);
        var diffMin = startMin - wibMinutesNow;
        if (diffMin >= 25 && diffMin <= 65) {
          var preKey = String(ag.agendaId) + '_PRE';
          if (!sentMap[preKey]) {
            sentMap[preKey] = true;
            items.push({
              notifId: 'REM-' + preKey,
              targetRoles: targetRoles.slice(),
              unitScopedRoles: unitScopedRoles.slice(),
              scopedUnitIds: scopedUnitIds.slice(),
              title: 'Agenda Pimpinan ' + diffMin + ' Menit Lagi',
              message: jamMulai + (jamSelesai ? '–' + jamSelesai : '') + ' WIB: ' + ag.judul + ' · ' + lokasiStr + (needsVehicle ? ' (Siapkan Armada Dinas)' : ''),
              targetTab: 'dashboard',
              targetRecordId: String(ag.agendaId),
              tag: 'agenda-pre-' + ag.agendaId,
              createdAt: nowIso
            });
            newLogs.push({
              remKey: preKey,
              agendaId: String(ag.agendaId),
              reminderType: 'PRE',
              sentAt: nowIso
            });
          }
        }
      }
    }
  }

  if (newLogs.length > 0) {
    appendRecordsBatch_('DB_AUDIT', 'AgendaReminderLog', newLogs);
  }

  return {
    items: items,
    subscriptions: items.length > 0 ? readActivePushSubscriptions_() : []
  };
}

function runAgendaPushReminderTrigger() {
  var props = PropertiesService.getScriptProperties();
  var endpoint = String(props.getProperty('PUSH_CRON_ENDPOINT') || '').trim();
  var cronSecret = String(props.getProperty('PUSH_CRON_SECRET') || '').trim();
  if (!endpoint) {
    Logger.log('PUSH_CRON_ENDPOINT belum diatur di ScriptProperties GAS.');
    return { skipped: true, reason: 'PUSH_CRON_ENDPOINT_NOT_SET' };
  }
  var bundle = collectPendingAgendaReminders_();
  if (!bundle.items || bundle.items.length === 0) {
    return { ok: true, dispatched: 0 };
  }
  var headers = { 'Content-Type': 'application/json' };
  if (cronSecret) {
    headers.Authorization = 'Bearer ' + cronSecret;
  }
  var res = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    contentType: 'application/json',
    headers: headers,
    payload: JSON.stringify(bundle),
    muteHttpExceptions: true
  });
  var bodyText = res.getContentText();
  Logger.log('Push reminder cron result (' + res.getResponseCode() + '): ' + bodyText);
  try {
    return JSON.parse(bodyText);
  } catch (e) {
    return { statusCode: res.getResponseCode(), body: bodyText };
  }
}
