/**
 * PINTU v3.0 — Google Apps Script Backend
 * File: 02_DatabaseRepo.gs
 * Repository & Data Access Layer dengan batch reading, caching, dan Google Drive privat.
 */

var _EXEC_SS_CACHE_ = {};
var _EXEC_SHEET_CACHE_ = {};
var _EXEC_TABLE_CACHE_ = {};

function openDb_(dbKey) {
  if (_EXEC_SS_CACHE_[dbKey]) return _EXEC_SS_CACHE_[dbKey];
  var ids = getDbIds_();
  var id = ids[dbKey];
  if (!id) {
    throw new Error('Spreadsheet ' + dbKey + ' belum dikonfigurasi. Jalankan setupAllDatabases() terlebih dahulu.');
  }
  var ss = SpreadsheetApp.openById(id);
  _EXEC_SS_CACHE_[dbKey] = ss;
  return ss;
}

function getSheet_(dbKey, sheetName) {
  var memKey = dbKey + ':' + sheetName;
  if (_EXEC_SHEET_CACHE_[memKey]) return _EXEC_SHEET_CACHE_[memKey];

  var ss = openDb_(dbKey);
  var sheet = ss.getSheetByName(sheetName);
  var schemaCols = SHEET_SCHEMAS[dbKey] && SHEET_SCHEMAS[dbKey][sheetName];
  if (!sheet) {
    if (schemaCols) {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow(schemaCols);
      sheet.getRange(1, 1, 1, schemaCols.length).setFontWeight('bold').setBackground('#092653').setFontColor('#FFFFFF');
      sheet.setFrozenRows(1);
    } else {
      throw new Error('Sheet "' + sheetName + '" tidak ditemukan pada ' + dbKey);
    }
  } else if (schemaCols) {
    var curLastCol = sheet.getLastColumn();
    if (curLastCol < schemaCols.length) {
      var missingCols = schemaCols.slice(curLastCol);
      sheet.getRange(1, curLastCol + 1, 1, missingCols.length)
        .setValues([missingCols])
        .setFontWeight('bold')
        .setBackground('#092653')
        .setFontColor('#FFFFFF');
    }
  }
  _EXEC_SHEET_CACHE_[memKey] = sheet;
  return sheet;
}

var _TIME_COLUMN_KEYS_ = {
  jamMulai: true,
  jamSelesai: true
};

var _DATETIME_COLUMN_KEYS_ = {
  createdAt: true,
  lastLoginAt: true,
  timestamp: true,
  confirmedAt: true,
  updatedAt: true,
  resetExpiry: true
};

function parseDisplayTimeToHhMm_(rawStr) {
  var str = String(rawStr || '').trim();
  if (!str) return '';
  var match = str.match(/(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?(?:\s*(AM|PM))?/i);
  if (!match) return '';
  var hour = Number(match[1]);
  var minute = match[2];
  var ampm = match[3] ? match[3].toUpperCase() : '';
  if (ampm === 'PM' && hour < 12) hour += 12;
  if (ampm === 'AM' && hour === 12) hour = 0;
  if (isNaN(hour) || hour < 0 || hour > 23) return '';
  return (hour < 10 ? '0' : '') + hour + ':' + minute;
}

function normalizeTimeCellValue_(val, displayVal, ssTz) {
  var fromDisplay = parseDisplayTimeToHhMm_(displayVal);
  if (fromDisplay) return fromDisplay;

  if (val instanceof Date) {
    var tz = val.getFullYear() < 1950 ? 'GMT+07:00' : (ssTz || 'Asia/Jakarta');
    return Utilities.formatDate(val, tz, 'HH:mm');
  }

  var fromVal = parseDisplayTimeToHhMm_(val);
  if (fromVal) return fromVal;

  var raw = String(val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return '';
  }
  return raw;
}

function formatWriteCellValue_(key, val) {
  if (val === undefined || val === null) return '';
  if (_TIME_COLUMN_KEYS_[key]) {
    var normalized = parseDisplayTimeToHhMm_(val);
    return normalized || String(val).trim();
  }
  return val;
}

function applyPlainTextFormatForTimeColumns_(sheet, headers, startRow, numRows) {
  if (!sheet || !headers || numRows <= 0) return;
  for (var c = 0; c < headers.length; c++) {
    if (_TIME_COLUMN_KEYS_[headers[c]]) {
      sheet.getRange(startRow, c + 1, numRows, 1).setNumberFormat('@');
    }
  }
}

function writeThroughTableCache_(dbKey, sheetName, rows) {
  var memKey = dbKey + ':' + sheetName;
  var cacheKey = 'pintu_v2_' + dbKey + '_' + sheetName;
  _EXEC_TABLE_CACHE_[memKey] = rows;
  try {
    var cache = CacheService.getScriptCache();
    var serialized = JSON.stringify(rows);
    if (serialized.length < 95000) {
      cache.put(cacheKey, serialized, PINTU_CONFIG.CACHE_TTL_SECONDS);
    } else {
      cache.remove(cacheKey);
    }
  } catch (e) {}
}

/**
 * Membaca seluruh baris sheet sebagai array objek secara batch (1 panggilan API + cache per-eksekusi).
 */
function readTable_(dbKey, sheetName) {
  var memKey = dbKey + ':' + sheetName;
  if (_EXEC_TABLE_CACHE_[memKey]) {
    return _EXEC_TABLE_CACHE_[memKey];
  }

  var cacheKey = 'pintu_v2_' + dbKey + '_' + sheetName;
  var cache = CacheService.getScriptCache();
  var cached = cache.get(cacheKey);
  if (cached) {
    try {
      var parsed = JSON.parse(cached);
      _EXEC_TABLE_CACHE_[memKey] = parsed;
      return parsed;
    } catch (e) {}
  }

  var sheet = getSheet_(dbKey, sheetName);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) {
    _EXEC_TABLE_CACHE_[memKey] = [];
    return [];
  }

  var ssTz = 'Asia/Jakarta';
  try {
    ssTz = sheet.getParent().getSpreadsheetTimeZone() || 'Asia/Jakarta';
  } catch (e) {}

  var dataRange = sheet.getRange(1, 1, lastRow, lastCol);
  var values = dataRange.getValues();
  var displayValues = dataRange.getDisplayValues();
  var headers = values[0];
  var rows = [];

  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var dispRow = displayValues[r] || [];
    if (row.join('') === '') continue;
    var obj = { _rowIndex: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      var key = headers[c];
      var val = row[c];
      var dispVal = dispRow[c];
      if (_TIME_COLUMN_KEYS_[key]) {
        obj[key] = normalizeTimeCellValue_(val, dispVal, ssTz);
      } else if (val instanceof Date) {
        if (_DATETIME_COLUMN_KEYS_[key]) {
          obj[key] = Utilities.formatDate(val, 'GMT+07:00', "yyyy-MM-dd'T'HH:mm:ss'+07:00'");
        } else {
          obj[key] = Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
        }
      } else {
        obj[key] = val;
      }
    }
    rows.push(obj);
  }

  writeThroughTableCache_(dbKey, sheetName, rows);
  return rows;
}

function invalidateTableCache_(dbKey, sheetName) {
  delete _EXEC_TABLE_CACHE_[dbKey + ':' + sheetName];
  CacheService.getScriptCache().remove('pintu_v2_' + dbKey + '_' + sheetName);
}

function appendRecord_(dbKey, sheetName, recordObj) {
  var sheet = getSheet_(dbKey, sheetName);
  var headers = SHEET_SCHEMAS[dbKey][sheetName];
  var rowValues = headers.map(function (h) {
    return formatWriteCellValue_(h, recordObj[h]);
  });
  var nextRowIdx = Math.max(2, sheet.getLastRow() + 1);
  applyPlainTextFormatForTimeColumns_(sheet, headers, nextRowIdx, 1);
  sheet.getRange(nextRowIdx, 1, 1, headers.length).setValues([rowValues]);

  var memKey = dbKey + ':' + sheetName;
  var existingRows = _EXEC_TABLE_CACHE_[memKey];
  if (!existingRows) {
    var cached = CacheService.getScriptCache().get('pintu_v2_' + dbKey + '_' + sheetName);
    if (cached) {
      try { existingRows = JSON.parse(cached); } catch (e) {}
    }
  }
  if (Array.isArray(existingRows)) {
    var cachedCopy = Object.assign({}, recordObj, { _rowIndex: nextRowIdx });
    existingRows.push(cachedCopy);
    writeThroughTableCache_(dbKey, sheetName, existingRows);
  } else {
    invalidateTableCache_(dbKey, sheetName);
  }
  return recordObj;
}

function appendRecordsBatch_(dbKey, sheetName, recordsArray) {
  if (!recordsArray || recordsArray.length === 0) return [];
  var sheet = getSheet_(dbKey, sheetName);
  var headers = SHEET_SCHEMAS[dbKey][sheetName];
  var startRow = Math.max(2, sheet.getLastRow() + 1);
  var matrix = recordsArray.map(function (rec) {
    return headers.map(function (h) {
      return formatWriteCellValue_(h, rec[h]);
    });
  });
  applyPlainTextFormatForTimeColumns_(sheet, headers, startRow, matrix.length);
  sheet.getRange(startRow, 1, matrix.length, headers.length).setValues(matrix);

  var memKey = dbKey + ':' + sheetName;
  var existingRows = _EXEC_TABLE_CACHE_[memKey];
  if (!existingRows) {
    var cached = CacheService.getScriptCache().get('pintu_v2_' + dbKey + '_' + sheetName);
    if (cached) {
      try { existingRows = JSON.parse(cached); } catch (e) {}
    }
  }
  if (Array.isArray(existingRows)) {
    for (var i = 0; i < recordsArray.length; i++) {
      existingRows.push(Object.assign({}, recordsArray[i], { _rowIndex: startRow + i }));
    }
    writeThroughTableCache_(dbKey, sheetName, existingRows);
  } else {
    invalidateTableCache_(dbKey, sheetName);
  }
  return recordsArray;
}

function updateRecordById_(dbKey, sheetName, idField, idValue, updatesObj) {
  var sheet = getSheet_(dbKey, sheetName);
  var headers = SHEET_SCHEMAS[dbKey][sheetName];
  var rows = readTable_(dbKey, sheetName);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][idField]) === String(idValue)) {
      var merged = Object.assign({}, rows[i], updatesObj);
      var rowValues = headers.map(function (h) {
        return formatWriteCellValue_(h, merged[h]);
      });
      applyPlainTextFormatForTimeColumns_(sheet, headers, rows[i]._rowIndex, 1);
      sheet.getRange(rows[i]._rowIndex, 1, 1, headers.length).setValues([rowValues]);
      rows[i] = merged;
      writeThroughTableCache_(dbKey, sheetName, rows);
      return merged;
    }
  }
  throw new Error('Data dengan ' + idField + '=' + idValue + ' tidak ditemukan.');
}

function deleteRecordById_(dbKey, sheetName, idField, idValue) {
  var sheet = getSheet_(dbKey, sheetName);
  var rows = readTable_(dbKey, sheetName);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][idField]) === String(idValue)) {
      var deletedRowIdx = rows[i]._rowIndex;
      sheet.deleteRow(deletedRowIdx);
      rows.splice(i, 1);
      for (var j = i; j < rows.length; j++) {
        if (rows[j]._rowIndex > deletedRowIdx) {
          rows[j]._rowIndex = rows[j]._rowIndex - 1;
        }
      }
      writeThroughTableCache_(dbKey, sheetName, rows);
      return true;
    }
  }
  return false;
}

/**
 * Menyimpan file Base64 ke Google Drive secara privat (hanya diakses melalui otorisasi backend).
 */
function savePrivateDriveFile_(base64Data, fileName, subFolderName) {
  if (!base64Data) return '';
  var ids = getDbIds_();
  if (!ids.DRIVE_FOLDER_ID) return '';

  var rootFolder = DriveApp.getFolderById(ids.DRIVE_FOLDER_ID);
  var folders = rootFolder.getFoldersByName(subFolderName || 'Dokumen');
  var targetFolder = folders.hasNext() ? folders.next() : rootFolder.createFolder(subFolderName || 'Dokumen');

  var parts = base64Data.split(',');
  var meta = parts.length > 1 ? parts[0] : 'data:application/octet-stream;base64';
  var raw = parts.length > 1 ? parts[1] : parts[0];
  var mimeMatch = meta.match(/data:(.*?);/);
  var mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';

  var decoded = Utilities.base64Decode(raw);
  var blob = Utilities.newBlob(decoded, mimeType, fileName || ('doc_' + Date.now()));
  var file = targetFolder.createFile(blob);
  // Pastikan akses tidak publik
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  return file.getId();
}

function readPrivateDriveFile_(fileId) {
  var file = DriveApp.getFileById(fileId);
  var blob = file.getBlob();
  return {
    fileName: file.getName(),
    mimeType: blob.getContentType(),
    dataUrl: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes())
  };
}
