/**
 * PINTU v3.0 — Google Apps Script Backend
 * File: 03_AuthService.gs
 * Autentikasi internal, KDF Password Hashing (iterated HMAC-SHA256 + Salt),
 * Session Token HMAC, Rate Limiting, Claim Admin Awal, dan Reset Password Aman.
 */

function generateRandomHex_(byteLen) {
  var raw = Utilities.getUuid() + '-' + Utilities.getUuid() + '-' + Date.now();
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_512, raw);
  return bytesToHex_(digest).slice(0, (byteLen || 16) * 2);
}

function bytesToHex_(bytes) {
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function normalizeRoleName_(rawRole) {
  var trimmed = String(rawRole || '').trim();
  if (trimmed === 'Pelaksana SDM') {
    return 'Pelaksana SDM dan Kinerja';
  }
  if (trimmed === 'Approver') {
    return 'Pelaksana TURT';
  }
  return trimmed || 'Pegawai';
}

function normalizeRolesList_(rawRoles, fallbackList) {
  var fb = Array.isArray(fallbackList) ? fallbackList : ['Pegawai'];
  var arr = [];
  if (Array.isArray(rawRoles)) {
    arr = rawRoles;
  } else if (typeof rawRoles === 'string' && rawRoles.trim()) {
    try {
      var parsed = JSON.parse(rawRoles);
      arr = Array.isArray(parsed) ? parsed : [rawRoles];
    } catch (e) {
      arr = [rawRoles];
    }
  }
  var seen = {};
  var out = [];
  for (var i = 0; i < arr.length; i++) {
    var trimmed = String(arr[i] || '').trim();
    if (!trimmed) continue;
    var norm = normalizeRoleName_(trimmed);
    if (!seen[norm]) {
      seen[norm] = true;
      out.push(norm);
    }
  }
  return out.length > 0 ? out : fb.slice();
}

function constantTimeEqual_(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  if (!strA || strA.length !== strB.length) return false;
  var diff = 0;
  for (var i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * KDF cepat berbasis iterasi HMAC-SHA256 dengan salt unik per akun (format v2$<rounds>$<hash>).
 */
function runHmacRounds_(password, salt, rounds) {
  var acc = password + ':' + salt;
  for (var i = 0; i < rounds; i++) {
    var sig = Utilities.computeHmacSha256Signature(acc, salt);
    acc = bytesToHex_(sig);
  }
  return acc;
}

function hashPasswordKdf_(password, salt) {
  var rounds = PINTU_CONFIG.FAST_KDF_ITERATIONS || 64;
  return 'v2$' + rounds + '$' + runHmacRounds_(password, salt, rounds);
}

function verifyPasswordKdf_(password, salt, storedHash) {
  var raw = String(storedHash || '');
  if (!raw || !salt) return false;
  if (raw.indexOf('v2$') === 0) {
    var parts = raw.split('$');
    var rounds = Number(parts[1]) || (PINTU_CONFIG.FAST_KDF_ITERATIONS || 64);
    var expected = parts[2] || '';
    return constantTimeEqual_(runHmacRounds_(password, salt, rounds), expected);
  }
  return constantTimeEqual_(runHmacRounds_(password, salt, PINTU_CONFIG.PBKDF2_ITERATIONS || 1000), raw);
}

function signSessionToken_(payloadObj) {
  var secret = getDbIds_().HMAC_SECRET;
  var encoded = Utilities.base64EncodeWebSafe(JSON.stringify(payloadObj));
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(encoded, secret));
  return encoded + '.' + sig;
}

function verifySessionToken_(token) {
  if (!token || token.indexOf('.') === -1) return null;
  var parts = token.split('.');
  var encoded = parts[0];
  var sig = parts[1];
  var secret = getDbIds_().HMAC_SECRET;
  var expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(encoded, secret));
  if (!constantTimeEqual_(sig, expected)) return null;
  var payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(encoded)).getDataAsString());
  if (payload.purpose === 'role_select') return null;
  if (!payload.exp || Date.now() > payload.exp) return null;
  return payload;
}

function verifyRoleSelectionToken_(token) {
  if (!token || token.indexOf('.') === -1) return null;
  var parts = token.split('.');
  var encoded = parts[0];
  var sig = parts[1];
  var secret = getDbIds_().HMAC_SECRET;
  var expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(encoded, secret));
  if (!constantTimeEqual_(sig, expected)) return null;
  try {
    var payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(encoded)).getDataAsString());
    if (payload.purpose !== 'role_select') return null;
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

function checkRateLimit_(username) {
  var cache = CacheService.getScriptCache();
  var key = 'rl_' + String(username || '').toLowerCase();
  var raw = cache.get(key);
  if (!raw) return { blocked: false, count: 0 };
  var data = JSON.parse(raw);
  if (data.count >= PINTU_CONFIG.MAX_LOGIN_ATTEMPTS) {
    return { blocked: true, count: data.count };
  }
  return { blocked: false, count: data.count };
}

function recordFailedLogin_(username) {
  var cache = CacheService.getScriptCache();
  var key = 'rl_' + String(username || '').toLowerCase();
  var raw = cache.get(key);
  var count = raw ? JSON.parse(raw).count + 1 : 1;
  cache.put(key, JSON.stringify({ count: count }), PINTU_CONFIG.LOCKOUT_MINUTES * 60);
}

function clearRateLimit_(username) {
  CacheService.getScriptCache().remove('rl_' + String(username || '').toLowerCase());
}

function hasInitialAdminSetupPending_() {
  var envPass = String(PropertiesService.getScriptProperties().getProperty('INITIAL_ADMIN_PASSWORD') || '').trim();
  if (envPass.length >= 6) return false;
  var users = readTable_('DB_CORE', 'Users');
  var admin = null;
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (String(u.userId) === 'USR-01') {
      admin = u;
      break;
    }
    try {
      var r = JSON.parse(u.rolesJson || '[]');
      if (r.indexOf('Admin') !== -1 && !admin) admin = u;
    } catch (e) {}
  }
  if (!admin) return false;
  return !String(admin.passwordHash || '').trim();
}

function claimInitialAdmin_(payload) {
  if (!hasInitialAdminSetupPending_()) {
    throw new Error('Aktivasi awal Admin sudah selesai atau dikunci oleh konfigurasi server.');
  }
  var newPassword = String((payload && payload.password) || '');
  if (newPassword.length < 6) {
    throw new Error('Kata sandi Admin minimal 6 karakter.');
  }
  var users = readTable_('DB_CORE', 'Users');
  var admin = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].userId) === 'USR-01') {
      admin = users[i];
      break;
    }
  }
  if (!admin) {
    for (var j = 0; j < users.length; j++) {
      try {
        var r = JSON.parse(users[j].rolesJson || '[]');
        if (r.indexOf('Admin') !== -1) {
          admin = users[j];
          break;
        }
      } catch (e) {}
    }
  }
  if (!admin) throw new Error('Akun Admin awal tidak ditemukan.');

  var updates = {
    statusAkun: 'Aktif',
    lastLoginAt: new Date().toISOString()
  };
  var reqUsername = String((payload && payload.username) || '').trim().toLowerCase();
  if (reqUsername && reqUsername !== String(admin.username || '').toLowerCase()) {
    for (var k = 0; k < users.length; k++) {
      if (String(users[k].userId) !== String(admin.userId) && String(users[k].username || '').toLowerCase() === reqUsername) {
        throw new Error('Username sudah digunakan oleh akun lain.');
      }
    }
    updates.username = reqUsername;
  }
  var newSalt = generateRandomHex_(16);
  updates.salt = newSalt;
  updates.passwordHash = hashPasswordKdf_(newPassword, newSalt);
  var updated = updateRecordById_('DB_CORE', 'Users', 'userId', admin.userId, updates);
  var roles = normalizeRolesList_(updated.rolesJson, ['Admin']);
  var activeRoles = [roles[0] || 'Admin'];
  recordAuthLog_(updated.username, 'ADMIN_CLAIMED', true, 'Aktivasi awal Admin berhasil');

  var token = signSessionToken_({
    userId: updated.userId,
    username: updated.username,
    roles: activeRoles,
    unitId: updated.unitId,
    exp: Date.now() + PINTU_CONFIG.SESSION_TTL_HOURS * 3600 * 1000
  });
  var sanitized = sanitizeUser_(updated);
  sanitized.avatarUrl = resolveAvatarUrl_(updated.avatarUrl);
  sanitized.availableRoles = roles.slice();
  sanitized.roles = activeRoles;
  if (typeof rebindPushEndpointOnAuth_ === 'function') {
    try { rebindPushEndpointOnAuth_(sanitized, payload || {}); } catch (ePush) {}
  }
  return { token: token, user: sanitized };
}

function getUserRolesByActor_(actor, usernameOrEmail) {
  if (!actor) {
    throw new Error('Silakan login terlebih dahulu.');
  }
  var key = String(usernameOrEmail || '').trim().toLowerCase();
  var isAdmin = (actor.roles || []).indexOf('Admin') !== -1;
  if (isAdmin && key) {
    var users = readTable_('DB_CORE', 'Users');
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].username).toLowerCase() === key || String(users[i].email).toLowerCase() === key) {
        var roles = normalizeRolesList_(users[i].rolesJson, ['Pegawai']);
        return { found: true, roles: roles, statusAkun: users[i].statusAkun };
      }
    }
    return { found: false, roles: [] };
  }
  return {
    found: true,
    roles: actor.availableRoles && actor.availableRoles.length > 0 ? actor.availableRoles : (actor.roles || []),
    statusAkun: actor.statusAkun
  };
}

function authenticateUser_(usernameOrEmail, password, selectedRole, authPayload) {
  var safePayload = authPayload || {};
  var roleSelToken = String(safePayload.roleSelectionToken || '').trim();
  var requestedRole = String(selectedRole || '').trim() ? normalizeRoleName_(selectedRole) : '';

  if (roleSelToken) {
    var pendingClaims = verifyRoleSelectionToken_(roleSelToken);
    if (!pendingClaims || !pendingClaims.userId) {
      throw new Error('Sesi pemilihan peran telah kedaluwarsa. Silakan masukkan kembali username dan kata sandi.');
    }
    var pendingUsers = readTable_('DB_CORE', 'Users');
    var pendingUser = null;
    for (var pi = 0; pi < pendingUsers.length; pi++) {
      if (String(pendingUsers[pi].userId) === String(pendingClaims.userId)) {
        pendingUser = pendingUsers[pi];
        break;
      }
    }
    if (!pendingUser || pendingUser.statusAkun !== 'Aktif') {
      throw new Error('Akun pengguna tidak aktif atau tidak ditemukan.');
    }
    var pendingRoles = normalizeRolesList_(pendingUser.rolesJson, ['Pegawai']);
    if (!requestedRole || pendingRoles.indexOf(requestedRole) === -1) {
      recordAuthLog_(pendingUser.username, 'LOGIN_DENIED', false, 'Role "' + requestedRole + '" tidak dimiliki akun');
      throw new Error('Role "' + requestedRole + '" tidak dimiliki oleh akun ' + pendingUser.username + '.');
    }
    var selActiveRoles = [requestedRole];
    updateRecordById_('DB_CORE', 'Users', 'userId', pendingUser.userId, { lastLoginAt: new Date().toISOString() });
    recordAuthLog_(pendingUser.username, 'LOGIN_SUCCESS', true, 'Login berhasil (' + requestedRole + ')');
    var selToken = signSessionToken_({
      userId: pendingUser.userId,
      username: pendingUser.username,
      roles: selActiveRoles,
      unitId: pendingUser.unitId,
      exp: Date.now() + PINTU_CONFIG.SESSION_TTL_HOURS * 3600 * 1000
    });
    var selSanitized = sanitizeUser_(pendingUser);
    selSanitized.avatarUrl = resolveAvatarUrl_(pendingUser.avatarUrl);
    selSanitized.availableRoles = pendingRoles.slice();
    selSanitized.roles = selActiveRoles;
    if (typeof rebindPushEndpointOnAuth_ === 'function') {
      try { rebindPushEndpointOnAuth_(selSanitized, safePayload); } catch (ePushSel) {}
    }
    return { token: selToken, user: selSanitized };
  }

  var key = String(usernameOrEmail || '').trim().toLowerCase();
  var rl = checkRateLimit_(key);
  if (rl.blocked) {
    recordAuthLog_(key, 'LOGIN_BLOCKED', false, 'Terlalu banyak percobaan gagal');
    throw new Error('Akun dikunci sementara selama 15 menit karena terlalu banyak percobaan login gagal.');
  }

  var users = readTable_('DB_CORE', 'Users');
  var user = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].username).toLowerCase() === key || String(users[i].email).toLowerCase() === key) {
      user = users[i];
      break;
    }
  }

  // Verifikasi kata sandi terlebih dahulu sebelum memeriksa status akun agar tidak membocorkan eksistensi/status akun
  var passwordValid = user ? verifyPasswordKdf_(password, user.salt, user.passwordHash) : false;
  if (!user || !passwordValid) {
    recordFailedLogin_(key);
    recordAuthLog_(user ? user.username : key, 'LOGIN_FAILED', false, 'Kredensial tidak valid');
    throw new Error('Username atau kata sandi tidak valid.');
  }

  if (user.statusAkun !== 'Aktif') {
    recordAuthLog_(user.username, 'LOGIN_DENIED', false, 'Status akun: ' + user.statusAkun);
    throw new Error('Akun berstatus "' + user.statusAkun + '". Hubungi Admin untuk aktivasi.');
  }

  var roles = normalizeRolesList_(user.rolesJson, ['Pegawai']);
  if (!requestedRole && safePayload.requireRoleChoice === true && roles.length > 1) {
    clearRateLimit_(key);
    recordAuthLog_(user.username, 'LOGIN_ROLE_PROMPT', true, 'Menunggu pemilihan peran (' + roles.length + ' peran)');
    return {
      requiresRoleSelection: true,
      roleSelectionToken: signSessionToken_({
        userId: user.userId,
        purpose: 'role_select',
        exp: Date.now() + 5 * 60 * 1000
      }),
      availableRoles: roles.slice(),
      userPreview: {
        nama: user.nama,
        username: user.username,
        unitId: user.unitId,
        avatarUrl: resolveAvatarUrl_(user.avatarUrl)
      }
    };
  }
  var activeRoles = [roles[0] || 'Pegawai'];
  if (requestedRole) {
    if (roles.indexOf(requestedRole) === -1) {
      recordAuthLog_(user.username, 'LOGIN_DENIED', false, 'Role "' + requestedRole + '" tidak dimiliki akun');
      throw new Error('Role "' + requestedRole + '" tidak dimiliki oleh akun ' + user.username + '.');
    }
    activeRoles = [requestedRole];
  }

  clearRateLimit_(key);
  var nowIso = new Date().toISOString();
  var loginUpdates = { lastLoginAt: nowIso };
  if (String(user.passwordHash || '').indexOf('v2$') !== 0) {
    loginUpdates.passwordHash = hashPasswordKdf_(password, user.salt);
  }
  updateRecordById_('DB_CORE', 'Users', 'userId', user.userId, loginUpdates);
  recordAuthLog_(user.username, 'LOGIN_SUCCESS', true, 'Login berhasil (' + activeRoles.join(', ') + ')');

  var token = signSessionToken_({
    userId: user.userId,
    username: user.username,
    roles: activeRoles,
    unitId: user.unitId,
    exp: Date.now() + PINTU_CONFIG.SESSION_TTL_HOURS * 3600 * 1000
  });

  var sanitized = sanitizeUser_(user);
  sanitized.avatarUrl = resolveAvatarUrl_(user.avatarUrl);
  sanitized.availableRoles = roles.slice();
  sanitized.roles = activeRoles;
  if (typeof rebindPushEndpointOnAuth_ === 'function') {
    try { rebindPushEndpointOnAuth_(sanitized, authPayload || {}); } catch (ePush) {}
  }
  return {
    token: token,
    user: sanitized
  };
}

function authenticateGoogleUser_(verifiedEmail, authPayload) {
  var safePayload = authPayload && typeof authPayload === 'object' ? authPayload : {};
  var emailLower = String(verifiedEmail || '').trim().toLowerCase();
  if (!emailLower || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
    throw new Error('Email akun Google tidak valid.');
  }

  var users = readTable_('DB_CORE', 'Users');
  var user = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].email || '').trim().toLowerCase() === emailLower) {
      user = users[i];
      break;
    }
  }

  if (!user) {
    recordAuthLog_(emailLower, 'GOOGLE_LOGIN_UNREGISTERED', true, 'Akun Google belum terdaftar; diarahkan ke form registrasi');
    return {
      needsRegistration: true,
      googleProfile: {
        email: emailLower,
        nama: String(safePayload.name || '').trim(),
        avatarUrl: String(safePayload.picture || '').trim()
      }
    };
  }

  if (user.statusAkun !== 'Aktif') {
    recordAuthLog_(user.username, 'LOGIN_DENIED', false, 'Login Google ditolak: status akun ' + user.statusAkun);
    throw new Error('Akun berstatus "' + user.statusAkun + '". Hubungi Admin untuk aktivasi.');
  }

  var roles = normalizeRolesList_(user.rolesJson, ['Pegawai']);
  var requestedRole = String(safePayload.role || '').trim() ? normalizeRoleName_(safePayload.role) : '';
  if (!requestedRole && safePayload.requireRoleChoice === true && roles.length > 1) {
    clearRateLimit_(emailLower);
    recordAuthLog_(user.username, 'LOGIN_ROLE_PROMPT', true, 'Login Google menunggu pemilihan peran (' + roles.length + ' peran)');
    return {
      requiresRoleSelection: true,
      roleSelectionToken: signSessionToken_({
        userId: user.userId,
        purpose: 'role_select',
        exp: Date.now() + 5 * 60 * 1000
      }),
      availableRoles: roles.slice(),
      userPreview: {
        nama: user.nama,
        username: user.username,
        unitId: user.unitId,
        avatarUrl: resolveAvatarUrl_(user.avatarUrl)
      }
    };
  }

  var activeRoles = [roles[0] || 'Pegawai'];
  if (requestedRole) {
    if (roles.indexOf(requestedRole) === -1) {
      recordAuthLog_(user.username, 'LOGIN_DENIED', false, 'Role "' + requestedRole + '" tidak dimiliki akun');
      throw new Error('Role "' + requestedRole + '" tidak dimiliki oleh akun ' + user.username + '.');
    }
    activeRoles = [requestedRole];
  }

  clearRateLimit_(emailLower);
  updateRecordById_('DB_CORE', 'Users', 'userId', user.userId, { lastLoginAt: new Date().toISOString() });
  recordAuthLog_(user.username, 'LOGIN_GOOGLE_SUCCESS', true, 'Login Google berhasil (' + activeRoles.join(', ') + ')');

  var token = signSessionToken_({
    userId: user.userId,
    username: user.username,
    roles: activeRoles,
    unitId: user.unitId,
    exp: Date.now() + PINTU_CONFIG.SESSION_TTL_HOURS * 3600 * 1000
  });

  var sanitized = sanitizeUser_(user);
  sanitized.avatarUrl = resolveAvatarUrl_(user.avatarUrl);
  sanitized.availableRoles = roles.slice();
  sanitized.roles = activeRoles;
  if (typeof rebindPushEndpointOnAuth_ === 'function') {
    try { rebindPushEndpointOnAuth_(sanitized, safePayload); } catch (ePushG) {}
  }
  return {
    token: token,
    user: sanitized
  };
}

function switchUserRole_(userId, selectedRole, authPayload) {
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
  var roles = normalizeRolesList_(user.rolesJson, ['Pegawai']);
  var requestedRole = String(selectedRole || '').trim() ? normalizeRoleName_(selectedRole) : '';
  if (!requestedRole || roles.indexOf(requestedRole) === -1) {
    throw new Error('Role "' + requestedRole + '" tidak dimiliki oleh akun ' + user.username + '.');
  }
  var activeRoles = [requestedRole];
  recordAuthLog_(user.username, 'SWITCH_ROLE', true, 'Ganti peran aktif menjadi ' + requestedRole);
  var token = signSessionToken_({
    userId: user.userId,
    username: user.username,
    roles: activeRoles,
    unitId: user.unitId,
    exp: Date.now() + PINTU_CONFIG.SESSION_TTL_HOURS * 3600 * 1000
  });
  var sanitized = sanitizeUser_(user);
  sanitized.avatarUrl = resolveAvatarUrl_(user.avatarUrl);
  sanitized.availableRoles = roles.slice();
  sanitized.roles = activeRoles;
  if (typeof rebindPushEndpointOnAuth_ === 'function') {
    try { rebindPushEndpointOnAuth_(sanitized, authPayload || {}); } catch (ePush) {}
  }
  return {
    token: token,
    user: sanitized
  };
}

function resolveAvatarUrl_(rawUrl) {
  var val = String(rawUrl || '').trim();
  if (!val) return '';
  if (val.indexOf('drive:') === 0) {
    var fileId = val.slice(6).trim();
    if (!fileId) return '';
    try {
      var fileData = readPrivateDriveFile_(fileId);
      return fileData && fileData.dataUrl ? fileData.dataUrl : '';
    } catch (e) {
      return '';
    }
  }
  if (
    val.indexOf('data:image/') === 0 ||
    val.indexOf('https://') === 0 ||
    val.indexOf('http://') === 0 ||
    val.indexOf('/') === 0
  ) {
    return val;
  }
  return '';
}

function normalizeJenisKepegawaianGas_(rawJenis, rawNip) {
  var j = String(rawJenis || '').trim();
  if (j === 'Non-ASN / Honorer') return 'Non-ASN / Honorer';
  if (j === 'ASN') return 'ASN';
  var digits = String(rawNip || '').trim().replace(/^'+/, '').replace(/[\s.\-/]/g, '');
  return /^\d{15,24}$/.test(digits) ? 'ASN' : 'Non-ASN / Honorer';
}

function sanitizeUser_(u) {
  return {
    userId: String(u.userId === undefined || u.userId === null ? '' : u.userId),
    username: String(u.username === undefined || u.username === null ? '' : u.username),
    email: String(u.email === undefined || u.email === null ? '' : u.email),
    nama: String(u.nama === undefined || u.nama === null ? '' : u.nama),
    nip: String(u.nip === undefined || u.nip === null ? '' : u.nip),
    jabatan: String(u.jabatan === undefined || u.jabatan === null ? '' : u.jabatan),
    unitId: String(u.unitId === undefined || u.unitId === null ? '' : u.unitId),
    jenisKepegawaian: normalizeJenisKepegawaianGas_(u.jenisKepegawaian, u.nip),
    roles: normalizeRolesList_(u.rolesJson, ['Pegawai']),
    statusAkun: String(u.statusAkun === undefined || u.statusAkun === null ? '' : u.statusAkun),
    avatarUrl: String(u.avatarUrl || ''),
    noWa: String(u.noWa === undefined || u.noWa === null ? '' : u.noWa),
    createdAt: String(u.createdAt || ''),
    lastLoginAt: String(u.lastLoginAt || '')
  };
}

function registerUser_(payload) {
  var users = readTable_('DB_CORE', 'Users');
  var emailLower = String(payload.email || '').trim().toLowerCase();
  var usernameLower = String(payload.username || emailLower.split('@')[0]).trim().toLowerCase();
  var googleVerified = payload.googleVerified === true;
  var rawPassword = String(payload.password || '');
  if (!payload.nama || !emailLower) {
    throw new Error('Nama dan email wajib diisi.');
  }
  if (!googleVerified && rawPassword.length < 6) {
    throw new Error('Nama, email, dan kata sandi (minimal 6 karakter) wajib diisi.');
  }
  if (rawPassword && rawPassword.length < 6) {
    throw new Error('Kata sandi minimal 6 karakter.');
  }
  var password = rawPassword || generateRandomHex_(32);

  for (var i = 0; i < users.length; i++) {
    if (String(users[i].email).toLowerCase() === emailLower || String(users[i].username).toLowerCase() === usernameLower) {
      throw new Error('Email atau username sudah terdaftar.');
    }
  }

  var salt = generateRandomHex_(16);
  var hash = hashPasswordKdf_(password, salt);
  var userId = 'USR-' + Date.now();
  var rawAvatar = String(payload.avatarBase64 || payload.avatarUrl || '').trim();
  var storedAvatar = '';
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rawAvatar)) {
    if (rawAvatar.length <= 45000) {
      storedAvatar = rawAvatar;
    } else {
      var avExt = rawAvatar.indexOf('data:image/webp') === 0 ? '.webp' : '.jpg';
      var avatarId = savePrivateDriveFile_(rawAvatar, 'avatar_' + userId + avExt, 'FotoProfil');
      storedAvatar = avatarId ? ('drive:' + avatarId) : '';
    }
  } else if (
    rawAvatar.indexOf('https://') === 0 ||
    rawAvatar.indexOf('http://') === 0 ||
    (rawAvatar.indexOf('/') === 0 && rawAvatar.indexOf('//') !== 0)
  ) {
    storedAvatar = rawAvatar;
  }

  var newUser = {
    userId: userId,
    username: usernameLower,
    email: emailLower,
    nama: payload.nama,
    nip: payload.nip || '-',
    jabatan: payload.jabatan || 'Pegawai',
    unitId: payload.unitId || 'UNIT-UMUM',
    rolesJson: JSON.stringify(['Pegawai']),
    passwordHash: hash,
    salt: salt,
    statusAkun: 'Menunggu Persetujuan',
    avatarUrl: storedAvatar,
    noWa: payload.noWa || '',
    resetCode: '',
    resetExpiry: '',
    createdAt: new Date().toISOString(),
    lastLoginAt: ''
  };

  appendRecord_('DB_CORE', 'Users', newUser);
  createNotification_(['Admin'], '', 'Pendaftaran Akun Baru', payload.nama + (googleVerified ? ' mendaftar via Google dan ' : ' ') + 'menunggu persetujuan aktivasi Admin.', 'pengaturan', userId);
  recordAudit_(userId, payload.nama, 'Users', 'REGISTER', userId, 'Registrasi akun mandiri' + (googleVerified ? ' (terverifikasi Google)' : ''));
  var sanitizedReg = sanitizeUser_(newUser);
  sanitizedReg.avatarUrl = resolveAvatarUrl_(newUser.avatarUrl);
  return sanitizedReg;
}

function generateCryptoSixDigitCode_() {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now());
  var num = ((digest[0] & 0xff) << 24) | ((digest[1] & 0xff) << 16) | ((digest[2] & 0xff) << 8) | (digest[3] & 0xff);
  num = Math.abs(num) % 900000 + 100000;
  return String(num);
}

function cekKuotaDanIzinEmail() {
  var remaining = MailApp.getRemainingDailyQuota();
  var users = readTable_('DB_CORE', 'Users');
  var withEmail = 0;
  var activeWithEmail = 0;
  for (var i = 0; i < users.length; i++) {
    var em = String(users[i].email || '').trim();
    if (em && em.indexOf('@') !== -1) {
      withEmail++;
      if (String(users[i].statusAkun || '').trim() === 'Aktif') {
        activeWithEmail++;
      }
    }
  }
  var summary = {
    ok: remaining > 0,
    remaining: remaining,
    totalUsers: users.length,
    usersWithEmail: withEmail,
    activeUsersWithEmail: activeWithEmail
  };
  Logger.log('Diagnostik Email PINTU: ' + JSON.stringify(summary));
  return summary;
}

function checkEmailDeliveryQuota_() {
  return cekKuotaDanIzinEmail();
}

function requestPasswordReset_(email) {
  var emailLower = String(email || '').trim().toLowerCase();
  if (!emailLower || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
    throw new Error('Masukkan format email dinas yang valid.');
  }

  var cache = CacheService.getScriptCache();
  var reqKey = 'reset_req_' + emailLower;
  var reqCount = Number(cache.get(reqKey) || '0');
  if (reqCount >= 3) {
    recordAuthLog_(emailLower, 'RESET_RATE_LIMITED', false, 'Melebihi batas 3 permintaan reset dalam 15 menit');
    recordAudit_('PUBLIC', emailLower, 'Users', 'RESET_RATE_LIMITED', '-', 'Permintaan reset ditolak karena melebihi batas frekuensi: ' + emailLower);
    throw new Error('Terlalu banyak permintaan reset kata sandi. Silakan tunggu 15 menit.');
  }
  cache.put(reqKey, String(reqCount + 1), 900);

  var users = readTable_('DB_CORE', 'Users');
  var target = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].email || '').trim().toLowerCase() === emailLower) {
      target = users[i];
      break;
    }
  }

  if (target && String(target.statusAkun || '').trim() === 'Aktif') {
    var toEmail = String(target.email || '').trim();
    var code = generateCryptoSixDigitCode_();
    var codeSalt = generateRandomHex_(16);
    var codeHash = codeSalt + ':' + hashPasswordKdf_(code, codeSalt);
    var expiry = String(Date.now() + 15 * 60 * 1000);
    updateRecordById_('DB_CORE', 'Users', 'userId', target.userId, { resetCode: codeHash, resetExpiry: expiry });
    cache.remove('reset_fail_' + emailLower);

    var cfg = {};
    try {
      var cfgRows = readTable_('DB_CORE', 'Config');
      cfgRows.forEach(function (r) { cfg[r.key] = r.value; });
    } catch (eCfg) {}
    var appName = String(cfg.namaAplikasi || PINTU_CONFIG.APP_NAME || 'PINTU').trim();
    var instansiName = String(cfg.namaInstansi || PINTU_CONFIG.INSTANSI || 'Kanwil DJPb Provinsi Lampung').trim();
    var primaryColor = /^#[0-9a-fA-F]{6}$/.test(String(cfg.warnaUtama || '')) ? String(cfg.warnaUtama) : '#092653';
    var accentColor = /^#[0-9a-fA-F]{6}$/.test(String(cfg.warnaAksen || '')) ? String(cfg.warnaAksen) : '#D9AA43';
    var plainBody =
      'Yth. ' + (target.nama || 'Pengguna') + ',\n\n' +
      'Kode verifikasi reset kata sandi akun ' + appName + ' Anda adalah: ' + code + '\n' +
      'Kode ini berlaku selama 15 menit. Jangan bagikan kode ini kepada siapa pun.\n\n' +
      'Jika Anda tidak meminta reset kata sandi, abaikan email ini.\n\n' +
      appName + ' — ' + instansiName;
    var htmlBody =
      '<div style="font-family:Arial,Helvetica,sans-serif;background-color:#f4f6f9;padding:24px;color:#1e293b;">' +
        '<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">' +
          '<div style="background-color:' + primaryColor + ';padding:18px 24px;border-bottom:4px solid ' + accentColor + ';">' +
            '<div style="font-size:17px;font-weight:700;color:#ffffff;">' + escapeEmailHtml_(appName) + '</div>' +
            '<div style="font-size:12px;color:#e2e8f0;margin-top:2px;">' + escapeEmailHtml_(instansiName) + '</div>' +
          '</div>' +
          '<div style="padding:24px;font-size:13px;line-height:1.6;">' +
            '<p style="margin:0 0 12px 0;">Yth. <strong>' + escapeEmailHtml_(target.nama || 'Pengguna') + '</strong>,</p>' +
            '<p style="margin:0 0 16px 0;">Gunakan kode verifikasi 6 digit berikut untuk mengatur ulang kata sandi akun ' + escapeEmailHtml_(appName) + ' Anda:</p>' +
            '<div style="margin:16px 0;padding:14px 20px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;text-align:center;font-family:monospace;font-size:26px;font-weight:700;letter-spacing:6px;color:' + primaryColor + ';">' +
              escapeEmailHtml_(code) +
            '</div>' +
            '<p style="margin:16px 0 0 0;color:#475569;font-size:12px;">Kode ini berlaku selama <strong>15 menit</strong>. Jangan bagikan kode ini kepada siapa pun. Jika Anda tidak meminta reset kata sandi, abaikan email ini.</p>' +
          '</div>' +
          '<div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 24px;font-size:11px;color:#64748b;">' +
            escapeEmailHtml_(appName + ' — ' + instansiName) +
          '</div>' +
        '</div>' +
      '</div>';

    // Kirim kode secara out-of-band melalui Gmail SMTP (server Node/Vercel) bila terotorisasi, atau fallback ke MailApp
    var smtpQueued = false;
    var mailSent = false;
    var mailError = '';
    if (typeof _SMTP_DISPATCH_AUTHORIZED_ !== 'undefined' && _SMTP_DISPATCH_AUTHORIZED_ === true && typeof _EMAIL_QUEUE_ !== 'undefined' && Array.isArray(_EMAIL_QUEUE_)) {
      _EMAIL_QUEUE_.push({
        kind: 'reset_password',
        to: toEmail,
        subject: '[' + appName + '] Kode Verifikasi Reset Kata Sandi',
        text: plainBody,
        html: htmlBody,
        fromName: appName + ' — ' + instansiName,
        meta: {
          userId: target.userId,
          username: target.username,
          nama: target.nama || target.username,
          email: toEmail
        }
      });
      smtpQueued = true;
    } else {
      try {
        var remainingQuota = MailApp.getRemainingDailyQuota();
        if (remainingQuota <= 0) {
          mailError = 'Kuota pengiriman email harian MailApp habis (sisa: 0).';
        } else {
          MailApp.sendEmail({
            to: toEmail,
            subject: '[' + appName + '] Kode Verifikasi Reset Kata Sandi',
            body: plainBody,
            htmlBody: htmlBody,
            name: appName + ' — ' + instansiName
          });
          mailSent = true;
        }
      } catch (mailErr) {
        mailError = mailErr && mailErr.message ? mailErr.message : String(mailErr || 'Gagal mengirim email melalui MailApp.');
      }
    }

    if (smtpQueued) {
      // Status pengiriman akhir akan dicatat oleh server Node/Vercel melalui logEmailDeliveryInternal
    } else if (mailSent) {
      createNotification_(['Admin'], '', 'Permintaan Reset Kata Sandi', target.nama + ' (' + toEmail + ') meminta reset kata sandi. Email kode verifikasi telah dikirim.', 'pengaturan', target.userId);
      recordAuthLog_(target.username, 'RESET_REQUEST', true, 'Kode reset dikirim ke email ' + toEmail);
      recordAudit_(target.userId, target.nama || target.username, 'Users', 'RESET_REQUEST', target.userId, 'Kode reset dikirim ke email ' + toEmail);
    } else {
      updateRecordById_('DB_CORE', 'Users', 'userId', target.userId, { resetCode: '', resetExpiry: '' });
      createNotification_(['Admin'], '', 'Gagal Kirim Email Reset Password', 'Permintaan reset ' + target.nama + ' (' + toEmail + ') gagal dikirim melalui email: ' + mailError, 'pengaturan', target.userId);
      recordAuthLog_(target.username, 'RESET_MAIL_FAILED', false, 'Gagal kirim email reset ke ' + toEmail + ': ' + mailError);
      recordAudit_(target.userId, target.nama || target.username, 'Users', 'RESET_MAIL_FAILED', target.userId, 'Gagal kirim email reset ke ' + toEmail + ': ' + mailError);
    }
  } else if (target) {
    var skippedMsg = 'Permintaan reset diabaikan karena status akun: ' + String(target.statusAkun || '-');
    recordAuthLog_(target.username, 'RESET_SKIPPED', false, skippedMsg);
    recordAudit_(target.userId, target.nama || target.username, 'Users', 'RESET_SKIPPED', target.userId, skippedMsg + ' (' + emailLower + ')');
  } else {
    var notFoundMsg = 'Permintaan reset tidak cocok dengan email akun mana pun di sheet Users: ' + emailLower;
    recordAuthLog_(emailLower, 'RESET_NOT_FOUND', false, notFoundMsg);
    recordAudit_('PUBLIC', emailLower, 'Users', 'RESET_NOT_FOUND', '-', notFoundMsg);
  }

  return {
    accepted: true,
    message: 'Jika email terdaftar dan berstatus aktif, kode verifikasi 6 digit telah dikirim ke email Anda. Periksa kotak masuk maupun folder Spam/Promosi. Jika belum masuk, hubungi Admin untuk mengecek status pengiriman di User & Audit.'
  };
}

function confirmPasswordReset_(email, code, newPassword) {
  var emailLower = String(email || '').trim().toLowerCase();
  if (String(newPassword || '').length < 6) {
    throw new Error('Kata sandi baru minimal 6 karakter.');
  }

  var cache = CacheService.getScriptCache();
  var failKey = 'reset_fail_' + emailLower;
  var failCount = Number(cache.get(failKey) || '0');
  if (failCount >= 5) {
    throw new Error('Terlalu banyak percobaan kode salah. Minta kode baru setelah 15 menit.');
  }

  var users = readTable_('DB_CORE', 'Users');
  var target = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].email || '').trim().toLowerCase() === emailLower) {
      target = users[i];
      break;
    }
  }
  if (!target || String(target.statusAkun || '').trim() !== 'Aktif') {
    throw new Error('Kode verifikasi tidak valid atau sudah kedaluwarsa.');
  }

  var stored = String(target.resetCode || '');
  var colonIdx = stored.indexOf(':');
  var isExpired = Date.now() > Number(target.resetExpiry || 0);
  var isMatch = false;
  if (!isExpired && colonIdx > 0) {
    var codeSalt = stored.slice(0, colonIdx);
    var expectedHash = stored.slice(colonIdx + 1);
    isMatch = verifyPasswordKdf_(String(code || '').trim(), codeSalt, expectedHash);
  }

  if (!isMatch) {
    var nextFails = failCount + 1;
    cache.put(failKey, String(nextFails), 900);
    if (nextFails >= 5) {
      updateRecordById_('DB_CORE', 'Users', 'userId', target.userId, { resetCode: '', resetExpiry: '' });
      recordAuthLog_(target.username, 'RESET_BLOCKED', false, 'Reset diblokir setelah 5 percobaan salah');
      recordAudit_(target.userId, target.nama || target.username, 'Users', 'RESET_BLOCKED', target.userId, 'Reset kata sandi diblokir setelah 5 percobaan kode salah');
    } else {
      recordAuthLog_(target.username, 'RESET_FAILED', false, 'Kode reset tidak sesuai');
      recordAudit_(target.userId, target.nama || target.username, 'Users', 'RESET_FAILED', target.userId, 'Percobaan konfirmasi reset gagal: kode tidak sesuai');
    }
    throw new Error('Kode verifikasi tidak valid atau sudah kedaluwarsa.');
  }

  cache.remove(failKey);
  var newSalt = generateRandomHex_(16);
  var newHash = hashPasswordKdf_(newPassword, newSalt);
  updateRecordById_('DB_CORE', 'Users', 'userId', target.userId, {
    passwordHash: newHash,
    salt: newSalt,
    resetCode: '',
    resetExpiry: ''
  });
  recordAuthLog_(target.username, 'RESET_CONFIRM', true, 'Kata sandi berhasil diperbarui');
  recordAudit_(target.userId, target.nama || target.username, 'Users', 'RESET_CONFIRM', target.userId, 'Kata sandi berhasil diperbarui melalui fitur Lupa Password');
  return true;
}

function escapeEmailHtml_(val) {
  return String(val === undefined || val === null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sendAccountApprovalEmail_(userObj, approverObj, appOrigin) {
  var toEmail = String(userObj && userObj.email ? userObj.email : '').trim().toLowerCase();
  if (!toEmail || toEmail.indexOf('@') === -1) {
    return { sent: false, error: 'Alamat email pengguna tidak valid.' };
  }

  var cfgObj = {};
  try {
    var cfgRows = readTable_('DB_CORE', 'Config');
    cfgRows.forEach(function (r) { cfgObj[r.key] = r.value; });
  } catch (e) {}

  var appName = String(cfgObj.namaAplikasi || 'PINTU').trim() || 'PINTU';
  var instansiName = String(cfgObj.namaInstansi || 'Kantor Wilayah DJPb Provinsi Lampung').trim();
  var alamatKantor = String(cfgObj.alamatKantor || '').trim();
  var primaryColor = /^#[0-9a-fA-F]{6}$/.test(String(cfgObj.warnaUtama || '')) ? cfgObj.warnaUtama : '#092653';
  var accentColor = /^#[0-9a-fA-F]{6}$/.test(String(cfgObj.warnaAksen || '')) ? cfgObj.warnaAksen : '#D9AA43';

  var unitLabel = String(userObj.unitId || '-');
  try {
    var units = readTable_('DB_CORE', 'UnitKerja');
    for (var ui = 0; ui < units.length; ui++) {
      if (String(units[ui].unitId) === String(userObj.unitId || '')) {
        unitLabel = (units[ui].kodeUnit ? '[' + units[ui].kodeUnit + '] ' : '') + (units[ui].namaUnit || unitLabel);
        break;
      }
    }
  } catch (e) {}

  var rolesList = ['Pegawai'];
  try {
    var parsedRoles = Array.isArray(userObj.roles)
      ? userObj.roles
      : JSON.parse(String(userObj.rolesJson || '["Pegawai"]'));
    if (Array.isArray(parsedRoles) && parsedRoles.length > 0) {
      rolesList = parsedRoles;
    }
  } catch (e) {}
  var rolesText = rolesList.join(', ');

  var approverName = String(approverObj && approverObj.nama ? approverObj.nama : 'Administrator').trim();
  var rawOrigin = String(appOrigin || '').trim();
  var safeOrigin = /^https?:\/\/[^\s"'<>]+$/i.test(rawOrigin) ? rawOrigin : '';

  var textLines = [
    'Yth. ' + String(userObj.nama || 'Pengguna') + ',',
    '',
    'Pendaftaran akun Anda pada aplikasi ' + appName + ' (' + instansiName + ') telah DISETUJUI dan DIAKTIFKAN oleh ' + approverName + '.',
    '',
    'Rincian Akun Terdaftar:',
    '- Nama Lengkap   : ' + String(userObj.nama || '-'),
    '- Username       : ' + String(userObj.username || '-'),
    '- Email Terdaftar: ' + toEmail,
    '- Unit Kerja     : ' + unitLabel,
    '- Peran Aktif    : ' + rolesText,
    '- Status Akun    : Aktif',
    '',
    'Anda sekarang dapat masuk menggunakan email/username dan kata sandi yang didaftarkan.'
  ];
  if (safeOrigin) {
    textLines.push('Tautan Aplikasi  : ' + safeOrigin);
  }
  textLines.push('');
  textLines.push('Hormat kami,');
  textLines.push('Pengelola ' + appName + ' — ' + instansiName);
  if (alamatKantor) {
    textLines.push(alamatKantor);
  }

  var ctaBlock = safeOrigin
    ? '<p style="margin:24px 0 16px 0;">' +
        '<a href="' + escapeEmailHtml_(safeOrigin) + '" style="display:inline-block;background-color:' + primaryColor + ';color:#ffffff;text-decoration:none;font-weight:600;font-size:13px;padding:10px 20px;border-radius:8px;">' +
          'Buka Aplikasi ' + escapeEmailHtml_(appName) +
        '</a>' +
      '</p>'
    : '';

  var htmlBody =
    '<div style="font-family:Arial,Helvetica,sans-serif;background-color:#f4f6f9;padding:24px;color:#1e293b;">' +
      '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">' +
        '<div style="background-color:' + primaryColor + ';padding:20px 24px;border-bottom:4px solid ' + accentColor + ';">' +
          '<div style="font-size:18px;font-weight:700;color:#ffffff;letter-spacing:0.3px;">' + escapeEmailHtml_(appName) + '</div>' +
          '<div style="font-size:12px;color:#e2e8f0;margin-top:4px;">' + escapeEmailHtml_(instansiName) + '</div>' +
        '</div>' +
        '<div style="padding:24px;font-size:13px;line-height:1.6;">' +
          '<p style="margin:0 0 12px 0;">Yth. <strong>' + escapeEmailHtml_(userObj.nama || 'Pengguna') + '</strong>,</p>' +
          '<p style="margin:0 0 16px 0;">' +
            'Selamat! Pendaftaran akun Anda pada aplikasi <strong>' + escapeEmailHtml_(appName) + '</strong> telah ' +
            '<span style="color:#047857;font-weight:700;">disetujui dan diaktifkan</span> oleh <strong>' + escapeEmailHtml_(approverName) + '</strong>.' +
          '</p>' +
          '<table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:12px;">' +
            '<tr><td style="padding:8px 12px;color:#64748b;width:130px;">Nama Lengkap</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">' + escapeEmailHtml_(userObj.nama || '-') + '</td></tr>' +
            '<tr><td style="padding:8px 12px;color:#64748b;border-top:1px solid #e2e8f0;">Username</td><td style="padding:8px 12px;font-family:monospace;border-top:1px solid #e2e8f0;">' + escapeEmailHtml_(userObj.username || '-') + '</td></tr>' +
            '<tr><td style="padding:8px 12px;color:#64748b;border-top:1px solid #e2e8f0;">Email</td><td style="padding:8px 12px;font-family:monospace;border-top:1px solid #e2e8f0;">' + escapeEmailHtml_(toEmail) + '</td></tr>' +
            '<tr><td style="padding:8px 12px;color:#64748b;border-top:1px solid #e2e8f0;">Unit Kerja</td><td style="padding:8px 12px;border-top:1px solid #e2e8f0;">' + escapeEmailHtml_(unitLabel) + '</td></tr>' +
            '<tr><td style="padding:8px 12px;color:#64748b;border-top:1px solid #e2e8f0;">Peran Aktif</td><td style="padding:8px 12px;font-weight:600;border-top:1px solid #e2e8f0;">' + escapeEmailHtml_(rolesText) + '</td></tr>' +
            '<tr><td style="padding:8px 12px;color:#64748b;border-top:1px solid #e2e8f0;">Status Akun</td><td style="padding:8px 12px;font-weight:700;color:#047857;border-top:1px solid #e2e8f0;">Aktif</td></tr>' +
          '</table>' +
          ctaBlock +
          '<p style="margin:12px 0 0 0;color:#475569;font-size:12px;">' +
            'Anda kini dapat masuk menggunakan email atau username serta kata sandi yang Anda daftarkan.' +
          '</p>' +
        '</div>' +
        '<div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;font-size:11px;color:#64748b;">' +
          escapeEmailHtml_(appName + ' — ' + instansiName) +
          (alamatKantor ? '<br/>' + escapeEmailHtml_(alamatKantor) : '') +
        '</div>' +
      '</div>' +
    '</div>';

  if (typeof _SMTP_DISPATCH_AUTHORIZED_ !== 'undefined' && _SMTP_DISPATCH_AUTHORIZED_ === true && typeof _EMAIL_QUEUE_ !== 'undefined' && Array.isArray(_EMAIL_QUEUE_)) {
    _EMAIL_QUEUE_.push({
      kind: 'account_approved',
      to: toEmail,
      subject: '[' + appName + '] Pendaftaran Akun Anda Telah Disetujui',
      text: textLines.join('\n'),
      html: htmlBody,
      fromName: appName + ' — ' + instansiName,
      meta: {
        userId: userObj && userObj.userId ? String(userObj.userId) : '',
        username: userObj && userObj.username ? String(userObj.username) : toEmail,
        nama: userObj && userObj.nama ? String(userObj.nama) : 'Pengguna',
        email: toEmail
      }
    });
    return { sent: false, queuedForSmtp: true, email: toEmail };
  }

  try {
    MailApp.sendEmail({
      to: toEmail,
      subject: '[' + appName + '] Pendaftaran Akun Anda Telah Disetujui',
      body: textLines.join('\n'),
      htmlBody: htmlBody,
      name: appName + ' — ' + instansiName
    });
    return { sent: true, email: toEmail };
  } catch (mailErr) {
    return {
      sent: false,
      email: toEmail,
      error: mailErr && mailErr.message ? mailErr.message : String(mailErr || 'Gagal mengirim email melalui MailApp.')
    };
  }
}

