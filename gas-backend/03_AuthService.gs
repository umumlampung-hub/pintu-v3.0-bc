/**
 * PINTU v3.0 — Google Apps Script Backend
 * File: 03_AuthService.gs
 * Autentikasi internal, KDF Password Hashing (iterated HMAC-SHA256 + Salt),
 * Session Token HMAC, Rate Limiting, Registrasi, dan Reset Password.
 */

function generateRandomHex_(byteLen) {
  var raw = Utilities.getUuid() + '-' + Date.now() + '-' + Math.random();
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw);
  return bytesToHex_(digest).slice(0, (byteLen || 16) * 2);
}

function bytesToHex_(bytes) {
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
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
  if (raw.indexOf('v2$') === 0) {
    var parts = raw.split('$');
    var rounds = Number(parts[1]) || (PINTU_CONFIG.FAST_KDF_ITERATIONS || 64);
    var expected = parts[2] || '';
    return runHmacRounds_(password, salt, rounds) === expected;
  }
  return runHmacRounds_(password, salt, PINTU_CONFIG.PBKDF2_ITERATIONS || 1000) === raw;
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
  if (sig !== expected) return null;
  var payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(encoded)).getDataAsString());
  if (!payload.exp || Date.now() > payload.exp) return null;
  return payload;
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

function getUserRolesByUsername_(usernameOrEmail) {
  var key = String(usernameOrEmail || '').trim().toLowerCase();
  if (!key) return { found: false, roles: [] };
  var users = readTable_('DB_CORE', 'Users');
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].username).toLowerCase() === key || String(users[i].email).toLowerCase() === key) {
      var roles = JSON.parse(users[i].rolesJson || '["Pegawai"]');
      return { found: true, roles: roles, statusAkun: users[i].statusAkun };
    }
  }
  return { found: false, roles: [] };
}

function authenticateUser_(usernameOrEmail, password, selectedRole) {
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

  if (!user) {
    recordFailedLogin_(key);
    recordAuthLog_(key, 'LOGIN_FAILED', false, 'Username/email tidak ditemukan');
    throw new Error('Username atau kata sandi tidak valid.');
  }

  if (user.statusAkun !== 'Aktif') {
    recordAuthLog_(user.username, 'LOGIN_DENIED', false, 'Status akun: ' + user.statusAkun);
    throw new Error('Akun berstatus "' + user.statusAkun + '". Hubungi Admin untuk aktivasi.');
  }

  if (!verifyPasswordKdf_(password, user.salt, user.passwordHash)) {
    recordFailedLogin_(key);
    recordAuthLog_(user.username, 'LOGIN_FAILED', false, 'Kata sandi salah');
    throw new Error('Username atau kata sandi tidak valid.');
  }

  var roles = JSON.parse(user.rolesJson || '["Pegawai"]');
  var requestedRole = String(selectedRole || '').trim();
  var activeRoles = roles.length > 0 ? roles : ['Pegawai'];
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
  sanitized.availableRoles = roles.slice();
  sanitized.roles = activeRoles;
  return {
    token: token,
    user: sanitized
  };
}

function switchUserRole_(userId, selectedRole) {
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
  var roles = ['Pegawai'];
  try {
    var parsedRoles = JSON.parse(user.rolesJson || '["Pegawai"]');
    if (Array.isArray(parsedRoles) && parsedRoles.length > 0) roles = parsedRoles;
  } catch (e) {}
  var requestedRole = String(selectedRole || '').trim();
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
  sanitized.availableRoles = roles.slice();
  sanitized.roles = activeRoles;
  return {
    token: token,
    user: sanitized
  };
}

function sanitizeUser_(u) {
  return {
    userId: u.userId,
    username: u.username,
    email: u.email,
    nama: u.nama,
    nip: u.nip,
    jabatan: u.jabatan,
    unitId: u.unitId,
    roles: JSON.parse(u.rolesJson || '["Pegawai"]'),
    statusAkun: u.statusAkun,
    avatarUrl: u.avatarUrl || '',
    noWa: u.noWa || '',
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt || ''
  };
}

function registerUser_(payload) {
  var users = readTable_('DB_CORE', 'Users');
  var emailLower = String(payload.email || '').trim().toLowerCase();
  var usernameLower = String(payload.username || emailLower.split('@')[0]).trim().toLowerCase();

  for (var i = 0; i < users.length; i++) {
    if (String(users[i].email).toLowerCase() === emailLower || String(users[i].username).toLowerCase() === usernameLower) {
      throw new Error('Email atau username sudah terdaftar.');
    }
  }

  var salt = generateRandomHex_(16);
  var hash = hashPasswordKdf_(payload.password, salt);
  var userId = 'USR-' + Date.now();
  var rawAvatar = payload.avatarBase64 || payload.avatarUrl || '';
  var avatarId = String(rawAvatar).indexOf('data:') === 0
    ? savePrivateDriveFile_(rawAvatar, 'avatar_' + userId + '.jpg', 'FotoProfil')
    : '';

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
    avatarUrl: avatarId ? ('drive:' + avatarId) : (rawAvatar && String(rawAvatar).indexOf('data:') !== 0 ? String(rawAvatar) : ''),
    noWa: payload.noWa || '',
    resetCode: '',
    resetExpiry: '',
    createdAt: new Date().toISOString(),
    lastLoginAt: ''
  };

  appendRecord_('DB_CORE', 'Users', newUser);
  createNotification_(['Admin'], '', 'Pendaftaran Akun Baru', payload.nama + ' menunggu persetujuan aktivasi Admin.', 'pengaturan', userId);
  recordAudit_(userId, payload.nama, 'Users', 'REGISTER', userId, 'Registrasi akun mandiri');
  return sanitizeUser_(newUser);
}

function requestPasswordReset_(email) {
  var users = readTable_('DB_CORE', 'Users');
  var target = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].email).toLowerCase() === String(email || '').trim().toLowerCase()) {
      target = users[i];
      break;
    }
  }
  if (!target) throw new Error('Email tidak ditemukan dalam database pengguna.');
  var code = String(Math.floor(100000 + Math.random() * 900000));
  var expiry = String(Date.now() + 15 * 60 * 1000);
  updateRecordById_('DB_CORE', 'Users', 'userId', target.userId, { resetCode: code, resetExpiry: expiry });
  recordAuthLog_(target.username, 'RESET_REQUEST', true, 'Kode reset dibuat');
  return { email: target.email, resetCode: code };
}

function confirmPasswordReset_(email, code, newPassword) {
  var users = readTable_('DB_CORE', 'Users');
  var target = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].email).toLowerCase() === String(email || '').trim().toLowerCase()) {
      target = users[i];
      break;
    }
  }
  if (!target) throw new Error('Akun tidak ditemukan.');
  if (String(target.resetCode) !== String(code) || Date.now() > Number(target.resetExpiry || 0)) {
    throw new Error('Kode rahasia salah atau sudah kedaluwarsa.');
  }
  var newSalt = generateRandomHex_(16);
  var newHash = hashPasswordKdf_(newPassword, newSalt);
  updateRecordById_('DB_CORE', 'Users', 'userId', target.userId, {
    passwordHash: newHash,
    salt: newSalt,
    resetCode: '',
    resetExpiry: ''
  });
  recordAuthLog_(target.username, 'RESET_CONFIRM', true, 'Kata sandi berhasil diperbarui');
  return true;
}
