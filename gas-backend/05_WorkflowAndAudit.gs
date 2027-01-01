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
    portalAplikasi: cfgObj.portalAplikasiJson ? JSON.parse(cfgObj.portalAplikasiJson) : [],
    kinerjaLinks: cfgObj.kinerjaLinksJson ? JSON.parse(cfgObj.kinerjaLinksJson) : [],
    nkoRecords: cfgObj.nkoRecordsJson ? JSON.parse(cfgObj.nkoRecordsJson) : [],
    mtlDamsRecords: cfgObj.mtlDamsRecordsJson ? JSON.parse(cfgObj.mtlDamsRecordsJson) : [],
    mtlDkroRecords: cfgObj.mtlDkroRecordsJson ? JSON.parse(cfgObj.mtlDkroRecordsJson) : [],
    prestasiUnitRecords: cfgObj.prestasiUnitRecordsJson ? JSON.parse(cfgObj.prestasiUnitRecordsJson) : [],
    mediaBeritaRecords: cfgObj.mediaBeritaRecordsJson ? JSON.parse(cfgObj.mediaBeritaRecordsJson) : [],
    kontenRencanaRecords: cfgObj.kontenRencanaRecordsJson ? JSON.parse(cfgObj.kontenRencanaRecordsJson) : [],
    googleAlertsRssFeeds: cfgObj.googleAlertsRssFeedsJson ? JSON.parse(cfgObj.googleAlertsRssFeedsJson) : [],
    mediaAiNarratives: cfgObj.mediaAiNarrativesJson ? JSON.parse(cfgObj.mediaAiNarrativesJson) : {},
    defaultPaguByYear: cfgObj.defaultPaguByYearJson ? JSON.parse(cfgObj.defaultPaguByYearJson) : {},
    versiAplikasi: 'PINTU v3.0'
  };
}

function buildBootstrapAgenda_(isPublicOnly) {
  var wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  var todayWib = wibNow.toISOString().slice(0, 10);
  var maxUpcomingDate = new Date(new Date(todayWib + 'T00:00:00Z').getTime() + 7 * 86400000).toISOString().slice(0, 10);
  var usersList = readTable_('DB_CORE', 'Users');
  var userNameMap = {};
  for (var ui = 0; ui < usersList.length; ui++) {
    if (usersList[ui] && usersList[ui].userId) {
      userNameMap[String(usersList[ui].userId)] = String(usersList[ui].nama || '');
    }
  }
  var rawAgenda = readTable_('DB_OPERATIONAL', 'Agenda').map(function (a) {
    var recName = a.createdByName || userNameMap[String(a.createdBy || '')] || (a.createdBy === 'SYSTEM' ? 'Sistem' : '');
    return recName ? Object.assign({}, a, { createdByName: recName }) : a;
  });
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
    helpdeskSarpras: (roles.indexOf('Pegawai') !== -1 || roles.indexOf('Pimpinan Tingkat 1') !== -1 || roles.indexOf('Pelaksana TURT') !== -1)
      ? readTable_('DB_OPERATIONAL', 'HelpdeskSarpras').slice().reverse()
      : [],
    pengumuman: isPublicOnly ? [] : readPengumumanList_(),
    users: roles.indexOf('Admin') !== -1 || roles.indexOf('Pelaksana SDM dan Kinerja') !== -1 ? readTable_('DB_CORE', 'Users').map(sanitizeUser_) : [],
    auditLogs: roles.indexOf('Admin') !== -1 ? readTable_('DB_AUDIT', 'AuditLog').slice(-200).reverse() : [],
    authLogs: roles.indexOf('Admin') !== -1 ? readTable_('DB_AUDIT', 'AuthLog').slice(-100).reverse() : [],
    notifications: isPublicOnly ? [] : readTable_('DB_AUDIT', 'Notifications').map(function (n) {
      return {
        notifId: n.notifId,
        targetRoles: typeof normalizeRolesList_ === 'function' ? normalizeRolesList_(n.targetRolesJson, []) : JSON.parse(n.targetRolesJson || '[]'),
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

function parseSheetBool_(val, defaultVal) {
  if (val === undefined || val === null || val === '') return Boolean(defaultVal);
  if (typeof val === 'boolean') return val;
  var s = String(val).trim().toUpperCase();
  if (s === 'TRUE' || s === '1' || s === 'YA') return true;
  if (s === 'FALSE' || s === '0' || s === 'TIDAK') return false;
  return Boolean(defaultVal);
}

function readPengumumanList_() {
  return readTable_('DB_OPERATIONAL', 'Pengumuman').slice().reverse().map(function (p) {
    return Object.assign({}, p, {
      disematkan: parseSheetBool_(p.disematkan, false),
      aktif: parseSheetBool_(p.aktif, true),
      kirimNotifikasi: parseSheetBool_(p.kirimNotifikasi, true)
    });
  });
}

function normalizeMtlTextGas_(val) {
  return String(val || '')
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s*-\s*/g, ' ')
    .replace(/[()[\]{}.,:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildUnitMatchTokensGas_(unit) {
  var set = {};
  var out = [];
  function add(raw) {
    var clean = normalizeMtlTextGas_(raw);
    if (clean.length >= 3 && !set[clean]) {
      set[clean] = true;
      out.push(clean);
    }
  }
  add(unit.kodeUnit);
  add(unit.namaUnit);
  var stripped = String(unit.namaUnit || '').replace(/^(bidang|bagian|subbagian|subbidang|seksi)\s+/i, '').trim();
  add(stripped);
  var withoutParens = String(unit.namaUnit || '').replace(/\([^)]*\)/g, '').trim();
  add(withoutParens);
  add(withoutParens.replace(/^(bidang|bagian|subbagian|subbidang|seksi)\s+/i, '').trim());
  var parenMatches = String(unit.namaUnit || '').match(/\(([^)]+)\)/g) || [];
  for (var i = 0; i < parenMatches.length; i++) {
    var inner = parenMatches[i].slice(1, -1).trim();
    add(inner);
    add('bidang ' + inner);
    add('bagian ' + inner);
  }
  out.sort(function (a, b) { return b.length - a.length; });
  return out;
}

function matchUicToUnitGas_(rawUic, tokens) {
  if (!rawUic || !tokens || tokens.length === 0) return false;
  var parts = String(rawUic).split(/[,;/|\n]+/);
  for (var i = 0; i < parts.length; i++) {
    var entry = normalizeMtlTextGas_(parts[i]);
    if (!entry) continue;
    for (var j = 0; j < tokens.length; j++) {
      var token = tokens[j];
      if (entry === token) return true;
      var escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var rx = new RegExp('(^|\\s)' + escaped + '(\\s|$)', 'i');
      if (rx.test(entry)) return true;
    }
  }
  return false;
}

function scopeMtlConfigForActor_(cfgObj, roles, isPublicOnly, actor, unitList) {
  var canViewAllMtl =
    roles.indexOf('Admin') !== -1 ||
    roles.indexOf('Pelaksana SDM dan Kinerja') !== -1 ||
    roles.indexOf('Pimpinan Tingkat 1') !== -1;
  var isPimpinan2 = !canViewAllMtl && roles.indexOf('Pimpinan Tingkat 2') !== -1;
  if (isPublicOnly || (!canViewAllMtl && !isPimpinan2)) {
    cfgObj.mtlDamsRecords = [];
    cfgObj.mtlDkroRecords = [];
    return;
  }
  if (isPimpinan2) {
    var myUnit = null;
    var actorUnitId = actor && actor.unitId ? String(actor.unitId) : '';
    for (var ui = 0; ui < unitList.length; ui++) {
      if (String(unitList[ui].unitId) === actorUnitId) {
        myUnit = unitList[ui];
        break;
      }
    }
    if (!myUnit) {
      cfgObj.mtlDamsRecords = [];
      cfgObj.mtlDkroRecords = [];
      return;
    }
    var tokens = buildUnitMatchTokensGas_(myUnit);
    cfgObj.mtlDamsRecords = (cfgObj.mtlDamsRecords || []).filter(function (r) {
      return matchUicToUnitGas_(r && r.uicUtama, tokens) || matchUicToUnitGas_(r && r.uicPendukung, tokens);
    });
    cfgObj.mtlDkroRecords = (cfgObj.mtlDkroRecords || []).filter(function (r) {
      return matchUicToUnitGas_(r && r.uicUtama, tokens) || matchUicToUnitGas_(r && r.uicPendukung, tokens);
    });
  }
}

function scopeMediaConfigForActor_(cfgObj, roles, isPublicOnly, actor) {
  var canViewMedia =
    !isPublicOnly &&
    (roles.indexOf('Admin') !== -1 ||
      roles.indexOf('Pimpinan Tingkat 1') !== -1 ||
      roles.indexOf('Pimpinan Tingkat 2') !== -1 ||
      roles.indexOf('Pelaksana TURT') !== -1);
  var isSekpim2 = !isPublicOnly && roles.indexOf('Sekretaris Pimpinan Tingkat 2') !== -1;
  if (!canViewMedia) {
    cfgObj.mediaBeritaRecords = [];
    cfgObj.googleAlertsRssFeeds = [];
    cfgObj.mediaAiNarratives = {};
    if (isSekpim2 && actor && actor.userId) {
      var rawList = Array.isArray(cfgObj.kontenRencanaRecords) ? cfgObj.kontenRencanaRecords : [];
      cfgObj.kontenRencanaRecords = rawList.filter(function (k) {
        return k && String(k.pengusulUserId || '') === String(actor.userId);
      });
    } else {
      cfgObj.kontenRencanaRecords = [];
    }
  }
}

function getBootstrapCoreSnapshot_(actor) {
  var roles = actor && actor.roles ? actor.roles : ['Sekelik'];
  var isPublicOnly = roles.length === 0 || (roles.length === 1 && roles[0] === 'Sekelik');
  var canAccessKinerja = roles.indexOf('Admin') !== -1 || roles.indexOf('Pelaksana SDM dan Kinerja') !== -1;
  var canAccessNko =
    roles.indexOf('Admin') !== -1 ||
    roles.indexOf('Pelaksana SDM dan Kinerja') !== -1 ||
    roles.indexOf('Pimpinan Tingkat 1') !== -1 ||
    roles.indexOf('Pimpinan Tingkat 2') !== -1;
  var unitList = readTable_('DB_CORE', 'UnitKerja');
  var cfgObj = buildGasConfigObject_();
  if (isPublicOnly) {
    cfgObj.portalAplikasi = Array.isArray(cfgObj.portalAplikasi)
      ? cfgObj.portalAplikasi.filter(function (app) { return app && app.aktif !== false && Boolean(app.tampilUntukTamu); })
      : [];
  }
  if (!canAccessKinerja) {
    cfgObj.kinerjaLinks = [];
    cfgObj.prestasiUnitRecords = [];
  }
  scopeMtlConfigForActor_(cfgObj, roles, isPublicOnly, actor, unitList);
  scopeMediaConfigForActor_(cfgObj, roles, isPublicOnly, actor);
  if (isPublicOnly || !canAccessNko) {
    cfgObj.nkoRecords = [];
  }
  return {
    config: cfgObj,
    unitKerja: unitList,
    kategoriKegiatan: readTable_('DB_CORE', 'KategoriKegiatan'),
    agenda: buildBootstrapAgenda_(isPublicOnly),
    pengumuman: isPublicOnly ? [] : readPengumumanList_(),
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
  var canAccessKinerja = roles.indexOf('Admin') !== -1 || roles.indexOf('Pelaksana SDM dan Kinerja') !== -1;
  var canAccessNko =
    roles.indexOf('Admin') !== -1 ||
    roles.indexOf('Pelaksana SDM dan Kinerja') !== -1 ||
    roles.indexOf('Pimpinan Tingkat 1') !== -1 ||
    roles.indexOf('Pimpinan Tingkat 2') !== -1;
  var unitListFull = readTable_('DB_CORE', 'UnitKerja');
  var cfgObj = buildGasConfigObject_();
  if (isPublicOnly) {
    cfgObj.portalAplikasi = Array.isArray(cfgObj.portalAplikasi)
      ? cfgObj.portalAplikasi.filter(function (app) { return app && app.aktif !== false && Boolean(app.tampilUntukTamu); })
      : [];
  }
  if (!canAccessKinerja) {
    cfgObj.kinerjaLinks = [];
    cfgObj.prestasiUnitRecords = [];
  }
  scopeMtlConfigForActor_(cfgObj, roles, isPublicOnly, actor, unitListFull);
  scopeMediaConfigForActor_(cfgObj, roles, isPublicOnly, actor);
  if (isPublicOnly || !canAccessNko) {
    cfgObj.nkoRecords = [];
  }
  var core = {
    config: cfgObj,
    unitKerja: unitListFull,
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
    var parsedRoles = typeof normalizeRolesList_ === 'function'
      ? normalizeRolesList_(r.rolesJson, [])
      : (function () { try { return JSON.parse(r.rolesJson || '[]'); } catch (e) { return []; } })();
    var parsedPrefs = { agenda: true, usulan: true, pengumuman: true };
    if (r.prefsJson) {
      try {
        var rawP = JSON.parse(String(r.prefsJson));
        if (rawP && typeof rawP === 'object') {
          parsedPrefs = {
            agenda: typeof rawP.agenda === 'boolean' ? rawP.agenda : true,
            usulan: typeof rawP.usulan === 'boolean' ? rawP.usulan : true,
            pengumuman: typeof rawP.pengumuman === 'boolean' ? rawP.pengumuman : true
          };
        }
      } catch (ePrefs) {}
    }
    result.push({
      subId: String(r.subId || ''),
      userId: String(r.userId || ''),
      unitId: String(r.unitId || ''),
      roles: Array.isArray(parsedRoles) ? parsedRoles : [],
      endpoint: String(r.endpoint || ''),
      p256dh: String(r.p256dh || ''),
      auth: String(r.auth || ''),
      deviceLabel: String(r.deviceLabel || ''),
      prefs: parsedPrefs,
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
  var rawActiveRole = Array.isArray(actor.roles) && actor.roles.length > 0 ? actor.roles[0] : 'Pegawai';
  var activeRole = typeof normalizeRoleName_ === 'function' ? normalizeRoleName_(rawActiveRole) : String(rawActiveRole || 'Pegawai').trim();
  var activeRoles = [activeRole || 'Pegawai'];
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
    var updPatch = {
      userId: actor.userId,
      unitId: actor.unitId || '',
      rolesJson: JSON.stringify(activeRoles),
      p256dh: p256dh,
      auth: auth,
      deviceLabel: deviceLabel,
      isActive: true,
      updatedAt: nowIso
    };
    if (payload && payload.prefs && typeof payload.prefs === 'object') {
      updPatch.prefsJson = JSON.stringify({
        agenda: payload.prefs.agenda !== false,
        usulan: payload.prefs.usulan !== false,
        pengumuman: payload.prefs.pengumuman !== false
      });
    }
    var upd = updateRecordById_('DB_AUDIT', 'PushSubscriptions', 'subId', existing.subId, updPatch);
    return {
      subId: upd.subId,
      userId: upd.userId,
      roles: activeRoles,
      activeRole: activeRoles[0],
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
    activeRole: activeRoles[0],
    isActive: true,
    updatedAt: nowIso
  };
}

function rebindPushEndpointOnAuth_(sessionUser, payload) {
  if (!sessionUser || !payload) return;
  var pushSub = (payload.pushSub && typeof payload.pushSub === 'object') ? payload.pushSub : null;
  var endpoint = String(payload.pushEndpoint || (pushSub && pushSub.endpoint) || '').trim();
  if (!endpoint || endpoint.indexOf('https://') !== 0) return;

  if (pushSub && pushSub.p256dh && pushSub.auth) {
    try {
      savePushSubscription_(sessionUser, {
        endpoint: endpoint,
        p256dh: pushSub.p256dh,
        auth: pushSub.auth,
        deviceLabel: pushSub.deviceLabel
      });
      return;
    } catch (eSave) {}
  }

  var rawActiveRole = Array.isArray(sessionUser.roles) && sessionUser.roles.length > 0 ? sessionUser.roles[0] : 'Pegawai';
  var activeRole = typeof normalizeRoleName_ === 'function' ? normalizeRoleName_(rawActiveRole) : String(rawActiveRole || 'Pegawai').trim();
  var nowIso = new Date().toISOString();
  var rows = readTable_('DB_AUDIT', 'PushSubscriptions');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].endpoint || '') === endpoint) {
      updateRecordById_('DB_AUDIT', 'PushSubscriptions', 'subId', rows[i].subId, {
        userId: sessionUser.userId,
        unitId: sessionUser.unitId || '',
        rolesJson: JSON.stringify([activeRole || 'Pegawai']),
        isActive: true,
        updatedAt: nowIso
      });
      break;
    }
  }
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

  var expiryResult = collectPendingExpiryReminders_(todayWib, sentMap, nowIso);
  for (var ei = 0; ei < expiryResult.items.length; ei++) {
    items.push(expiryResult.items[ei]);
  }
  for (var eli = 0; eli < expiryResult.logs.length; eli++) {
    newLogs.push(expiryResult.logs[eli]);
  }

  var helpdeskResult = collectPendingHelpdeskReminders_(todayWib, sentMap, nowIso);
  for (var hi = 0; hi < helpdeskResult.items.length; hi++) {
    items.push(helpdeskResult.items[hi]);
  }
  for (var hli = 0; hli < helpdeskResult.logs.length; hli++) {
    newLogs.push(helpdeskResult.logs[hli]);
  }

  if (newLogs.length > 0) {
    appendRecordsBatch_('DB_AUDIT', 'AgendaReminderLog', newLogs);
  }

  return {
    items: items,
    subscriptions: items.length > 0 ? readActivePushSubscriptions_() : []
  };
}

function diffDaysIsoGas_(fromIso, toIso) {
  var from = String(fromIso || '').trim().slice(0, 10);
  var to = String(toIso || '').trim().slice(0, 10);
  var re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(from) || !re.test(to)) return null;
  var fp = from.split('-');
  var tp = to.split('-');
  var fromMs = Date.UTC(Number(fp[0]), Number(fp[1]) - 1, Number(fp[2]));
  var toMs = Date.UTC(Number(tp[0]), Number(tp[1]) - 1, Number(tp[2]));
  if (isNaN(fromMs) || isNaN(toMs)) return null;
  return Math.round((toMs - fromMs) / 86400000);
}

function addDaysIsoGas_(isoDate, days) {
  var clean = String(isoDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  var p = clean.split('-');
  var dt = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + days));
  return dt.toISOString().slice(0, 10);
}

function formatExpiryDaysGas_(daysLeft) {
  if (daysLeft < 0) return 'lewat ' + Math.abs(daysLeft) + ' hari';
  if (daysLeft === 0) return 'berakhir hari ini';
  return daysLeft + ' hari lagi';
}

function collectPendingExpiryReminders_(todayWib, sentMap, nowIso) {
  var candidates = [];
  var logs = [];
  var monthKey = todayWib.slice(0, 7);
  var expiryTargetRoles = ['Admin', 'Pelaksana TURT'];

  function enqueueCandidate(cand) {
    if (sentMap[cand.remKey]) return;
    sentMap[cand.remKey] = true;
    candidates.push(cand);
    logs.push({
      remKey: cand.remKey,
      agendaId: cand.targetRecordId,
      reminderType: cand.reminderType,
      sentAt: nowIso
    });
  }

  // 1. SIP Laptop (Aktif <= 30 hari / lewat batas)
  var sipList = readTable_('DB_OPERATIONAL', 'SipLaptop');
  for (var si = 0; si < sipList.length; si++) {
    var sip = sipList[si];
    if (!sip || sip.status !== 'Aktif' || !sip.tanggalBerakhir) continue;
    var sipDays = diffDaysIsoGas_(todayWib, sip.tanggalBerakhir);
    if (sipDays === null || sipDays > 30) continue;
    var sipTier = sipDays < 0 ? ('OVR_' + monthKey) : (sipDays === 0 ? 'D0' : (sipDays <= 7 ? 'S7' : 'M30'));
    var sipStatusTxt = formatExpiryDaysGas_(sipDays);
    var sipLabel = String(sip.namaLaptop || '') + (sip.nomorSip ? ' · ' + sip.nomorSip : '');
    enqueueCandidate({
      remKey: 'EXP_SIP_' + sip.sipId + '_' + sipTier,
      reminderType: 'EXP_SIP',
      urgencyRank: sipDays < 0 ? 0 : (sipDays <= 7 ? 1 : 2),
      sortWeight: sipDays,
      title: 'Pengingat Masa Berlaku · SIP Laptop',
      message: sipLabel + ' (' + sip.namaPeminjam + '): ' + sipStatusTxt + ' (batas ' + String(sip.tanggalBerakhir).slice(0, 10) + ').',
      shortSummary: 'SIP Laptop ' + sip.namaLaptop + ' (' + sipStatusTxt + ')',
      targetTab: 'peminjaman',
      targetRecordId: String(sip.sipId),
      tag: 'exp-sip-' + sip.sipId
    });
  }

  // 2. Rumah Dinas (Aktif <= 45 hari / lewat batas)
  var hunianList = readTable_('DB_RUMDIN', 'HunianRumdin');
  for (var hi = 0; hi < hunianList.length; hi++) {
    var h = hunianList[hi];
    if (!h || h.status !== 'Aktif') continue;
    var expDate = String(h.sipBerlakuSampai || h.tanggalKeluar || '').trim().slice(0, 10);
    var rumdinDays = diffDaysIsoGas_(todayWib, expDate);
    if (rumdinDays === null || rumdinDays > 45) continue;
    var rumdinTier = rumdinDays < 0 ? ('OVR_' + monthKey) : (rumdinDays === 0 ? 'D0' : (rumdinDays <= 7 ? 'S7' : 'M45'));
    var rumdinStatusTxt = formatExpiryDaysGas_(rumdinDays);
    var rumdinLabel = String(h.namaRumah || '') + (h.nomorSip ? ' · ' + h.nomorSip : '');
    enqueueCandidate({
      remKey: 'EXP_RUMDIN_' + h.hunianId + '_' + rumdinTier,
      reminderType: 'EXP_RUMDIN',
      urgencyRank: rumdinDays < 0 ? 0 : (rumdinDays <= 7 ? 1 : 2),
      sortWeight: rumdinDays,
      title: 'Pengingat Masa Berlaku · Rumah Dinas',
      message: rumdinLabel + ' (' + h.namaPenghuni + '): ' + rumdinStatusTxt + ' (s.d. ' + expDate + ').',
      shortSummary: 'Rumah Dinas ' + h.namaRumah + ' (' + rumdinStatusTxt + ')',
      targetTab: 'rumah-dinas',
      targetRecordId: String(h.hunianId),
      tag: 'exp-rumdin-' + h.hunianId
    });
  }

  // 3. Penunjukan Plh/Plt aktif berakhir dalam 0..3 hari
  var plhList = readTable_('DB_KEPEGAWAIAN', 'PenunjukanPlh');
  for (var pi = 0; pi < plhList.length; pi++) {
    var plh = plhList[pi];
    if (!plh || !plh.tanggalMulai || !plh.tanggalSelesai) continue;
    var tglMulai = String(plh.tanggalMulai).slice(0, 10);
    var tglSelesai = String(plh.tanggalSelesai).slice(0, 10);
    if (tglMulai > todayWib) continue;
    var plhDays = diffDaysIsoGas_(todayWib, tglSelesai);
    if (plhDays === null || plhDays < 0 || plhDays > 3) continue;
    var plhTier = plhDays === 0 ? 'D0' : 'S3';
    var plhStatusTxt = formatExpiryDaysGas_(plhDays);
    var plhJenis = String(plh.jenis || 'Plh');
    enqueueCandidate({
      remKey: 'EXP_PLH_' + plh.plhId + '_' + plhTier,
      reminderType: 'EXP_PLH',
      urgencyRank: 1,
      sortWeight: plhDays,
      title: 'Pengingat Masa Berlaku · ' + plhJenis,
      message: plhJenis + ' ' + plh.jabatanDefinitif + ' (' + plh.namaPejabatPlh + '): ' + plhStatusTxt + ' (selesai ' + tglSelesai + ').',
      shortSummary: plhJenis + ' ' + plh.jabatanDefinitif + ' (' + plhStatusTxt + ')',
      targetTab: 'dashboard',
      targetRecordId: String(plh.plhId),
      tag: 'exp-plh-' + plh.plhId
    });
  }

  // 4. Kendaraan Dinas: Servis Berkala (<= 1000 km) & Pajak/KIR (<= 30 hari)
  var vehList = readTable_('DB_CORE', 'Kendaraan');
  var maintLogs = readTable_('DB_OPERATIONAL', 'PemeliharaanKendaraan');
  var loanList = readTable_('DB_OPERATIONAL', 'PeminjamanAset');

  for (var vi = 0; vi < vehList.length; vi++) {
    var veh = vehList[vi];
    var vehLogs = [];
    for (var mi = 0; mi < maintLogs.length; mi++) {
      if (String(maintLogs[mi].kendaraanId) === String(veh.kendaraanId)) {
        vehLogs.push(maintLogs[mi]);
      }
    }
    if (vehLogs.length === 0) continue;
    vehLogs.sort(function (a, b) {
      var ka = String(a.tanggal || '') + String(a.createdAt || '');
      var kb = String(b.tanggal || '') + String(b.createdAt || '');
      return kb < ka ? -1 : (kb > ka ? 1 : 0);
    });

    var latestNextService = null;
    var maxLogKm = 0;
    var latestTax = null;
    for (var li = 0; li < vehLogs.length; li++) {
      var mLog = vehLogs[li];
      var odo = Number(mLog.odometerKm || 0);
      if (odo > maxLogKm) maxLogKm = odo;
      if (!latestNextService && Number(mLog.servisBerikutnyaKm || 0) > 0) {
        latestNextService = mLog;
      }
      if (!latestTax && mLog.jenisKegiatan === 'Pajak / KIR' && /^\d{4}-\d{2}-\d{2}$/.test(String(mLog.tanggal || '').slice(0, 10))) {
        latestTax = mLog;
      }
    }

    if (latestNextService) {
      var targetKm = Number(latestNextService.servisBerikutnyaKm);
      var maxLoanKm = 0;
      for (var lni = 0; lni < loanList.length; lni++) {
        var ln = loanList[lni];
        if (ln.jenisAset === 'Kendaraan' && String(ln.asetId) === String(veh.kendaraanId)) {
          var kmEnd = Number(ln.kmAkhir || 0);
          if (kmEnd > maxLoanKm) maxLoanKm = kmEnd;
        }
      }
      var currentKm = Math.max(maxLogKm, maxLoanKm);
      if (currentKm > 0) {
        var remKm = targetKm - currentKm;
        if (remKm <= 1000) {
          var srvTier = remKm <= 0 ? ('KMOVR_' + monthKey) : (remKm <= 300 ? 'KM300' : 'KM1000');
          var srvTxt = remKm <= 0 ? ('lewat ' + Math.abs(remKm) + ' km') : ('sisa ' + remKm + ' km');
          enqueueCandidate({
            remKey: 'EXP_VEH_SRV_' + veh.kendaraanId + '_' + srvTier,
            reminderType: 'EXP_VEH_SRV',
            urgencyRank: remKm <= 0 ? 0 : (remKm <= 300 ? 1 : 2),
            sortWeight: remKm <= 0 ? -5 : (remKm <= 300 ? 2 : 12),
            title: 'Pengingat Servis Berkala · Kendaraan',
            message: veh.merkJenis + ' (' + veh.nopol + '): ' + srvTxt + ' menuju target ' + targetKm + ' km (odometer ' + currentKm + ' km).',
            shortSummary: 'Servis ' + veh.nopol + ' (' + srvTxt + ')',
            targetTab: 'peminjaman',
            targetRecordId: String(veh.kendaraanId),
            tag: 'exp-veh-srv-' + veh.kendaraanId
          });
        }
      }
    }

    if (latestTax) {
      var nextDue = addDaysIsoGas_(String(latestTax.tanggal).slice(0, 10), 365);
      var taxDays = diffDaysIsoGas_(todayWib, nextDue);
      if (taxDays !== null && taxDays <= 30) {
        var taxTier = taxDays < 0 ? ('OVR_' + monthKey) : (taxDays === 0 ? 'D0' : (taxDays <= 7 ? 'S7' : 'M30'));
        var taxTxt = formatExpiryDaysGas_(taxDays);
        enqueueCandidate({
          remKey: 'EXP_VEH_TAX_' + veh.kendaraanId + '_' + taxTier,
          reminderType: 'EXP_VEH_TAX',
          urgencyRank: taxDays < 0 ? 0 : (taxDays <= 7 ? 1 : 2),
          sortWeight: taxDays,
          title: 'Pengingat Pajak / KIR · Kendaraan',
          message: veh.merkJenis + ' (' + veh.nopol + '): ' + taxTxt + ' (jatuh tempo ' + nextDue + ').',
          shortSummary: 'Pajak/KIR ' + veh.nopol + ' (' + taxTxt + ')',
          targetTab: 'peminjaman',
          targetRecordId: String(veh.kendaraanId),
          tag: 'exp-veh-tax-' + veh.kendaraanId
        });
      }
    }
  }

  if (candidates.length === 0) {
    return { items: [], logs: [] };
  }

  candidates.sort(function (a, b) {
    if (a.urgencyRank !== b.urgencyRank) return a.urgencyRank - b.urgencyRank;
    return a.sortWeight - b.sortWeight;
  });

  if (candidates.length <= 2) {
    var singleItems = [];
    for (var ci = 0; ci < candidates.length; ci++) {
      var c = candidates[ci];
      singleItems.push({
        notifId: 'REM-' + c.remKey,
        targetRoles: expiryTargetRoles.slice(),
        unitScopedRoles: [],
        scopedUnitIds: [],
        title: c.title,
        message: c.message,
        targetTab: c.targetTab,
        targetRecordId: c.targetRecordId,
        tag: c.tag,
        createdAt: nowIso
      });
    }
    return { items: singleItems, logs: logs };
  }

  var preview = candidates[0].shortSummary + '; ' + candidates[1].shortSummary;
  return {
    items: [{
      notifId: 'REM-EXP-BATCH-' + todayWib + '-' + candidates.length,
      targetRoles: expiryTargetRoles.slice(),
      unitScopedRoles: [],
      scopedUnitIds: [],
      title: candidates.length + ' Pengingat Masa Berlaku Dokumen & Kendaraan',
      message: preview + ' (+' + (candidates.length - 2) + ' lainnya). Buka Dasbor untuk rincian.',
      targetTab: 'dashboard',
      targetRecordId: '',
      tag: 'exp-radar-batch-' + todayWib,
      createdAt: nowIso
    }],
    logs: logs
  };
}

function collectPendingHelpdeskReminders_(todayWib, sentMap, nowIso) {
  var candidates = [];
  var logs = [];
  var targetRoles = ['Pelaksana TURT'];

  function enqueueHlpCandidate(cand) {
    if (sentMap[cand.remKey]) return;
    sentMap[cand.remKey] = true;
    candidates.push(cand);
    logs.push({
      remKey: cand.remKey,
      agendaId: cand.targetRecordId,
      reminderType: cand.reminderType,
      sentAt: nowIso
    });
  }

  var hlpList = readTable_('DB_OPERATIONAL', 'HelpdeskSarpras');
  for (var i = 0; i < hlpList.length; i++) {
    var tiket = hlpList[i];
    if (!tiket || !tiket.tiketId) continue;

    if (tiket.status === 'Baru') {
      var isUrgent = tiket.prioritas === 'Darurat' || tiket.prioritas === 'Mendesak';
      var remKey = isUrgent
        ? ('HLP_NEW_URG_' + tiket.tiketId + '_' + todayWib)
        : ('HLP_NEW_' + tiket.tiketId + '_' + todayWib);
      enqueueHlpCandidate({
        remKey: remKey,
        reminderType: 'HLP_NEW',
        urgencyRank: tiket.prioritas === 'Darurat' ? 0 : (tiket.prioritas === 'Mendesak' ? 1 : 2),
        title: 'Pengingat Helpdesk Sarpras (' + tiket.prioritas + ')',
        message: tiket.nomorTiket + ' · ' + tiket.kategori + ' (' + tiket.lokasi + '): ' + tiket.judul + ' — menunggu respon Pelaksana TURT.',
        shortSummary: tiket.nomorTiket + ' (' + tiket.prioritas + ' · ' + tiket.kategori + ')',
        targetRecordId: String(tiket.tiketId),
        tag: 'hlp-rem-' + tiket.tiketId
      });
      continue;
    }

    if ((tiket.status === 'Diproses' || tiket.status === 'Menunggu Suku Cadang') && tiket.estimasiSelesai) {
      var daysLeft = diffDaysIsoGas_(todayWib, tiket.estimasiSelesai);
      if (daysLeft !== null && daysLeft <= 0) {
        var dueTxt = daysLeft < 0 ? ('lewat ' + Math.abs(daysLeft) + ' hari') : 'jatuh tempo hari ini';
        enqueueHlpCandidate({
          remKey: 'HLP_DUE_' + tiket.tiketId + '_' + todayWib,
          reminderType: 'HLP_DUE',
          urgencyRank: daysLeft < 0 ? 0 : 1,
          title: 'Jatuh Tempo Tindak Lanjut Helpdesk',
          message: tiket.nomorTiket + ' · ' + tiket.judul + ' (' + tiket.lokasi + '): estimasi selesai ' + dueTxt + '.',
          shortSummary: tiket.nomorTiket + ' (' + dueTxt + ')',
          targetRecordId: String(tiket.tiketId),
          tag: 'hlp-due-' + tiket.tiketId
        });
      }
    }
  }

  if (candidates.length === 0) {
    return { items: [], logs: [] };
  }

  candidates.sort(function (a, b) {
    return a.urgencyRank - b.urgencyRank;
  });

  if (candidates.length <= 2) {
    var singleItems = [];
    for (var ci = 0; ci < candidates.length; ci++) {
      var c = candidates[ci];
      singleItems.push({
        notifId: 'REM-' + c.remKey,
        targetRoles: targetRoles.slice(),
        unitScopedRoles: [],
        scopedUnitIds: [],
        title: c.title,
        message: c.message,
        targetTab: 'helpdesk-sarpras',
        targetRecordId: c.targetRecordId,
        tag: c.tag,
        createdAt: nowIso
      });
    }
    return { items: singleItems, logs: logs };
  }

  var preview = candidates[0].shortSummary + '; ' + candidates[1].shortSummary;
  return {
    items: [{
      notifId: 'REM-HLP-BATCH-' + todayWib + '-' + candidates.length,
      targetRoles: targetRoles.slice(),
      unitScopedRoles: [],
      scopedUnitIds: [],
      title: candidates.length + ' Tiket Helpdesk Sarpras Perlu Tindak Lanjut',
      message: preview + ' (+' + (candidates.length - 2) + ' lainnya). Buka Helpdesk Sarpras.',
      targetTab: 'helpdesk-sarpras',
      targetRecordId: '',
      tag: 'hlp-batch-' + todayWib,
      createdAt: nowIso
    }],
    logs: logs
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
