/**
 * PINTU v3.0 — Google Apps Script Backend
 * File: 06_Code.gs
 * Entry point Web App (doGet & doPost) dengan otorisasi RBAC terpusat.
 */

var _EMAIL_QUEUE_ = [];
var _SMTP_DISPATCH_AUTHORIZED_ = false;

function jsonResponse_(ok, dataOrError) {
  var payload = ok ? { ok: true, data: dataOrError } : { ok: false, error: String(dataOrError) };
  if (ok && typeof _PUSH_QUEUE_ !== 'undefined' && Array.isArray(_PUSH_QUEUE_) && _PUSH_QUEUE_.length > 0) {
    try {
      var queuedItems = _PUSH_QUEUE_.slice();
      _PUSH_QUEUE_ = [];
      payload._pushDispatch = {
        items: queuedItems,
        subscriptions: typeof readActivePushSubscriptions_ === 'function' ? readActivePushSubscriptions_() : []
      };
    } catch (ePush) {}
  }
  if (ok && _SMTP_DISPATCH_AUTHORIZED_ === true && Array.isArray(_EMAIL_QUEUE_) && _EMAIL_QUEUE_.length > 0) {
    payload._emailDispatch = _EMAIL_QUEUE_.slice();
    _EMAIL_QUEUE_ = [];
  }
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function isValidGasUrlString_(rawUrl) {
  var u = String(rawUrl || '').trim();
  if (!u) return true;
  return /^https:\/\/script\.google\.com\/macros\/s\/[^/\s]+(\/.*)?$/.test(u);
}

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'ping';
    if (action === 'ping') {
      return jsonResponse_(true, {
        app: PINTU_CONFIG.APP_NAME,
        version: PINTU_CONFIG.VERSION,
        instansi: PINTU_CONFIG.INSTANSI,
        timestamp: new Date().toISOString(),
        configured: Boolean(getDbIds_().DB_CORE),
        resetAuditReady: typeof cekKuotaDanIzinEmail === 'function',
        emailBridgeReady: typeof _EMAIL_QUEUE_ !== 'undefined'
      });
    }
    if (action === 'bootstrap' || action === 'bootstrapCore' || action === 'bootstrapRest') {
      var token = e.parameter.token || '';
      var payload = token ? verifySessionToken_(token) : null;
      var actor = null;
      if (payload) {
        var users = readTable_('DB_CORE', 'Users');
        for (var i = 0; i < users.length; i++) {
          if (String(users[i].userId) === String(payload.userId)) {
            var u = sanitizeUser_(users[i]);
            if (u.statusAkun === 'Aktif') {
              if (action !== 'bootstrapRest' && typeof resolveAvatarUrl_ === 'function') {
                u.avatarUrl = resolveAvatarUrl_(users[i].avatarUrl);
              }
              u.availableRoles = (u.roles || []).slice();
              if (payload.roles && payload.roles.length > 0) {
                var scoped = payload.roles.filter(function (r) { return u.roles.indexOf(r) !== -1; });
                if (scoped.length > 0) u.roles = scoped;
              }
              actor = u;
            }
            break;
          }
        }
      }
      if (action === 'bootstrapCore') {
        return jsonResponse_(true, getBootstrapCoreSnapshot_(actor));
      }
      if (action === 'bootstrapRest') {
        return jsonResponse_(true, getBootstrapRestSnapshot_(actor));
      }
      return jsonResponse_(true, getBootstrapSnapshot_(actor));
    }
    return jsonResponse_(false, 'Aksi GET tidak dikenal: ' + action);
  } catch (err) {
    return jsonResponse_(false, err.message || err);
  }
}

function doPost(e) {
  try {
    if (typeof _PUSH_QUEUE_ !== 'undefined') _PUSH_QUEUE_ = [];
    if (typeof _CURRENT_PUSH_ACTOR_ID_ !== 'undefined') _CURRENT_PUSH_ACTOR_ID_ = '';
    _EMAIL_QUEUE_ = [];
    _SMTP_DISPATCH_AUTHORIZED_ = false;
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var ids = getDbIds_();
    if (ids.API_SECRET && !constantTimeEqual_(ids.API_SECRET, body.apiSecret)) {
      return jsonResponse_(false, 'Unauthorized API secret.');
    }
    _SMTP_DISPATCH_AUTHORIZED_ = Boolean(
      ids.API_SECRET &&
      constantTimeEqual_(ids.API_SECRET, body.apiSecret) &&
      body.smtpReady === true
    );

    var action = body.action;
    var payload = body.payload || {};

    // Endpoint Publik (tanpa session token)
    if (action === 'ping') {
      return jsonResponse_(true, {
        app: PINTU_CONFIG.APP_NAME,
        version: PINTU_CONFIG.VERSION,
        instansi: PINTU_CONFIG.INSTANSI,
        timestamp: new Date().toISOString(),
        configured: Boolean(ids.DB_CORE),
        resetAuditReady: typeof cekKuotaDanIzinEmail === 'function',
        emailBridgeReady: typeof _EMAIL_QUEUE_ !== 'undefined'
      });
    }
    if (action === 'logout') {
      if (payload && payload.endpoint && typeof deactivatePushSubscription_ === 'function') {
        try { deactivatePushSubscription_(null, payload); } catch (eDeact) {}
      }
      return jsonResponse_(true, true);
    }
    if (action === 'deactivatePushEndpointsInternal') {
      var propsInt = PropertiesService.getScriptProperties();
      var expectedCron = String(propsInt.getProperty('PUSH_CRON_SECRET') || '');
      var hasServerTrust = Boolean(
        (ids.API_SECRET && constantTimeEqual_(ids.API_SECRET, body.apiSecret)) ||
        (expectedCron && constantTimeEqual_(expectedCron, String(body.cronSecret || '')))
      );
      if (!hasServerTrust) {
        return jsonResponse_(false, 'Unauthorized internal push cleanup.');
      }
      return jsonResponse_(true, deactivatePushEndpointsBatch_(payload.endpoints || []));
    }
    if (action === 'collectAgendaPushReminders') {
      var propsCron = PropertiesService.getScriptProperties();
      var storedCronSec = String(propsCron.getProperty('PUSH_CRON_SECRET') || '');
      var hasCronTrust = Boolean(
        (storedCronSec && constantTimeEqual_(storedCronSec, String(body.cronSecret || ''))) ||
        (ids.API_SECRET && constantTimeEqual_(ids.API_SECRET, body.apiSecret))
      );
      if (!hasCronTrust) {
        return jsonResponse_(false, 'Unauthorized reminder collection.');
      }
      return jsonResponse_(true, collectPendingAgendaReminders_());
    }
    if (action === 'logEmailDeliveryInternal') {
      if (!(ids.API_SECRET && constantTimeEqual_(ids.API_SECRET, body.apiSecret))) {
        return jsonResponse_(false, 'Unauthorized internal email log.');
      }
      var eKind = String(payload.kind || '');
      var eTo = String(payload.to || '').trim().toLowerCase();
      var eSent = Boolean(payload.sent);
      var eErr = String(payload.error || payload.skippedReason || '');
      var eUserId = String(payload.userId || '').trim();
      var eUsername = String(payload.username || eTo || '-').trim();
      var eNama = String(payload.nama || eUsername).trim();
      if (eKind === 'reset_password') {
        if (eSent) {
          createNotification_(['Admin'], '', 'Permintaan Reset Kata Sandi', eNama + ' (' + eTo + ') meminta reset kata sandi. Kode verifikasi telah dikirim via Gmail SMTP.', 'pengaturan', eUserId);
          recordAuthLog_(eUsername, 'RESET_REQUEST', true, 'Kode reset dikirim via Gmail SMTP ke ' + eTo);
          recordAudit_(eUserId || 'SYSTEM', eNama, 'Users', 'RESET_REQUEST', eUserId || '-', 'Kode reset dikirim via Gmail SMTP ke ' + eTo);
        } else {
          if (eUserId) {
            try { updateRecordById_('DB_CORE', 'Users', 'userId', eUserId, { resetCode: '', resetExpiry: '' }); } catch (eClr) {}
          }
          createNotification_(['Admin'], '', 'Gagal Kirim Email Reset Password', 'Permintaan reset ' + eNama + ' (' + eTo + ') gagal dikirim via Gmail SMTP: ' + eErr, 'pengaturan', eUserId);
          recordAuthLog_(eUsername, 'RESET_MAIL_FAILED', false, 'Gagal kirim email reset via Gmail SMTP ke ' + eTo + ': ' + eErr);
          recordAudit_(eUserId || 'SYSTEM', eNama, 'Users', 'RESET_MAIL_FAILED', eUserId || '-', 'Gagal kirim email reset via Gmail SMTP ke ' + eTo + ': ' + eErr);
        }
      } else if (eKind === 'account_approved') {
        if (eSent) {
          recordAuthLog_(eUsername, 'ACCOUNT_APPROVED_MAIL', true, 'Email persetujuan akun terkirim via Gmail SMTP ke ' + eTo);
          recordAudit_(eUserId || 'SYSTEM', eNama, 'Users', 'APPROVE_MAIL_SENT', eUserId || '-', 'Email persetujuan akun terkirim via Gmail SMTP ke ' + eTo);
        } else {
          recordAuthLog_(eUsername, 'ACCOUNT_APPROVED_MAIL_FAILED', false, 'Email persetujuan akun gagal dikirim via Gmail SMTP ke ' + eTo + ': ' + eErr);
          recordAudit_(eUserId || 'SYSTEM', eNama, 'Users', 'APPROVE_MAIL_FAILED', eUserId || '-', 'Email persetujuan akun gagal dikirim via Gmail SMTP ke ' + eTo + ': ' + eErr);
        }
      }
      return jsonResponse_(true, { logged: true });
    }
    if (action === 'claimInitialAdmin') {
      return jsonResponse_(true, claimInitialAdmin_(payload));
    }
    if (action === 'login') {
      return jsonResponse_(true, authenticateUser_(payload.username, payload.password, payload.role, payload));
    }
    if (action === 'loginWithGoogleInternal') {
      if (!(ids.API_SECRET && constantTimeEqual_(ids.API_SECRET, body.apiSecret))) {
        return jsonResponse_(false, 'Unauthorized internal Google auth.');
      }
      return jsonResponse_(true, authenticateGoogleUser_(payload.email, payload));
    }
    if (action === 'register') {
      var safeRegPayload = Object.assign({}, payload || {});
      if (!(ids.API_SECRET && constantTimeEqual_(ids.API_SECRET, body.apiSecret))) {
        delete safeRegPayload.googleVerified;
      }
      return jsonResponse_(true, registerUser_(safeRegPayload));
    }
    if (action === 'requestReset') {
      return jsonResponse_(true, requestPasswordReset_(payload.email));
    }
    if (action === 'confirmReset') {
      return jsonResponse_(true, confirmPasswordReset_(payload.email, payload.code, payload.newPassword));
    }

    var optSession = body.token ? verifySessionToken_(body.token) : null;
    var optActor = null;
    if (optSession) {
      var bootUsers = readTable_('DB_CORE', 'Users');
      for (var bi = 0; bi < bootUsers.length; bi++) {
        if (String(bootUsers[bi].userId) === String(optSession.userId)) {
          var cand = sanitizeUser_(bootUsers[bi]);
          if (cand.statusAkun === 'Aktif') {
            cand._rawAvatarUrl = bootUsers[bi].avatarUrl || '';
            if ((action === 'bootstrap' || action === 'bootstrapCore') && typeof resolveAvatarUrl_ === 'function') {
              cand.avatarUrl = resolveAvatarUrl_(bootUsers[bi].avatarUrl);
            }
            cand.availableRoles = (cand.roles || []).slice();
            if (optSession.roles && optSession.roles.length > 0) {
              var normSessionRoles = typeof normalizeRolesList_ === 'function'
                ? normalizeRolesList_(optSession.roles, [])
                : optSession.roles;
              var optScoped = normSessionRoles.filter(function (r) { return cand.roles.indexOf(r) !== -1; });
              if (optScoped.length > 0) {
                cand.roles = [optScoped[0]];
              } else if (cand.roles && cand.roles.length > 0) {
                cand.roles = [cand.roles[0]];
              }
            } else if (cand.roles && cand.roles.length > 0) {
              cand.roles = [cand.roles[0]];
            }
            optActor = cand;
          }
          break;
        }
      }
    }

    if (action === 'bootstrap' || action === 'bootstrapCore' || action === 'bootstrapRest') {
      if (optActor && optActor._rawAvatarUrl !== undefined) {
        delete optActor._rawAvatarUrl;
      }
      if (action === 'bootstrapCore') {
        return jsonResponse_(true, getBootstrapCoreSnapshot_(optActor));
      }
      if (action === 'bootstrapRest') {
        return jsonResponse_(true, getBootstrapRestSnapshot_(optActor));
      }
      return jsonResponse_(true, getBootstrapSnapshot_(optActor));
    }

    // Endpoint Terautentikasi
    if (!optActor) {
      return jsonResponse_(false, 'Sesi tidak valid atau telah kedaluwarsa. Silakan login kembali.');
    }

    var actor = optActor;
    if (typeof _CURRENT_PUSH_ACTOR_ID_ !== 'undefined') {
      _CURRENT_PUSH_ACTOR_ID_ = String(actor.userId || '');
    }
    var roles = actor.roles || [];
    function requireRoles(allowed) {
      var ok = roles.some(function (r) { return allowed.indexOf(r) !== -1; });
      if (!ok) throw new Error('Akses ditolak. Peran Anda tidak memiliki izin untuk aksi ini.');
    }
    function getSekpim2ScopedUnitId(bypassRoles) {
      var canBypass = roles.some(function (r) { return bypassRoles.indexOf(r) !== -1; });
      if (canBypass) return null;
      if (roles.indexOf('Sekretaris Pimpinan Tingkat 2') === -1) return null;
      var uid = String(actor.unitId || '').trim();
      if (!uid) throw new Error('Akses ditolak: akun Sekretaris Pimpinan Tingkat 2 belum memiliki unit kerja.');
      var uRows = readTable_('DB_CORE', 'UnitKerja');
      var found = null;
      for (var su = 0; su < uRows.length; su++) {
        if (String(uRows[su].unitId) === uid) { found = uRows[su]; break; }
      }
      if (!found) throw new Error('Akses ditolak: unit kerja pada akun Anda tidak ditemukan.');
      return { unitId: uid, unit: found };
    }
    function isAgendaInUnitGas(ag, scope) {
      if (!ag || !scope) return false;
      if (String(ag.unitId || '').trim() !== scope.unitId) return false;
      var agPim = String(ag.pimpinanId || '').trim();
      if (!agPim || agPim === scope.unitId) return true;
      var ownNm = String(scope.unit.namaPimpinan || '').trim().toLowerCase();
      var agNm = String(ag.namaPimpinan || '').trim().toLowerCase();
      return Boolean(ownNm && agNm === ownNm);
    }

    switch (action) {
      case 'getUserRoles':
        return jsonResponse_(true, getUserRolesByActor_(actor, payload.username));

      case 'switchRole':
        return jsonResponse_(
          true,
          typeof switchUserRole_ === 'function'
            ? switchUserRole_(actor.userId, payload.role, payload)
            : executeSwitchRoleFallback_(actor.userId, payload.role)
        );

      case 'updateProfile':
        var allProfUsers = readTable_('DB_CORE', 'Users');
        var rawProfUser = null;
        for (var pui = 0; pui < allProfUsers.length; pui++) {
          if (String(allProfUsers[pui].userId) === String(actor.userId)) {
            rawProfUser = allProfUsers[pui];
            break;
          }
        }
        if (!rawProfUser) {
          throw new Error('Pengguna tidak ditemukan.');
        }

        var profUpd = {};
        var profChanged = [];
        var profAuthChanges = [];

        if (payload.username !== undefined) {
          var nextUsername = String(payload.username === null ? '' : payload.username).trim().toLowerCase();
          if (!/^[a-z0-9._-]{3,40}$/.test(nextUsername)) {
            throw new Error('Username hanya boleh berisi huruf kecil, angka, titik, garis bawah, atau tanda hubung (3–40 karakter).');
          }
          for (var puj = 0; puj < allProfUsers.length; puj++) {
            if (
              String(allProfUsers[puj].userId) !== String(actor.userId) &&
              String(allProfUsers[puj].username || '').trim().toLowerCase() === nextUsername
            ) {
              throw new Error('Username sudah digunakan oleh akun lain.');
            }
          }
          var prevUsername = String(rawProfUser.username || '').trim().toLowerCase();
          if (nextUsername !== prevUsername) {
            profUpd.username = nextUsername;
            profChanged.push('username');
            profAuthChanges.push('username: ' + (prevUsername || '-') + ' → ' + nextUsername);
          }
        }

        if (payload.email !== undefined) {
          var nextEmail = String(payload.email === null ? '' : payload.email).trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
            throw new Error('Format email tidak valid.');
          }
          for (var puk = 0; puk < allProfUsers.length; puk++) {
            if (
              String(allProfUsers[puk].userId) !== String(actor.userId) &&
              String(allProfUsers[puk].email || '').trim().toLowerCase() === nextEmail
            ) {
              throw new Error('Email sudah digunakan oleh akun lain.');
            }
          }
          var prevEmail = String(rawProfUser.email || '').trim().toLowerCase();
          if (nextEmail !== prevEmail) {
            profUpd.email = nextEmail;
            profChanged.push('email');
            profAuthChanges.push('email: ' + (prevEmail || '-') + ' → ' + nextEmail);
          }
        }

        if (payload.noWa !== undefined) {
          var rawProfWa = String(payload.noWa === null ? '' : payload.noWa).trim();
          var nextProfWa = '';
          if (rawProfWa) {
            var cleanedProfWa = rawProfWa.replace(/[\s\-()+]/g, '');
            if (!/^\d{8,16}$/.test(cleanedProfWa)) {
              throw new Error('Nomor WhatsApp harus berisi 8–16 digit angka.');
            }
            nextProfWa = cleanedProfWa;
          }
          var prevProfWa = String(rawProfUser.noWa === undefined || rawProfUser.noWa === null ? '' : rawProfUser.noWa).trim();
          if (nextProfWa !== prevProfWa) {
            profUpd.noWa = nextProfWa;
            profChanged.push('nomor WhatsApp');
          }
        }

        if (payload.avatarUrl !== undefined) {
          var rawProfAvatar = String(payload.avatarUrl || '').trim();
          var nextProfAvatar = '';
          if (!rawProfAvatar) {
            nextProfAvatar = '';
          } else if (rawProfAvatar.indexOf('data:image/') === 0) {
            if (!/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rawProfAvatar)) {
              throw new Error('Format gambar profil tidak valid. Gunakan JPG, PNG, WebP, atau GIF.');
            }
            if (rawProfAvatar.length <= 45000) {
              nextProfAvatar = rawProfAvatar;
            } else {
              var pAvExt = rawProfAvatar.indexOf('data:image/webp') === 0 ? '.webp' : '.jpg';
              var pAvId = savePrivateDriveFile_(rawProfAvatar, 'avatar_' + actor.userId + pAvExt, 'FotoProfil');
              nextProfAvatar = pAvId ? ('drive:' + pAvId) : '';
            }
          } else if (
            rawProfAvatar.indexOf('https://') === 0 ||
            rawProfAvatar.indexOf('http://') === 0 ||
            (rawProfAvatar.indexOf('/') === 0 && rawProfAvatar.indexOf('//') !== 0) ||
            rawProfAvatar.indexOf('drive:') === 0
          ) {
            nextProfAvatar = rawProfAvatar;
          } else {
            throw new Error('Format foto profil tidak valid. Gunakan gambar JPG, PNG, atau WebP.');
          }
          if (nextProfAvatar !== String(rawProfUser.avatarUrl || '')) {
            profUpd.avatarUrl = nextProfAvatar;
            profChanged.push('foto profil');
          }
        }

        var updatedProf = profChanged.length > 0
          ? updateRecordById_('DB_CORE', 'Users', 'userId', actor.userId, profUpd)
          : rawProfUser;
        var sanitizedProf = sanitizeUser_(updatedProf);
        sanitizedProf.avatarUrl = typeof resolveAvatarUrl_ === 'function' ? resolveAvatarUrl_(updatedProf.avatarUrl) : sanitizedProf.avatarUrl;
        sanitizedProf.availableRoles = actor.availableRoles ? actor.availableRoles.slice() : sanitizedProf.roles.slice();
        sanitizedProf.roles = roles.slice();
        if (profChanged.length > 0) {
          recordAudit_(actor.userId, sanitizedProf.nama || actor.nama, 'Profil', 'UPDATE', actor.userId, 'Pembaruan profil mandiri: ' + profChanged.join(', '));
          if (profAuthChanges.length > 0) {
            recordAuthLog_(sanitizedProf.username, 'PROFILE_UPDATE', true, 'Perubahan ' + profAuthChanges.join('; '));
          }
        }
        return jsonResponse_(true, sanitizedProf);

      case 'changePassword':
        var oldPass = String(payload.oldPassword || '');
        var newPass = String(payload.newPassword || '');
        if (newPass.length < 6) {
          return jsonResponse_(false, 'Kata sandi baru minimal 6 karakter.');
        }
        var allPassUsers = readTable_('DB_CORE', 'Users');
        var rawPassUser = null;
        for (var pi0 = 0; pi0 < allPassUsers.length; pi0++) {
          if (String(allPassUsers[pi0].userId) === String(actor.userId)) {
            rawPassUser = allPassUsers[pi0];
            break;
          }
        }
        if (!rawPassUser || !verifyPasswordKdf_(oldPass, rawPassUser.salt, rawPassUser.passwordHash)) {
          return jsonResponse_(false, 'Kata sandi lama tidak sesuai.');
        }
        var nextSalt = generateRandomHex_(16);
        updateRecordById_('DB_CORE', 'Users', 'userId', actor.userId, {
          salt: nextSalt,
          passwordHash: hashPasswordKdf_(newPass, nextSalt)
        });
        recordAuthLog_(actor.username, 'CHANGE_PASSWORD', true, 'Pengguna mengganti kata sandi');
        return jsonResponse_(true, true);

      case 'saveAgenda':
        requireRoles(['Admin', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2']);
        return jsonResponse_(true, saveAgendaWithValidation_(actor, payload));

      case 'duplicateAgendaTomorrow':
        requireRoles(['Admin', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2']);
        var agdSrcList = readTable_('DB_OPERATIONAL', 'Agenda');
        var agdSrc = null;
        for (var ai = 0; ai < agdSrcList.length; ai++) {
          if (String(agdSrcList[ai].agendaId) === String(payload.agendaId)) { agdSrc = agdSrcList[ai]; break; }
        }
        if (!agdSrc) throw new Error('Agenda sumber tidak ditemukan.');
        var dupScope = getSekpim2ScopedUnitId(['Admin', 'Sekretaris Pimpinan Tingkat 1']);
        if (dupScope && !isAgendaInUnitGas(agdSrc, dupScope)) {
          throw new Error('Akses ditolak: Anda hanya dapat menduplikasi agenda bagian/bidang Anda sendiri.');
        }
        var dtNext = new Date(agdSrc.tanggal + 'T00:00:00Z');
        dtNext.setUTCDate(dtNext.getUTCDate() + 1);
        var nextDateStr = dtNext.toISOString().slice(0, 10);
        var dupPayload = Object.assign({}, agdSrc, {
          agendaId: undefined,
          tanggal: nextDateStr,
          tanggalMulai: nextDateStr,
          tanggalSelesai: nextDateStr,
          butuhMobil: false
        });
        return jsonResponse_(true, saveAgendaWithValidation_(actor, dupPayload));

      case 'updateAgendaStatus':
        requireRoles(['Admin', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2']);
        var updAgScope = getSekpim2ScopedUnitId(['Admin', 'Sekretaris Pimpinan Tingkat 1', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2']);
        var vehActionGas = String(payload.vehicleAction || 'keep').trim();
        var isDelUpdGas = Boolean(payload.updates && ('delegasiUnitId' in payload.updates || 'delegasiNama' in payload.updates));
        var needAgRowGas = Boolean(updAgScope || (payload.updates && 'status' in payload.updates) || isDelUpdGas || vehActionGas === 'change' || vehActionGas === 'cancel');
        var agRowsUpd = needAgRowGas ? readTable_('DB_OPERATIONAL', 'Agenda') : [];
        var agTargetUpd = null;
        var prevAgStatus = '';
        if (needAgRowGas) {
          for (var uai = 0; uai < agRowsUpd.length; uai++) {
            if (String(agRowsUpd[uai].agendaId) === String(payload.agendaId)) { agTargetUpd = agRowsUpd[uai]; break; }
          }
          if (!agTargetUpd) throw new Error('Agenda tidak ditemukan.');
          if (updAgScope && !isAgendaInUnitGas(agTargetUpd, updAgScope)) {
            throw new Error('Akses ditolak: Anda hanya dapat memperbarui agenda bagian/bidang Anda sendiri.');
          }
          prevAgStatus = String(agTargetUpd.status || '');
        }
        if (isDelUpdGas || vehActionGas === 'change' || vehActionGas === 'cancel') {
          requireRoles(['Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 1', 'Admin']);
          var allUnitsTier = readTable_('DB_CORE', 'UnitKerja');
          var allUsersTier = readTable_('DB_CORE', 'Users');
          var tier1UnitMap = {};
          var tier1UserMap = {};
          var tier1NameMap = {};
          for (var t1u = 0; t1u < allUnitsTier.length; t1u++) {
            if (Number(allUnitsTier[t1u].tingkatPimpinan) === 1) {
              tier1UnitMap[String(allUnitsTier[t1u].unitId)] = true;
              tier1NameMap[String(allUnitsTier[t1u].namaPimpinan || '').trim().toLowerCase()] = true;
            }
          }
          for (var t1p = 0; t1p < allUsersTier.length; t1p++) {
            var pRoles = [];
            try { pRoles = JSON.parse(allUsersTier[t1p].rolesJson || '[]'); } catch (e) {}
            if (pRoles.indexOf('Pimpinan Tingkat 1') !== -1) {
              tier1UserMap[String(allUsersTier[t1p].userId)] = true;
              tier1NameMap[String(allUsersTier[t1p].nama || '').trim().toLowerCase()] = true;
            }
          }
          var isTier1AgGas = Boolean(
            tier1UnitMap[String(agTargetUpd.pimpinanId)] ||
            tier1UserMap[String(agTargetUpd.pimpinanId)] ||
            tier1NameMap[String(agTargetUpd.namaPimpinan || '').trim().toLowerCase()]
          );
          if (!isTier1AgGas) {
            throw new Error('Delegasi hanya dapat dilakukan pada agenda yang dipimpin langsung oleh Pimpinan Tingkat 1.');
          }
        }

        var vehSummaryGas = '';
        var vehNoteGas = String(payload.vehicleNote || '').trim();
        var noteSuffixGas = vehNoteGas ? (' (Catatan: ' + vehNoteGas + ')') : '';
        var delLabelGas = String(
          (payload.updates && (payload.updates.delegasiNama || payload.updates.delegasiUnitId)) ||
          (agTargetUpd && (agTargetUpd.delegasiNama || agTargetUpd.delegasiUnitId)) ||
          'Pimpinan Tingkat 2'
        ).trim();

        var syncVehStatusGas = function (vehIdTarget, loansList) {
          if (!vehIdTarget) return;
          try {
            var hasActV = loansList.some(function (ln) {
              return ln.jenisAset === 'Kendaraan' &&
                String(ln.asetId) === String(vehIdTarget) &&
                (ln.status === 'Disetujui' || ln.status === 'Digunakan');
            });
            var kRows = readTable_('DB_CORE', 'Kendaraan');
            for (var ki = 0; ki < kRows.length; ki++) {
              if (String(kRows[ki].kendaraanId) === String(vehIdTarget) && kRows[ki].status !== 'Perawatan') {
                var nextVSt = hasActV ? 'Digunakan' : 'Tersedia';
                if (kRows[ki].status !== nextVSt) {
                  updateRecordById_('DB_CORE', 'Kendaraan', 'kendaraanId', kRows[ki].kendaraanId, { status: nextVSt });
                }
                break;
              }
            }
          } catch (eSyncV) {}
        };

        var syncDrvStatusGas = function (drvIdTarget, loansList) {
          if (!drvIdTarget) return;
          try {
            var hasActD = loansList.some(function (ln) {
              return String(ln.driverId || '') === String(drvIdTarget) &&
                (ln.status === 'Disetujui' || ln.status === 'Digunakan');
            });
            var dRows = readTable_('DB_CORE', 'Drivers');
            for (var di2 = 0; di2 < dRows.length; di2++) {
              if (String(dRows[di2].driverId) === String(drvIdTarget) && dRows[di2].status !== 'Izin') {
                var nextDSt = hasActD ? 'Bertugas' : 'Siaga';
                if (dRows[di2].status !== nextDSt) {
                  updateRecordById_('DB_CORE', 'Drivers', 'driverId', dRows[di2].driverId, { status: nextDSt });
                }
                break;
              }
            }
          } catch (eSyncD) {}
        };

        if (vehActionGas === 'cancel' || vehActionGas === 'change') {
          var linkedPinjamId = String((agTargetUpd && agTargetUpd.peminjamanMobilId) || '').trim();
          if (!linkedPinjamId) {
            throw new Error('Agenda ini tidak memiliki peminjaman kendaraan terkait.');
          }
          var allLoansGas = readTable_('DB_OPERATIONAL', 'PeminjamanAset');
          var linkedLoanGas = null;
          for (var lgi = 0; lgi < allLoansGas.length; lgi++) {
            if (String(allLoansGas[lgi].pinjamId) === linkedPinjamId && allLoansGas[lgi].jenisAset === 'Kendaraan') {
              linkedLoanGas = allLoansGas[lgi];
              break;
            }
          }
          if (!linkedLoanGas) {
            throw new Error('Data peminjaman kendaraan terkait tidak ditemukan.');
          }
          if (linkedLoanGas.status === 'Ditolak' || linkedLoanGas.status === 'Dibatalkan' || linkedLoanGas.status === 'Selesai') {
            throw new Error('Peminjaman kendaraan sudah berstatus ' + linkedLoanGas.status + ' dan tidak dapat diubah.');
          }

          if (vehActionGas === 'cancel') {
            var oldVIdC = String(linkedLoanGas.asetId || '');
            var oldVNameC = String(linkedLoanGas.namaAset || '');
            var oldDIdC = String(linkedLoanGas.driverId || '');
            var oldDNameC = String(linkedLoanGas.namaDriver || '');
            var cancelNoteGas = 'Dibatalkan oleh ' + actor.nama + ' saat delegasi agenda "' + agTargetUpd.judul + '" ke ' + delLabelGas + noteSuffixGas + '.';
            var nextCatC = linkedLoanGas.catatanApprover ? (linkedLoanGas.catatanApprover + ' | ' + cancelNoteGas) : cancelNoteGas;

            updateRecordById_('DB_OPERATIONAL', 'PeminjamanAset', 'pinjamId', linkedPinjamId, {
              status: 'Dibatalkan',
              driverId: '',
              namaDriver: '',
              catatanApprover: nextCatC
            });

            for (var sgi = 0; sgi < agRowsUpd.length; sgi++) {
              if (String(agRowsUpd[sgi].peminjamanMobilId || '') === linkedPinjamId) {
                updateRecordById_('DB_OPERATIONAL', 'Agenda', 'agendaId', agRowsUpd[sgi].agendaId, {
                  butuhMobil: false,
                  peminjamanMobilId: ''
                });
              }
            }

            var loansAfterC = readTable_('DB_OPERATIONAL', 'PeminjamanAset');
            syncVehStatusGas(oldVIdC, loansAfterC);
            syncDrvStatusGas(oldDIdC, loansAfterC);

            var drvTagGas = oldDNameC ? (' (supir sebelumnya: ' + oldDNameC + ')') : '';
            createNotification_(
              ['Pelaksana TURT', 'Admin'],
              '',
              'Pembatalan Kendaraan (Delegasi)',
              actor.nama + ' membatalkan peminjaman ' + oldVNameC + drvTagGas + ' pada ' + linkedLoanGas.tanggalMulai + ' (' + linkedLoanGas.jamMulai + '–' + linkedLoanGas.jamSelesai + ' WIB) karena agenda "' + agTargetUpd.judul + '" didelegasikan ke ' + delLabelGas + noteSuffixGas + '.',
              'peminjaman',
              linkedPinjamId
            );
            recordAudit_(actor.userId, actor.nama, 'PeminjamanAset', 'UPDATE', linkedPinjamId, 'Batalkan ' + oldVNameC + ' saat delegasi agenda ' + agTargetUpd.judul + ' ke ' + delLabelGas);
            vehSummaryGas = ' | Batal kendaraan: ' + oldVNameC;
          } else {
            var newKIdGas = String(payload.newKendaraanId || '').trim();
            if (!newKIdGas) {
              throw new Error('Pilih kendaraan dinas pengganti.');
            }
            if (newKIdGas === String(linkedLoanGas.asetId)) {
              throw new Error('Kendaraan pengganti sama dengan kendaraan saat ini.');
            }
            var vehRowsSwap = readTable_('DB_CORE', 'Kendaraan');
            var newVehGas = null;
            for (var vsw = 0; vsw < vehRowsSwap.length; vsw++) {
              if (String(vehRowsSwap[vsw].kendaraanId) === newKIdGas) {
                newVehGas = vehRowsSwap[vsw];
                break;
              }
            }
            if (!newVehGas) {
              throw new Error('Kendaraan pengganti tidak ditemukan.');
            }
            if (newVehGas.status === 'Perawatan') {
              throw new Error(newVehGas.merkJenis + ' (' + newVehGas.nopol + ') sedang dalam status Perawatan.');
            }
            for (var ov = 0; ov < allLoansGas.length; ov++) {
              var lnChk = allLoansGas[ov];
              if (String(lnChk.pinjamId) === linkedPinjamId) continue;
              if (lnChk.jenisAset !== 'Kendaraan' || String(lnChk.asetId) !== newKIdGas) continue;
              if (lnChk.status === 'Ditolak' || lnChk.status === 'Dibatalkan' || lnChk.status === 'Selesai') continue;
              var dOv = linkedLoanGas.tanggalMulai <= lnChk.tanggalSelesai && linkedLoanGas.tanggalSelesai >= lnChk.tanggalMulai;
              if (dOv && timeOverlaps_(linkedLoanGas.jamMulai, linkedLoanGas.jamSelesai, lnChk.jamMulai, lnChk.jamSelesai)) {
                throw new Error(newVehGas.merkJenis + ' (' + newVehGas.nopol + ') bentrok jadwal peminjaman (' + lnChk.tanggalMulai + ' ' + lnChk.jamMulai + '–' + lnChk.jamSelesai + ').');
              }
            }
            var oldVIdS = String(linkedLoanGas.asetId || '');
            var oldVNameS = String(linkedLoanGas.namaAset || '');
            var newVNameS = newVehGas.merkJenis + ' (' + newVehGas.nopol + ')';
            var swapNoteGas = 'Unit diganti dari ' + oldVNameS + ' ke ' + newVNameS + ' oleh ' + actor.nama + ' saat delegasi agenda "' + agTargetUpd.judul + '" ke ' + delLabelGas + noteSuffixGas + '.';
            var nextCatS = linkedLoanGas.catatanApprover ? (linkedLoanGas.catatanApprover + ' | ' + swapNoteGas) : swapNoteGas;

            updateRecordById_('DB_OPERATIONAL', 'PeminjamanAset', 'pinjamId', linkedPinjamId, {
              asetId: newVehGas.kendaraanId,
              namaAset: newVNameS,
              catatanApprover: nextCatS
            });

            var loansAfterS = readTable_('DB_OPERATIONAL', 'PeminjamanAset');
            syncVehStatusGas(oldVIdS, loansAfterS);
            syncVehStatusGas(newVehGas.kendaraanId, loansAfterS);

            createNotification_(
              ['Pelaksana TURT', 'Admin'],
              '',
              'Penggantian Kendaraan (Delegasi)',
              actor.nama + ' mengganti kendaraan agenda "' + agTargetUpd.judul + '" (' + linkedLoanGas.tanggalMulai + ', ' + linkedLoanGas.jamMulai + '–' + linkedLoanGas.jamSelesai + ' WIB) dari ' + oldVNameS + ' ke ' + newVNameS + ' karena delegasi ke ' + delLabelGas + noteSuffixGas + '. Mohon penyesuaian supir bila diperlukan.',
              'peminjaman',
              linkedPinjamId
            );
            recordAudit_(actor.userId, actor.nama, 'PeminjamanAset', 'UPDATE', linkedPinjamId, 'Ganti kendaraan dari ' + oldVNameS + ' ke ' + newVNameS + ' saat delegasi agenda ' + agTargetUpd.judul + ' ke ' + delLabelGas);
            vehSummaryGas = ' | Ganti kendaraan: ' + oldVNameS + ' → ' + newVNameS;
          }
        }

        var updatedAgd = updateRecordById_('DB_OPERATIONAL', 'Agenda', 'agendaId', payload.agendaId, payload.updates);
        if (payload.updates && 'status' in payload.updates && updatedAgd && updatedAgd.status && String(updatedAgd.status) !== prevAgStatus) {
          var stAgTitle = 'Status Agenda: ' + updatedAgd.status;
          var stAgMsg = '"' + (updatedAgd.judul || payload.agendaId) + '" (' + (updatedAgd.tanggal || '') + ', ' + (updatedAgd.jamMulai || '') + '–' + (updatedAgd.jamSelesai || '') + ' WIB) diubah dari ' + (prevAgStatus || '-') + ' menjadi ' + updatedAgd.status + '.';
          createNotification_(['Sekretaris Pimpinan Tingkat 1', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Pegawai'], '', stAgTitle, stAgMsg, 'dashboard', updatedAgd.agendaId);
        }
        if (payload.updates && payload.updates.delegasiUnitId) {
          var delUnitId = String(payload.updates.delegasiUnitId).trim();
          var allUnits = readTable_('DB_CORE', 'UnitKerja');
          var delUnit = null;
          for (var ui = 0; ui < allUnits.length; ui++) {
            if (allUnits[ui].unitId === delUnitId) { delUnit = allUnits[ui]; break; }
          }
          var allUsers = readTable_('DB_CORE', 'Users');
          var delTitle = 'Delegasi Kehadiran Agenda';
          var delMsg = actor.nama + ' mendelegasikan agenda "' + (updatedAgd.judul || payload.agendaId) + '" (' + (updatedAgd.tanggal || '') + ', ' + (updatedAgd.jamMulai || '') + '–' + (updatedAgd.jamSelesai || '') + ' WIB) kepada ' + (updatedAgd.delegasiNama || delUnitId) + '.' + vehSummaryGas;
          var matchedRecipients = allUsers.filter(function (u) {
            var uRoles = [];
            try { uRoles = JSON.parse(u.rolesJson || '[]'); } catch (e) {}
            if (uRoles.indexOf('Pimpinan Tingkat 2') === -1) return false;
            return u.unitId === delUnitId || (delUnit && String(u.nama || '').trim().toLowerCase() === String(delUnit.namaPimpinan || '').trim().toLowerCase());
          });
          if (matchedRecipients.length > 0) {
            matchedRecipients.forEach(function (rec) {
              createNotification_([], rec.userId, delTitle, delMsg, 'dashboard', updatedAgd.agendaId);
            });
          } else {
            createNotification_(['Pimpinan Tingkat 2'], '', delTitle, delMsg, 'dashboard', updatedAgd.agendaId);
          }
        }
        recordAudit_(actor.userId, actor.nama, 'Agenda', 'UPDATE', payload.agendaId, 'Pembaruan agenda' + vehSummaryGas);
        return jsonResponse_(true, updatedAgd);

      case 'deleteAgenda':
        requireRoles(['Admin', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2']);
        var delAgScope = getSekpim2ScopedUnitId(['Admin', 'Sekretaris Pimpinan Tingkat 1']);
        if (delAgScope) {
          var agRowsDel = readTable_('DB_OPERATIONAL', 'Agenda');
          var agTargetDel = null;
          for (var dai = 0; dai < agRowsDel.length; dai++) {
            if (String(agRowsDel[dai].agendaId) === String(payload.agendaId)) { agTargetDel = agRowsDel[dai]; break; }
          }
          if (!agTargetDel) throw new Error('Agenda tidak ditemukan.');
          if (!isAgendaInUnitGas(agTargetDel, delAgScope)) {
            throw new Error('Akses ditolak: Anda hanya dapat menghapus agenda bagian/bidang Anda sendiri.');
          }
        }
        deleteRecordById_('DB_OPERATIONAL', 'Agenda', 'agendaId', payload.agendaId);
        recordAudit_(actor.userId, actor.nama, 'Agenda', 'DELETE', payload.agendaId, 'Hapus agenda');
        return jsonResponse_(true, true);

      case 'createLoan':
        requireRoles(['Admin', 'Pegawai', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2', 'Pelaksana TURT']);
        return jsonResponse_(true, saveLoanWithValidation_(actor, payload));

      case 'approveLoan':
        requireRoles(['Pelaksana TURT']);
        var loanUpdates = Object.assign({}, payload.updates || {}, { approverId: actor.userId, namaApprover: actor.nama });
        var existingLoansBefore = readTable_('DB_OPERATIONAL', 'PeminjamanAset');
        var prevDriverIdGas = '';
        for (var pbi = 0; pbi < existingLoansBefore.length; pbi++) {
          if (String(existingLoansBefore[pbi].pinjamId) === String(payload.pinjamId)) {
            prevDriverIdGas = String(existingLoansBefore[pbi].driverId || '');
            break;
          }
        }
        if (loanUpdates.driverId !== undefined) {
          var cleanDriverIdGas = String(loanUpdates.driverId || '').trim();
          if (!cleanDriverIdGas) {
            loanUpdates.driverId = '';
            loanUpdates.namaDriver = '';
          } else {
            loanUpdates.driverId = cleanDriverIdGas;
            var driversList = readTable_('DB_CORE', 'Drivers');
            for (var di = 0; di < driversList.length; di++) {
              if (String(driversList[di].driverId) === cleanDriverIdGas) {
                loanUpdates.namaDriver = driversList[di].nama;
                break;
              }
            }
          }
        }
        var loanUpd = updateRecordById_('DB_OPERATIONAL', 'PeminjamanAset', 'pinjamId', payload.pinjamId, loanUpdates);
        var allLoansAfter = readTable_('DB_OPERATIONAL', 'PeminjamanAset');

        if (loanUpd.jenisAset === 'Kendaraan' && loanUpd.asetId) {
          try {
            var hasActiveVeh = allLoansAfter.some(function (ln) {
              return ln.jenisAset === 'Kendaraan' &&
                String(ln.asetId) === String(loanUpd.asetId) &&
                (ln.status === 'Disetujui' || ln.status === 'Digunakan');
            });
            var curVehList = readTable_('DB_CORE', 'Kendaraan');
            for (var kvi = 0; kvi < curVehList.length; kvi++) {
              if (String(curVehList[kvi].kendaraanId) === String(loanUpd.asetId) && curVehList[kvi].status !== 'Perawatan') {
                var targetVehStatus = hasActiveVeh ? 'Digunakan' : 'Tersedia';
                if (curVehList[kvi].status !== targetVehStatus) {
                  updateRecordById_('DB_CORE', 'Kendaraan', 'kendaraanId', curVehList[kvi].kendaraanId, { status: targetVehStatus });
                }
                break;
              }
            }
          } catch (eVeh) {}
        } else if (loanUpd.jenisAset === 'Peralatan' && loanUpd.asetId) {
          try {
            syncGasEquipmentStatus_(loanUpd.asetId);
          } catch (eEq) {}
        }

        var affectedDriverIdsGas = [];
        if (prevDriverIdGas) affectedDriverIdsGas.push(prevDriverIdGas);
        if (loanUpd.driverId && affectedDriverIdsGas.indexOf(String(loanUpd.driverId)) === -1) {
          affectedDriverIdsGas.push(String(loanUpd.driverId));
        }
        if (affectedDriverIdsGas.length > 0) {
          try {
            var curDrvList = readTable_('DB_CORE', 'Drivers');
            for (var adi = 0; adi < affectedDriverIdsGas.length; adi++) {
              var drvTargetId = affectedDriverIdsGas[adi];
              var hasActiveDrv = allLoansAfter.some(function (ln) {
                return String(ln.driverId || '') === drvTargetId &&
                  (ln.status === 'Disetujui' || ln.status === 'Digunakan');
              });
              for (var dri = 0; dri < curDrvList.length; dri++) {
                if (String(curDrvList[dri].driverId) === drvTargetId && curDrvList[dri].status !== 'Izin') {
                  var targetDrvStatus = hasActiveDrv ? 'Bertugas' : 'Siaga';
                  if (curDrvList[dri].status !== targetDrvStatus) {
                    updateRecordById_('DB_CORE', 'Drivers', 'driverId', curDrvList[dri].driverId, { status: targetDrvStatus });
                  }
                  break;
                }
              }
            }
          } catch (eDrv) {}
        }
        createNotification_(['Pegawai', 'Pelaksana TURT'], loanUpd.pemohonId, 'Pembaruan Peminjaman: ' + loanUpd.status, loanUpd.namaAset + ' kini berstatus ' + loanUpd.status + ' (oleh ' + actor.nama + ').', 'peminjaman', loanUpd.pinjamId);
        recordAudit_(actor.userId, actor.nama, 'PeminjamanAset', 'UPDATE', payload.pinjamId, 'Status peminjaman -> ' + loanUpd.status);
        return jsonResponse_(true, loanUpd);

      case 'savePemeliharaanKendaraan':
        requireRoles(['Admin', 'Pelaksana TURT']);
        var allVehs = readTable_('DB_CORE', 'Kendaraan');
        var chosenVeh = null;
        for (var vi = 0; vi < allVehs.length; vi++) {
          if (allVehs[vi].kendaraanId === payload.kendaraanId) { chosenVeh = allVehs[vi]; break; }
        }
        if (!chosenVeh) throw new Error('Data kendaraan dinas tidak ditemukan.');
        var vehLabel = chosenVeh.merkJenis + ' (' + chosenVeh.nopol + ')';
        var mntResult;
        if (payload.maintenanceId) {
          mntResult = updateRecordById_('DB_OPERATIONAL', 'PemeliharaanKendaraan', 'maintenanceId', payload.maintenanceId, {
            kendaraanId: chosenVeh.kendaraanId,
            namaKendaraan: vehLabel,
            tanggal: payload.tanggal,
            jenisKegiatan: payload.jenisKegiatan || 'Pengisian BBM',
            odometerKm: Number(payload.odometerKm || 0),
            literBbm: payload.literBbm !== undefined && payload.literBbm !== '' ? Number(payload.literBbm) : '',
            jenisBbm: payload.jenisBbm || '',
            biayaRp: Number(payload.biayaRp || 0),
            bengkelAtauSpbu: payload.bengkelAtauSpbu || '-',
            servisBerikutnyaKm: payload.servisBerikutnyaKm !== undefined && payload.servisBerikutnyaKm !== '' ? Number(payload.servisBerikutnyaKm) : '',
            keterangan: payload.keterangan || ''
          });
          recordAudit_(actor.userId, actor.nama, 'PemeliharaanKendaraan', 'UPDATE', payload.maintenanceId, 'Ubah catatan ' + vehLabel);
        } else {
          var newMnt = {
            maintenanceId: 'MNT-' + Date.now(),
            kendaraanId: chosenVeh.kendaraanId,
            namaKendaraan: vehLabel,
            tanggal: payload.tanggal,
            jenisKegiatan: payload.jenisKegiatan || 'Pengisian BBM',
            odometerKm: Number(payload.odometerKm || 0),
            literBbm: payload.literBbm !== undefined && payload.literBbm !== '' ? Number(payload.literBbm) : '',
            jenisBbm: payload.jenisBbm || '',
            biayaRp: Number(payload.biayaRp || 0),
            bengkelAtauSpbu: payload.bengkelAtauSpbu || '-',
            servisBerikutnyaKm: payload.servisBerikutnyaKm !== undefined && payload.servisBerikutnyaKm !== '' ? Number(payload.servisBerikutnyaKm) : '',
            keterangan: payload.keterangan || '',
            dicatatOleh: actor.nama,
            createdAt: new Date().toISOString()
          };
          mntResult = appendRecord_('DB_OPERATIONAL', 'PemeliharaanKendaraan', newMnt);
          recordAudit_(actor.userId, actor.nama, 'PemeliharaanKendaraan', 'CREATE', newMnt.maintenanceId, newMnt.jenisKegiatan + ' ' + vehLabel);
        }
        if (payload.statusKendaraan === 'Tersedia' || payload.statusKendaraan === 'Digunakan' || payload.statusKendaraan === 'Perawatan') {
          updateRecordById_('DB_CORE', 'Kendaraan', 'kendaraanId', chosenVeh.kendaraanId, { status: payload.statusKendaraan });
        }
        var mntOdo = Number(payload.odometerKm || 0);
        var mntTargetKm = payload.servisBerikutnyaKm !== undefined && payload.servisBerikutnyaKm !== '' ? Number(payload.servisBerikutnyaKm) : 0;
        if (mntTargetKm > 0 && mntOdo > 0 && (mntTargetKm - mntOdo) <= 300) {
          var mntRemKm = mntTargetKm - mntOdo;
          createNotification_(
            ['Admin', 'Pelaksana TURT'],
            '',
            'Pengingat Servis Berkala · Kendaraan',
            vehLabel + ': ' + (mntRemKm <= 0 ? ('lewat ' + Math.abs(mntRemKm) + ' km') : ('sisa ' + mntRemKm + ' km')) + ' menuju target ' + mntTargetKm + ' km.',
            'peminjaman',
            chosenVeh.kendaraanId
          );
        }
        return jsonResponse_(true, mntResult);

      case 'deletePemeliharaanKendaraan':
        requireRoles(['Admin', 'Pelaksana TURT']);
        deleteRecordById_('DB_OPERATIONAL', 'PemeliharaanKendaraan', 'maintenanceId', payload.maintenanceId);
        recordAudit_(actor.userId, actor.nama, 'PemeliharaanKendaraan', 'DELETE', payload.maintenanceId, 'Hapus catatan pemeliharaan/BBM');
        return jsonResponse_(true, true);

      case 'saveSipLaptop':
        requireRoles(['Admin', 'Pelaksana TURT']);
        var sipAlatIdRaw = String(payload.alatId || '').trim();
        var allPeralatan = readTable_('DB_CORE', 'Peralatan');
        var chosenEq = null;
        for (var eqi = 0; eqi < allPeralatan.length; eqi++) {
          if (String(allPeralatan[eqi].alatId) === sipAlatIdRaw) {
            chosenEq = allPeralatan[eqi];
            break;
          }
        }
        var sipNamaLaptop = String((chosenEq ? chosenEq.namaAlat : '') || payload.namaLaptop || '').trim();
        if (!sipNamaLaptop) throw new Error('Pilih atau masukkan nama perangkat laptop terlebih dahulu.');
        var sipKodeAset = String((chosenEq ? chosenEq.kode : '') || payload.kodeAset || '').trim();
        var sipAlatId = chosenEq ? chosenEq.alatId : (sipAlatIdRaw || ('MANUAL-' + Date.now()));
        var sipNamaPeminjam = String(payload.namaPeminjam || '').trim();
        if (!sipNamaPeminjam) throw new Error('Nama pegawai pemegang laptop wajib diisi.');
        var sipTglMulai = String(payload.tanggalMulai || '').trim();
        if (!sipTglMulai) throw new Error('Tanggal mulai berlaku SIP laptop wajib diisi.');
        var sipTglBerakhir = String(payload.tanggalBerakhir || '').trim();
        if (sipTglBerakhir && sipTglBerakhir < sipTglMulai) {
          throw new Error('Tanggal berakhir SIP tidak boleh lebih awal dari tanggal mulai.');
        }
        var sipStatus = (payload.status === 'Dikembalikan' || payload.status === 'Berakhir') ? payload.status : 'Aktif';
        var sipWibToday = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        var sipTglKembali = sipStatus === 'Dikembalikan' ? (String(payload.tanggalKembali || '').trim() || sipWibToday) : String(payload.tanggalKembali || '').trim();
        var sipEditId = String(payload.sipId || '').trim();
        var existingSips = readTable_('DB_OPERATIONAL', 'SipLaptop');
        var existingSipRow = null;
        if (sipEditId) {
          for (var esi = 0; esi < existingSips.length; esi++) {
            if (String(existingSips[esi].sipId) === sipEditId) {
              existingSipRow = existingSips[esi];
              break;
            }
          }
          if (!existingSipRow) throw new Error('Data Riwayat SIP Laptop tidak ditemukan.');
        }

        if (sipStatus === 'Aktif' && chosenEq) {
          var sipCheckEnd = sipTglBerakhir || '9999-12-31';
          for (var sci = 0; sci < existingSips.length; sci++) {
            var otherSip = existingSips[sci];
            if (String(otherSip.sipId) === sipEditId || otherSip.status !== 'Aktif' || String(otherSip.alatId) !== String(chosenEq.alatId)) continue;
            var oStart = otherSip.tanggalMulai || '1900-01-01';
            var oEnd = otherSip.tanggalBerakhir || '9999-12-31';
            if (sipTglMulai <= oEnd && sipCheckEnd >= oStart) {
              throw new Error('Laptop "' + chosenEq.namaAlat + '" sedang memiliki SIP aktif atas nama ' + otherSip.namaPeminjam + '.');
            }
          }
          var eqLoans = readTable_('DB_OPERATIONAL', 'PeminjamanAset');
          for (var eli = 0; eli < eqLoans.length; eli++) {
            var eln = eqLoans[eli];
            if (eln.jenisAset !== 'Peralatan' || String(eln.asetId) !== String(chosenEq.alatId)) continue;
            if (eln.status !== 'Disetujui' && eln.status !== 'Digunakan') continue;
            if (sipTglMulai <= eln.tanggalSelesai && sipCheckEnd >= eln.tanggalMulai) {
              throw new Error('Laptop "' + chosenEq.namaAlat + '" sedang dipinjam aktif oleh ' + eln.namaPemohon + ' (' + eln.tanggalMulai + ').');
            }
          }
        }

        var rawSipLaptopDoc = payload.docBase64Sip || payload.docDataUrlSip || '';
        var sipLaptopDocDriveId = rawSipLaptopDoc
          ? savePrivateDriveFile_(rawSipLaptopDoc, payload.namaDokumenSip || ('sip_laptop_' + Date.now() + '.pdf'), 'DokumenSIPLaptop')
          : (payload.docDataUrlSip === '' ? '' : (existingSipRow ? (existingSipRow.docDriveIdSip || '') : ''));
        var sipLaptopDocName = payload.namaDokumenSip !== undefined
          ? String(payload.namaDokumenSip || '').trim()
          : (existingSipRow ? (existingSipRow.namaDokumenSip || '') : '');
        var sipNowIso = new Date().toISOString();
        var sipPrevAlatId = existingSipRow ? String(existingSipRow.alatId || '') : '';
        var sipSaved;

        var sipFields = {
          alatId: sipAlatId,
          kodeAset: sipKodeAset,
          namaLaptop: sipNamaLaptop,
          spesifikasiAtauSn: String(payload.spesifikasiAtauSn || '').trim(),
          peminjamId: String(payload.peminjamId || (existingSipRow ? existingSipRow.peminjamId : '') || ('PGW-MAN-' + Date.now())).trim(),
          namaPeminjam: sipNamaPeminjam,
          nipPeminjam: String(payload.nipPeminjam || '-').trim() || '-',
          jabatanPeminjam: String(payload.jabatanPeminjam || '').trim(),
          unitId: String(payload.unitId || (existingSipRow ? existingSipRow.unitId : '') || 'UNIT-UMUM').trim(),
          nomorSip: String(payload.nomorSip || '').trim(),
          tanggalMulai: sipTglMulai,
          tanggalBerakhir: sipTglBerakhir,
          tanggalKembali: sipTglKembali,
          keperluan: String(payload.keperluan || '').trim() || 'Penggunaan laptop dinas jangka panjang',
          kondisiPinjam: payload.kondisiPinjam === 'Perbaikan' ? 'Perbaikan' : 'Baik',
          kondisiKembali: String(payload.kondisiKembali || '').trim(),
          status: sipStatus,
          namaDokumenSip: sipLaptopDocName,
          docDriveIdSip: sipLaptopDocDriveId,
          catatan: String(payload.catatan || '').trim(),
          updatedAt: sipNowIso
        };

        if (sipEditId) {
          sipSaved = updateRecordById_('DB_OPERATIONAL', 'SipLaptop', 'sipId', sipEditId, sipFields);
          recordAudit_(actor.userId, actor.nama, 'SipLaptop', 'UPDATE', sipEditId, 'Ubah SIP Laptop ' + sipNamaLaptop + ' (' + sipNamaPeminjam + ')');
        } else {
          sipSaved = appendRecord_('DB_OPERATIONAL', 'SipLaptop', Object.assign({
            sipId: 'SIP-LTP-' + Date.now(),
            dicatatOleh: actor.nama,
            createdAt: sipNowIso
          }, sipFields));
          recordAudit_(actor.userId, actor.nama, 'SipLaptop', 'CREATE', sipSaved.sipId, 'Rekam SIP Laptop ' + sipNamaLaptop + ' -> ' + sipNamaPeminjam);
        }
        if (sipPrevAlatId && sipPrevAlatId !== sipAlatId) {
          try { syncGasEquipmentStatus_(sipPrevAlatId); } catch (ePrevEq) {}
        }
        try { syncGasEquipmentStatus_(sipAlatId); } catch (eCurEq) {}
        if (sipStatus === 'Aktif' && sipTglBerakhir) {
          var sipDaysLeft = diffDaysIsoGas_(sipWibToday, sipTglBerakhir);
          if (sipDaysLeft !== null && sipDaysLeft <= 7) {
            createNotification_(
              ['Admin', 'Pelaksana TURT'],
              '',
              'Pengingat Masa Berlaku · SIP Laptop',
              sipNamaLaptop + (sipFields.nomorSip ? ' · ' + sipFields.nomorSip : '') + ' (' + sipNamaPeminjam + '): ' + formatExpiryDaysGas_(sipDaysLeft) + ' (batas ' + sipTglBerakhir + ').',
              'peminjaman',
              sipSaved.sipId
            );
          }
        }
        return jsonResponse_(true, sipSaved);

      case 'returnSipLaptop':
        requireRoles(['Admin', 'Pelaksana TURT']);
        var retSipId = String(payload.sipId || '').trim();
        var retList = readTable_('DB_OPERATIONAL', 'SipLaptop');
        var retTarget = null;
        for (var rsi = 0; rsi < retList.length; rsi++) {
          if (String(retList[rsi].sipId) === retSipId) { retTarget = retList[rsi]; break; }
        }
        if (!retTarget) throw new Error('Data Riwayat SIP Laptop tidak ditemukan.');
        var retWibToday = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        var retTglKembali = String(payload.tanggalKembali || retWibToday).trim();
        if (retTglKembali < retTarget.tanggalMulai) {
          throw new Error('Tanggal pengembalian tidak boleh lebih awal dari tanggal mulai SIP.');
        }
        var retKondisi = String(payload.kondisiKembali || 'Baik').trim();
        var retCat = String(payload.catatan || '').trim();
        var retCombinedNote = retCat ? (retTarget.catatan ? (retTarget.catatan + ' · Kembali: ' + retCat) : retCat) : (retTarget.catatan || '');
        var retSaved = updateRecordById_('DB_OPERATIONAL', 'SipLaptop', 'sipId', retSipId, {
          status: 'Dikembalikan',
          tanggalKembali: retTglKembali,
          kondisiKembali: retKondisi,
          catatan: retCombinedNote,
          updatedAt: new Date().toISOString()
        });
        if (retKondisi === 'Perbaikan' && retTarget.alatId) {
          try { updateRecordById_('DB_CORE', 'Peralatan', 'alatId', retTarget.alatId, { kondisi: 'Perbaikan' }); } catch (eKnd) {}
        }
        if (retTarget.alatId) {
          try { syncGasEquipmentStatus_(retTarget.alatId); } catch (eRetEq) {}
        }
        recordAudit_(actor.userId, actor.nama, 'SipLaptop', 'RETURN', retSipId, 'Pengembalian SIP Laptop ' + retTarget.namaLaptop + ' (' + retKondisi + ')');
        return jsonResponse_(true, retSaved);

      case 'deleteSipLaptop':
        requireRoles(['Admin', 'Pelaksana TURT']);
        var delSipId = String(payload.sipId || '').trim();
        var delSipRows = readTable_('DB_OPERATIONAL', 'SipLaptop');
        var delSipAlatId = '';
        for (var dsi = 0; dsi < delSipRows.length; dsi++) {
          if (String(delSipRows[dsi].sipId) === delSipId) {
            delSipAlatId = String(delSipRows[dsi].alatId || '');
            break;
          }
        }
        deleteRecordById_('DB_OPERATIONAL', 'SipLaptop', 'sipId', delSipId);
        if (delSipAlatId) {
          try { syncGasEquipmentStatus_(delSipAlatId); } catch (eDelEq) {}
        }
        recordAudit_(actor.userId, actor.nama, 'SipLaptop', 'DELETE', delSipId, 'Hapus riwayat SIP Laptop');
        return jsonResponse_(true, true);

      case 'createAtkRequest':
        requireRoles(['Admin', 'Pegawai', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2', 'Pelaksana TURT']);
        var atkItemsList = Array.isArray(payload.items) ? payload.items : [];
        if (atkItemsList.length === 0) throw new Error('Pilih minimal 1 item ATK.');
        var reqAtk = {
          reqId: 'REQ-ATK-' + Date.now(),
          pemohonId: actor.userId,
          namaPemohon: actor.nama,
          unitId: actor.unitId,
          tanggal: new Date().toISOString().slice(0, 10),
          itemsJson: JSON.stringify(atkItemsList),
          keperluan: payload.keperluan || '',
          status: 'Menunggu',
          createdAt: new Date().toISOString()
        };
        appendRecord_('DB_SUPPORT', 'PermintaanATK', reqAtk);
        createNotification_(['Pelaksana TURT', 'Admin'], '', 'Permintaan ATK Baru', actor.nama + ' mengajukan ' + atkItemsList.length + ' jenis ATK.', 'atk', reqAtk.reqId);
        recordAudit_(actor.userId, actor.nama, 'PermintaanATK', 'CREATE', reqAtk.reqId, 'Permohonan ATK oleh ' + actor.nama);
        return jsonResponse_(true, Object.assign({}, reqAtk, { items: atkItemsList }));

      case 'approveAtkRequest':
        requireRoles(['Pelaksana TURT']);
        return jsonResponse_(true, processAtkApproval_(actor, payload.reqId, payload.decision, payload.catatan));

      case 'createRumdinRequest':
        requireRoles(['Admin', 'Pegawai', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Pelaksana TURT', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2']);
        var rumdinUnits = readTable_('DB_RUMDIN', 'RumahDinas');
        var rumdinUnit = null;
        for (var rui = 0; rui < rumdinUnits.length; rui++) {
          if (String(rumdinUnits[rui].rumdinId) === String(payload.rumdinId)) { rumdinUnit = rumdinUnits[rui]; break; }
        }
        if (!rumdinUnit) throw new Error('Unit Rumah Dinas tidak ditemukan.');
        if (rumdinUnit.statusKondisi === 'Renovasi' || rumdinUnit.statusKondisi === 'Rusak Berat') {
          throw new Error('Rumah Dinas "' + rumdinUnit.namaRumah + '" sedang dalam status ' + rumdinUnit.statusKondisi + '.');
        }
        var tglMasuk = String(payload.tanggalMasuk || '');
        var tglKeluar = String(payload.tanggalKeluar || '');
        if (!tglMasuk || !tglKeluar || tglKeluar < tglMasuk) {
          throw new Error('Tanggal keluar tidak boleh sebelum tanggal masuk.');
        }
        var existingHunians = readTable_('DB_RUMDIN', 'HunianRumdin');
        for (var hi = 0; hi < existingHunians.length; hi++) {
          var eh = existingHunians[hi];
          if (eh.rumdinId === rumdinUnit.rumdinId && eh.status === 'Aktif') {
            if (!(tglKeluar < eh.tanggalMasuk || tglMasuk > eh.tanggalKeluar)) {
              throw new Error('Rumah Dinas "' + rumdinUnit.namaRumah + '" masih aktif ditempati oleh ' + eh.namaPenghuni + ' pada periode tersebut.');
            }
          }
        }
        var hun = {
          hunianId: 'HUN-' + Date.now(),
          rumdinId: rumdinUnit.rumdinId,
          namaRumah: rumdinUnit.namaRumah,
          penghuniId: actor.userId,
          namaPenghuni: actor.nama,
          nipPenghuni: actor.nip,
          unitId: actor.unitId,
          tanggalMasuk: tglMasuk,
          tanggalKeluar: tglKeluar,
          keperluan: payload.keperluan || '',
          status: 'Menunggu',
          createdAt: new Date().toISOString()
        };
        appendRecord_('DB_RUMDIN', 'HunianRumdin', hun);
        createNotification_(['Pelaksana TURT', 'Admin'], '', 'Permohonan Rumah Dinas', actor.nama + ' mengajukan penempatan ' + rumdinUnit.namaRumah + '.', 'rumah-dinas', hun.hunianId);
        recordAudit_(actor.userId, actor.nama, 'HunianRumdin', 'CREATE', hun.hunianId, 'Pengajuan ' + rumdinUnit.namaRumah);
        return jsonResponse_(true, hun);

      case 'approveRumdin':
        requireRoles(['Pelaksana TURT']);
        return jsonResponse_(true, processRumdinApproval_(actor, payload.hunianId, payload.decision, payload.catatan));

      case 'recordRumdinHistory':
        requireRoles(['Admin', 'Pelaksana TURT']);
        var histUnits = readTable_('DB_RUMDIN', 'RumahDinas');
        var histUnit = null;
        for (var hui = 0; hui < histUnits.length; hui++) {
          if (String(histUnits[hui].rumdinId) === String(payload.rumdinId)) { histUnit = histUnits[hui]; break; }
        }
        if (!histUnit) throw new Error('Unit Rumah Dinas tidak ditemukan.');
        var sumberPenghuni = String(payload.sumberPenghuni || 'pegawai') === 'eksternal' ? 'eksternal' : 'pegawai';
        var histNamaPenghuni = String(payload.namaPenghuni || '').trim();
        if (!histNamaPenghuni) throw new Error('Nama penghuni rumah dinas wajib diisi.');
        var histSipMulai = String(payload.sipBerlakuMulai || payload.tanggalMasuk || '').trim();
        var histSipSampai = String(payload.sipBerlakuSampai || payload.tanggalKeluar || '').trim();
        if (!histSipMulai || !histSipSampai || histSipSampai < histSipMulai) {
          throw new Error('Masa berlaku SIP tidak valid (tanggal berakhir tidak boleh sebelum tanggal mulai).');
        }
        var histStatus = String(payload.status || 'Aktif') === 'Selesai' ? 'Selesai' : 'Aktif';
        if (histStatus === 'Aktif') {
          var histExisting = readTable_('DB_RUMDIN', 'HunianRumdin');
          for (var hhi = 0; hhi < histExisting.length; hhi++) {
            var heh = histExisting[hhi];
            if (heh.rumdinId === histUnit.rumdinId && heh.status === 'Aktif') {
              if (!(histSipSampai < heh.tanggalMasuk || histSipMulai > heh.tanggalKeluar)) {
                throw new Error('Rumah Dinas "' + histUnit.namaRumah + '" masih aktif ditempati oleh ' + heh.namaPenghuni + ' pada periode tersebut.');
              }
            }
          }
        }
        var rawSipDoc = payload.docBase64Sip || payload.docDataUrlSip || '';
        var sipDocId = rawSipDoc ? savePrivateDriveFile_(rawSipDoc, payload.namaDokumenSip || ('sip_' + Date.now() + '.pdf'), 'DokumenSIP') : '';
        var histNomorSip = String(payload.nomorSip || '').trim();
        var histRecord = {
          hunianId: 'HUN-' + Date.now(),
          rumdinId: histUnit.rumdinId,
          namaRumah: histUnit.namaRumah,
          penghuniId: String(payload.penghuniId || (sumberPenghuni === 'eksternal' ? 'EXT-' + Date.now() : '')),
          namaPenghuni: histNamaPenghuni,
          nipPenghuni: String(payload.nipPenghuni || '-').trim() || '-',
          unitId: String(payload.unitId || (sumberPenghuni === 'eksternal' ? 'EKSTERNAL' : 'UNIT-UMUM')),
          tanggalMasuk: histSipMulai,
          tanggalKeluar: histSipSampai,
          keperluan: String(payload.keperluan || '').trim() || ('Penghunian Rumah Dinas' + (histNomorSip ? ' (SIP ' + histNomorSip + ')' : '')),
          status: histStatus,
          approverId: actor.userId,
          namaApprover: actor.nama,
          catatanApprover: 'Direkam oleh ' + actor.nama,
          sumberPenghuni: sumberPenghuni,
          instansiPenghuni: String(payload.instansiPenghuni || '').trim(),
          nomorSip: histNomorSip,
          sipBerlakuMulai: histSipMulai,
          sipBerlakuSampai: histSipSampai,
          namaDokumenSip: String(payload.namaDokumenSip || '').trim(),
          docDriveIdSip: sipDocId,
          dicatatOleh: actor.nama,
          createdAt: new Date().toISOString()
        };
        appendRecord_('DB_RUMDIN', 'HunianRumdin', histRecord);
        recordAudit_(actor.userId, actor.nama, 'HunianRumdin', 'CREATE', histRecord.hunianId, 'Rekam Riwayat Hunian ' + histUnit.namaRumah + ' (' + histNamaPenghuni + ')');
        if (histStatus === 'Aktif') {
          var histTodayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
          var histDaysLeft = diffDaysIsoGas_(histTodayWib, histSipSampai);
          if (histDaysLeft !== null && histDaysLeft <= 7) {
            createNotification_(
              ['Admin', 'Pelaksana TURT'],
              '',
              'Pengingat Masa Berlaku · Rumah Dinas',
              histUnit.namaRumah + (histNomorSip ? ' · ' + histNomorSip : '') + ' (' + histNamaPenghuni + '): ' + formatExpiryDaysGas_(histDaysLeft) + ' (s.d. ' + histSipSampai + ').',
              'rumah-dinas',
              histRecord.hunianId
            );
          }
        }
        return jsonResponse_(true, histRecord);

      case 'updateRumdinRecord':
        requireRoles(['Admin', 'Pelaksana TURT']);
        var updHunianId = String(payload.hunianId || '').trim();
        var allHunians = readTable_('DB_RUMDIN', 'HunianRumdin');
        var existingHun = null;
        for (var uhi = 0; uhi < allHunians.length; uhi++) {
          if (String(allHunians[uhi].hunianId) === updHunianId) { existingHun = allHunians[uhi]; break; }
        }
        if (!existingHun) throw new Error('Data permohonan atau riwayat rumah dinas tidak ditemukan.');
        var updUnits = readTable_('DB_RUMDIN', 'RumahDinas');
        var updUnit = null;
        for (var uui = 0; uui < updUnits.length; uui++) {
          if (String(updUnits[uui].rumdinId) === String(payload.rumdinId)) { updUnit = updUnits[uui]; break; }
        }
        if (!updUnit) throw new Error('Unit Rumah Dinas tidak ditemukan.');
        var updSumber = String(payload.sumberPenghuni || existingHun.sumberPenghuni || 'pegawai') === 'eksternal' ? 'eksternal' : 'pegawai';
        var updNama = String(payload.namaPenghuni || '').trim();
        if (!updNama) throw new Error('Nama penghuni rumah dinas wajib diisi.');
        var updMulai = String(payload.sipBerlakuMulai || payload.tanggalMasuk || '').trim();
        var updSampai = String(payload.sipBerlakuSampai || payload.tanggalKeluar || '').trim();
        if (!updMulai || !updSampai || updSampai < updMulai) {
          throw new Error('Masa berlaku SIP / periode tidak valid (tanggal berakhir tidak boleh sebelum tanggal mulai).');
        }
        var validRumdinStatuses = ['Menunggu', 'Aktif', 'Selesai', 'Ditolak'];
        var reqRumdinStatus = String(payload.status || existingHun.status);
        var updStatus = validRumdinStatuses.indexOf(reqRumdinStatus) !== -1 ? reqRumdinStatus : existingHun.status;
        if (updStatus === 'Aktif') {
          for (var uci = 0; uci < allHunians.length; uci++) {
            var ch = allHunians[uci];
            if (String(ch.hunianId) === updHunianId) continue;
            if (ch.rumdinId === updUnit.rumdinId && ch.status === 'Aktif') {
              if (!(updSampai < ch.tanggalMasuk || updMulai > ch.tanggalKeluar)) {
                throw new Error('Bentrok hunian: "' + updUnit.namaRumah + '" masih aktif ditempati oleh ' + ch.namaPenghuni + ' pada periode tersebut.');
              }
            }
          }
        }
        var updNomorSip = String(payload.nomorSip !== undefined ? payload.nomorSip : (existingHun.nomorSip || '')).trim();
        var updRawSipDoc = payload.docBase64Sip || payload.docDataUrlSip || '';
        var updUpdates = {
          rumdinId: updUnit.rumdinId,
          namaRumah: updUnit.namaRumah,
          penghuniId: String(payload.penghuniId !== undefined ? payload.penghuniId : (existingHun.penghuniId || '')),
          namaPenghuni: updNama,
          nipPenghuni: String(payload.nipPenghuni !== undefined ? payload.nipPenghuni : (existingHun.nipPenghuni || '-')).trim() || '-',
          unitId: String(payload.unitId || existingHun.unitId || (updSumber === 'eksternal' ? 'EKSTERNAL' : 'UNIT-UMUM')),
          tanggalMasuk: updMulai,
          tanggalKeluar: updSampai,
          keperluan: String(payload.keperluan || '').trim() || ('Penghunian Rumah Dinas' + (updNomorSip ? ' (SIP ' + updNomorSip + ')' : '')),
          status: updStatus,
          sumberPenghuni: updSumber,
          instansiPenghuni: updSumber === 'eksternal' ? String(payload.instansiPenghuni || '').trim() : '',
          nomorSip: updNomorSip,
          sipBerlakuMulai: updMulai,
          sipBerlakuSampai: updSampai
        };
        if (payload.removeSipDoc) {
          updUpdates.namaDokumenSip = '';
          updUpdates.docDriveIdSip = '';
        } else if (updRawSipDoc) {
          updUpdates.namaDokumenSip = String(payload.namaDokumenSip || existingHun.namaDokumenSip || ('sip_' + Date.now() + '.pdf')).trim();
          updUpdates.docDriveIdSip = savePrivateDriveFile_(updRawSipDoc, updUpdates.namaDokumenSip, 'DokumenSIP');
        }
        var updatedHun = updateRecordById_('DB_RUMDIN', 'HunianRumdin', 'hunianId', updHunianId, updUpdates);
        recordAudit_(actor.userId, actor.nama, 'HunianRumdin', 'UPDATE', updHunianId, 'Ubah data hunian ' + updUnit.namaRumah + ' (' + updNama + ')');
        return jsonResponse_(true, updatedHun);

      case 'deleteRumdinRecord':
        requireRoles(['Admin', 'Pelaksana TURT']);
        var delHunianId = String(payload.hunianId || '').trim();
        var delList = readTable_('DB_RUMDIN', 'HunianRumdin');
        var delTarget = null;
        for (var dhi = 0; dhi < delList.length; dhi++) {
          if (String(delList[dhi].hunianId) === delHunianId) { delTarget = delList[dhi]; break; }
        }
        if (!delTarget) throw new Error('Data permohonan atau riwayat rumah dinas tidak ditemukan.');
        deleteRecordById_('DB_RUMDIN', 'HunianRumdin', 'hunianId', delHunianId);
        recordAudit_(actor.userId, actor.nama, 'HunianRumdin', 'DELETE', delHunianId, 'Hapus data hunian ' + delTarget.namaRumah + ' (' + delTarget.namaPenghuni + ')');
        return jsonResponse_(true, { deleted: true, hunianId: delHunianId });

      case 'createHelpdeskSarpras':
        requireRoles(['Pegawai', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2']);
        var hlpKatList = ['Gedung & Bangunan', 'AC & Pendingin', 'Listrik & Penerangan', 'Rumah Dinas', 'Air & Sanitasi', 'Jaringan & Sarana Lainnya'];
        var hlpKatRaw = String(payload.kategori || 'Gedung & Bangunan').trim();
        var hlpKat = hlpKatList.indexOf(hlpKatRaw) !== -1 ? hlpKatRaw : 'Gedung & Bangunan';
        var hlpPrioRaw = String(payload.prioritas || 'Normal').trim();
        var hlpPrio = (hlpPrioRaw === 'Darurat' || hlpPrioRaw === 'Mendesak') ? hlpPrioRaw : 'Normal';
        var hlpLokasi = String(payload.lokasi || '').trim();
        if (!hlpLokasi) throw new Error('Lokasi kerusakan (ruangan, lantai, atau rumah dinas) wajib diisi.');
        var hlpJudul = String(payload.judul || '').trim();
        if (!hlpJudul) throw new Error('Judul ringkas keluhan atau kerusakan wajib diisi.');
        var hlpDesk = String(payload.deskripsi || '').trim();
        if (!hlpDesk) throw new Error('Deskripsi detail kerusakan wajib diisi.');

        var hlpTodayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        var hlpYm = hlpTodayWib.slice(0, 7).replace('-', '');
        var hlpAll = readTable_('DB_OPERATIONAL', 'HelpdeskSarpras');
        var hlpSeqCount = 0;
        for (var hsi = 0; hsi < hlpAll.length; hsi++) {
          if (String(hlpAll[hsi].nomorTiket || '').indexOf(hlpYm) !== -1) hlpSeqCount += 1;
        }
        var hlpSeqStr = String(hlpSeqCount + 1);
        while (hlpSeqStr.length < 3) hlpSeqStr = '0' + hlpSeqStr;
        var hlpNomor = 'HLP-' + hlpYm + '-' + hlpSeqStr;
        var hlpNowIso = new Date().toISOString();
        var rawHlpFoto = String(payload.fotoBase64 || payload.fotoDataUrl || '').trim();
        if (rawHlpFoto && !/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rawHlpFoto)) {
          throw new Error('Format lampiran foto harus berupa gambar JPG, PNG, WebP, atau GIF.');
        }
        var hlpFotoDriveId = rawHlpFoto
          ? savePrivateDriveFile_(rawHlpFoto, payload.fotoNama || ('helpdesk_' + Date.now() + '.webp'), 'HelpdeskSarpras')
          : '';

        var hlpSaved = appendRecord_('DB_OPERATIONAL', 'HelpdeskSarpras', {
          tiketId: 'HLP-' + Date.now(),
          nomorTiket: hlpNomor,
          pelaporId: actor.userId,
          namaPelapor: actor.nama,
          nipPelapor: (actor.nip && actor.nip !== '-') ? actor.nip : '',
          unitId: actor.unitId || 'UNIT-UMUM',
          noWaPelapor: String(payload.noWaPelapor || actor.noWa || '').trim(),
          kategori: hlpKat,
          lokasi: hlpLokasi,
          rumdinId: String(payload.rumdinId || '').trim(),
          prioritas: hlpPrio,
          judul: hlpJudul,
          deskripsi: hlpDesk,
          fotoNama: String(payload.fotoNama || '').trim(),
          fotoDriveId: hlpFotoDriveId,
          status: 'Baru',
          petugasId: '',
          namaPetugas: '',
          catatanPenanganan: '',
          estimasiSelesai: '',
          tanggalLapor: hlpTodayWib,
          tanggalSelesai: '',
          createdAt: hlpNowIso,
          updatedAt: hlpNowIso
        });
        createNotification_(
          ['Pelaksana TURT'],
          '',
          'Laporan Helpdesk Sarpras Baru (' + hlpPrio + ')',
          hlpNomor + ' · ' + hlpKat + ' (' + hlpLokasi + '): ' + hlpJudul + ' — oleh ' + actor.nama + '.',
          'helpdesk-sarpras',
          hlpSaved.tiketId
        );
        recordAudit_(actor.userId, actor.nama, 'HelpdeskSarpras', 'CREATE', hlpSaved.tiketId, hlpNomor + ' [' + hlpKat + '/' + hlpPrio + '] ' + hlpJudul);
        return jsonResponse_(true, hlpSaved);

      case 'updateHelpdeskSarprasStatus':
        requireRoles(['Pelaksana TURT']);
        var updHlpId = String(payload.tiketId || '').trim();
        var updHlpList = readTable_('DB_OPERATIONAL', 'HelpdeskSarpras');
        var updHlpTarget = null;
        for (var uhi = 0; uhi < updHlpList.length; uhi++) {
          if (String(updHlpList[uhi].tiketId) === updHlpId) { updHlpTarget = updHlpList[uhi]; break; }
        }
        if (!updHlpTarget) throw new Error('Tiket Helpdesk Sarpras tidak ditemukan.');
        var validHlpStatuses = ['Baru', 'Diproses', 'Menunggu Suku Cadang', 'Selesai', 'Ditolak'];
        var nextHlpStatus = String(payload.status || updHlpTarget.status).trim();
        if (validHlpStatuses.indexOf(nextHlpStatus) === -1) {
          throw new Error('Status tindak lanjut Helpdesk Sarpras tidak valid.');
        }
        var updHlpToday = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        var updHlpFields = {
          status: nextHlpStatus,
          petugasId: actor.userId,
          namaPetugas: String(payload.namaPetugas || actor.nama).trim() || actor.nama,
          updatedAt: new Date().toISOString()
        };
        if (payload.catatanPenanganan !== undefined) {
          updHlpFields.catatanPenanganan = String(payload.catatanPenanganan || '').trim();
        }
        if (payload.estimasiSelesai !== undefined) {
          updHlpFields.estimasiSelesai = String(payload.estimasiSelesai || '').trim();
        }
        if (nextHlpStatus === 'Selesai') {
          updHlpFields.tanggalSelesai = String(payload.tanggalSelesai || updHlpToday).trim() || updHlpToday;
        } else if (nextHlpStatus === 'Baru' || nextHlpStatus === 'Diproses' || nextHlpStatus === 'Menunggu Suku Cadang') {
          updHlpFields.tanggalSelesai = '';
        }
        var updHlpSaved = updateRecordById_('DB_OPERATIONAL', 'HelpdeskSarpras', 'tiketId', updHlpId, updHlpFields);
        createNotification_(
          ['Pegawai', 'Pelaksana TURT'],
          updHlpTarget.pelaporId,
          'Update Helpdesk ' + updHlpTarget.nomorTiket + ': ' + nextHlpStatus,
          updHlpTarget.judul + ' (' + updHlpTarget.lokasi + ') kini berstatus ' + nextHlpStatus + (updHlpFields.catatanPenanganan ? (' — ' + updHlpFields.catatanPenanganan) : '') + '.',
          'helpdesk-sarpras',
          updHlpId
        );
        recordAudit_(actor.userId, actor.nama, 'HelpdeskSarpras', 'UPDATE', updHlpId, updHlpTarget.nomorTiket + ' -> ' + nextHlpStatus);
        return jsonResponse_(true, updHlpSaved);

      case 'deleteHelpdeskSarpras':
        var delHlpId = String(payload.tiketId || '').trim();
        var delHlpRows = readTable_('DB_OPERATIONAL', 'HelpdeskSarpras');
        var delHlpTarget = null;
        for (var dhi = 0; dhi < delHlpRows.length; dhi++) {
          if (String(delHlpRows[dhi].tiketId) === delHlpId) { delHlpTarget = delHlpRows[dhi]; break; }
        }
        if (!delHlpTarget) throw new Error('Tiket Helpdesk Sarpras tidak ditemukan.');
        var isHlpMgr = roles.indexOf('Pelaksana TURT') !== -1;
        var isHlpOwnNew = (roles.indexOf('Pegawai') !== -1 || roles.indexOf('Pimpinan Tingkat 1') !== -1 || roles.indexOf('Pimpinan Tingkat 2') !== -1) && String(delHlpTarget.pelaporId) === String(actor.userId) && delHlpTarget.status === 'Baru';
        if (!isHlpMgr && !isHlpOwnNew) {
          throw new Error('Hanya Pelaksana TURT atau pelapor (Pegawai/Pimpinan Tingkat 1 & 2) saat status masih Baru yang dapat menghapus tiket.');
        }
        deleteRecordById_('DB_OPERATIONAL', 'HelpdeskSarpras', 'tiketId', delHlpId);
        recordAudit_(actor.userId, actor.nama, 'HelpdeskSarpras', 'DELETE', delHlpId, 'Hapus tiket ' + delHlpTarget.nomorTiket);
        return jsonResponse_(true, true);

      case 'createPengumuman':
        requireRoles(['Admin', 'Pelaksana TURT', 'Pelaksana Keuangan', 'Pelaksana SDM dan Kinerja']);
        var pngValidKat = ['Pengumuman Resmi', 'Himbauan', 'Agenda Penting', 'Info Kepegawaian', 'Informasi Layanan', 'Urgent'];
        var pngKat = String(payload.kategori || 'Pengumuman Resmi').trim();
        if (pngKat === 'Pengumuman') pngKat = 'Pengumuman Resmi';
        if (pngValidKat.indexOf(pngKat) === -1) pngKat = 'Pengumuman Resmi';
        var pngJudul = String(payload.judul || '').trim().slice(0, 140);
        if (!pngJudul) throw new Error('Judul pengumuman wajib diisi.');
        var pngIsi = String(payload.isi || '').trim().slice(0, 3000);
        if (!pngIsi) throw new Error('Isi pengumuman atau himbauan wajib diisi.');
        var pngToday = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        var pngMulai = String(payload.tanggalMulai || pngToday).trim() || pngToday;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(pngMulai)) {
          throw new Error('Format tanggal mulai tayang tidak valid.');
        }
        var pngSelesai = String(payload.tanggalSelesai || '').trim();
        if (pngSelesai) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(pngSelesai)) {
            throw new Error('Format tanggal selesai tayang tidak valid.');
          }
          if (pngSelesai < pngMulai) {
            throw new Error('Tanggal berakhir tayang tidak boleh lebih awal dari tanggal mulai.');
          }
        }
        var pngLink = String(payload.tautanLampiran || '').trim();
        if (pngLink && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(pngLink)) {
          throw new Error('Tautan lampiran harus diawali https:// atau http:// yang valid.');
        }
        var pngLabel = String(payload.labelLampiran || '').trim().slice(0, 60);
        var pngPin = Boolean(payload.disematkan);
        var pngAktif = payload.aktif !== false;
        var pngNotif = payload.kirimNotifikasi !== false;
        var pngNowIso = new Date().toISOString();
        var pngSaved = appendRecord_('DB_OPERATIONAL', 'Pengumuman', {
          pengumumanId: 'PNG-' + Date.now(),
          judul: pngJudul,
          isi: pngIsi,
          kategori: pngKat,
          tanggalMulai: pngMulai,
          tanggalSelesai: pngSelesai,
          disematkan: pngPin,
          tautanLampiran: pngLink,
          labelLampiran: pngLabel,
          aktif: pngAktif,
          kirimNotifikasi: pngNotif,
          dibuatOlehId: actor.userId,
          dibuatOlehNama: actor.nama,
          dibuatOlehRole: (actor.roles && actor.roles[0]) || 'Admin',
          unitId: actor.unitId || 'UNIT-UMUM',
          createdAt: pngNowIso,
          updatedAt: pngNowIso
        });
        var pngIsLive = pngAktif && pngMulai <= pngToday && (!pngSelesai || pngSelesai >= pngToday);
        if (pngNotif && pngIsLive) {
          var pngExcerpt = pngIsi.replace(/\s+/g, ' ').slice(0, 140);
          createNotification_(
            ['Admin', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2', 'Pelaksana TURT', 'Pelaksana SDM dan Kinerja', 'Pelaksana Keuangan', 'Pegawai'],
            '',
            pngKat + ': ' + pngJudul,
            pngExcerpt + (pngIsi.length > 140 ? '…' : '') + ' — oleh ' + actor.nama + '.',
            'dashboard',
            pngSaved.pengumumanId
          );
        }
        recordAudit_(actor.userId, actor.nama, 'Pengumuman', 'CREATE', pngSaved.pengumumanId, '[' + pngKat + '] ' + pngJudul);
        return jsonResponse_(true, Object.assign({}, pngSaved, {
          disematkan: pngPin,
          aktif: pngAktif,
          kirimNotifikasi: pngNotif
        }));

      case 'updatePengumuman':
        requireRoles(['Admin', 'Pelaksana TURT', 'Pelaksana Keuangan', 'Pelaksana SDM dan Kinerja']);
        var updPngId = String(payload.pengumumanId || '').trim();
        var updPngList = readTable_('DB_OPERATIONAL', 'Pengumuman');
        var updPngTarget = null;
        for (var upi = 0; upi < updPngList.length; upi++) {
          if (String(updPngList[upi].pengumumanId) === updPngId) { updPngTarget = updPngList[upi]; break; }
        }
        if (!updPngTarget) throw new Error('Pengumuman tidak ditemukan.');
        var updPngFields = { updatedAt: new Date().toISOString() };
        var validUpdKat = ['Pengumuman Resmi', 'Himbauan', 'Agenda Penting', 'Info Kepegawaian', 'Informasi Layanan', 'Urgent'];
        if (payload.kategori !== undefined) {
          var nextKat = String(payload.kategori || updPngTarget.kategori).trim();
          if (nextKat === 'Pengumuman') nextKat = 'Pengumuman Resmi';
          if (validUpdKat.indexOf(nextKat) !== -1) updPngFields.kategori = nextKat;
        }
        if (payload.judul !== undefined) {
          var nextJudul = String(payload.judul || '').trim().slice(0, 140);
          if (!nextJudul) throw new Error('Judul pengumuman wajib diisi.');
          updPngFields.judul = nextJudul;
        }
        if (payload.isi !== undefined) {
          var nextIsi = String(payload.isi || '').trim().slice(0, 3000);
          if (!nextIsi) throw new Error('Isi pengumuman atau himbauan wajib diisi.');
          updPngFields.isi = nextIsi;
        }
        if (payload.tanggalMulai !== undefined) {
          var nextMulai = String(payload.tanggalMulai || '').trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(nextMulai)) throw new Error('Format tanggal mulai tayang tidak valid.');
          updPngFields.tanggalMulai = nextMulai;
        }
        if (payload.tanggalSelesai !== undefined) {
          var nextSelesai = String(payload.tanggalSelesai || '').trim();
          if (nextSelesai && !/^\d{4}-\d{2}-\d{2}$/.test(nextSelesai)) {
            throw new Error('Format tanggal selesai tayang tidak valid.');
          }
          updPngFields.tanggalSelesai = nextSelesai;
        }
        var effMulai = updPngFields.tanggalMulai !== undefined ? updPngFields.tanggalMulai : String(updPngTarget.tanggalMulai || '');
        var effSelesai = updPngFields.tanggalSelesai !== undefined ? updPngFields.tanggalSelesai : String(updPngTarget.tanggalSelesai || '');
        if (effSelesai && effSelesai < effMulai) {
          throw new Error('Tanggal berakhir tayang tidak boleh lebih awal dari tanggal mulai.');
        }
        if (payload.tautanLampiran !== undefined) {
          var nextLink = String(payload.tautanLampiran || '').trim();
          if (nextLink && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(nextLink)) {
            throw new Error('Tautan lampiran harus diawali https:// atau http:// yang valid.');
          }
          updPngFields.tautanLampiran = nextLink;
        }
        if (payload.labelLampiran !== undefined) {
          updPngFields.labelLampiran = String(payload.labelLampiran || '').trim().slice(0, 60);
        }
        if (payload.disematkan !== undefined) updPngFields.disematkan = Boolean(payload.disematkan);
        if (payload.aktif !== undefined) updPngFields.aktif = Boolean(payload.aktif);
        if (payload.kirimNotifikasi !== undefined) updPngFields.kirimNotifikasi = Boolean(payload.kirimNotifikasi);
        var updPngSaved = updateRecordById_('DB_OPERATIONAL', 'Pengumuman', 'pengumumanId', updPngId, updPngFields);
        var finalPngPin = updPngFields.disematkan !== undefined ? updPngFields.disematkan : parseSheetBool_(updPngTarget.disematkan, false);
        var finalPngAktif = updPngFields.aktif !== undefined ? updPngFields.aktif : parseSheetBool_(updPngTarget.aktif, true);
        var finalPngNotif = updPngFields.kirimNotifikasi !== undefined ? updPngFields.kirimNotifikasi : parseSheetBool_(updPngTarget.kirimNotifikasi, true);
        var finalPngKat = updPngFields.kategori || updPngTarget.kategori || 'Pengumuman';
        var finalPngJudul = updPngFields.judul || updPngTarget.judul || '';
        var finalPngIsi = updPngFields.isi || updPngTarget.isi || '';
        var updPngToday = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        var updPngLive = finalPngAktif && effMulai <= updPngToday && (!effSelesai || effSelesai >= updPngToday);
        if (payload.kirimNotifikasi === true && updPngLive) {
          var updPngExcerpt = String(finalPngIsi).replace(/\s+/g, ' ').slice(0, 140);
          createNotification_(
            ['Admin', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2', 'Pelaksana TURT', 'Pelaksana SDM dan Kinerja', 'Pelaksana Keuangan', 'Pegawai'],
            '',
            finalPngKat + ' (Diperbarui): ' + finalPngJudul,
            updPngExcerpt + (String(finalPngIsi).length > 140 ? '…' : '') + ' — oleh ' + actor.nama + '.',
            'dashboard',
            updPngId
          );
        }
        recordAudit_(actor.userId, actor.nama, 'Pengumuman', 'UPDATE', updPngId, '[' + finalPngKat + '] ' + finalPngJudul);
        return jsonResponse_(true, Object.assign({}, updPngSaved, {
          disematkan: finalPngPin,
          aktif: finalPngAktif,
          kirimNotifikasi: finalPngNotif
        }));

      case 'deletePengumuman':
        requireRoles(['Admin', 'Pelaksana TURT', 'Pelaksana Keuangan', 'Pelaksana SDM dan Kinerja']);
        var delPngId = String(payload.pengumumanId || '').trim();
        var delPngRows = readTable_('DB_OPERATIONAL', 'Pengumuman');
        var delPngTarget = null;
        for (var dpi = 0; dpi < delPngRows.length; dpi++) {
          if (String(delPngRows[dpi].pengumumanId) === delPngId) { delPngTarget = delPngRows[dpi]; break; }
        }
        if (!delPngTarget) throw new Error('Pengumuman tidak ditemukan.');
        deleteRecordById_('DB_OPERATIONAL', 'Pengumuman', 'pengumumanId', delPngId);
        recordAudit_(actor.userId, actor.nama, 'Pengumuman', 'DELETE', delPngId, 'Hapus ' + delPngTarget.kategori + ': ' + delPngTarget.judul);
        return jsonResponse_(true, true);

      case 'createKetidakhadiran':
        requireRoles(['Admin', 'Pelaksana SDM dan Kinerja']);
        var rawAbsDoc = payload.docBase64 || payload.docDataUrl || '';
        var docId = rawAbsDoc ? savePrivateDriveFile_(rawAbsDoc, payload.namaDokumen || ('absen_' + Date.now() + '.pdf'), 'SuratTugas') : '';
        var abs = {
          absenId: 'ABS-' + Date.now(),
          pegawaiId: payload.pegawaiId,
          namaPegawai: payload.namaPegawai,
          nip: payload.nip || '-',
          unitId: payload.unitId,
          jenis: payload.jenis,
          tanggalMulai: payload.tanggalMulai,
          tanggalSelesai: payload.tanggalSelesai,
          lokasiTujuan: payload.lokasiTujuan || '-',
          keterangan: payload.keterangan || '',
          namaDokumen: payload.namaDokumen || '',
          docDriveId: docId,
          createdBy: actor.userId,
          createdAt: new Date().toISOString()
        };
        appendRecord_('DB_KEPEGAWAIAN', 'Ketidakhadiran', abs);
        recordAudit_(actor.userId, actor.nama, 'Ketidakhadiran', 'CREATE', abs.absenId, abs.jenis + ' - ' + abs.namaPegawai);
        return jsonResponse_(true, abs);

      case 'createPlh':
        requireRoles(['Admin', 'Pelaksana SDM dan Kinerja']);
        var rawPlhDoc = payload.docBase64 || payload.docDataUrl || '';
        var plhDocId = rawPlhDoc ? savePrivateDriveFile_(rawPlhDoc, payload.namaDokumen || ('plh_' + Date.now() + '.pdf'), 'SuratPlh') : '';
        var plh = {
          plhId: 'PLH-' + Date.now(),
          pejabatDefinitifId: payload.pejabatDefinitifId,
          namaPejabatDefinitif: payload.namaPejabatDefinitif,
          jabatanDefinitif: payload.jabatanDefinitif,
          pejabatPlhId: payload.pejabatPlhId,
          namaPejabatPlh: payload.namaPejabatPlh,
          jenis: payload.jenis || 'Plh',
          unitId: payload.unitId,
          tanggalMulai: payload.tanggalMulai,
          tanggalSelesai: payload.tanggalSelesai,
          nomorSurat: payload.nomorSurat,
          namaDokumen: payload.namaDokumen || '',
          docDriveId: plhDocId,
          catatan: payload.catatan || '',
          createdAt: new Date().toISOString()
        };
        appendRecord_('DB_KEPEGAWAIAN', 'PenunjukanPlh', plh);
        createNotification_(['Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 1'], '', 'Penunjukan ' + plh.jenis + ' Baru', plh.namaPejabatPlh + ' ditunjuk sebagai ' + plh.jenis + ' ' + plh.jabatanDefinitif + '.', 'kehadiran-plh', plh.plhId);
        recordAudit_(actor.userId, actor.nama, 'PenunjukanPlh', 'CREATE', plh.plhId, plh.jenis + ' ' + plh.namaPejabatPlh);
        return jsonResponse_(true, plh);

      case 'createLembur':
        requireRoles(['Pegawai', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Admin', 'Pelaksana TURT', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2', 'Pelaksana SDM dan Kinerja']);
        var lmbTgl = String(payload.tanggal || '').trim();
        var lmbStartStr = String(payload.jamMulai || '').trim();
        var lmbEndStr = String(payload.jamSelesai || '').trim();
        var lmbUraian = String(payload.uraianTugas || '').trim();
        if (!lmbTgl || !lmbStartStr || !lmbEndStr || !lmbUraian) {
          return jsonResponse_(false, 'Tanggal, jam mulai, jam selesai, dan uraian tugas lembur wajib diisi.');
        }
        var lmbStartParts = lmbStartStr.split(':');
        var lmbEndParts = lmbEndStr.split(':');
        var lmbDiff = ((Number(lmbEndParts[0]) || 0) * 60 + (Number(lmbEndParts[1]) || 0)) - ((Number(lmbStartParts[0]) || 0) * 60 + (Number(lmbStartParts[1]) || 0));
        if (lmbDiff <= 0) {
          return jsonResponse_(false, 'Jam selesai lembur harus lebih besar dari jam mulai.');
        }
        function normNipLemburGas_(raw) {
          var s = String(raw || '').trim().replace(/^'+/, '');
          if (!s || s === '-') return '';
          var digits = s.replace(/[\s.\-\/]/g, '');
          return /^\d{8,24}$/.test(digits) ? digits : '';
        }
        var lmbAllPgw = readTable_('DB_KEPEGAWAIAN', 'DataPegawai');
        var lmbAllUsers = readTable_('DB_CORE', 'Users');
        var lmbPegawaiId = actor.userId;
        var lmbNama = actor.nama;
        var lmbNip = actor.nip || '-';
        var lmbUnitId = actor.unitId;
        var lmbCanPickOther = roles.indexOf('Admin') !== -1 || roles.indexOf('Pelaksana SDM dan Kinerja') !== -1;
        var lmbReqId = lmbCanPickOther && payload.pegawaiId ? String(payload.pegawaiId).trim() : '';
        if (lmbReqId) {
          var lmbMatchedPgw = null;
          for (var lp = 0; lp < lmbAllPgw.length; lp++) {
            if (String(lmbAllPgw[lp].pegawaiId) === lmbReqId) {
              lmbMatchedPgw = lmbAllPgw[lp];
              break;
            }
          }
          if (lmbMatchedPgw) {
            var lmbPgwNipKey = normNipLemburGas_(lmbMatchedPgw.nip);
            var lmbLinkedUser = null;
            if (lmbPgwNipKey) {
              for (var llu = 0; llu < lmbAllUsers.length; llu++) {
                if (normNipLemburGas_(lmbAllUsers[llu].nip) === lmbPgwNipKey) {
                  lmbLinkedUser = sanitizeUser_(lmbAllUsers[llu]);
                  break;
                }
              }
            }
            lmbPegawaiId = lmbLinkedUser ? lmbLinkedUser.userId : String(lmbMatchedPgw.pegawaiId);
            lmbNama = String(lmbMatchedPgw.nama || lmbNama);
            lmbNip = String(lmbMatchedPgw.nip || '-');
            lmbUnitId = String(lmbMatchedPgw.unitId || (lmbLinkedUser ? lmbLinkedUser.unitId : actor.unitId));
          } else {
            for (var lu = 0; lu < lmbAllUsers.length; lu++) {
              if (String(lmbAllUsers[lu].userId) === lmbReqId) {
                var lmbTarget = sanitizeUser_(lmbAllUsers[lu]);
                var lmbTargetNipKey = normNipLemburGas_(lmbTarget.nip);
                var lmbTargetPgw = null;
                if (lmbTargetNipKey) {
                  for (var lp2 = 0; lp2 < lmbAllPgw.length; lp2++) {
                    if (normNipLemburGas_(lmbAllPgw[lp2].nip) === lmbTargetNipKey) {
                      lmbTargetPgw = lmbAllPgw[lp2];
                      break;
                    }
                  }
                }
                lmbPegawaiId = lmbTarget.userId;
                lmbNama = lmbTargetPgw ? String(lmbTargetPgw.nama || lmbTarget.nama) : lmbTarget.nama;
                lmbNip = lmbTargetPgw ? String(lmbTargetPgw.nip || lmbTarget.nip || '-') : (lmbTarget.nip || '-');
                lmbUnitId = lmbTargetPgw ? String(lmbTargetPgw.unitId || lmbTarget.unitId) : lmbTarget.unitId;
                break;
              }
            }
          }
        } else {
          var lmbSelfNipKey = normNipLemburGas_(actor.nip);
          if (lmbSelfNipKey) {
            for (var lps = 0; lps < lmbAllPgw.length; lps++) {
              if (normNipLemburGas_(lmbAllPgw[lps].nip) === lmbSelfNipKey) {
                lmbNama = String(lmbAllPgw[lps].nama || lmbNama);
                lmbNip = String(lmbAllPgw[lps].nip || lmbNip);
                lmbUnitId = String(lmbAllPgw[lps].unitId || lmbUnitId);
                break;
              }
            }
          }
        }
        var rawLmbDoc = payload.docBase64 || payload.docDataUrl || '';
        var lmbDocId = rawLmbDoc ? savePrivateDriveFile_(rawLmbDoc, payload.namaDokumen || ('lembur_' + Date.now() + '.pdf'), 'SuratLembur') : '';
        var lmb = {
          lemburId: 'LMB-' + Date.now(),
          pegawaiId: lmbPegawaiId,
          namaPegawai: lmbNama,
          nip: lmbNip,
          unitId: lmbUnitId,
          tanggal: lmbTgl,
          jamMulai: lmbStartStr,
          jamSelesai: lmbEndStr,
          durasiJam: Number((lmbDiff / 60).toFixed(2)),
          uraianTugas: lmbUraian,
          outputLembur: payload.outputLembur ? String(payload.outputLembur).trim() : '',
          namaDokumen: payload.namaDokumen || '',
          docDriveId: lmbDocId,
          status: 'Diajukan',
          konfirmatorId: '',
          namaKonfirmator: '',
          confirmedAt: '',
          createdAt: new Date().toISOString()
        };
        appendRecord_('DB_KEPEGAWAIAN', 'PengajuanLembur', lmb);
        createNotification_(['Pelaksana SDM dan Kinerja', 'Admin'], '', 'Pengajuan Lembur Pegawai', lmb.namaPegawai + ' mengajukan lembur pada ' + lmb.tanggal + ' (' + lmb.jamMulai + '–' + lmb.jamSelesai + ' WIB).', 'kehadiran-lembur', lmb.lemburId);
        recordAudit_(actor.userId, actor.nama, 'PengajuanLembur', 'CREATE', lmb.lemburId, 'Pengajuan lembur ' + lmb.namaPegawai);
        return jsonResponse_(true, lmb);

      case 'confirmLembur':
        requireRoles(['Pelaksana SDM dan Kinerja', 'Admin']);
        var lemburRows = readTable_('DB_KEPEGAWAIAN', 'PengajuanLembur');
        var curLmb = null;
        for (var cli = 0; cli < lemburRows.length; cli++) {
          if (String(lemburRows[cli].lemburId) === String(payload.lemburId)) { curLmb = lemburRows[cli]; break; }
        }
        if (!curLmb) return jsonResponse_(false, 'Data pengajuan lembur tidak ditemukan.');
        if (curLmb.status === 'Terkonfirmasi') return jsonResponse_(false, 'Pengajuan lembur ini sudah terkonfirmasi.');
        var updatedLmb = updateRecordById_('DB_KEPEGAWAIAN', 'PengajuanLembur', 'lemburId', payload.lemburId, {
          status: 'Terkonfirmasi',
          konfirmatorId: actor.userId,
          namaKonfirmator: actor.nama,
          confirmedAt: new Date().toISOString()
        });
        createNotification_(['Pegawai'], updatedLmb.pegawaiId, 'Pengajuan Lembur Terkonfirmasi', 'Pengajuan lembur Anda pada ' + updatedLmb.tanggal + ' telah dikonfirmasi.', 'kehadiran-lembur', updatedLmb.lemburId);
        recordAudit_(actor.userId, actor.nama, 'PengajuanLembur', 'CONFIRM', updatedLmb.lemburId, 'Konfirmasi lembur ' + updatedLmb.namaPegawai);
        return jsonResponse_(true, updatedLmb);

      case 'savePegawaiBatch':
        requireRoles(['Admin', 'Pelaksana SDM dan Kinerja']);
        var pgwItems = Array.isArray(payload.items) ? payload.items : [];
        if (pgwItems.length === 0) return jsonResponse_(false, 'Tidak ada data pegawai untuk disimpan.');
        var existingPgw = readTable_('DB_KEPEGAWAIAN', 'DataPegawai');
        var pgwByNip = {};
        existingPgw.forEach(function (p) {
          if (p.nip) pgwByNip[String(p.nip).trim()] = p;
        });
        var pgwNow = new Date().toISOString();
        var pgwTs = Date.now();
        var pgwInsertBatch = [];
        var pgwUpdatedList = [];
        for (var pgi = 0; pgi < pgwItems.length; pgi++) {
          var rowP = pgwItems[pgi] || {};
          var pNama = String(rowP.nama || '').trim();
          var pNip = String(rowP.nip || '').trim();
          if (!pNama || !pNip) continue;
          var pObj = {
            nama: pNama,
            nip: pNip,
            tanggalLahir: String(rowP.tanggalLahir || '').trim(),
            pangkatGol: String(rowP.pangkatGol || '').trim(),
            unitId: String(rowP.unitId || '').trim(),
            unitKerja: String(rowP.unitKerja || '').trim(),
            pendidikanTerakhir: String(rowP.pendidikanTerakhir || '').trim(),
            eselon: String(rowP.eselon || 'Non-Eselon').trim(),
            jabatan: String(rowP.jabatan || '').trim(),
            updatedAt: pgwNow
          };
          if (pgwByNip[pNip]) {
            var updP = updateRecordById_('DB_KEPEGAWAIAN', 'DataPegawai', 'pegawaiId', pgwByNip[pNip].pegawaiId, pObj);
            pgwUpdatedList.push(updP);
          } else {
            var newP = Object.assign({
              pegawaiId: 'PGW-' + pgwTs + '-' + pgi,
              createdBy: actor.userId,
              createdAt: pgwNow
            }, pObj);
            pgwInsertBatch.push(newP);
            pgwByNip[pNip] = newP;
          }
        }
        if (pgwInsertBatch.length === 0 && pgwUpdatedList.length === 0) {
          return jsonResponse_(false, 'Tidak ada baris data pegawai yang valid (Nama dan NIP wajib diisi).');
        }
        if (pgwInsertBatch.length > 0) {
          appendRecordsBatch_('DB_KEPEGAWAIAN', 'DataPegawai', pgwInsertBatch);
        }
        recordAudit_(actor.userId, actor.nama, 'DataPegawai', 'IMPORT', 'PGW-' + pgwTs, 'Simpan ' + pgwInsertBatch.length + ' baru & perbarui ' + pgwUpdatedList.length + ' pegawai');
        return jsonResponse_(true, {
          insertedCount: pgwInsertBatch.length,
          updatedCount: pgwUpdatedList.length,
          items: readTable_('DB_KEPEGAWAIAN', 'DataPegawai')
        });

      case 'updatePegawai':
        requireRoles(['Admin', 'Pelaksana SDM dan Kinerja']);
        var pgwUpd = updateRecordById_('DB_KEPEGAWAIAN', 'DataPegawai', 'pegawaiId', String(payload.pegawaiId || ''), Object.assign({}, payload.updates || {}, {
          updatedAt: new Date().toISOString()
        }));
        recordAudit_(actor.userId, actor.nama, 'DataPegawai', 'UPDATE', String(payload.pegawaiId || ''), 'Perbarui data pegawai ' + (pgwUpd.nama || ''));
        return jsonResponse_(true, pgwUpd);

      case 'deletePegawai':
        requireRoles(['Admin', 'Pelaksana SDM dan Kinerja']);
        var pgwDel = deleteRecordById_('DB_KEPEGAWAIAN', 'DataPegawai', 'pegawaiId', String(payload.pegawaiId || ''));
        recordAudit_(actor.userId, actor.nama, 'DataPegawai', 'DELETE', String(payload.pegawaiId || ''), 'Hapus data pegawai');
        return jsonResponse_(true, pgwDel);

      case 'saveRencanaBelanja':
        requireRoles(['Admin', 'Pelaksana Keuangan', 'Sekretaris Pimpinan Tingkat 2']);
        var rncScope = getSekpim2ScopedUnitId(['Admin', 'Pelaksana Keuangan']);
        var rncReqUnit = String(payload.unitId || '').trim();
        if (rncScope && rncReqUnit && rncReqUnit !== rncScope.unitId) {
          throw new Error('Akses ditolak: Anda hanya dapat merekam rencana belanja untuk unit kerja Anda sendiri.');
        }
        var rncAkun = String(payload.akunBelanja || '').trim();
        var rncJenis = String(payload.jenisBelanja || (/^5[123]/.test(rncAkun) ? rncAkun.slice(0, 2) : '52'));
        var rncBulan = Number(payload.bulan);
        var validRncBulan = rncBulan >= 1 && rncBulan <= 12 ? Math.round(rncBulan) : '';
        var rncTw = validRncBulan ? Math.ceil(validRncBulan / 3) : (Number(payload.triwulan) || 1);
        var rnc = Object.assign({ rencanaId: 'RNC-' + Date.now(), updatedAt: new Date().toISOString() }, payload, {
          unitId: rncScope ? rncScope.unitId : rncReqUnit,
          jenisBelanja: rncJenis,
          akunBelanja: rncAkun,
          triwulan: rncTw >= 1 && rncTw <= 4 ? rncTw : 1,
          bulan: validRncBulan
        });
        appendRecord_('DB_SUPPORT', 'RencanaBelanja', rnc);
        recordAudit_(actor.userId, actor.nama, 'RencanaBelanja', 'CREATE', rnc.rencanaId, rnc.jenisBelanja + ' · ' + rnc.akunBelanja);
        return jsonResponse_(true, rnc);

      case 'updateRencanaBelanjaUnit':
        requireRoles(['Pelaksana Keuangan']);
        var updRncId = String(payload.rencanaId || '').trim();
        var nextRncUnitId = String(payload.unitId || '').trim();
        if (!updRncId || !nextRncUnitId) {
          return jsonResponse_(false, 'ID rencana belanja dan unit kerja tujuan wajib diisi.');
        }
        var allUnitList = readTable_('DB_CORE', 'UnitKerja');
        var targetUnitObj = null;
        for (var ui = 0; ui < allUnitList.length; ui++) {
          if (String(allUnitList[ui].unitId) === nextRncUnitId) {
            targetUnitObj = allUnitList[ui];
            break;
          }
        }
        if (!targetUnitObj) {
          return jsonResponse_(false, 'Unit kerja tujuan tidak ditemukan.');
        }
        var allRncRows = readTable_('DB_SUPPORT', 'RencanaBelanja');
        var existingRncRow = null;
        for (var ri = 0; ri < allRncRows.length; ri++) {
          if (String(allRncRows[ri].rencanaId) === updRncId) {
            existingRncRow = allRncRows[ri];
            break;
          }
        }
        if (!existingRncRow) {
          return jsonResponse_(false, 'Data rencana belanja tidak ditemukan.');
        }
        var prevRncUnitId = String(existingRncRow.unitId || '');
        var updatedRnc = updateRecordById_('DB_SUPPORT', 'RencanaBelanja', 'rencanaId', updRncId, {
          unitId: nextRncUnitId,
          updatedAt: new Date().toISOString()
        });
        var allRlsRows = readTable_('DB_SUPPORT', 'RealisasiBelanja');
        for (var rli = 0; rli < allRlsRows.length; rli++) {
          if (String(allRlsRows[rli].rencanaId) === updRncId) {
            updateRecordById_('DB_SUPPORT', 'RealisasiBelanja', 'realisasiId', allRlsRows[rli].realisasiId, {
              unitId: nextRncUnitId
            });
          }
        }
        recordAudit_(
          actor.userId,
          actor.nama,
          'RencanaBelanja',
          'UPDATE',
          updRncId,
          'Ubah unit kerja ' + prevRncUnitId + ' -> ' + nextRncUnitId + ' (' + String(existingRncRow.akunBelanja || '') + ')'
        );
        return jsonResponse_(true, updatedRnc);

      case 'updatePaguBelanjaUnit':
        requireRoles(['Pelaksana Keuangan']);
        var paguNextUnitId = String(payload.unitId || '').trim();
        var paguItemIds = Array.isArray(payload.paguIds) ? payload.paguIds : [];
        var paguRncIds = Array.isArray(payload.rencanaIds) ? payload.rencanaIds : [];
        var paguRevIds = Array.isArray(payload.revisiIds) ? payload.revisiIds : [];
        if (!paguNextUnitId || (paguItemIds.length === 0 && paguRncIds.length === 0 && paguRevIds.length === 0)) {
          return jsonResponse_(false, 'Unit kerja tujuan dan referensi item pagu wajib diisi.');
        }
        var allUnitsForPagu = readTable_('DB_CORE', 'UnitKerja');
        var validPaguUnit = false;
        for (var pui = 0; pui < allUnitsForPagu.length; pui++) {
          if (String(allUnitsForPagu[pui].unitId) === paguNextUnitId) {
            validPaguUnit = true;
            break;
          }
        }
        if (!validPaguUnit) {
          return jsonResponse_(false, 'Unit kerja tujuan tidak ditemukan.');
        }
        var paguNowIso = new Date().toISOString();
        var paguRefIdMap = {};
        var updatedPaguItemIds = [];
        var updatedPaguRncIds = [];
        var updatedPaguRevIds = [];
        for (var pii = 0; pii < paguItemIds.length; pii++) {
          var pidPagu = String(paguItemIds[pii] || '').trim();
          if (!pidPagu) continue;
          paguRefIdMap[pidPagu] = true;
          try {
            updateRecordById_('DB_SUPPORT', 'PaguBelanja', 'paguId', pidPagu, {
              unitId: paguNextUnitId,
              updatedAt: paguNowIso
            });
            updatedPaguItemIds.push(pidPagu);
          } catch (ePaguUpd) {
            // Skip if row does not exist
          }
        }
        for (var prci = 0; prci < paguRncIds.length; prci++) {
          var pidRnc = String(paguRncIds[prci] || '').trim();
          if (!pidRnc) continue;
          paguRefIdMap[pidRnc] = true;
          try {
            updateRecordById_('DB_SUPPORT', 'RencanaBelanja', 'rencanaId', pidRnc, {
              unitId: paguNextUnitId,
              updatedAt: paguNowIso
            });
            updatedPaguRncIds.push(pidRnc);
          } catch (eRncUpd) {
            // Skip if row does not exist
          }
        }
        for (var prvi = 0; prvi < paguRevIds.length; prvi++) {
          var pidRev = String(paguRevIds[prvi] || '').trim();
          if (!pidRev) continue;
          try {
            updateRecordById_('DB_SUPPORT', 'RevisiBelanja', 'revisiId', pidRev, {
              unitId: paguNextUnitId
            });
            updatedPaguRevIds.push(pidRev);
          } catch (eRevUpd) {
            // Skip if row does not exist
          }
        }
        if (updatedPaguItemIds.length > 0 || updatedPaguRncIds.length > 0) {
          var paguLinkedRls = readTable_('DB_SUPPORT', 'RealisasiBelanja');
          for (var prli = 0; prli < paguLinkedRls.length; prli++) {
            if (paguRefIdMap[String(paguLinkedRls[prli].rencanaId || '')]) {
              updateRecordById_('DB_SUPPORT', 'RealisasiBelanja', 'realisasiId', paguLinkedRls[prli].realisasiId, {
                unitId: paguNextUnitId
              });
            }
          }
        }
        recordAudit_(
          actor.userId,
          actor.nama,
          'PaguBelanja',
          'UPDATE_UNIT',
          updatedPaguItemIds[0] || updatedPaguRncIds[0] || updatedPaguRevIds[0] || paguNextUnitId,
          'Ubah unit kerja pagu -> ' + paguNextUnitId + ' (' + String(payload.label || '-') + ')'
        );
        return jsonResponse_(true, {
          unitId: paguNextUnitId,
          updatedPaguIds: updatedPaguItemIds,
          updatedRencanaIds: updatedPaguRncIds,
          updatedRevisiIds: updatedPaguRevIds,
          updatedAt: paguNowIso
        });

      case 'saveRealisasiBelanja':
        requireRoles(['Admin', 'Pelaksana Keuangan']);
        var rlsAkun = String(payload.akunBelanja || '').trim();
        var rlsJenis = String(payload.jenisBelanja || (/^5[123]/.test(rlsAkun) ? rlsAkun.slice(0, 2) : '52'));
        var rls = Object.assign({
          realisasiId: 'RLS-' + Date.now(),
          uraian: String(payload.uraian || ''),
          sourceType: payload.sourceType === 'fa-detail-16' ? 'fa-detail-16' : 'manual',
          createdBy: actor.userId,
          createdAt: new Date().toISOString()
        }, payload, {
          jenisBelanja: rlsJenis,
          akunBelanja: rlsAkun
        });
        appendRecord_('DB_SUPPORT', 'RealisasiBelanja', rls);
        recordAudit_(actor.userId, actor.nama, 'RealisasiBelanja', 'CREATE', rls.realisasiId, 'Realisasi Rp ' + rls.nominalRealisasi);
        return jsonResponse_(true, rls);

      case 'updateRealisasiBelanja':
        requireRoles(['Admin', 'Pelaksana Keuangan']);
        var updRlsId = String(payload.realisasiId || '').trim();
        if (!updRlsId) return jsonResponse_(false, 'ID transaksi realisasi wajib diisi.');
        var updRlsRows = readTable_('DB_SUPPORT', 'RealisasiBelanja');
        var updRlsTarget = null;
        for (var urIdx = 0; urIdx < updRlsRows.length; urIdx++) {
          if (String(updRlsRows[urIdx].realisasiId || '') === updRlsId) {
            updRlsTarget = updRlsRows[urIdx];
            break;
          }
        }
        if (!updRlsTarget) return jsonResponse_(false, 'Data transaksi realisasi belanja tidak ditemukan.');
        var updRlsBlnRaw = Number(payload.bulan !== undefined ? payload.bulan : updRlsTarget.bulan);
        var updRlsBln = Math.min(12, Math.max(1, Math.round(updRlsBlnRaw || 1)));
        var updRlsTwRaw = Number(payload.triwulan !== undefined ? payload.triwulan : (updRlsTarget.triwulan || Math.ceil(updRlsBln / 3)));
        var updRlsTw = (updRlsTwRaw >= 1 && updRlsTwRaw <= 4) ? updRlsTwRaw : Math.ceil(updRlsBln / 3);
        var updRlsNom = Math.round(Number(payload.nominalRealisasi !== undefined ? payload.nominalRealisasi : updRlsTarget.nominalRealisasi) || 0);
        if (updRlsNom <= 0) return jsonResponse_(false, 'Nominal realisasi harus lebih besar dari Rp 0.');
        var updRlsAkun = String(payload.akunBelanja || updRlsTarget.akunBelanja || '').trim();
        var updRlsJenis = String(payload.jenisBelanja || updRlsTarget.jenisBelanja || (/^5[123]/.test(updRlsAkun) ? updRlsAkun.slice(0, 2) : '52'));
        var updRlsMerged = updateRecordById_('DB_SUPPORT', 'RealisasiBelanja', 'realisasiId', updRlsId, {
          rencanaId: String(payload.rencanaId !== undefined ? payload.rencanaId : (updRlsTarget.rencanaId || '')),
          tahun: Number(payload.tahun || updRlsTarget.tahun),
          triwulan: updRlsTw,
          bulan: updRlsBln,
          unitId: String(payload.unitId || updRlsTarget.unitId || ''),
          jenisBelanja: updRlsJenis,
          akunBelanja: updRlsAkun,
          uraian: String(payload.uraian !== undefined ? payload.uraian : (updRlsTarget.uraian || '')).trim(),
          nominalRealisasi: updRlsNom,
          keterangan: String(payload.keterangan !== undefined ? payload.keterangan : (updRlsTarget.keterangan || '')).trim()
        });
        recordAudit_(actor.userId, actor.nama, 'RealisasiBelanja', 'UPDATE', updRlsId, 'Ubah realisasi Rp ' + updRlsNom);
        return jsonResponse_(true, updRlsMerged);

      case 'deleteRealisasiBelanja':
        requireRoles(['Admin', 'Pelaksana Keuangan']);
        var delRlsId = String(payload.realisasiId || '').trim();
        if (!delRlsId) return jsonResponse_(false, 'ID transaksi realisasi wajib diisi.');
        deleteRecordById_('DB_SUPPORT', 'RealisasiBelanja', 'realisasiId', delRlsId);
        recordAudit_(actor.userId, actor.nama, 'RealisasiBelanja', 'DELETE', delRlsId, 'Hapus realisasi belanja');
        return jsonResponse_(true, true);

      case 'importFaRealisasi':
        requireRoles(['Admin', 'Pelaksana Keuangan']);
        var faRlsTahun = Math.round(Number(payload.tahun || new Date().getFullYear()));
        var faRlsBulanRaw = Math.round(Number(payload.bulan || 0));
        if (!faRlsTahun || faRlsTahun < 2000 || faRlsBulanRaw < 1 || faRlsBulanRaw > 12) {
          return jsonResponse_(false, 'Tahun dan bulan periode realisasi FA Detail wajib valid (1-12).');
        }
        var faRlsBulan = faRlsBulanRaw;
        var faRlsTw = Math.ceil(faRlsBulan / 3);
        var faRlsRawItems = Array.isArray(payload.items) ? payload.items : [];
        var faRlsValidItems = [];
        for (var fri = 0; fri < faRlsRawItems.length; fri++) {
          var frItem = faRlsRawItems[fri] || {};
          var frNom = Math.round(Number(frItem.nominalRealisasi) || 0);
          var frAkun = String(frItem.akunBelanja || '').trim();
          if (frNom > 0 && frAkun) {
            faRlsValidItems.push({
              rencanaId: String(frItem.rencanaId || '').trim(),
              unitId: String(frItem.unitId || 'UNIT-UMUM').trim() || 'UNIT-UMUM',
              akunBelanja: frAkun,
              jenisBelanja: String(frItem.jenisBelanja || '').trim(),
              uraian: String(frItem.uraian || '').trim(),
              nominalRealisasi: frNom,
              keterangan: String(frItem.keterangan || '').trim()
            });
          }
        }
        if (faRlsValidItems.length === 0) {
          return jsonResponse_(false, 'Tidak ada baris realisasi FA Detail bernilai lebih dari Rp 0 yang dipilih.');
        }
        var existingRlsRows = readTable_('DB_SUPPORT', 'RealisasiBelanja');
        var faRemovedIds = [];
        for (var eri = 0; eri < existingRlsRows.length; eri++) {
          var erRow = existingRlsRows[eri];
          var isFaRow = (
            erRow.sourceType === 'fa-detail-16' ||
            String(erRow.batchId || '').indexOf('RLS-FA-') === 0 ||
            String(erRow.realisasiId || '').indexOf('RLS-FA-') === 0
          );
          var erBlnNum = Number(erRow.bulan);
          var erTwNum = Number(erRow.triwulan);
          var erResolvedBln = (!isNaN(erBlnNum) && erBlnNum >= 1 && erBlnNum <= 12)
            ? Math.round(erBlnNum)
            : ((erTwNum >= 1 && erTwNum <= 4) ? (erTwNum - 1) * 3 + 1 : 1);
          if (isFaRow && Number(erRow.tahun) === faRlsTahun && erResolvedBln === faRlsBulan && erRow.realisasiId) {
            faRemovedIds.push(String(erRow.realisasiId));
          }
        }
        if (faRemovedIds.length > 0) {
          deleteRecordsByIds_('DB_SUPPORT', 'RealisasiBelanja', 'realisasiId', faRemovedIds);
        }
        var faRlsNow = new Date().toISOString();
        var faRlsTs = Date.now();
        var faRlsBatchId = 'RLS-FA-' + faRlsTs;
        var faRlsCreated = [];
        var faRlsTotal = 0;
        for (var fci = 0; fci < faRlsValidItems.length; fci++) {
          var fcItem = faRlsValidItems[fci];
          var fcJenis = fcItem.jenisBelanja || (/^5[123]/.test(fcItem.akunBelanja) ? fcItem.akunBelanja.slice(0, 2) : '52');
          faRlsTotal += fcItem.nominalRealisasi;
          faRlsCreated.push({
            realisasiId: faRlsBatchId + '-' + fci,
            rencanaId: fcItem.rencanaId,
            tahun: faRlsTahun,
            triwulan: faRlsTw,
            bulan: faRlsBulan,
            unitId: fcItem.unitId,
            jenisBelanja: fcJenis,
            akunBelanja: fcItem.akunBelanja,
            uraian: fcItem.uraian,
            nominalRealisasi: fcItem.nominalRealisasi,
            keterangan: fcItem.keterangan,
            batchId: faRlsBatchId,
            sourceType: 'fa-detail-16',
            createdBy: actor.userId,
            createdAt: faRlsNow
          });
        }
        appendRecordsBatch_('DB_SUPPORT', 'RealisasiBelanja', faRlsCreated);
        recordAudit_(
          actor.userId,
          actor.nama,
          'RealisasiBelanja',
          'IMPORT_FA_REALISASI',
          faRlsBatchId,
          'Impor FA Detail Realisasi TA ' + faRlsTahun + ' Bulan ' + faRlsBulan + ': ' + faRlsCreated.length + ' akun (Rp ' + faRlsTotal + '), ganti ' + faRemovedIds.length + ' data batch sebelumnya'
        );
        return jsonResponse_(true, {
          tahun: faRlsTahun,
          bulan: faRlsBulan,
          triwulan: faRlsTw,
          batchId: faRlsBatchId,
          insertedCount: faRlsCreated.length,
          replacedCount: faRemovedIds.length,
          removedIds: faRemovedIds,
          totalNominal: faRlsTotal,
          createdRealisasi: faRlsCreated
        });

      case 'saveRevisiBelanja':
        requireRoles(['Admin', 'Pelaksana Keuangan']);
        var revNom = Math.round(Number(payload.nominalRevisi) || 0);
        if (revNom <= 0) return jsonResponse_(false, 'Nominal revisi harus lebih besar dari Rp 0.');
        var rev = Object.assign({
          revisiId: 'REV-' + Date.now(),
          uraian: payload.uraian || '',
          createdBy: actor.userId,
          createdAt: new Date().toISOString()
        }, payload, {
          jenisRevisi: payload.jenisRevisi === 'Pengurangan' ? 'Pengurangan' : 'Penambahan',
          nominalRevisi: revNom
        });
        appendRecord_('DB_SUPPORT', 'RevisiBelanja', rev);
        recordAudit_(actor.userId, actor.nama, 'RevisiBelanja', 'CREATE', rev.revisiId, 'Revisi TW ' + rev.triwulan + ' (' + rev.jenisRevisi + ' Rp ' + rev.nominalRevisi + ')');
        return jsonResponse_(true, rev);

      case 'deleteRevisiBelanja':
        requireRoles(['Admin', 'Pelaksana Keuangan']);
        deleteRecordById_('DB_SUPPORT', 'RevisiBelanja', 'revisiId', String(payload.revisiId || ''));
        recordAudit_(actor.userId, actor.nama, 'RevisiBelanja', 'DELETE', String(payload.revisiId || ''), 'Hapus revisi belanja');
        return jsonResponse_(true, true);

      case 'deletePaguDokumen':
        requireRoles(['Admin', 'Pelaksana Keuangan']);
        var delDocId = String(payload.dokumenId || '').trim();
        var delPaguIdsPayload = Array.isArray(payload.paguIds) ? payload.paguIds.map(String) : [];
        var delRncIdsPayload = Array.isArray(payload.rencanaIds) ? payload.rencanaIds.map(String) : [];
        var delRevIdsPayload = Array.isArray(payload.revisiIds) ? payload.revisiIds.map(String) : [];
        var allPaguDocs = readTable_('DB_SUPPORT', 'PaguDokumen');
        var targetPaguDoc = null;
        if (delDocId) {
          for (var pdi = 0; pdi < allPaguDocs.length; pdi++) {
            if (String(allPaguDocs[pdi].dokumenId || '').trim() === delDocId) {
              targetPaguDoc = allPaguDocs[pdi];
              break;
            }
          }
        }
        var hasLegacyMemberIds = delPaguIdsPayload.length > 0 || delRncIdsPayload.length > 0 || delRevIdsPayload.length > 0;
        if (!targetPaguDoc && !hasLegacyMemberIds) {
          return jsonResponse_(false, 'Dokumen riwayat pagu tidak ditemukan.');
        }
        if (targetPaguDoc) {
          deleteRecordById_('DB_SUPPORT', 'PaguDokumen', 'dokumenId', delDocId);
        }
        var paguDelMap = {};
        delPaguIdsPayload.forEach(function (id) { if (id) paguDelMap[id] = true; });
        if (delDocId) {
          readTable_('DB_SUPPORT', 'PaguBelanja').forEach(function (row) {
            if (String(row.batchId || '').trim() === delDocId && row.paguId) {
              paguDelMap[String(row.paguId)] = true;
            }
          });
        }
        deleteRecordsByIds_('DB_SUPPORT', 'PaguBelanja', 'paguId', Object.keys(paguDelMap));

        var rncDelMap = {};
        delRncIdsPayload.forEach(function (id) { if (id) rncDelMap[id] = true; });
        if (delDocId) {
          readTable_('DB_SUPPORT', 'RencanaBelanja').forEach(function (row) {
            if (String(row.batchId || '').trim() === delDocId && row.rencanaId) {
              rncDelMap[String(row.rencanaId)] = true;
            }
          });
        }
        deleteRecordsByIds_('DB_SUPPORT', 'RencanaBelanja', 'rencanaId', Object.keys(rncDelMap));

        var revDelMap = {};
        delRevIdsPayload.forEach(function (id) { if (id) revDelMap[id] = true; });
        if (delDocId) {
          readTable_('DB_SUPPORT', 'RevisiBelanja').forEach(function (row) {
            if (String(row.batchId || '').trim() === delDocId && row.revisiId) {
              revDelMap[String(row.revisiId)] = true;
            }
          });
        }
        deleteRecordsByIds_('DB_SUPPORT', 'RevisiBelanja', 'revisiId', Object.keys(revDelMap));

        var delCfgRows = readTable_('DB_CORE', 'Config');
        var delDefMap = {};
        var hasDefKey = false;
        delCfgRows.forEach(function (r) {
          if (r.key === 'defaultPaguByYearJson') {
            hasDefKey = true;
            try { delDefMap = JSON.parse(r.value || '{}') || {}; } catch (e) { delDefMap = {}; }
          }
        });
        var defMapChanged = false;
        if (delDocId) {
          Object.keys(delDefMap).forEach(function (yrKey) {
            if (String(delDefMap[yrKey]) === delDocId) {
              delete delDefMap[yrKey];
              defMapChanged = true;
            }
          });
        }
        if (defMapChanged && hasDefKey) {
          updateRecordById_('DB_CORE', 'Config', 'key', 'defaultPaguByYearJson', { value: JSON.stringify(delDefMap) });
        }
        var delAuditMsg = targetPaguDoc
          ? ('Hapus dokumen ' + targetPaguDoc.jenisData + ' TA ' + targetPaguDoc.tahun)
          : ('Hapus riwayat pagu legacy (' + String(payload.label || delDocId || '-') + ')');
        recordAudit_(actor.userId, actor.nama, 'PaguDokumen', 'DELETE', delDocId || 'LEGACY', delAuditMsg);
        return jsonResponse_(true, { dokumenId: delDocId, defaultPaguByYear: delDefMap });

      case 'setDefaultPagu':
        requireRoles(['Admin', 'Pelaksana Keuangan']);
        var defTahun = Number(payload.tahun);
        var defDokId = String(payload.dokumenId || '').trim();
        if (!defTahun || defTahun < 2000 || !defDokId) {
          return jsonResponse_(false, 'Tahun dan dokumen pagu default wajib dipilih.');
        }
        var cfgTableRows = readTable_('DB_CORE', 'Config');
        var existingDefMap = {};
        var defRowExists = false;
        cfgTableRows.forEach(function (r) {
          if (r.key === 'defaultPaguByYearJson') {
            defRowExists = true;
            try { existingDefMap = JSON.parse(r.value || '{}') || {}; } catch (e) { existingDefMap = {}; }
          }
        });
        existingDefMap[String(defTahun)] = defDokId;
        var nextDefJson = JSON.stringify(existingDefMap);
        if (defRowExists) {
          updateRecordById_('DB_CORE', 'Config', 'key', 'defaultPaguByYearJson', { value: nextDefJson });
        } else {
          appendRecord_('DB_CORE', 'Config', { key: 'defaultPaguByYearJson', value: nextDefJson });
        }
        recordAudit_(actor.userId, actor.nama, 'Config', 'SET_DEFAULT_PAGU', defDokId, 'Tetapkan pagu default TA ' + defTahun + ': ' + String(payload.label || defDokId));
        return jsonResponse_(true, { tahun: defTahun, dokumenId: defDokId, defaultPaguByYear: existingDefMap });

      case 'importPokBelanja':
        var pokMode = payload.importMode === 'revisi' ? 'revisi' : 'rencana';
        requireRoles(
          pokMode === 'revisi'
            ? ['Admin', 'Pelaksana Keuangan']
            : ['Admin', 'Pelaksana Keuangan', 'Sekretaris Pimpinan Tingkat 2']
        );
        var pokTahun = Number(payload.tahun || new Date().getFullYear());
        var pokBulanRaw = Number(payload.bulan);
        var pokBulan = pokBulanRaw >= 1 && pokBulanRaw <= 12 ? Math.round(pokBulanRaw) : '';
        var pokTwRaw = Number(payload.triwulan || (pokBulan ? Math.ceil(pokBulan / 3) : 1));
        var pokTw = pokTwRaw >= 1 && pokTwRaw <= 4 ? pokTwRaw : 1;
        var pokSourceType = String(payload.sourceType || '').trim();
        var pokTanggalDok = String(payload.tanggalDokumen || payload.tanggalRevisi || '').trim();
        var pokNomorDok = String(payload.nomorDokumen || '').trim();
        var pokRevKeRaw = Number(payload.revisiKe);
        var pokRevKe = (!isNaN(pokRevKeRaw) && pokRevKeRaw > 0) ? Math.round(pokRevKeRaw) : '';
        var pokKatRev = String(payload.kategoriRevisi || '').trim();
        var pokStrategy = payload.duplicateStrategy === 'append' ? 'append' : 'upsert';
        var pokItems = Array.isArray(payload.items) ? payload.items : [];
        if (pokItems.length === 0) return jsonResponse_(false, 'Tidak ada data POK untuk diimpor.');
        var pokNow = new Date().toISOString();
        var pokTs = Date.now();
        var pokDocId = 'PAGU-DOC-' + pokTs;
        var pokBatch = [];
        var pokUpdatedCount = 0;
        var pokTotalNominal = 0;
        var pokNetNominal = 0;

        if (pokMode === 'rencana') {
          if (pokSourceType === 'fa-detail-16') {
            var paguBatch = [];
            for (var pfi = 0; pfi < pokItems.length; pfi++) {
              var pfRow = pokItems[pfi] || {};
              var pfAkun = String(pfRow.akunBelanja || '').trim();
              var pfUraian = String(pfRow.uraian || '').trim();
              var pfPagu = Math.round(Number(pfRow.pagu) || 0);
              if (!pfAkun || !pfUraian || pfPagu <= 0) continue;
              var pfUnit = String(pfRow.unitId || payload.defaultUnitId || 'UNIT-UMUM');
              var pfJenis = String(pfRow.jenisBelanja || (/^5[123]/.test(pfAkun) ? pfAkun.slice(0, 2) : '52'));
              paguBatch.push({
                paguId: 'PAGU-' + pokTs + '-' + pfi,
                tahun: pokTahun,
                triwulan: pokTw,
                bulan: pokBulan,
                unitId: pfUnit,
                jenisBelanja: pfJenis,
                akunBelanja: pfAkun,
                uraian: pfUraian,
                pagu: pfPagu,
                tanggalDokumen: pokTanggalDok,
                nomorDokumen: pokNomorDok,
                batchId: pokDocId,
                sourceType: 'fa-detail-16',
                updatedAt: pokNow
              });
              pokTotalNominal += pfPagu;
            }
            if (paguBatch.length === 0) {
              return jsonResponse_(false, 'Tidak ada baris FA Detail 16 yang valid untuk disimpan ke Daftar Pagu Belanja.');
            }
            appendRecordsBatch_('DB_SUPPORT', 'PaguBelanja', paguBatch);
            var createdAwalFaDoc = {
              dokumenId: pokDocId,
              tahun: pokTahun,
              bulan: pokBulan || ((pokTw - 1) * 3 + 1),
              tanggal: pokTanggalDok || pokNow.slice(0, 10),
              nomorDokumen: pokNomorDok || '-',
              jenisData: 'Pagu Awal',
              jenisRevisi: '-',
              revisiKe: '',
              paguTotal: Math.round(Number(payload.paguTotalDokumen) || pokTotalNominal),
              netRevisi: '',
              jumlahAkun: paguBatch.length,
              createdBy: actor.userId,
              createdAt: pokNow
            };
            appendRecord_('DB_SUPPORT', 'PaguDokumen', createdAwalFaDoc);
            recordAudit_(actor.userId, actor.nama, 'PaguBelanja', 'IMPORT_FA_DETAIL', 'FA-PAGU-' + pokTahun + '-TW' + pokTw, 'Impor FA Detail 16 (Pagu Awal) ke Daftar Pagu Belanja: ' + paguBatch.length + ' akun');
            return jsonResponse_(true, { importMode: pokMode, sourceType: pokSourceType, insertedCount: paguBatch.length, updatedCount: 0, totalNominal: pokTotalNominal, dokumen: createdAwalFaDoc, createdPagu: paguBatch });
          }

          var existingRnc = readTable_('DB_SUPPORT', 'RencanaBelanja');
          var normStr = function (v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); };
          var extractAkun = function (v) {
            var m = String(v || '').match(/\b(5[123]\d{4})\b/);
            return m ? m[1] : normStr(v);
          };
          for (var pi = 0; pi < pokItems.length; pi++) {
            var pRow = pokItems[pi] || {};
            var pAkun = String(pRow.akunBelanja || '').trim();
            var pUraian = String(pRow.uraian || '').trim();
            var pPagu = Math.round(Number(pRow.pagu) || 0);
            if (!pAkun || !pUraian || pPagu <= 0) continue;
            var pUnit = String(pRow.unitId || payload.defaultUnitId || 'UNIT-UMUM');
            var pJenis = String(pRow.jenisBelanja || (/^5[123]/.test(pAkun) ? pAkun.slice(0, 2) : '52'));
            var pTarget = Math.round(Number(pRow.targetRealisasi) || pPagu);

            var matchedRnc = null;
            if (pokStrategy === 'upsert') {
              var keyAkun = extractAkun(pAkun);
              var keyUraian = normStr(pUraian);
              for (var eri = 0; eri < existingRnc.length; eri++) {
                var exR = existingRnc[eri];
                var sameBase = Number(exR.tahun) === pokTahun && exR.unitId === pUnit &&
                  extractAkun(exR.akunBelanja) === keyAkun && normStr(exR.uraian) === keyUraian;
                if (sameBase && Number(exR.triwulan) === pokTw) {
                  matchedRnc = exR;
                  break;
                }
              }
            }
            if (matchedRnc) {
              var updPatch = {
                triwulan: pokTw,
                jenisBelanja: pJenis,
                akunBelanja: pAkun,
                uraian: pUraian,
                pagu: pPagu,
                targetRealisasi: pTarget,
                updatedAt: pokNow
              };
              if (pokBulan) updPatch.bulan = pokBulan;
              if (pokTanggalDok) updPatch.tanggalDokumen = pokTanggalDok;
              if (pokNomorDok) updPatch.nomorDokumen = pokNomorDok;
              updateRecordById_('DB_SUPPORT', 'RencanaBelanja', 'rencanaId', matchedRnc.rencanaId, updPatch);
              pokUpdatedCount++;
            } else {
              pokBatch.push({
                rencanaId: 'RNC-POK-' + pokTs + '-' + pi,
                tahun: pokTahun,
                triwulan: pokTw,
                bulan: pokBulan,
                unitId: pUnit,
                jenisBelanja: pJenis,
                akunBelanja: pAkun,
                uraian: pUraian,
                pagu: pPagu,
                targetRealisasi: pTarget,
                tanggalDokumen: pokTanggalDok,
                nomorDokumen: pokNomorDok,
                batchId: '',
                sourceType: 'pok',
                updatedAt: pokNow
              });
            }
            pokTotalNominal += pPagu;
          }
          if (pokBatch.length === 0 && pokUpdatedCount === 0) {
            return jsonResponse_(false, 'Tidak ada baris POK rencana yang valid untuk disimpan.');
          }
          if (pokBatch.length > 0) {
            appendRecordsBatch_('DB_SUPPORT', 'RencanaBelanja', pokBatch);
          }
          recordAudit_(actor.userId, actor.nama, 'RencanaBelanja', 'IMPORT_POK', 'POK-RNC-' + pokTahun + '-TW' + pokTw, 'Impor POK Rencana: ' + pokBatch.length + ' baru, ' + pokUpdatedCount + ' diperbarui');
          return jsonResponse_(true, { importMode: pokMode, insertedCount: pokBatch.length, updatedCount: pokUpdatedCount, totalNominal: pokTotalNominal, createdRencana: pokBatch });
        } else {
          if (pokSourceType === 'fa-detail-16') {
            var revPaguBatch = [];
            for (var rfi = 0; rfi < pokItems.length; rfi++) {
              var rfRow = pokItems[rfi] || {};
              var rfAkun = String(rfRow.akunBelanja || '').trim();
              var rfUraian = String(rfRow.uraian || '').trim();
              var rfHasPagu = rfRow.pagu !== undefined || rfRow.paguRevisi !== undefined;
              var rfPagu = Math.max(0, Math.round(Number(rfHasPagu ? (rfRow.pagu !== undefined ? rfRow.pagu : rfRow.paguRevisi) : rfRow.nominalRevisi) || 0));
              var rfInfoDelta = Math.round(Number(rfRow.nominalRevisi) || 0);
              if (!rfAkun || !rfUraian || (rfPagu <= 0 && rfInfoDelta <= 0)) continue;
              var rfUnit = String(rfRow.unitId || payload.defaultUnitId || 'UNIT-UMUM');
              var rfJenis = String(rfRow.jenisBelanja || (/^5[123]/.test(rfAkun) ? rfAkun.slice(0, 2) : '52'));
              var rfInfoJenisRev = rfRow.jenisRevisi === 'Pengurangan' ? 'Pengurangan' : 'Penambahan';
              revPaguBatch.push({
                paguId: 'PAGU-' + pokTs + '-' + rfi,
                tahun: pokTahun,
                triwulan: pokTw,
                bulan: pokBulan,
                unitId: rfUnit,
                jenisBelanja: rfJenis,
                akunBelanja: rfAkun,
                uraian: rfUraian,
                pagu: rfPagu,
                tanggalDokumen: pokTanggalDok,
                nomorDokumen: pokNomorDok,
                batchId: pokDocId,
                sourceType: 'fa-detail-16',
                updatedAt: pokNow
              });
              pokTotalNominal += rfPagu;
              pokNetNominal += (rfInfoJenisRev === 'Pengurangan' ? -rfInfoDelta : rfInfoDelta);
            }
            if (revPaguBatch.length === 0) {
              return jsonResponse_(false, 'Tidak ada baris FA Detail 16 revisi yang valid untuk disimpan ke Daftar Pagu Belanja.');
            }
            appendRecordsBatch_('DB_SUPPORT', 'PaguBelanja', revPaguBatch);
            var revDocTotal = Math.round(Number(payload.paguTotalDokumen) || pokTotalNominal);
            var revDocNet = payload.netRevisiDokumen !== undefined ? Math.round(Number(payload.netRevisiDokumen) || 0) : pokNetNominal;
            var createdRevFaDoc = {
              dokumenId: pokDocId,
              tahun: pokTahun,
              bulan: pokBulan || ((pokTw - 1) * 3 + 1),
              tanggal: pokTanggalDok || payload.tanggalRevisi || pokNow.slice(0, 10),
              nomorDokumen: pokNomorDok || '-',
              jenisData: 'Revisi',
              jenisRevisi: pokKatRev || (revDocNet < 0 ? 'Pengurangan' : 'Revisi DIPA'),
              revisiKe: pokRevKe || '',
              paguTotal: revDocTotal,
              netRevisi: revDocNet,
              jumlahAkun: revPaguBatch.length,
              createdBy: actor.userId,
              createdAt: pokNow
            };
            appendRecord_('DB_SUPPORT', 'PaguDokumen', createdRevFaDoc);
            recordAudit_(actor.userId, actor.nama, 'PaguBelanja', 'IMPORT_FA_DETAIL', 'FA-REV-' + pokTahun + '-TW' + pokTw, 'Impor FA Detail 16 (Revisi Pagu) ke Daftar Pagu Belanja: ' + revPaguBatch.length + ' akun');
            return jsonResponse_(true, { importMode: pokMode, sourceType: pokSourceType, insertedCount: revPaguBatch.length, updatedCount: 0, totalNominal: pokTotalNominal, netNominal: revDocNet, dokumen: createdRevFaDoc, createdPagu: revPaguBatch });
          }

          for (var pri = 0; pri < pokItems.length; pri++) {
            var rRow = pokItems[pri] || {};
            var rAkun = String(rRow.akunBelanja || '').trim();
            var rNom = Math.round(Number(rRow.nominalRevisi) || 0);
            if (!rAkun || rNom <= 0) continue;
            var rJenisRev = rRow.jenisRevisi === 'Pengurangan' ? 'Pengurangan' : 'Penambahan';
            var rRevKeRaw = Number(rRow.revisiKe);
            var rRevKe = (!isNaN(rRevKeRaw) && rRevKeRaw > 0) ? Math.round(rRevKeRaw) : pokRevKe;
            var rKatRev = rRow.kategoriRevisi ? String(rRow.kategoriRevisi).trim() : pokKatRev;
            pokBatch.push({
              revisiId: 'REV-POK-' + pokTs + '-' + pri,
              tahun: pokTahun,
              triwulan: pokTw,
              bulan: pokBulan,
              tanggalRevisi: payload.tanggalRevisi || pokTanggalDok || pokNow.slice(0, 10),
              unitId: String(rRow.unitId || payload.defaultUnitId || 'UNIT-UMUM'),
              jenisBelanja: String(rRow.jenisBelanja || (/^5[123]/.test(rAkun) ? rAkun.slice(0, 2) : '52')),
              akunBelanja: rAkun,
              uraian: rRow.uraian ? String(rRow.uraian).trim() : '',
              jenisRevisi: rJenisRev,
              nominalRevisi: rNom,
              revisiKe: rRevKe,
              kategoriRevisi: rKatRev,
              nomorDokumen: pokNomorDok || (rRow.nomorDokumen ? String(rRow.nomorDokumen).trim() : ''),
              batchId: pokDocId,
              keterangan: rRow.keterangan || 'Impor Revisi POK',
              createdBy: actor.userId,
              createdAt: pokNow
            });
            pokNetNominal += (rJenisRev === 'Pengurangan' ? -rNom : rNom);
          }
          if (pokBatch.length === 0) {
            return jsonResponse_(false, 'Tidak ada baris POK revisi yang valid untuk disimpan.');
          }
          if (pokBatch.length > 0) {
            appendRecordsBatch_('DB_SUPPORT', 'RevisiBelanja', pokBatch);
          }
          var createdRevDoc = {
            dokumenId: pokDocId,
            tahun: pokTahun,
            bulan: pokBulan || ((pokTw - 1) * 3 + 1),
            tanggal: pokTanggalDok || payload.tanggalRevisi || pokNow.slice(0, 10),
            nomorDokumen: pokNomorDok || '-',
            jenisData: 'Revisi',
            jenisRevisi: pokKatRev || (pokNetNominal < 0 ? 'Pengurangan' : 'Penambahan'),
            revisiKe: pokRevKe || '',
            paguTotal: Math.round(Number(payload.paguTotalDokumen) || 0),
            netRevisi: pokNetNominal,
            jumlahAkun: pokBatch.length,
            createdBy: actor.userId,
            createdAt: pokNow
          };
          appendRecord_('DB_SUPPORT', 'PaguDokumen', createdRevDoc);
          recordAudit_(actor.userId, actor.nama, 'RevisiBelanja', 'IMPORT_POK', 'POK-REV-' + pokTahun + '-TW' + pokTw, 'Impor ' + pokBatch.length + ' baris POK Revisi');
          return jsonResponse_(true, { importMode: pokMode, insertedCount: pokBatch.length, updatedCount: 0, netNominal: pokNetNominal, dokumen: createdRevDoc, createdRevisi: pokBatch });
        }

      case 'importRencanaExcel':
        requireRoles(['Admin', 'Pelaksana Keuangan', 'Sekretaris Pimpinan Tingkat 2']);
        var xlsScope = getSekpim2ScopedUnitId(['Admin', 'Pelaksana Keuangan']);
        var xlsTahun = Math.round(Number(payload.tahun || new Date().getFullYear()));
        if (!xlsTahun || xlsTahun < 2000) {
          return jsonResponse_(false, 'Tahun Anggaran wajib valid.');
        }
        var xlsStrategy = payload.duplicateStrategy === 'append' ? 'append' : 'upsert';
        var xlsRawItems = Array.isArray(payload.items) ? payload.items : [];
        if (xlsRawItems.length === 0) {
          return jsonResponse_(false, 'Tidak ada baris rencana belanja Excel yang dipilih.');
        }
        var xlsNorm = function (v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); };
        var xlsExtractAkun = function (v) {
          var m = String(v || '').match(/\b(5[123]\d{4})\b/);
          return m ? m[1] : xlsNorm(v);
        };
        var xlsResolveBulan = function (r) {
          var b = Number(r.bulan);
          if (!isNaN(b) && b >= 1 && b <= 12) return Math.round(b);
          var tw = Number(r.triwulan);
          return (tw >= 1 && tw <= 4) ? ((tw - 1) * 3 + 1) : 1;
        };
        var existingXlsRnc = readTable_('DB_SUPPORT', 'RencanaBelanja');
        var xlsNow = new Date().toISOString();
        var xlsTs = Date.now();
        var xlsCreated = [];
        var xlsUpdated = [];
        var xlsUpdatedMap = {};
        var xlsTotalTarget = 0;
        var xlsTotalPagu = 0;

        for (var xi = 0; xi < xlsRawItems.length; xi++) {
          var xr = xlsRawItems[xi] || {};
          var xAkun = String(xr.akunBelanja || '').trim();
          var xUraian = String(xr.uraian || '').trim();
          var xTarget = Math.round(Number(xr.targetRealisasi) || 0);
          if (!xAkun || !xUraian || xTarget <= 0) continue;

          var xItemTahun = Math.round(Number(xr.tahun || xlsTahun));
          var xBln = Math.round(Number(xr.bulan || 0));
          if (!xItemTahun || xItemTahun < 2000 || xBln < 1 || xBln > 12) continue;

          var xTw = Math.ceil(xBln / 3);
          var xReqUnit = String(xr.unitId || payload.defaultUnitId || '').trim();
          if (xlsScope && xReqUnit && xReqUnit !== xlsScope.unitId) {
            return jsonResponse_(false, 'Akses ditolak: baris impor "' + xUraian + '" berada di luar unit kerja Anda (' + xlsScope.unitId + ').');
          }
          var xUnit = xlsScope ? xlsScope.unitId : (xReqUnit || 'UNIT-UMUM');
          var xJenis = String(xr.jenisBelanja || (/^5[123]/.test(xAkun) ? xAkun.slice(0, 2) : '52'));
          var xPagu = Math.max(0, Math.round(Number(xr.pagu) || xTarget));
          var xAkunKey = xlsExtractAkun(xAkun);
          var xUraianKey = xlsNorm(xUraian);

          var xMatched = null;
          var xMatchedInBatch = null;
          if (xlsStrategy === 'upsert') {
            for (var xei = 0; xei < existingXlsRnc.length; xei++) {
              var exRnc = existingXlsRnc[xei];
              var isFa = exRnc.sourceType === 'fa-detail-16' || String(exRnc.batchId || '').indexOf('PAGU-DOC-') === 0;
              if (isFa) continue;
              if (Number(exRnc.tahun) === xItemTahun && xlsResolveBulan(exRnc) === xBln &&
                  exRnc.unitId === xUnit && xlsExtractAkun(exRnc.akunBelanja) === xAkunKey &&
                  xlsNorm(exRnc.uraian) === xUraianKey) {
                xMatched = exRnc;
                break;
              }
            }
            if (!xMatched) {
              for (var xci = 0; xci < xlsCreated.length; xci++) {
                var cRnc = xlsCreated[xci];
                if (Number(cRnc.tahun) === xItemTahun && cRnc.bulan === xBln &&
                    cRnc.unitId === xUnit && xlsExtractAkun(cRnc.akunBelanja) === xAkunKey &&
                    xlsNorm(cRnc.uraian) === xUraianKey) {
                  xMatchedInBatch = cRnc;
                  break;
                }
              }
            }
          }

          if (xMatched) {
            var xPatch = {
              triwulan: xTw,
              bulan: xBln,
              jenisBelanja: xJenis,
              akunBelanja: xAkun,
              uraian: xUraian,
              pagu: xPagu,
              targetRealisasi: xTarget,
              sourceType: 'excel',
              updatedAt: xlsNow
            };
            var mergedUpd = updateRecordById_('DB_SUPPORT', 'RencanaBelanja', 'rencanaId', xMatched.rencanaId, xPatch);
            if (!xlsUpdatedMap[xMatched.rencanaId]) {
              xlsUpdatedMap[xMatched.rencanaId] = true;
              xlsUpdated.push(mergedUpd);
            }
          } else if (xMatchedInBatch) {
            xMatchedInBatch.pagu = xPagu;
            xMatchedInBatch.targetRealisasi = xTarget;
            xMatchedInBatch.jenisBelanja = xJenis;
            xMatchedInBatch.akunBelanja = xAkun;
            xMatchedInBatch.uraian = xUraian;
            xMatchedInBatch.updatedAt = xlsNow;
          } else {
            xlsCreated.push({
              rencanaId: 'RNC-XLS-' + xlsTs + '-' + xi,
              tahun: xItemTahun,
              triwulan: xTw,
              bulan: xBln,
              unitId: xUnit,
              jenisBelanja: xJenis,
              akunBelanja: xAkun,
              uraian: xUraian,
              pagu: xPagu,
              targetRealisasi: xTarget,
              tanggalDokumen: '',
              nomorDokumen: '',
              batchId: '',
              sourceType: 'excel',
              updatedAt: xlsNow
            });
          }
          xlsTotalTarget += xTarget;
          xlsTotalPagu += xPagu;
        }

        if (xlsCreated.length === 0 && xlsUpdated.length === 0) {
          return jsonResponse_(false, 'Tidak ada baris rencana belanja Excel yang valid (> Rp 0) untuk disimpan.');
        }
        if (xlsCreated.length > 0) {
          appendRecordsBatch_('DB_SUPPORT', 'RencanaBelanja', xlsCreated);
        }
        recordAudit_(
          actor.userId,
          actor.nama,
          'RencanaBelanja',
          'IMPORT_RENCANA_EXCEL',
          'RNC-XLS-' + xlsTahun + '-' + xlsTs,
          'Impor Rencana Belanja Excel TA ' + xlsTahun + ': ' + xlsCreated.length + ' baru, ' + xlsUpdated.length + ' diperbarui (Total Target Rp ' + xlsTotalTarget + ')'
        );
        return jsonResponse_(true, {
          tahun: xlsTahun,
          insertedCount: xlsCreated.length,
          updatedCount: xlsUpdated.length,
          totalTarget: xlsTotalTarget,
          totalPagu: xlsTotalPagu,
          createdRencana: xlsCreated,
          updatedRencana: xlsUpdated
        });

      case 'manageUser':
        requireRoles(['Admin']);
        var validUserRoles = [
          'Admin', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2',
          'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2',
          'Pelaksana TURT', 'Pelaksana SDM dan Kinerja', 'Pelaksana Keuangan', 'Pegawai'
        ];
        var validStatuses = ['Aktif', 'Menunggu Persetujuan', 'Nonaktif'];
        if (payload.mode === 'create') {
          var newEmail = String(payload.email || '').trim().toLowerCase();
          var newUsrName = String(payload.username || newEmail.split('@')[0] || '').trim().toLowerCase();
          if (!payload.nama || !newEmail || !newUsrName || !payload.password || String(payload.password).length < 6) {
            return jsonResponse_(false, 'Nama, username, email, dan kata sandi (min 6 karakter) wajib diisi.');
          }
          var existingUsers = readTable_('DB_CORE', 'Users');
          for (var eu = 0; eu < existingUsers.length; eu++) {
            if (String(existingUsers[eu].email || '').toLowerCase() === newEmail || String(existingUsers[eu].username || '').toLowerCase() === newUsrName) {
              return jsonResponse_(false, 'Username atau email sudah terdaftar.');
            }
          }
          var normCreateRoles = typeof normalizeRolesList_ === 'function'
            ? normalizeRolesList_(payload.roles, [])
            : (Array.isArray(payload.roles) ? payload.roles : []);
          var reqCreateRoles = normCreateRoles.filter(function (r) { return validUserRoles.indexOf(r) !== -1; });
          var newUserId = 'USR-' + Date.now();
          var newSalt = generateRandomHex_(16);
          var newNipStr = String(payload.nip || '-').trim() || '-';
          var newJenisStr = normalizeJenisKepegawaianGas_(payload.jenisKepegawaian, newNipStr);
          var newUserRec = {
            userId: newUserId,
            username: newUsrName,
            email: newEmail,
            nama: String(payload.nama).trim(),
            nip: newNipStr,
            jabatan: String(payload.jabatan || 'Pegawai'),
            unitId: String(payload.unitId || 'UNIT-UMUM'),
            jenisKepegawaian: newJenisStr,
            rolesJson: JSON.stringify(reqCreateRoles.length > 0 ? reqCreateRoles : ['Pegawai']),
            passwordHash: hashPasswordKdf_(String(payload.password), newSalt),
            salt: newSalt,
            statusAkun: validStatuses.indexOf(payload.statusAkun) !== -1 ? payload.statusAkun : 'Aktif',
            noWa: payload.noWa || '',
            createdAt: new Date().toISOString()
          };
          appendRecord_('DB_CORE', 'Users', newUserRec);
          recordAudit_(actor.userId, actor.nama, 'Users', 'CREATE', newUserId, 'Rekam akun ' + newUsrName);
          return jsonResponse_(true, sanitizeUser_(newUserRec));
        }
        if (payload.mode === 'update') {
          var upd = {};
          var allUsersUpd = readTable_('DB_CORE', 'Users');
          var targetId = String(payload.userId || '');
          var existingUserUpd = null;
          for (var euIdx = 0; euIdx < allUsersUpd.length; euIdx++) {
            if (String(allUsersUpd[euIdx].userId) === targetId) {
              existingUserUpd = allUsersUpd[euIdx];
              break;
            }
          }
          if (!existingUserUpd) {
            return jsonResponse_(false, 'Akun pengguna tidak ditemukan.');
          }
          var previousStatus = String(existingUserUpd.statusAkun || '');

          if (payload.nama !== undefined) {
            var nStr = String(payload.nama).trim();
            if (!nStr) return jsonResponse_(false, 'Nama pegawai tidak boleh kosong.');
            upd.nama = nStr;
          }
          if (payload.username !== undefined) {
            var uStr = String(payload.username).trim().toLowerCase();
            if (!uStr) return jsonResponse_(false, 'Username tidak boleh kosong.');
            for (var ui0 = 0; ui0 < allUsersUpd.length; ui0++) {
              if (String(allUsersUpd[ui0].userId) !== targetId && String(allUsersUpd[ui0].username || '').toLowerCase() === uStr) {
                return jsonResponse_(false, 'Username sudah digunakan oleh akun lain.');
              }
            }
            upd.username = uStr;
          }
          if (payload.email !== undefined) {
            var eStr = String(payload.email).trim().toLowerCase();
            if (!eStr || eStr.indexOf('@') === -1) return jsonResponse_(false, 'Format email tidak valid.');
            for (var ei0 = 0; ei0 < allUsersUpd.length; ei0++) {
              if (String(allUsersUpd[ei0].userId) !== targetId && String(allUsersUpd[ei0].email || '').toLowerCase() === eStr) {
                return jsonResponse_(false, 'Email sudah digunakan oleh akun lain.');
              }
            }
            upd.email = eStr;
          }
          if (payload.nip !== undefined) upd.nip = String(payload.nip || '-');
          if (payload.jenisKepegawaian !== undefined) {
            var jRawGas = String(payload.jenisKepegawaian || '').trim();
            if (jRawGas === 'ASN' || jRawGas === 'Non-ASN / Honorer') {
              upd.jenisKepegawaian = jRawGas;
            }
          }
          if (payload.jabatan !== undefined) upd.jabatan = String(payload.jabatan || 'Pegawai');
          if (payload.noWa !== undefined) upd.noWa = String(payload.noWa || '');
          if (payload.statusAkun !== undefined) {
            if (validStatuses.indexOf(payload.statusAkun) === -1) return jsonResponse_(false, 'Status akun tidak valid.');
            if (targetId === String(actor.userId) && payload.statusAkun === 'Nonaktif') {
              return jsonResponse_(false, 'Tidak dapat menonaktifkan akun Anda sendiri.');
            }
            upd.statusAkun = payload.statusAkun;
          }
          if (payload.roles !== undefined) {
            var normUpdRoles = typeof normalizeRolesList_ === 'function'
              ? normalizeRolesList_(payload.roles, [])
              : (Array.isArray(payload.roles) ? payload.roles : []);
            var filtRoles = normUpdRoles.filter(function (r) { return validUserRoles.indexOf(r) !== -1; });
            if (filtRoles.length === 0) return jsonResponse_(false, 'Setiap pengguna minimal harus memiliki 1 peran.');
            if (targetId === String(actor.userId) && filtRoles.indexOf('Admin') === -1) {
              return jsonResponse_(false, 'Tidak dapat mencabut peran Admin dari akun Anda sendiri.');
            }
            upd.rolesJson = JSON.stringify(filtRoles);
          }
          if (payload.unitId) upd.unitId = payload.unitId;
          if (payload.newPassword !== undefined && String(payload.newPassword).length > 0) {
            if (String(payload.newPassword).length < 6) {
              return jsonResponse_(false, 'Kata sandi baru minimal 6 karakter.');
            }
            var slt = generateRandomHex_(16);
            upd.salt = slt;
            upd.passwordHash = hashPasswordKdf_(String(payload.newPassword), slt);
          }
          var updatedUsr = updateRecordById_('DB_CORE', 'Users', 'userId', targetId, upd);
          var sanitizedUpdatedUsr = sanitizeUser_(updatedUsr);
          var isPendingApproved = previousStatus === 'Menunggu Persetujuan' && String(updatedUsr.statusAkun || '') === 'Aktif';
          if (isPendingApproved) {
            var approvalMailRes = sendAccountApprovalEmail_(updatedUsr, actor, payload.appOrigin);
            createNotification_(
              [],
              targetId,
              'Akun Anda Telah Disetujui',
              'Selamat datang! Akun PINTU Anda telah disetujui dan diaktifkan oleh ' + actor.nama + '.',
              'dashboard',
              targetId
            );
            var isSmtpQueued = Boolean(approvalMailRes.queuedForSmtp);
            recordAuthLog_(
              updatedUsr.username,
              'ACCOUNT_APPROVED',
              true,
              'Akun disetujui oleh ' + actor.nama +
                (isSmtpQueued
                  ? ' (email diantrekan ke Gmail SMTP server)'
                  : (approvalMailRes.sent ? ' (email terkirim ke ' + updatedUsr.email + ')' : ' (email gagal: ' + (approvalMailRes.error || '-') + ')'))
            );
            recordAudit_(
              actor.userId,
              actor.nama,
              'Users',
              'APPROVE',
              targetId,
              'Setujui akun ' + updatedUsr.username +
                (isSmtpQueued
                  ? ' (menunggu pengiriman Gmail SMTP)'
                  : (approvalMailRes.sent ? ' & kirim email ke ' + updatedUsr.email : ' (email gagal terkirim)'))
            );
            sanitizedUpdatedUsr.approvalEmailSent = Boolean(approvalMailRes.sent);
            sanitizedUpdatedUsr.approvalEmailRecipient = String(updatedUsr.email || '');
            if (!approvalMailRes.sent && !isSmtpQueued) {
              sanitizedUpdatedUsr.approvalEmailError = String(approvalMailRes.error || 'Gagal mengirim email.');
            }
          } else {
            recordAudit_(actor.userId, actor.nama, 'Users', 'UPDATE', targetId, 'Perbarui akun ' + (upd.username || targetId));
          }
          return jsonResponse_(true, sanitizedUpdatedUsr);
        }
        if (payload.mode === 'delete') {
          if (String(payload.userId) === String(actor.userId)) {
            return jsonResponse_(false, 'Tidak dapat menghapus akun Anda sendiri.');
          }
          var delRes = deleteRecordById_('DB_CORE', 'Users', 'userId', payload.userId);
          recordAudit_(actor.userId, actor.nama, 'Users', 'DELETE', payload.userId, 'Hapus akun ' + payload.userId);
          return jsonResponse_(true, delRes);
        }
        return jsonResponse_(false, 'Mode manageUser tidak valid');

      case 'syncUsersFromPegawai':
        requireRoles(['Admin']);
        var normNipSync_ = function (raw) {
          var s = String(raw || '').trim().replace(/^'+/, '');
          if (!s || s === '-') return '';
          var digits = s.replace(/[\s.\-/]/g, '');
          return /^\d{8,24}$/.test(digits) ? digits : '';
        };
        var pgwSyncList = readTable_('DB_KEPEGAWAIAN', 'DataPegawai');
        var unitSyncList = readTable_('DB_CORE', 'UnitKerja');
        var userSyncList = readTable_('DB_CORE', 'Users');
        var pgwSyncMap = {};
        for (var psi = 0; psi < pgwSyncList.length; psi++) {
          var pKey = normNipSync_(pgwSyncList[psi].nip);
          if (pKey && !pgwSyncMap[pKey]) pgwSyncMap[pKey] = pgwSyncList[psi];
        }
        var filterUserIdsMap = null;
        if (Array.isArray(payload.userIds)) {
          filterUserIdsMap = {};
          for (var fui = 0; fui < payload.userIds.length; fui++) {
            var fid = String(payload.userIds[fui] || '').trim();
            if (fid) filterUserIdsMap[fid] = true;
          }
        }
        var syncedCountGas = 0;
        var skippedNonAsnGas = 0;
        var skippedUnmatchedGas = 0;
        var updatedUsersGas = [];
        for (var usi = 0; usi < userSyncList.length; usi++) {
          var uRow = userSyncList[usi];
          if (filterUserIdsMap && !filterUserIdsMap[String(uRow.userId)]) continue;
          var uJenis = normalizeJenisKepegawaianGas_(uRow.jenisKepegawaian, uRow.nip);
          if (uJenis === 'Non-ASN / Honorer') {
            skippedNonAsnGas += 1;
            continue;
          }
          var uNipKey = normNipSync_(uRow.nip);
          var pMatch = uNipKey ? pgwSyncMap[uNipKey] : null;
          if (!pMatch) {
            skippedUnmatchedGas += 1;
            continue;
          }
          var syncPatch = {};
          var pNama = String(pMatch.nama || '').trim();
          if (pNama && pNama !== String(uRow.nama || '').trim()) syncPatch.nama = pNama;
          var pJabatan = String(pMatch.jabatan || '').trim();
          if (pJabatan && pJabatan !== String(uRow.jabatan || '').trim()) syncPatch.jabatan = pJabatan;
          var resolvedUnitSync = '';
          if (pMatch.unitId) {
            for (var ui1 = 0; ui1 < unitSyncList.length; ui1++) {
              if (String(unitSyncList[ui1].unitId) === String(pMatch.unitId)) {
                resolvedUnitSync = String(pMatch.unitId);
                break;
              }
            }
          }
          if (!resolvedUnitSync && pMatch.unitKerja) {
            var rawUnitLow = String(pMatch.unitKerja).trim().toLowerCase();
            for (var ui2 = 0; ui2 < unitSyncList.length; ui2++) {
              var uk = unitSyncList[ui2];
              var ukNama = String(uk.namaUnit || '').trim().toLowerCase();
              var ukKode = String(uk.kodeUnit || '').trim().toLowerCase();
              if (ukNama === rawUnitLow || ukKode === rawUnitLow || rawUnitLow.indexOf(ukNama) !== -1 || ukNama.indexOf(rawUnitLow) !== -1) {
                resolvedUnitSync = String(uk.unitId);
                break;
              }
            }
          }
          if (resolvedUnitSync && resolvedUnitSync !== String(uRow.unitId || '')) {
            syncPatch.unitId = resolvedUnitSync;
          }
          if (Object.keys(syncPatch).length > 0) {
            var updSyncRow = updateRecordById_('DB_CORE', 'Users', 'userId', String(uRow.userId), syncPatch);
            updatedUsersGas.push(sanitizeUser_(updSyncRow));
            syncedCountGas += 1;
          }
        }
        if (syncedCountGas > 0) {
          recordAudit_(
            actor.userId,
            actor.nama,
            'Users',
            'SYNC',
            'PEGAWAI_SYNC',
            'Sinkron profil ' + syncedCountGas + ' akun ASN dari Data Pegawai (' + skippedNonAsnGas + ' Non-ASN dilewati)'
          );
        }
        return jsonResponse_(true, {
          syncedCount: syncedCountGas,
          skippedNonAsnCount: skippedNonAsnGas,
          skippedUnmatchedCount: skippedUnmatchedGas,
          updatedUsers: updatedUsersGas
        });

      case 'saveMasterRecord':
        var masterTargetMap = {
          unitKerja: { dbKey: 'DB_CORE', sheetName: 'UnitKerja' },
          kategoriKegiatan: { dbKey: 'DB_CORE', sheetName: 'KategoriKegiatan' },
          ruangan: { dbKey: 'DB_CORE', sheetName: 'Ruangan' },
          kendaraan: { dbKey: 'DB_CORE', sheetName: 'Kendaraan' },
          peralatan: { dbKey: 'DB_CORE', sheetName: 'Peralatan' },
          drivers: { dbKey: 'DB_CORE', sheetName: 'Drivers' },
          atkMaster: { dbKey: 'DB_SUPPORT', sheetName: 'ATKMaster' },
          rumahDinas: { dbKey: 'DB_RUMDIN', sheetName: 'RumahDinas' }
        };
        var resolvedMaster = masterTargetMap[String(payload.collection || '')] || {};
        var targetDbKey = resolvedMaster.dbKey;
        var targetSheetName = resolvedMaster.sheetName;
        if (!targetDbKey || !targetSheetName) {
          return jsonResponse_(false, 'Target database/sheet master tidak valid.');
        }
        requireRoles(targetSheetName === 'UnitKerja' ? ['Admin'] : ['Admin', 'Pelaksana TURT']);

        if (targetSheetName === 'UnitKerja') {
          var existingUnits = readTable_('DB_CORE', 'UnitKerja');
          var uRec = payload.record || {};
          if (payload.op === 'add') {
            var uId = String(uRec.unitId || ('UNIT-' + Date.now())).trim();
            var uKode = String(uRec.kodeUnit || '').trim();
            var uNama = String(uRec.namaUnit || '').trim();
            var uPimp = String(uRec.namaPimpinan || '').trim();
            if (!uKode || !uNama || !uPimp) {
              return jsonResponse_(false, 'Kode unit, nama unit kerja, dan nama pimpinan aktif wajib diisi.');
            }
            for (var uai = 0; uai < existingUnits.length; uai++) {
              if (existingUnits[uai].unitId === uId || String(existingUnits[uai].kodeUnit || '').toLowerCase() === uKode.toLowerCase()) {
                return jsonResponse_(false, 'Kode unit atau ID unit kerja sudah terdaftar.');
              }
            }
            var newUnitRec = {
              unitId: uId,
              kodeUnit: uKode,
              namaUnit: uNama,
              tingkatPimpinan: Number(uRec.tingkatPimpinan) === 1 ? 1 : 2,
              namaPimpinan: uPimp,
              nipPimpinan: String(uRec.nipPimpinan || '-').trim() || '-',
              jabatanPimpinan: String(uRec.jabatanPimpinan || '').trim() || uNama
            };
            appendRecord_('DB_CORE', 'UnitKerja', newUnitRec);
            recordAudit_(actor.userId, actor.nama, 'UnitKerja', 'CREATE', uId, 'Rekam unit ' + uKode);
            return jsonResponse_(true, readTable_('DB_CORE', 'UnitKerja'));
          }
          if (payload.op === 'update') {
            var uTargetId = String(payload.idValue || '');
            if (uRec.kodeUnit !== undefined) {
              var updKode = String(uRec.kodeUnit || '').trim();
              if (!updKode) return jsonResponse_(false, 'Kode unit tidak boleh kosong.');
              for (var uui = 0; uui < existingUnits.length; uui++) {
                if (String(existingUnits[uui].unitId) !== uTargetId && String(existingUnits[uui].kodeUnit || '').toLowerCase() === updKode.toLowerCase()) {
                  return jsonResponse_(false, 'Kode unit sudah digunakan oleh unit kerja lain.');
                }
              }
            }
            updateRecordById_('DB_CORE', 'UnitKerja', 'unitId', uTargetId, uRec);
            recordAudit_(actor.userId, actor.nama, 'UnitKerja', 'UPDATE', uTargetId, 'Perbarui unit kerja');
            return jsonResponse_(true, readTable_('DB_CORE', 'UnitKerja'));
          }
          if (payload.op === 'delete') {
            if (existingUnits.length <= 1) {
              return jsonResponse_(false, 'Minimal harus tersisa 1 unit kerja aktif dalam struktur organisasi.');
            }
            deleteRecordById_('DB_CORE', 'UnitKerja', 'unitId', String(payload.idValue || ''));
            recordAudit_(actor.userId, actor.nama, 'UnitKerja', 'DELETE', String(payload.idValue || '-'), 'Hapus unit kerja');
            return jsonResponse_(true, readTable_('DB_CORE', 'UnitKerja'));
          }
          return jsonResponse_(false, 'Operasi unit kerja tidak valid.');
        }

        if (payload.op === 'add') {
          var addedMaster = appendRecord_(targetDbKey, targetSheetName, payload.record);
          recordAudit_(actor.userId, actor.nama, targetSheetName, 'CREATE', (payload.record && payload.idField ? payload.record[payload.idField] : '') || '-', 'Tambah data master ' + targetSheetName);
          return jsonResponse_(true, addedMaster);
        }
        if (payload.op === 'update') {
          var updatedMaster = updateRecordById_(targetDbKey, targetSheetName, payload.idField, payload.idValue, payload.record);
          recordAudit_(actor.userId, actor.nama, targetSheetName, 'UPDATE', String(payload.idValue || '-'), 'Perbarui data master ' + targetSheetName);
          return jsonResponse_(true, updatedMaster);
        }
        if (payload.op === 'delete') {
          var deletedMaster = deleteRecordById_(targetDbKey, targetSheetName, payload.idField, payload.idValue);
          recordAudit_(actor.userId, actor.nama, targetSheetName, 'DELETE', String(payload.idValue || '-'), 'Hapus data master ' + targetSheetName);
          return jsonResponse_(true, deletedMaster);
        }
        return jsonResponse_(false, 'Operasi master tidak dikenal.');

      case 'bulkImportAtkMaster':
        requireRoles(['Admin', 'Pelaksana TURT']);
        var atkImportItems = Array.isArray(payload.items) ? payload.items : [];
        if (atkImportItems.length === 0) {
          return jsonResponse_(false, 'Tidak ada baris data ATK untuk diimpor.');
        }
        if (atkImportItems.length > 500) {
          return jsonResponse_(false, 'Maksimal 500 baris item ATK per unggahan Excel.');
        }
        var atkStockMode = String(payload.stockMode || 'set') === 'add' ? 'add' : 'set';
        var existingAtkRows = readTable_('DB_SUPPORT', 'ATKMaster');
        var atkByKode = {};
        var atkByNama = {};
        var atkUsedCodes = {};
        for (var ai = 0; ai < existingAtkRows.length; ai++) {
          var ek = String(existingAtkRows[ai].kode || '').trim().toLowerCase();
          var en = String(existingAtkRows[ai].namaBarang || '').trim().toLowerCase();
          if (ek) {
            atkByKode[ek] = ai;
            atkUsedCodes[ek] = true;
          }
          if (en) atkByNama[en] = ai;
        }
        for (var rk = 0; rk < atkImportItems.length; rk++) {
          var explicitAtkKode = String((atkImportItems[rk] && atkImportItems[rk].kode) || '').trim().toLowerCase();
          if (explicitAtkKode) atkUsedCodes[explicitAtkKode] = true;
        }

        var atkAddedList = [];
        var atkUpdatedFlags = {};
        var atkAddedCount = 0;
        var atkUpdatedCount = 0;
        var atkSkippedCount = 0;
        var atkNextSeed = existingAtkRows.length + 1;
        var atkNowStamp = Date.now();

        for (var bi = 0; bi < atkImportItems.length; bi++) {
          var rawAtk = atkImportItems[bi] || {};
          var atkNamaVal = String(rawAtk.namaBarang || '').trim().slice(0, 200);
          if (!atkNamaVal) {
            atkSkippedCount++;
            continue;
          }
          var atkRawKode = String(rawAtk.kode || '').trim().toUpperCase().slice(0, 60);
          var atkSatuanVal = String(rawAtk.satuan || '').trim().slice(0, 40) || 'Pcs';
          var atkParsedStok = Number(rawAtk.stokSaatIni);
          var atkStokVal = isFinite(atkParsedStok) && atkParsedStok >= 0 ? Math.round(atkParsedStok) : 0;
          var atkHasMin = rawAtk.hasStokMinimal === true || (rawAtk.stokMinimal !== undefined && rawAtk.stokMinimal !== null && String(rawAtk.stokMinimal).trim() !== '');
          var atkParsedMin = Number(rawAtk.stokMinimal);
          var atkMinVal = atkHasMin && isFinite(atkParsedMin) && atkParsedMin >= 0 ? Math.round(atkParsedMin) : null;

          var matchedAtkIdx = -1;
          if (atkRawKode && atkByKode.hasOwnProperty(atkRawKode.toLowerCase())) {
            matchedAtkIdx = atkByKode[atkRawKode.toLowerCase()];
          } else if (!atkRawKode && atkByNama.hasOwnProperty(atkNamaVal.toLowerCase())) {
            matchedAtkIdx = atkByNama[atkNamaVal.toLowerCase()];
          }

          if (matchedAtkIdx >= 0 && existingAtkRows[matchedAtkIdx]) {
            var curAtk = existingAtkRows[matchedAtkIdx];
            var curAtkOldNama = String(curAtk.namaBarang || '').trim().toLowerCase();
            var nextAtkStok = atkStockMode === 'add'
              ? Math.max(0, (Number(curAtk.stokSaatIni) || 0) + atkStokVal)
              : Math.max(0, atkStokVal);
            curAtk.namaBarang = atkNamaVal;
            curAtk.satuan = atkSatuanVal || curAtk.satuan || 'Pcs';
            curAtk.stokSaatIni = nextAtkStok;
            if (atkMinVal !== null) curAtk.stokMinimal = atkMinVal;
            if (curAtkOldNama && curAtkOldNama !== atkNamaVal.toLowerCase()) {
              delete atkByNama[curAtkOldNama];
            }
            atkByNama[atkNamaVal.toLowerCase()] = matchedAtkIdx;
            atkUpdatedFlags[matchedAtkIdx] = true;
            atkUpdatedCount++;
          } else {
            var finalAtkKode = atkRawKode;
            if (!finalAtkKode) {
              while (atkNextSeed < existingAtkRows.length + 5000) {
                var seedStr = String(atkNextSeed++);
                while (seedStr.length < 3) seedStr = '0' + seedStr;
                var candidateKode = 'ATK-' + seedStr;
                if (!atkUsedCodes[candidateKode.toLowerCase()]) {
                  finalAtkKode = candidateKode;
                  break;
                }
              }
              if (!finalAtkKode) finalAtkKode = 'ATK-' + atkNowStamp + '-' + (bi + 1);
            }
            atkUsedCodes[finalAtkKode.toLowerCase()] = true;
            var newAtkRec = {
              atkId: 'ATK-' + atkNowStamp + '-' + (bi + 1),
              kode: finalAtkKode,
              namaBarang: atkNamaVal,
              satuan: atkSatuanVal,
              stokSaatIni: atkStokVal,
              stokMinimal: atkMinVal !== null ? atkMinVal : 0
            };
            var pushIdx = existingAtkRows.length;
            existingAtkRows.push(newAtkRec);
            atkAddedList.push(newAtkRec);
            atkByKode[finalAtkKode.toLowerCase()] = pushIdx;
            atkByNama[atkNamaVal.toLowerCase()] = pushIdx;
            atkAddedCount++;
          }
        }

        // Write updated existing rows in a single sheet write if any changed
        var updatedIndices = Object.keys(atkUpdatedFlags);
        if (updatedIndices.length > 0) {
          var atkSheet = getSheet_('DB_SUPPORT', 'ATKMaster');
          var atkHeaders = getSheetHeaders_('DB_SUPPORT', 'ATKMaster', atkSheet);
          var existingCountOnly = existingAtkRows.length - atkAddedList.length;
          if (existingCountOnly > 0) {
            var updateMatrix = [];
            for (var ui = 0; ui < existingCountOnly; ui++) {
              var uRowObj = existingAtkRows[ui];
              updateMatrix.push(atkHeaders.map(function (h) {
                return h ? formatWriteCellValue_(h, uRowObj[h]) : '';
              }));
            }
            atkSheet.getRange(2, 1, updateMatrix.length, atkHeaders.length).setValues(updateMatrix);
          }
          invalidateTableCache_('DB_SUPPORT', 'ATKMaster');
        }
        if (atkAddedList.length > 0) {
          appendRecordsBatch_('DB_SUPPORT', 'ATKMaster', atkAddedList);
        }
        recordAudit_(
          actor.userId,
          actor.nama,
          'ATKMaster',
          'BULK_IMPORT',
          'ATK-EXCEL-' + atkNowStamp,
          'Impor Excel ATK (mode ' + (atkStockMode === 'add' ? 'Tambah' : 'Set Saldo') + '): ' + atkAddedCount + ' baru, ' + atkUpdatedCount + ' diperbarui, ' + atkSkippedCount + ' dilewati.'
        );
        return jsonResponse_(true, {
          atkMaster: readTable_('DB_SUPPORT', 'ATKMaster'),
          addedCount: atkAddedCount,
          updatedCount: atkUpdatedCount,
          skippedCount: atkSkippedCount
        });

      case 'updateConfig':
        var cfgUpdateKeys = Object.keys(payload || {}).filter(function (k) {
          return payload[k] !== undefined && k !== 'action' && k !== 'token';
        });
        var isOnlyKinerjaLinksGas = cfgUpdateKeys.length === 1 && cfgUpdateKeys[0] === 'kinerjaLinks';
        var isOnlyNkoGas = cfgUpdateKeys.length === 1 && cfgUpdateKeys[0] === 'nkoRecords';
        var isOnlyMtlDamsGas = cfgUpdateKeys.length === 1 && cfgUpdateKeys[0] === 'mtlDamsRecords';
        var isOnlyMtlDkroGas = cfgUpdateKeys.length === 1 && cfgUpdateKeys[0] === 'mtlDkroRecords';
        var isOnlyPrestasiUnitGas = cfgUpdateKeys.length === 1 && cfgUpdateKeys[0] === 'prestasiUnitRecords';
        var isOnlyMediaBeritaGas = cfgUpdateKeys.length === 1 && cfgUpdateKeys[0] === 'mediaBeritaRecords';
        var isOnlyKontenGas = cfgUpdateKeys.length === 1 && cfgUpdateKeys[0] === 'kontenRencanaRecords';
        var isOnlyRssFeedsGas = cfgUpdateKeys.length === 1 && cfgUpdateKeys[0] === 'googleAlertsRssFeeds';
        var isOnlyMediaAiNarrativeGas = cfgUpdateKeys.length === 1 && cfgUpdateKeys[0] === 'mediaAiNarratives';
        var isOnlyMediaGas =
          cfgUpdateKeys.length > 0 &&
          cfgUpdateKeys.every(function (k) {
            return k === 'mediaBeritaRecords' || k === 'kontenRencanaRecords';
          });
        var isOnlyKinerjaOrNkoGas =
          cfgUpdateKeys.length > 0 &&
          cfgUpdateKeys.every(function (k) {
            return k === 'kinerjaLinks' || k === 'nkoRecords' || k === 'mtlDamsRecords' || k === 'mtlDkroRecords' || k === 'prestasiUnitRecords';
          });
        requireRoles(
          (isOnlyRssFeedsGas || isOnlyMediaBeritaGas || isOnlyMediaAiNarrativeGas)
            ? ['Admin', 'Pelaksana TURT']
            : (isOnlyMediaGas
              ? ['Pelaksana TURT']
              : (isOnlyKinerjaOrNkoGas ? ['Admin', 'Pelaksana SDM dan Kinerja'] : ['Admin']))
        );
        if (payload.gasWebAppUrl !== undefined && !isValidGasUrlString_(payload.gasWebAppUrl)) {
          return jsonResponse_(false, 'URL Google Apps Script harus diawali https://script.google.com/macros/s/...');
        }
        var configKeys = [
          'namaAplikasi', 'tagline', 'namaInstansi', 'namaKementerian', 'namaEselon1', 'alamatKantor',
          'warnaUtama', 'warnaSekunder', 'warnaAksen', 'temaWarna', 'gasWebAppUrl', 'modeKoneksi',
          'pejabatPenandatanganNama', 'pejabatPenandatanganNip', 'pejabatPenandatanganJabatan'
        ];
        var existingCfgRows = readTable_('DB_CORE', 'Config');
        var existingCfgValMap = {};
        existingCfgRows.forEach(function (r) { existingCfgValMap[r.key] = String(r.value !== undefined ? r.value : ''); });
        var newCfgBatch = [];
        configKeys.forEach(function (k) {
          if (payload[k] !== undefined) {
            var strVal = String(payload[k]);
            if (k in existingCfgValMap) {
              if (existingCfgValMap[k] !== strVal) {
                updateRecordById_('DB_CORE', 'Config', 'key', k, { value: strVal });
              }
            } else {
              newCfgBatch.push({ key: k, value: strVal });
            }
          }
        });
        if (payload.waContacts !== undefined) {
          var waJson = JSON.stringify(payload.waContacts || []);
          if ('waContactsJson' in existingCfgValMap) {
            if (existingCfgValMap.waContactsJson !== waJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'waContactsJson', { value: waJson });
            }
          } else {
            newCfgBatch.push({ key: 'waContactsJson', value: waJson });
          }
        }
        if (payload.portalAplikasi !== undefined) {
          var rawAppsGas = Array.isArray(payload.portalAplikasi) ? payload.portalAplikasi : [];
          var cleanAppsGas = rawAppsGas.map(function (item, idx) {
            var appNama = String((item && item.nama) || '').trim();
            var appUrl = String((item && item.url) || '').trim();
            if (!appNama) throw new Error('Nama aplikasi pada Portal Aplikasi Terkait wajib diisi.');
            if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(appUrl)) {
              throw new Error('URL untuk "' + appNama + '" harus diawali https:// atau http://.');
            }
            return {
              id: String((item && item.id) || ('APP-' + Date.now() + '-' + idx)).trim(),
              nama: appNama.slice(0, 80),
              deskripsi: String((item && item.deskripsi) || '').trim().slice(0, 160),
              url: appUrl,
              kategori: String((item && item.kategori) || 'Layanan Internal').trim(),
              ikon: String((item && item.ikon) || 'auto').trim(),
              warna: String((item && item.warna) || 'auto').trim(),
              tampilUntukTamu: Boolean(item && item.tampilUntukTamu),
              aktif: item ? item.aktif !== false : true
            };
          });
          var portalJson = JSON.stringify(cleanAppsGas);
          if ('portalAplikasiJson' in existingCfgValMap) {
            if (existingCfgValMap.portalAplikasiJson !== portalJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'portalAplikasiJson', { value: portalJson });
            }
          } else {
            newCfgBatch.push({ key: 'portalAplikasiJson', value: portalJson });
          }
        }
        var cleanKinerjaGasResult = null;
        if (payload.kinerjaLinks !== undefined) {
          var rawKinerjaGas = Array.isArray(payload.kinerjaLinks) ? payload.kinerjaLinks : [];
          var validKinerjaSubGas = ['dokumen-kinerja', 'laporan', 'mtl-dams', 'mtl-dkro', 'prestasi-unit'];
          var validKinerjaKatGas = [
            'Eviden IKU', 'SKP & e-Kinerja', 'Perjanjian Kinerja',
            'Laporan Kinerja', 'Dialog Kinerja', 'MTL DAMS', 'MTL DKRO',
            'Prestasi Unit', 'Referensi & Template', 'Lainnya'
          ];
          var validPegawaiSubkatGas = [
            'Manual IKU/IKI Utama',
            'Katalog dan Manual IKI Tambahan',
            'SKP',
            'HEK/DEK',
            'Laporan Capaian Kinerja',
            'Individual Performance Report'
          ];
          var cleanKinerjaGas = rawKinerjaGas.map(function (item, idx) {
            var knrId = String((item && item.id) || ('KNR-' + Date.now() + '-' + idx)).trim();
            var knrNama = String((item && item.nama) || '').trim();
            var knrUrl = String((item && item.url) || '').trim();
            if (!knrNama) throw new Error('Nama kartu tautan pada Manajemen Kinerja wajib diisi.');
            if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(knrUrl)) {
              throw new Error('Tautan SharePoint/OneDrive/URL untuk "' + knrNama + '" harus diawali https:// atau http://.');
            }
            var knrKatRaw = String((item && item.kategori) || 'Eviden IKU').trim();
            var knrKat = validKinerjaKatGas.indexOf(knrKatRaw) !== -1 ? knrKatRaw : 'Eviden IKU';
            var knrSubRaw = String((item && item.submenu) || 'dokumen-kinerja').trim();
            var knrSub = validKinerjaSubGas.indexOf(knrSubRaw) !== -1 ? knrSubRaw : 'dokumen-kinerja';
            var knrBagRaw = String((item && item.bagian) || '').trim();
            var knrSubkatRaw = String((item && item.subkategori) || '').trim();
            var knrCoverRaw = String((item && item.coverUrl) || '').trim();
            var knrCover = '';
            if (knrCoverRaw) {
              if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(knrCoverRaw)) {
                var coverExt = knrCoverRaw.indexOf('data:image/webp') === 0 ? '.webp' : '.jpg';
                var savedCoverDriveId = savePrivateDriveFile_(knrCoverRaw, 'cover_' + knrId + coverExt, 'CoverLaporan');
                knrCover = savedCoverDriveId ? ('drive:' + savedCoverDriveId) : (knrCoverRaw.length <= 25000 ? knrCoverRaw : '');
              } else if (
                knrCoverRaw.indexOf('drive:') === 0 ||
                (knrCoverRaw.indexOf('/') === 0 && knrCoverRaw.indexOf('//') !== 0) ||
                /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(knrCoverRaw)
              ) {
                knrCover = knrCoverRaw;
              }
            }
            var knrPeriode = String((item && item.periode) || '').trim().slice(0, 60);
            var knrObj = {
              id: knrId,
              nama: knrNama.slice(0, 90),
              deskripsi: String((item && item.deskripsi) || '').trim().slice(0, 200),
              url: knrUrl,
              submenu: knrSub,
              kategori: knrKat,
              ikon: String((item && item.ikon) || 'auto').trim(),
              warna: String((item && item.warna) || 'auto').trim(),
              aktif: item ? item.aktif !== false : true
            };
            if (knrSub === 'dokumen-kinerja') {
              knrObj.bagian = (knrBagRaw === 'organisasi' || knrBagRaw === 'pegawai')
                ? knrBagRaw
                : (knrKat === 'SKP & e-Kinerja' ? 'pegawai' : 'organisasi');
              if (knrObj.bagian === 'pegawai') {
                knrObj.subkategori = validPegawaiSubkatGas.indexOf(knrSubkatRaw) !== -1
                  ? knrSubkatRaw
                  : (knrKat === 'Dialog Kinerja' ? 'HEK/DEK' : (knrKat === 'Laporan Kinerja' ? 'Laporan Capaian Kinerja' : 'SKP'));
              }
            }
            if (knrCover) knrObj.coverUrl = knrCover;
            if (knrPeriode) knrObj.periode = knrPeriode;
            return knrObj;
          });
          cleanKinerjaGasResult = cleanKinerjaGas;
          var kinerjaJson = JSON.stringify(cleanKinerjaGas);
          if ('kinerjaLinksJson' in existingCfgValMap) {
            if (existingCfgValMap.kinerjaLinksJson !== kinerjaJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'kinerjaLinksJson', { value: kinerjaJson });
            }
          } else {
            newCfgBatch.push({ key: 'kinerjaLinksJson', value: kinerjaJson });
          }
        }
        var cleanNkoGasResult = null;
        if (payload.nkoRecords !== undefined) {
          var validTwGas = ['TW I', 'TW II', 'TW III', 'TW IV'];
          var rawNkoGas = Array.isArray(payload.nkoRecords) ? payload.nkoRecords : [];
          var NKO_MAX_GAS = 120;
          var PERSP_MAX_GAS = {
            stakeholder: 36,
            customer: 24,
            internalProcess: 30,
            learningGrowth: 30
          };
          var parseOptScoreGas = function (val, max, label) {
            if (val === null || val === undefined || String(val).trim() === '') return null;
            var n = Number(String(val).replace(',', '.'));
            if (!isFinite(n) || n < 0 || n > max) {
              throw new Error(label + ' harus berupa angka antara 0 hingga ' + max + '.');
            }
            return Math.round(n * 100) / 100;
          };
          var nkoDedupMap = {};
          var nkoKeysOrder = [];
          for (var ni = 0; ni < rawNkoGas.length; ni++) {
            var nItem = rawNkoGas[ni];
            if (!nItem || typeof nItem !== 'object') continue;
            var nTahun = Number(nItem.tahun);
            var nTw = String(nItem.triwulan || '').trim().toUpperCase().replace(/\s+/g, ' ');
            var nJenisRaw = String(nItem.jenisUnit || '').trim().toLowerCase();
            var nJenis = nJenisRaw === 'kanwil' ? 'Kanwil' : (nJenisRaw === 'kppn' ? 'KPPN' : '');
            var nNama = String(nItem.namaUnit || '').trim().slice(0, 100);
            var nSkor = parseOptScoreGas(nItem.skorNko, NKO_MAX_GAS, 'Data NKO baris ' + (ni + 1) + ' (Skor NKO)');
            if (!isFinite(nTahun) || Math.floor(nTahun) !== nTahun || nTahun < 2000 || nTahun > 2100 ||
                validTwGas.indexOf(nTw) === -1 || !nJenis || !nNama || nSkor === null) {
              throw new Error('Data NKO baris ' + (ni + 1) + ' tidak valid. Periksa tahun, triwulan, unit, dan skor (0–' + NKO_MAX_GAS + ').');
            }
            var nTargetRaw = parseOptScoreGas(nItem.target, NKO_MAX_GAS, 'Data NKO baris ' + (ni + 1) + ' (Target)');
            var nTarget = (nTargetRaw !== null && nTargetRaw > 0) ? nTargetRaw : 100;
            var nPersp = (nItem.perspektif && typeof nItem.perspektif === 'object') ? nItem.perspektif : {};
            var nCatatan = String(nItem.catatan || '').trim().slice(0, 240);
            var nKey = nTahun + '|' + nTw + '|' + nJenis + '|' + nNama.toLowerCase();
            var nClean = {
              id: String(nItem.id || ('NKO-' + nTahun + '-' + nTw.replace(/\s+/g, '') + '-' + nJenis.toUpperCase() + '-' + (ni + 1))).trim(),
              tahun: nTahun,
              triwulan: nTw,
              jenisUnit: nJenis,
              namaUnit: nNama,
              skorNko: nSkor,
              target: nTarget,
              perspektif: {
                stakeholder: parseOptScoreGas(nPersp.stakeholder, PERSP_MAX_GAS.stakeholder, 'Data NKO baris ' + (ni + 1) + ' (Stakeholder)'),
                customer: parseOptScoreGas(nPersp.customer, PERSP_MAX_GAS.customer, 'Data NKO baris ' + (ni + 1) + ' (Customer)'),
                internalProcess: parseOptScoreGas(nPersp.internalProcess, PERSP_MAX_GAS.internalProcess, 'Data NKO baris ' + (ni + 1) + ' (Internal Process)'),
                learningGrowth: parseOptScoreGas(nPersp.learningGrowth, PERSP_MAX_GAS.learningGrowth, 'Data NKO baris ' + (ni + 1) + ' (Learning and Growth)')
              },
              updatedAt: new Date().toISOString()
            };
            if (nCatatan) nClean.catatan = nCatatan;
            if (!(nKey in nkoDedupMap)) nkoKeysOrder.push(nKey);
            nkoDedupMap[nKey] = nClean;
          }
          cleanNkoGasResult = nkoKeysOrder.map(function (k) { return nkoDedupMap[k]; });
          var nkoJson = JSON.stringify(cleanNkoGasResult);
          if ('nkoRecordsJson' in existingCfgValMap) {
            if (existingCfgValMap.nkoRecordsJson !== nkoJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'nkoRecordsJson', { value: nkoJson });
            }
          } else {
            newCfgBatch.push({ key: 'nkoRecordsJson', value: nkoJson });
          }
        }
        var cleanMtlDamsGasResult = null;
        if (payload.mtlDamsRecords !== undefined) {
          var rawMtlGas = Array.isArray(payload.mtlDamsRecords) ? payload.mtlDamsRecords : [];
          var mtlDedupMap = {};
          var mtlKeysOrder = [];
          var mtlNowIso = new Date().toISOString();
          for (var mi = 0; mi < rawMtlGas.length; mi++) {
            var mItem = rawMtlGas[mi];
            if (!mItem || typeof mItem !== 'object') continue;
            var mId = String(mItem.idMtl || '').trim().slice(0, 80);
            var mSumber = String(mItem.sumberMtl || '').trim().slice(0, 120);
            var mPerihal = String(mItem.perihalMtl || '').trim().slice(0, 250);
            if (!mId || !mSumber || !mPerihal) {
              throw new Error('Data MTL DAMS baris ' + (mi + 1) + ' tidak valid. ID MTL, Sumber MTL, dan Perihal MTL wajib diisi.');
            }
            var mBatasRaw = String(mItem.batasWaktu || '').trim();
            var mBatasClean = '';
            if (mBatasRaw && mBatasRaw !== '-') {
              if (/^\d{4}-\d{2}-\d{2}$/.test(mBatasRaw)) {
                mBatasClean = mBatasRaw;
              } else if (/^\d{4}-\d{2}-\d{2}T/.test(mBatasRaw)) {
                mBatasClean = mBatasRaw.slice(0, 10);
              } else {
                var dmyMatch = mBatasRaw.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
                if (dmyMatch) {
                  var dVal = Number(dmyMatch[1]);
                  var mVal = Number(dmyMatch[2]);
                  var yVal = Number(dmyMatch[3]);
                  if (mVal >= 1 && mVal <= 12 && dVal >= 1 && dVal <= 31 && yVal >= 2000 && yVal <= 2100) {
                    mBatasClean = ('000' + yVal).slice(-4) + '-' + ('0' + mVal).slice(-2) + '-' + ('0' + dVal).slice(-2);
                  }
                }
              }
              if (!mBatasClean) {
                throw new Error('Batas Waktu pada MTL DAMS "' + mId + '" tidak valid (gunakan format YYYY-MM-DD).');
              }
            }
            var mTautanRaw = String(mItem.tautanDokumen || '').trim();
            var mTautanClean = '';
            if (mTautanRaw && mTautanRaw !== '-') {
              if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(mTautanRaw)) {
                throw new Error('Tautan Dokumen Pendukung pada MTL DAMS "' + mId + '" harus diawali https:// atau http://.');
              }
              mTautanClean = mTautanRaw;
            }
            var mUicPendukung = String(mItem.uicPendukung || '').trim().slice(0, 240);
            var mProgress = String(mItem.progress || 'Belum Dimulai').trim().slice(0, 120) || 'Belum Dimulai';
            var mKey = mId.toLowerCase();
            var mClean = {
              id: String(mItem.id || ('MTL-' + (mId.replace(/[^a-zA-Z0-9_-]/g, '') || (mi + 1)))).trim(),
              idMtl: mId,
              sumberMtl: mSumber,
              perihalMtl: mPerihal,
              uraianMtl: String(mItem.uraianMtl || '').trim().slice(0, 2000),
              parameterPenyelesaian: String(mItem.parameterPenyelesaian || '').trim().slice(0, 1000),
              uicUtama: String(mItem.uicUtama || '').trim().slice(0, 120),
              progress: mProgress,
              updatedAt: mtlNowIso
            };
            if (mUicPendukung) mClean.uicPendukung = mUicPendukung;
            if (mBatasClean) mClean.batasWaktu = mBatasClean;
            if (mTautanClean) mClean.tautanDokumen = mTautanClean;
            if (!(mKey in mtlDedupMap)) mtlKeysOrder.push(mKey);
            mtlDedupMap[mKey] = mClean;
          }
          cleanMtlDamsGasResult = mtlKeysOrder.map(function (k) { return mtlDedupMap[k]; });
          var mtlJson = JSON.stringify(cleanMtlDamsGasResult);
          if ('mtlDamsRecordsJson' in existingCfgValMap) {
            if (existingCfgValMap.mtlDamsRecordsJson !== mtlJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'mtlDamsRecordsJson', { value: mtlJson });
            }
          } else {
            newCfgBatch.push({ key: 'mtlDamsRecordsJson', value: mtlJson });
          }
        }
        var cleanMtlDkroGasResult = null;
        if (payload.mtlDkroRecords !== undefined) {
          var rawDkroGas = Array.isArray(payload.mtlDkroRecords) ? payload.mtlDkroRecords : [];
          var dkroDedupMap = {};
          var dkroKeysOrder = [];
          var dkroNowIso = new Date().toISOString();
          for (var di = 0; di < rawDkroGas.length; di++) {
            var dItem = rawDkroGas[di];
            if (!dItem || typeof dItem !== 'object') continue;
            var dId = String(dItem.idMtl || '').trim().slice(0, 80);
            var dSumber = String(dItem.sumberMtl || '').trim().slice(0, 120);
            var dPerihal = String(dItem.perihalMtl || '').trim().slice(0, 250);
            if (!dId || !dSumber || !dPerihal) {
              throw new Error('Data MTL DKRO baris ' + (di + 1) + ' tidak valid. ID MTL, Sumber MTL, dan Perihal MTL wajib diisi.');
            }
            var dBatasRaw = String(dItem.batasWaktu || '').trim();
            var dBatasClean = '';
            if (dBatasRaw && dBatasRaw !== '-') {
              if (/^\d{4}-\d{2}-\d{2}$/.test(dBatasRaw)) {
                dBatasClean = dBatasRaw;
              } else if (/^\d{4}-\d{2}-\d{2}T/.test(dBatasRaw)) {
                dBatasClean = dBatasRaw.slice(0, 10);
              } else {
                var dDmyMatch = dBatasRaw.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
                if (dDmyMatch) {
                  var ddVal = Number(dDmyMatch[1]);
                  var dmVal = Number(dDmyMatch[2]);
                  var dyVal = Number(dDmyMatch[3]);
                  if (dmVal >= 1 && dmVal <= 12 && ddVal >= 1 && ddVal <= 31 && dyVal >= 2000 && dyVal <= 2100) {
                    dBatasClean = ('000' + dyVal).slice(-4) + '-' + ('0' + dmVal).slice(-2) + '-' + ('0' + ddVal).slice(-2);
                  }
                }
              }
              if (!dBatasClean) {
                throw new Error('Batas Waktu pada MTL DKRO "' + dId + '" tidak valid (gunakan format YYYY-MM-DD).');
              }
            }
            var dTautanRaw = String(dItem.tautanDokumen || '').trim();
            var dTautanClean = '';
            if (dTautanRaw && dTautanRaw !== '-') {
              if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(dTautanRaw)) {
                throw new Error('Tautan URL Dokumen Pendukung pada MTL DKRO "' + dId + '" harus diawali https:// atau http://.');
              }
              dTautanClean = dTautanRaw;
            }
            var dUicPendukung = String(dItem.uicPendukung || '').trim().slice(0, 240);
            var dProgress = String(dItem.progress || 'Belum Dimulai').trim().slice(0, 120) || 'Belum Dimulai';
            var dKey = dId.toLowerCase();
            var dClean = {
              id: String(dItem.id || ('DKRO-' + (dId.replace(/[^a-zA-Z0-9_-]/g, '') || (di + 1)))).trim(),
              idMtl: dId,
              sumberMtl: dSumber,
              perihalMtl: dPerihal,
              tindakLanjutMtl: String(dItem.tindakLanjutMtl || '').trim().slice(0, 2000),
              parameterPenyelesaian: String(dItem.parameterPenyelesaian || '').trim().slice(0, 1000),
              uicUtama: String(dItem.uicUtama || '').trim().slice(0, 120),
              progress: dProgress,
              updatedAt: dkroNowIso
            };
            if (dUicPendukung) dClean.uicPendukung = dUicPendukung;
            if (dBatasClean) dClean.batasWaktu = dBatasClean;
            if (dTautanClean) dClean.tautanDokumen = dTautanClean;
            if (!(dKey in dkroDedupMap)) dkroKeysOrder.push(dKey);
            dkroDedupMap[dKey] = dClean;
          }
          cleanMtlDkroGasResult = dkroKeysOrder.map(function (k) { return dkroDedupMap[k]; });
          var dkroJson = JSON.stringify(cleanMtlDkroGasResult);
          if ('mtlDkroRecordsJson' in existingCfgValMap) {
            if (existingCfgValMap.mtlDkroRecordsJson !== dkroJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'mtlDkroRecordsJson', { value: dkroJson });
            }
          } else {
            newCfgBatch.push({ key: 'mtlDkroRecordsJson', value: dkroJson });
          }
        }
        var cleanPrestasiUnitGasResult = null;
        if (payload.prestasiUnitRecords !== undefined) {
          var rawPrestasiGas = Array.isArray(payload.prestasiUnitRecords) ? payload.prestasiUnitRecords : [];
          var prstDedupMap = {};
          var prstKeysOrder = [];
          var prstNowIso = new Date().toISOString();
          for (var pri = 0; pri < rawPrestasiGas.length; pri++) {
            var pItem = rawPrestasiGas[pri];
            if (!pItem || typeof pItem !== 'object') continue;
            var pTahun = Number(pItem.tahun);
            var pNama = String(pItem.namaPrestasi || '').trim().slice(0, 200);
            var pPeringkat = String(pItem.peringkat || '').trim().slice(0, 100);
            var pTingkat = String(pItem.tingkat || '').trim().slice(0, 80);
            var pKategori = String(pItem.kategori || '').trim().slice(0, 100);
            if (!isFinite(pTahun) || Math.floor(pTahun) !== pTahun || pTahun < 2000 || pTahun > 2100 || !pNama || !pPeringkat || !pTingkat || !pKategori) {
              return jsonResponse_(false, 'Data Prestasi Unit baris ' + (pri + 1) + ' tidak valid. Tahun (2000–2100), Nama Prestasi, Peringkat, Tingkat, dan Kategori wajib diisi.');
            }
            var pBuktiRaw = String(pItem.tautanBuktiDukung || '').trim();
            var pBuktiClean = '';
            if (pBuktiRaw) {
              if (!/^https?:\/\/\S+$/i.test(pBuktiRaw)) {
                return jsonResponse_(false, 'Tautan bukti dukung Prestasi Unit "' + pNama + '" harus diawali https:// atau http:// yang valid.');
              }
              pBuktiClean = pBuktiRaw.slice(0, 1000);
            }
            var pId = String(pItem.id || ('PRST-' + Date.now() + '-' + (pri + 1))).trim().slice(0, 80);
            if (!pId) pId = 'PRST-' + Date.now() + '-' + (pri + 1);
            var pClean = {
              id: pId,
              tahun: pTahun,
              namaPrestasi: pNama,
              peringkat: pPeringkat,
              tingkat: pTingkat,
              kategori: pKategori,
              updatedAt: prstNowIso
            };
            if (pBuktiClean) pClean.tautanBuktiDukung = pBuktiClean;
            if (!(pId in prstDedupMap)) prstKeysOrder.push(pId);
            prstDedupMap[pId] = pClean;
          }
          cleanPrestasiUnitGasResult = prstKeysOrder.map(function (k) { return prstDedupMap[k]; });
          cleanPrestasiUnitGasResult.sort(function (a, b) {
            if (b.tahun !== a.tahun) return b.tahun - a.tahun;
            return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
          });
          var prstJson = JSON.stringify(cleanPrestasiUnitGasResult);
          if ('prestasiUnitRecordsJson' in existingCfgValMap) {
            if (existingCfgValMap.prestasiUnitRecordsJson !== prstJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'prestasiUnitRecordsJson', { value: prstJson });
            }
          } else {
            newCfgBatch.push({ key: 'prestasiUnitRecordsJson', value: prstJson });
          }
        }
        var cleanMediaBeritaGasResult = null;
        if (payload.mediaBeritaRecords !== undefined) {
          var rawMediaGas = Array.isArray(payload.mediaBeritaRecords) ? payload.mediaBeritaRecords : [];
          var validSentimentsGas = ['Positif', 'Netral', 'Negatif'];
          var validRisksGas = ['Rendah', 'Sedang', 'Tinggi'];
          var validTopicsGas = ['APBN & TKD', 'KUR & UMi', 'Kinerja Layanan', 'Opini & RCE', 'Isu & Keluhan', 'Lainnya'];
          var mediaMapGas = {};
          var mediaOrderGas = [];
          var mediaNowIso = new Date().toISOString();
          for (var mi = 0; mi < rawMediaGas.length; mi++) {
            var mItem = rawMediaGas[mi];
            if (!mItem || typeof mItem !== 'object') continue;
            var mJudul = String(mItem.judul || '').trim().slice(0, 280);
            var mSumber = String(mItem.sumberMedia || '').trim().slice(0, 120);
            var mTanggal = String(mItem.tanggal || '').trim().slice(0, 10);
            if (!mJudul || !mSumber || !/^\d{4}-\d{2}-\d{2}$/.test(mTanggal)) continue;
            var mId = String(mItem.id || ('MED-' + (mi + 1))).trim().slice(0, 80);
            var mLink = String(mItem.linkBerita || '').trim();
            if (mLink && !/^https?:\/\//i.test(mLink)) mLink = '';
            var mCuplikan = String(mItem.cuplikan || '').trim().slice(0, 2000);
            var mTopik = validTopicsGas.indexOf(mItem.topik) !== -1 ? mItem.topik : 'Lainnya';
            var mSentAuto = validSentimentsGas.indexOf(mItem.sentimenOtomatis) !== -1 ? mItem.sentimenOtomatis : 'Netral';
            var mSentFinal = validSentimentsGas.indexOf(mItem.sentimenFinal) !== -1 ? mItem.sentimenFinal : mSentAuto;
            var mRisk = validRisksGas.indexOf(mItem.tingkatRisiko) !== -1 ? mItem.tingkatRisiko : (mSentFinal === 'Negatif' ? 'Sedang' : 'Rendah');
            var mCatatan = String(mItem.catatanAnalisis || '').trim().slice(0, 1000);
            var mClean = {
              id: mId,
              judul: mJudul,
              sumberMedia: mSumber,
              tanggal: mTanggal,
              topik: mTopik,
              sentimenOtomatis: mSentAuto,
              sentimenFinal: mSentFinal,
              dikoreksiManual: Boolean(mItem.dikoreksiManual) || mSentFinal !== mSentAuto,
              tingkatRisiko: mRisk,
              updatedAt: mItem.updatedAt || mediaNowIso
            };
            if (mLink) mClean.linkBerita = mLink;
            if (mCuplikan) mClean.cuplikan = mCuplikan;
            if (mCatatan) mClean.catatanAnalisis = mCatatan;
            if (mItem.metodeAnalisis === 'NLP' || mItem.metodeAnalisis === 'Lokal') {
              mClean.metodeAnalisis = mItem.metodeAnalisis;
            }
            if (mItem.skorKeyakinan !== undefined && isFinite(Number(mItem.skorKeyakinan))) {
              mClean.skorKeyakinan = Math.max(0, Math.min(100, Math.round(Number(mItem.skorKeyakinan))));
            }
            if (mItem.createdBy) mClean.createdBy = String(mItem.createdBy).slice(0, 120);
            if (!(mId in mediaMapGas)) mediaOrderGas.push(mId);
            mediaMapGas[mId] = mClean;
          }
          cleanMediaBeritaGasResult = mediaOrderGas.map(function (k) { return mediaMapGas[k]; });
          var prevMediaHighRiskGas = {};
          if (existingCfgValMap.mediaBeritaRecordsJson) {
            try {
              var oldMediaParsed = JSON.parse(existingCfgValMap.mediaBeritaRecordsJson);
              if (Array.isArray(oldMediaParsed)) {
                oldMediaParsed.forEach(function (om) {
                  if (om && om.id && om.sentimenFinal === 'Negatif' && om.tingkatRisiko === 'Tinggi') {
                    prevMediaHighRiskGas[String(om.id)] = true;
                  }
                });
              }
            } catch (eOldMedia) {}
          }
          var mediaJson = JSON.stringify(cleanMediaBeritaGasResult);
          if ('mediaBeritaRecordsJson' in existingCfgValMap) {
            if (existingCfgValMap.mediaBeritaRecordsJson !== mediaJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'mediaBeritaRecordsJson', { value: mediaJson });
            }
          } else {
            newCfgBatch.push({ key: 'mediaBeritaRecordsJson', value: mediaJson });
          }
          var newHighRiskGas = cleanMediaBeritaGasResult.filter(function (mb) {
            return mb.sentimenFinal === 'Negatif' && mb.tingkatRisiko === 'Tinggi' && !prevMediaHighRiskGas[String(mb.id)];
          });
          if (newHighRiskGas.length > 0) {
            var hrFirst = newHighRiskGas[0];
            var hrTitle = newHighRiskGas.length === 1
              ? 'Peringatan Berita Negatif Risiko Tinggi'
              : (newHighRiskGas.length + ' Berita Negatif Risiko Tinggi Terdeteksi');
            var hrMsg = newHighRiskGas.length === 1
              ? (hrFirst.sumberMedia + ': "' + String(hrFirst.judul || '').slice(0, 140) + '"')
              : ('Contoh: ' + hrFirst.sumberMedia + ' — "' + String(hrFirst.judul || '').slice(0, 110) + '" (+' + (newHighRiskGas.length - 1) + ' berita lainnya).');
            createNotification_(['Pimpinan Tingkat 1', 'Pimpinan Tingkat 2'], '', hrTitle, hrMsg, 'ruang-pimpinan', hrFirst.id);
            createNotification_(['Pelaksana TURT'], '', hrTitle, hrMsg, 'analisis-media', hrFirst.id);
          }
        }
        var cleanKontenGasResult = null;
        if (payload.kontenRencanaRecords !== undefined) {
          var rawKontenGas = Array.isArray(payload.kontenRencanaRecords) ? payload.kontenRencanaRecords : [];
          var validChannelsGas = ['Instagram', 'TikTok', 'YouTube', 'Website', 'Press Release', 'Lainnya'];
          var validStatusesGas = ['Usulan', 'Perlu Revisi', 'Rencana', 'Produksi', 'Review', 'Tayang'];
          var prevKontenStatusGas = {};
          if (existingCfgValMap.kontenRencanaRecordsJson) {
            try {
              var oldKontenParsed = JSON.parse(existingCfgValMap.kontenRencanaRecordsJson);
              if (Array.isArray(oldKontenParsed)) {
                oldKontenParsed.forEach(function (ok) {
                  if (ok && ok.id) prevKontenStatusGas[String(ok.id)] = String(ok.status || '');
                });
              }
            } catch (eOldKonten) {}
          }
          var kontenMapGas = {};
          var kontenOrderGas = [];
          var kontenNowIso = new Date().toISOString();
          for (var ki = 0; ki < rawKontenGas.length; ki++) {
            var kItem = rawKontenGas[ki];
            if (!kItem || typeof kItem !== 'object') continue;
            var kJudul = String(kItem.judul || '').trim().slice(0, 240);
            var kTanggal = String(kItem.tanggalRencana || '').trim().slice(0, 10);
            var kPicNama = String(kItem.picNama || '').trim().slice(0, 140);
            if (!kJudul || !kPicNama || !/^\d{4}-\d{2}-\d{2}$/.test(kTanggal)) continue;
            var kId = String(kItem.id || ('KTN-' + (ki + 1))).trim().slice(0, 80);
            var kLink = String(kItem.tautanPublikasi || '').trim();
            if (kLink && !/^https?:\/\//i.test(kLink)) kLink = '';
            var kBahan = String(kItem.tautanBahan || '').trim();
            if (kBahan && !/^https?:\/\//i.test(kBahan)) kBahan = '';
            var kClean = {
              id: kId,
              judul: kJudul,
              kanal: validChannelsGas.indexOf(kItem.kanal) !== -1 ? kItem.kanal : 'Instagram',
              tanggalRencana: kTanggal,
              status: validStatusesGas.indexOf(kItem.status) !== -1 ? kItem.status : 'Rencana',
              picNama: kPicNama,
              updatedAt: kItem.updatedAt || kontenNowIso
            };
            if (kItem.picPegawaiId) kClean.picPegawaiId = String(kItem.picPegawaiId).slice(0, 80);
            if (kItem.picNip) kClean.picNip = String(kItem.picNip).slice(0, 40);
            if (kItem.picUnit) kClean.picUnit = String(kItem.picUnit).slice(0, 160);
            if (kItem.linkedBeritaId) kClean.linkedBeritaId = String(kItem.linkedBeritaId).slice(0, 80);
            if (kItem.linkedAgendaId) kClean.linkedAgendaId = String(kItem.linkedAgendaId).slice(0, 80);
            if (kBahan) kClean.tautanBahan = kBahan;
            if (kItem.catatan) kClean.catatan = String(kItem.catatan).trim().slice(0, 1500);
            if (kItem.catatanRevisi) kClean.catatanRevisi = String(kItem.catatanRevisi).trim().slice(0, 1000);
            if (kItem.pengusulUserId) kClean.pengusulUserId = String(kItem.pengusulUserId).slice(0, 80);
            if (kItem.pengusulNama) kClean.pengusulNama = String(kItem.pengusulNama).slice(0, 140);
            if (kItem.pengusulUnit) kClean.pengusulUnit = String(kItem.pengusulUnit).slice(0, 160);
            if (kLink) kClean.tautanPublikasi = kLink;
            if (kItem.createdBy) kClean.createdBy = String(kItem.createdBy).slice(0, 120);
            if (!(kId in kontenMapGas)) kontenOrderGas.push(kId);
            kontenMapGas[kId] = kClean;
          }
          cleanKontenGasResult = kontenOrderGas.map(function (k) { return kontenMapGas[k]; });
          var kontenJson = JSON.stringify(cleanKontenGasResult);
          if ('kontenRencanaRecordsJson' in existingCfgValMap) {
            if (existingCfgValMap.kontenRencanaRecordsJson !== kontenJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'kontenRencanaRecordsJson', { value: kontenJson });
            }
          } else {
            newCfgBatch.push({ key: 'kontenRencanaRecordsJson', value: kontenJson });
          }
          cleanKontenGasResult.forEach(function (nk) {
            if (!nk.pengusulUserId) return;
            var prevSt = prevKontenStatusGas[String(nk.id)];
            if (prevSt && prevSt !== nk.status) {
              var stTitle = nk.status === 'Perlu Revisi'
                ? 'Usulan Konten Perlu Revisi'
                : (nk.status === 'Tayang' ? 'Usulan Konten Sudah Tayang' : ('Status Usulan Konten: ' + nk.status));
              var stMsg = (nk.status === 'Perlu Revisi' && nk.catatanRevisi)
                ? ('"' + String(nk.judul).slice(0, 100) + '" — Catatan TURT: ' + String(nk.catatanRevisi).slice(0, 120))
                : ('"' + String(nk.judul).slice(0, 120) + '" kini berstatus ' + nk.status + '.');
              createNotification_([], nk.pengusulUserId, stTitle, stMsg, 'usulan-konten', nk.id);
            }
          });
        }
        var cleanRssFeedsGasResult = null;
        if (payload.googleAlertsRssFeeds !== undefined) {
          var rawRssGas = Array.isArray(payload.googleAlertsRssFeeds) ? payload.googleAlertsRssFeeds : [];
          var rssMapGas = {};
          var rssOrderGas = [];
          var rssNowIso = new Date().toISOString();
          var allowedRssHostsGas = ['www.google.com', 'google.com', 'www.google.co.id', 'google.co.id', 'news.google.com'];
          for (var ri = 0; ri < rawRssGas.length && rssOrderGas.length < 20; ri++) {
            var rItem = rawRssGas[ri];
            if (!rItem || typeof rItem !== 'object') continue;
            var rawKwListGas = Array.isArray(rItem.kataKunciList) ? rItem.kataKunciList : [];
            var kwSeenGas = {};
            var kwListGas = [];
            var kwSourceArr = rawKwListGas.length > 0 ? rawKwListGas : [String(rItem.kataKunci || '')];
            for (var ki = 0; ki < kwSourceArr.length && kwListGas.length < 15; ki++) {
              var kwChunkParts = String(kwSourceArr[ki] || '').split(/[\r\n,;]+/);
              for (var kj = 0; kj < kwChunkParts.length && kwListGas.length < 15; kj++) {
                var kwClean = String(kwChunkParts[kj] || '').trim().replace(/\s+/g, ' ').slice(0, 100);
                var kwLow = kwClean.toLowerCase();
                if (!kwClean || kwSeenGas[kwLow]) continue;
                kwSeenGas[kwLow] = true;
                kwListGas.push(kwClean);
              }
            }
            var rKey = kwListGas.length > 0
              ? kwListGas.join(', ').slice(0, 400)
              : String(rItem.kataKunci || '').trim().slice(0, 400);
            if (!rKey) continue;
            var rNama = String(rItem.nama || rKey).trim().slice(0, 120);
            var rId = String(rItem.id || ('RSS-' + (ri + 1))).trim().slice(0, 80);
            var rUrl = String(rItem.rssUrl || '').trim();
            var rUrlSafe = '';
            if (rUrl && /^https:\/\//i.test(rUrl)) {
              var mHost = rUrl.match(/^https:\/\/([^\/:?#]+)(\/[^?#]*)?/i);
              if (mHost) {
                var hostLow = String(mHost[1] || '').toLowerCase();
                var pathStr = String(mHost[2] || '');
                if (allowedRssHostsGas.indexOf(hostLow) !== -1) {
                  if ((hostLow === 'news.google.com' && pathStr.indexOf('/rss') === 0) ||
                      (hostLow !== 'news.google.com' && pathStr.indexOf('/alerts/feeds/') === 0)) {
                    rUrlSafe = rUrl;
                  }
                }
              }
            }
            var rClean = {
              id: rId,
              nama: rNama,
              kataKunci: rKey,
              aktif: rItem.aktif !== false,
              updatedAt: rItem.updatedAt || rssNowIso
            };
            if (kwListGas.length > 0) rClean.kataKunciList = kwListGas;
            if (rUrlSafe) rClean.rssUrl = rUrlSafe;
            if (!(rId in rssMapGas)) rssOrderGas.push(rId);
            rssMapGas[rId] = rClean;
          }
          cleanRssFeedsGasResult = rssOrderGas.map(function (k) { return rssMapGas[k]; });
          var rssJson = JSON.stringify(cleanRssFeedsGasResult);
          if ('googleAlertsRssFeedsJson' in existingCfgValMap) {
            if (existingCfgValMap.googleAlertsRssFeedsJson !== rssJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'googleAlertsRssFeedsJson', { value: rssJson });
            }
          } else {
            newCfgBatch.push({ key: 'googleAlertsRssFeedsJson', value: rssJson });
          }
        }
        var cleanMediaAiNarrativesGasResult = null;
        if (payload.mediaAiNarratives !== undefined && payload.mediaAiNarratives && typeof payload.mediaAiNarratives === 'object' && !Array.isArray(payload.mediaAiNarratives)) {
          var existingNarrativesGas = {};
          if (existingCfgValMap.mediaAiNarrativesJson) {
            try {
              var parsedNarrOld = JSON.parse(existingCfgValMap.mediaAiNarrativesJson);
              if (parsedNarrOld && typeof parsedNarrOld === 'object' && !Array.isArray(parsedNarrOld)) {
                existingNarrativesGas = parsedNarrOld;
              }
            } catch (eNarrOld) {}
          }
          var mergedNarrGas = Object.assign({}, existingNarrativesGas);
          var validNarrKeyRe = /^(ALL|\d{4}-\d{2})$/;
          Object.keys(payload.mediaAiNarratives).forEach(function (mKey) {
            if (!validNarrKeyRe.test(String(mKey))) return;
            var item = payload.mediaAiNarratives[mKey];
            if (!item || typeof item !== 'object') return;
            if (!String(item.ringkasanEksekutif || '').trim()) return;
            mergedNarrGas[mKey] = Object.assign({}, item, { monthKey: mKey });
          });
          var narrEntriesGas = Object.keys(mergedNarrGas).map(function (k) {
            return { key: k, val: mergedNarrGas[k] };
          });
          narrEntriesGas.sort(function (a, b) {
            var ta = String((a.val && a.val.generatedAt) || '');
            var tb = String((b.val && b.val.generatedAt) || '');
            return ta < tb ? 1 : -1;
          });
          cleanMediaAiNarrativesGasResult = {};
          narrEntriesGas.slice(0, 24).forEach(function (entry) {
            cleanMediaAiNarrativesGasResult[entry.key] = entry.val;
          });
          var narrJson = JSON.stringify(cleanMediaAiNarrativesGasResult);
          if ('mediaAiNarrativesJson' in existingCfgValMap) {
            if (existingCfgValMap.mediaAiNarrativesJson !== narrJson) {
              updateRecordById_('DB_CORE', 'Config', 'key', 'mediaAiNarrativesJson', { value: narrJson });
            }
          } else {
            newCfgBatch.push({ key: 'mediaAiNarrativesJson', value: narrJson });
          }
        }
        if (newCfgBatch.length > 0) {
          appendRecordsBatch_('DB_CORE', 'Config', newCfgBatch);
        }
        recordAudit_(
          actor.userId,
          actor.nama,
          'Config',
          'UPDATE',
          isOnlyMediaAiNarrativeGas
            ? 'MEDIA_AI_NARRATIVES'
            : (isOnlyMediaBeritaGas
            ? 'MEDIA_BERITA_RECORDS'
            : (isOnlyKontenGas
              ? 'KONTEN_RENCANA_RECORDS'
              : (isOnlyMediaGas
                ? 'MEDIA_CONFIG'
                : (isOnlyNkoGas
                  ? 'NKO_RECORDS'
                  : (isOnlyMtlDamsGas
                    ? 'MTL_DAMS_RECORDS'
                    : (isOnlyMtlDkroGas
                      ? 'MTL_DKRO_RECORDS'
                      : (isOnlyPrestasiUnitGas
                        ? 'PRESTASI_UNIT_RECORDS'
                        : (isOnlyKinerjaLinksGas ? 'KINERJA_LINKS' : (isOnlyKinerjaOrNkoGas ? 'KINERJA_CONFIG' : 'APP_CONFIG'))))))))),
          isOnlyMediaAiNarrativeGas
            ? 'Penyusunan dan penyimpanan Narasi Analisis Sentimen & Triangulasi AI'
            : (isOnlyMediaBeritaGas
            ? 'Pembaruan data kliping & analisis sentimen berita media'
            : (isOnlyKontenGas
              ? 'Pembaruan kalender rencana konten bulanan'
              : (isOnlyMediaGas
                ? 'Pembaruan data analisis media dan kalender konten'
                : (isOnlyNkoGas
                  ? 'Pembaruan data Nilai Kinerja Organisasi (NKO)'
                  : (isOnlyMtlDamsGas
                    ? 'Pembaruan data Monitor MTL DAMS'
                    : (isOnlyMtlDkroGas
                      ? 'Pembaruan data Monitor MTL DKRO'
                      : (isOnlyPrestasiUnitGas
                        ? 'Pembaruan data Prestasi Unit'
                        : (isOnlyKinerjaLinksGas
                          ? 'Pembaruan daftar tautan Manajemen Kinerja'
                          : (isOnlyKinerjaOrNkoGas ? 'Pembaruan data Manajemen Kinerja, MTL, dan NKO' : 'Pembaruan konfigurasi aplikasi')))))))))
        );
        return jsonResponse_(
          true,
          Object.assign(
            {},
            payload,
            cleanKinerjaGasResult !== null ? { kinerjaLinks: cleanKinerjaGasResult } : {},
            cleanNkoGasResult !== null ? { nkoRecords: cleanNkoGasResult } : {},
            cleanMtlDamsGasResult !== null ? { mtlDamsRecords: cleanMtlDamsGasResult } : {},
            cleanMtlDkroGasResult !== null ? { mtlDkroRecords: cleanMtlDkroGasResult } : {},
            cleanPrestasiUnitGasResult !== null ? { prestasiUnitRecords: cleanPrestasiUnitGasResult } : {},
            cleanMediaBeritaGasResult !== null ? { mediaBeritaRecords: cleanMediaBeritaGasResult } : {},
            cleanKontenGasResult !== null ? { kontenRencanaRecords: cleanKontenGasResult } : {},
            cleanRssFeedsGasResult !== null ? { googleAlertsRssFeeds: cleanRssFeedsGasResult } : {},
            cleanMediaAiNarrativesGasResult !== null ? { mediaAiNarratives: cleanMediaAiNarrativesGasResult } : {}
          )
        );

      case 'markNotificationsRead':
        return jsonResponse_(true, markNotificationsRead_(actor, payload.notifIds));

      case 'savePushSubscription':
        return jsonResponse_(true, savePushSubscription_(actor, payload));

      case 'removePushSubscription':
        return jsonResponse_(true, deactivatePushSubscription_(actor, payload));

      case 'getMyPushSubscriptions':
        return jsonResponse_(true, readActivePushSubscriptions_().filter(function (s) {
          return String(s.userId) === String(actor.userId);
        }));

      case 'getPrivateFile':
        var reqFileId = String(payload.fileId || '').trim();
        if (!reqFileId) {
          throw new Error('Parameter fileId wajib diisi.');
        }
        var isOwnAvatarFile = String(actor._rawAvatarUrl || actor.avatarUrl || '') === ('drive:' + reqFileId);
        var isOwnSipFile = false;
        if (!isOwnAvatarFile) {
          try {
            var sipFilesList = readTable_('DB_OPERATIONAL', 'SipLaptop');
            for (var sfi = 0; sfi < sipFilesList.length; sfi++) {
              var srow = sipFilesList[sfi];
              if (String(srow.docDriveIdSip || '') === reqFileId || String(srow.sipId || '') === reqFileId) {
                if (String(srow.peminjamId || '') === String(actor.userId) || (actor.nip && actor.nip !== '-' && String(srow.nipPeminjam || '') === String(actor.nip))) {
                  isOwnSipFile = true;
                  break;
                }
              }
            }
          } catch (eSipFile) {}
        }
        var isOwnHelpdeskFile = false;
        var isAnyHelpdeskFile = false;
        if (!isOwnAvatarFile && !isOwnSipFile) {
          try {
            var hlpFilesList = readTable_('DB_OPERATIONAL', 'HelpdeskSarpras');
            for (var hfi = 0; hfi < hlpFilesList.length; hfi++) {
              var hrow = hlpFilesList[hfi];
              if (String(hrow.fotoDriveId || '') === reqFileId || String(hrow.tiketId || '') === reqFileId) {
                isAnyHelpdeskFile = true;
                if ((roles.indexOf('Pegawai') !== -1 || roles.indexOf('Pimpinan Tingkat 1') !== -1) && String(hrow.pelaporId || '') === String(actor.userId)) {
                  isOwnHelpdeskFile = true;
                }
                break;
              }
            }
          } catch (eHlpFile) {}
        }
        if (isAnyHelpdeskFile && !isOwnHelpdeskFile) {
          requireRoles(['Pelaksana TURT']);
        }
        var isInternalUserForCover = roles.indexOf('Admin') !== -1 || roles.indexOf('Pelaksana SDM dan Kinerja') !== -1;
        var isKinerjaCoverFile = false;
        if (!isOwnAvatarFile && !isOwnSipFile && !isOwnHelpdeskFile && isInternalUserForCover) {
          try {
            var cfgRowsForFile = readTable_('DB_CORE', 'Config');
            for (var cfi = 0; cfi < cfgRowsForFile.length; cfi++) {
              if (cfgRowsForFile[cfi].key === 'kinerjaLinksJson' && cfgRowsForFile[cfi].value) {
                var parsedKnrFiles = JSON.parse(cfgRowsForFile[cfi].value);
                if (Array.isArray(parsedKnrFiles)) {
                  for (var kfi = 0; kfi < parsedKnrFiles.length; kfi++) {
                    if (String((parsedKnrFiles[kfi] && parsedKnrFiles[kfi].coverUrl) || '') === ('drive:' + reqFileId)) {
                      isKinerjaCoverFile = true;
                      break;
                    }
                  }
                }
                break;
              }
            }
          } catch (eKnrFile) {}
        }
        if (!isOwnAvatarFile && !isOwnSipFile && !isOwnHelpdeskFile && !isAnyHelpdeskFile && !isKinerjaCoverFile) {
          requireRoles(['Admin', 'Pimpinan Tingkat 1', 'Pelaksana SDM dan Kinerja', 'Pelaksana TURT']);
        }
        return jsonResponse_(true, readPrivateDriveFile_(reqFileId));

      case 'submitKontenUsulan':
        requireRoles(['Sekretaris Pimpinan Tingkat 2']);
        var pJudul = String(payload.judul || '').trim().slice(0, 240);
        var pTanggal = String(payload.tanggalRencana || '').trim().slice(0, 10);
        var pChannels = ['Instagram', 'TikTok', 'YouTube', 'Website', 'Press Release', 'Lainnya'];
        var pKanal = pChannels.indexOf(String(payload.kanal || '')) !== -1 ? String(payload.kanal) : 'Instagram';
        if (!pJudul || !/^\d{4}-\d{2}-\d{2}$/.test(pTanggal)) {
          return jsonResponse_(false, 'Judul konten dan usulan tanggal tayang wajib diisi.');
        }
        var pBahan = String(payload.tautanBahan || '').trim();
        if (pBahan && !/^https?:\/\//i.test(pBahan)) {
          return jsonResponse_(false, 'Tautan bahan konten harus diawali https:// atau http://.');
        }
        var pCfgRows = readTable_('DB_CORE', 'Config');
        var pCfgMap = {};
        pCfgRows.forEach(function (r) { pCfgMap[r.key] = String(r.value !== undefined ? r.value : ''); });
        var pList = pCfgMap.kontenRencanaRecordsJson ? JSON.parse(pCfgMap.kontenRencanaRecordsJson) : [];
        if (!Array.isArray(pList)) pList = [];
        var pReqId = String(payload.id || '').trim().slice(0, 80);
        var pExisting = null;
        for (var pIdx = 0; pIdx < pList.length; pIdx++) {
          if (pList[pIdx] && String(pList[pIdx].id) === pReqId && pReqId) {
            pExisting = pList[pIdx];
            break;
          }
        }
        if (pExisting) {
          if (String(pExisting.pengusulUserId || '') !== String(actor.userId)) {
            return jsonResponse_(false, 'Anda hanya dapat mengubah usulan konten milik sendiri.');
          }
          if (pExisting.status !== 'Usulan' && pExisting.status !== 'Perlu Revisi') {
            return jsonResponse_(false, 'Usulan yang sudah dijadwalkan atau diproses TURT tidak dapat diubah.');
          }
        }
        var pUnits = readTable_('DB_CORE', 'UnitKerja');
        var pUnitObj = pUnits.filter(function (u) { return String(u.unitId) === String(actor.unitId); })[0];
        var pPengusulUnit = pUnitObj ? String(pUnitObj.namaUnit || '') : String(actor.jabatan || 'Sekretaris Pimpinan Tingkat 2');
        var pId = pExisting ? String(pExisting.id) : ('KTN-USL-' + Date.now());
        var pSaved = {
          id: pId,
          judul: pJudul,
          kanal: pKanal,
          tanggalRencana: pTanggal,
          status: 'Usulan',
          picNama: (pExisting && pExisting.picNama) ? String(pExisting.picNama) : String(actor.nama),
          picUnit: (pExisting && pExisting.picUnit) ? String(pExisting.picUnit) : pPengusulUnit,
          pengusulUserId: String(actor.userId),
          pengusulNama: String(actor.nama),
          pengusulUnit: pPengusulUnit,
          createdBy: (pExisting && pExisting.createdBy) ? String(pExisting.createdBy) : String(actor.nama),
          updatedAt: new Date().toISOString()
        };
        if (pBahan) pSaved.tautanBahan = pBahan;
        if (payload.catatan) pSaved.catatan = String(payload.catatan).trim().slice(0, 1500);
        if (payload.linkedAgendaId) {
          var pLinkedId = String(payload.linkedAgendaId).trim().slice(0, 80);
          var pPropScope = getSekpim2ScopedUnitId([]);
          if (pPropScope && pLinkedId) {
            var pAgRows = readTable_('DB_OPERATIONAL', 'Agenda');
            var pLinkedAg = pAgRows.filter(function (ag) { return String(ag.agendaId) === pLinkedId; })[0];
            if (pLinkedAg && !isAgendaInUnitGas(pLinkedAg, pPropScope)) {
              return jsonResponse_(false, 'Akses ditolak: tautan agenda pada usulan konten harus berasal dari bagian/bidang Anda sendiri.');
            }
          }
          pSaved.linkedAgendaId = pLinkedId;
        }
        var pNext = pExisting
          ? pList.map(function (it) { return String(it.id) === pId ? pSaved : it; })
          : pList.concat([pSaved]);
        var pNextJson = JSON.stringify(pNext);
        if ('kontenRencanaRecordsJson' in pCfgMap) {
          updateRecordById_('DB_CORE', 'Config', 'key', 'kontenRencanaRecordsJson', { value: pNextJson });
        } else {
          appendRecord_('DB_CORE', 'Config', { key: 'kontenRencanaRecordsJson', value: pNextJson });
        }
        recordAudit_(actor.userId, actor.nama, 'Config', pExisting ? 'UPDATE' : 'CREATE', pId, 'Usulan konten medsos: ' + pJudul);
        createNotification_(
          ['Pelaksana TURT'],
          '',
          pExisting ? 'Usulan Konten Diperbarui' : 'Usulan Konten Medsos Baru',
          actor.nama + ' (' + pPengusulUnit + ') mengusulkan "' + pJudul.slice(0, 120) + '" untuk ' + pKanal + '.',
          'analisis-media',
          pId
        );
        return jsonResponse_(true, pSaved);

      case 'deleteKontenUsulan':
        requireRoles(['Sekretaris Pimpinan Tingkat 2']);
        var dKontenId = String(payload.id || '').trim();
        var dCfgRows = readTable_('DB_CORE', 'Config');
        var dCfgMap = {};
        dCfgRows.forEach(function (r) { dCfgMap[r.key] = String(r.value !== undefined ? r.value : ''); });
        var dList = dCfgMap.kontenRencanaRecordsJson ? JSON.parse(dCfgMap.kontenRencanaRecordsJson) : [];
        if (!Array.isArray(dList)) dList = [];
        var dTarget = dList.filter(function (it) { return it && String(it.id) === dKontenId; })[0];
        if (!dTarget) return jsonResponse_(false, 'Usulan konten tidak ditemukan.');
        if (String(dTarget.pengusulUserId || '') !== String(actor.userId)) {
          return jsonResponse_(false, 'Anda hanya dapat menghapus usulan konten milik sendiri.');
        }
        if (dTarget.status !== 'Usulan' && dTarget.status !== 'Perlu Revisi') {
          return jsonResponse_(false, 'Usulan yang sudah dijadwalkan atau diproses TURT tidak dapat dihapus.');
        }
        var dNextJson = JSON.stringify(dList.filter(function (it) { return String(it.id) !== dKontenId; }));
        updateRecordById_('DB_CORE', 'Config', 'key', 'kontenRencanaRecordsJson', { value: dNextJson });
        recordAudit_(actor.userId, actor.nama, 'Config', 'DELETE', dKontenId, 'Hapus usulan konten medsos: ' + dTarget.judul);
        return jsonResponse_(true, { deletedId: dKontenId });

      default:
        return jsonResponse_(false, 'Aksi tidak dikenali: ' + action);
    }
  } catch (err) {
    return jsonResponse_(false, err.message || err);
  }
}

function syncGasEquipmentStatus_(alatId) {
  if (!alatId) return;
  var eqRows = readTable_('DB_CORE', 'Peralatan');
  var eqExists = eqRows.some(function (eq) { return String(eq.alatId) === String(alatId); });
  if (!eqExists) return;
  var allLoansAfter = readTable_('DB_OPERATIONAL', 'PeminjamanAset');
  var hasActiveEq = allLoansAfter.some(function (ln) {
    return ln.jenisAset === 'Peralatan' &&
      String(ln.asetId) === String(alatId) &&
      (ln.status === 'Disetujui' || ln.status === 'Digunakan');
  });
  var allSips = readTable_('DB_OPERATIONAL', 'SipLaptop');
  var hasActiveSip = allSips.some(function (sp) {
    return String(sp.alatId) === String(alatId) && sp.status === 'Aktif';
  });
  updateRecordById_('DB_CORE', 'Peralatan', 'alatId', alatId, { status: (hasActiveEq || hasActiveSip) ? 'Dipinjam' : 'Tersedia' });
}

function executeSwitchRoleFallback_(userId, selectedRole) {
  var users = readTable_('DB_CORE', 'Users');
  var user = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].userId) === String(userId)) {
      user = users[i];
      break;
    }
  }
  if (!user || user.statusAkun !== 'Aktif') {
    throw new Error('Akun pengguna tidak aktif atau tidak ditemukan.');
  }
  var roles = typeof normalizeRolesList_ === 'function'
    ? normalizeRolesList_(user.rolesJson, ['Pegawai'])
    : ['Pegawai'];
  var requestedRole = String(selectedRole || '').trim()
    ? (typeof normalizeRoleName_ === 'function' ? normalizeRoleName_(selectedRole) : String(selectedRole || '').trim())
    : '';
  if (!requestedRole || roles.indexOf(requestedRole) === -1) {
    throw new Error('Role "' + requestedRole + '" tidak dimiliki oleh akun ' + user.username + '.');
  }
  var activeRoles = [requestedRole];
  if (typeof recordAuthLog_ === 'function') {
    recordAuthLog_(user.username, 'SWITCH_ROLE', true, 'Ganti peran aktif menjadi ' + requestedRole);
  }
  var token = signSessionToken_({
    userId: user.userId,
    username: user.username,
    roles: activeRoles,
    unitId: user.unitId,
    exp: Date.now() + PINTU_CONFIG.SESSION_TTL_HOURS * 3600 * 1000
  });
  var sanitized = sanitizeUser_(user);
  sanitized.avatarUrl = typeof resolveAvatarUrl_ === 'function' ? resolveAvatarUrl_(user.avatarUrl) : sanitized.avatarUrl;
  sanitized.availableRoles = roles.slice();
  sanitized.roles = activeRoles;
  return {
    token: token,
    user: sanitized
  };
}
