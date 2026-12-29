/**
 * PINTU v3.0 — Google Apps Script Backend
 * File: 04_ConflictAndBusiness.gs
 * Enjin Anti-Bentrok Agenda, Peminjaman Kendaraan/Alat, Pengurangan Stok ATK Atomik,
 * dan Anti-Bentrok Penghunian Rumah Dinas (menggunakan LockService).
 */

function toMinutes_(hhmm) {
  var match = String(hhmm || '').trim().match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

function timeOverlaps_(startA, endA, startB, endB) {
  var sA = toMinutes_(startA);
  var eA = toMinutes_(endA);
  var sB = toMinutes_(startB);
  var eB = toMinutes_(endB);
  if (sA < 0 || eA < 0 || sB < 0 || eB < 0) return false;
  return sA < eB && sB < eA;
}

function dateRangeDays_(startStr, endStr) {
  var start = new Date(startStr + 'T00:00:00Z');
  var end = new Date(endStr + 'T00:00:00Z');
  var list = [];
  var cur = new Date(start.getTime());
  while (cur <= end) {
    list.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
    if (list.length > 31) {
      throw new Error('Rentang multi-hari maksimal 31 hari berturut-turut.');
    }
  }
  return list;
}

function isVirtualLocation_(lokasi) {
  var low = String(lokasi || '').toLowerCase();
  return low.indexOf('virtual') !== -1 || low.indexOf('zoom') !== -1 || low.indexOf('teams') !== -1;
}

function isFlexibleExternalRoom_(room) {
  if (!room) return false;
  return /\blainnya\b|luar\s*kantor|eksternal/i.test(String(room.namaRuangan || ''));
}

function sanitizeOptionalHttpUrl_(rawUrl, fieldLabel) {
  if (rawUrl === undefined || rawUrl === null) return '';
  var trimmed = String(rawUrl).replace(/^\s+|\s+$/g, '');
  if (!trimmed) return '';
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) {
    throw new Error(fieldLabel + ' harus diawali https:// atau http:// dan tanpa spasi.');
  }
  return trimmed;
}

/**
 * Rekam Agenda dengan Validasi Anti-Bentrok Multi-Hari + Alokasi Mobil Otomatis.
 */
function saveAgendaWithValidation_(actor, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (toMinutes_(payload.jamSelesai) <= toMinutes_(payload.jamMulai)) {
      throw new Error('Jam selesai harus lebih besar dari jam mulai.');
    }
    var dates = payload.agendaId
      ? [String(payload.tanggalMulai || payload.tanggal)]
      : dateRangeDays_(payload.tanggalMulai || payload.tanggal, payload.tanggalSelesai || payload.tanggal);
    var existingAgendas = readTable_('DB_OPERATIONAL', 'Agenda');
    var existingLoans = readTable_('DB_OPERATIONAL', 'PeminjamanAset');
    var vehicles = readTable_('DB_CORE', 'Kendaraan');
    var ruanganRows = readTable_('DB_CORE', 'Ruangan');
    var ruanganById = {};
    for (var ri = 0; ri < ruanganRows.length; ri++) {
      ruanganById[String(ruanganRows[ri].ruanganId)] = ruanganRows[ri];
    }
    var actorRolesAg = actor && Array.isArray(actor.roles) ? actor.roles : [];
    var isScopedSekpim2Ag =
      actorRolesAg.indexOf('Sekretaris Pimpinan Tingkat 2') !== -1 &&
      actorRolesAg.indexOf('Admin') === -1 &&
      actorRolesAg.indexOf('Sekretaris Pimpinan Tingkat 1') === -1;
    if (isScopedSekpim2Ag) {
      var ownAgUnitId = String(actor.unitId || '').trim();
      var allUnitsAg = readTable_('DB_CORE', 'UnitKerja');
      var ownAgUnitObj = null;
      for (var oui = 0; oui < allUnitsAg.length; oui++) {
        if (String(allUnitsAg[oui].unitId) === ownAgUnitId) {
          ownAgUnitObj = allUnitsAg[oui];
          break;
        }
      }
      if (!ownAgUnitId || !ownAgUnitObj) {
        throw new Error('Akses ditolak: unit kerja pada akun Sekretaris Pimpinan Tingkat 2 belum valid.');
      }
      if (payload.agendaId) {
        var existingAgTarget = null;
        for (var eai = 0; eai < existingAgendas.length; eai++) {
          if (String(existingAgendas[eai].agendaId) === String(payload.agendaId)) {
            existingAgTarget = existingAgendas[eai];
            break;
          }
        }
        if (!existingAgTarget) throw new Error('Agenda tidak ditemukan.');
        if (String(existingAgTarget.unitId || '').trim() !== ownAgUnitId) {
          throw new Error('Akses ditolak: Anda hanya dapat mengubah agenda bagian/bidang Anda sendiri.');
        }
        var tgtPimId = String(existingAgTarget.pimpinanId || '').trim();
        var ownNamaPim = String(ownAgUnitObj.namaPimpinan || '').trim().toLowerCase();
        var tgtNamaPim = String(existingAgTarget.namaPimpinan || '').trim().toLowerCase();
        if (tgtPimId && tgtPimId !== ownAgUnitId && !(ownNamaPim && tgtNamaPim === ownNamaPim)) {
          throw new Error('Akses ditolak: Anda hanya dapat mengubah agenda bagian/bidang Anda sendiri.');
        }
      }
      var reqPimId = String(payload.pimpinanId || '').trim();
      var reqUnitId = String(payload.unitId || reqPimId || '').trim();
      if ((reqPimId && reqPimId !== ownAgUnitId) || (reqUnitId && reqUnitId !== ownAgUnitId)) {
        throw new Error('Akses ditolak: Sekretaris Pimpinan Tingkat 2 hanya dapat merekam agenda bagian/bidangnya sendiri.');
      }
      payload = Object.assign({}, payload, {
        pimpinanId: ownAgUnitId,
        unitId: ownAgUnitId,
        namaPimpinan: ownAgUnitObj.namaPimpinan || payload.namaPimpinan
      });
    }

    var isVirt = Boolean(payload.isVirtual) || isVirtualLocation_(payload.lokasi);
    var reqRoomId = String(payload.ruanganId || '').trim();
    var isFlexibleSelected = !reqRoomId || isFlexibleExternalRoom_(ruanganById[reqRoomId]);

    // 1. Cek konflik seluruh hari terlebih dahulu sebelum menulis data
    for (var d = 0; d < dates.length; d++) {
      var tgl = dates[d];
      for (var i = 0; i < existingAgendas.length; i++) {
        var a = existingAgendas[i];
        if (payload.agendaId && a.agendaId === payload.agendaId) continue;
        if (a.tanggal !== tgl) continue;
        if (a.status === 'Dibatalkan' || a.status === 'Ditunda') continue;

        if (timeOverlaps_(payload.jamMulai, payload.jamSelesai, a.jamMulai, a.jamSelesai)) {
          if (a.pimpinanId === payload.pimpinanId) {
            throw new Error('Bentrok Pimpinan pada ' + tgl + ' (' + a.jamMulai + '-' + a.jamSelesai + '): ' + a.judul);
          }
          var exRoomId = String(a.ruanganId || '').trim();
          var isFlexibleExisting = !exRoomId || isFlexibleExternalRoom_(ruanganById[exRoomId]);
          if (
            !isVirt &&
            !isVirtualLocation_(a.lokasi) &&
            !isFlexibleSelected &&
            !isFlexibleExisting &&
            exRoomId === reqRoomId
          ) {
            throw new Error('Bentrok Ruangan pada ' + tgl + ' (' + a.jamMulai + '-' + a.jamSelesai + '): ' + a.lokasi);
          }
        }
      }
    }

    var cleanLinkMeeting = sanitizeOptionalHttpUrl_(payload.linkMeeting, 'Tautan Meeting');
    var cleanLinkBahan = sanitizeOptionalHttpUrl_(payload.linkBahan, 'Tautan Bahan Rapat');

    if (payload.agendaId) {
      var updatedAgenda = updateRecordById_('DB_OPERATIONAL', 'Agenda', 'agendaId', payload.agendaId, {
        tanggal: dates[0],
        jamMulai: payload.jamMulai,
        jamSelesai: payload.jamSelesai,
        judul: payload.judul,
        kategoriId: payload.kategoriId,
        pimpinanId: payload.pimpinanId,
        namaPimpinan: payload.namaPimpinan,
        unitId: payload.unitId,
        ruanganId: payload.ruanganId,
        lokasi: payload.lokasi,
        isVirtual: isVirt,
        linkMeeting: cleanLinkMeeting,
        linkBahan: cleanLinkBahan,
        prioritas: payload.prioritas || 'Sedang',
        catatanDisposisi: payload.catatanDisposisi !== undefined ? String(payload.catatanDisposisi || '').trim() : undefined,
        butuhMobil: Boolean(payload.butuhMobil)
      });
      recordAudit_(actor.userId, actor.nama, 'Agenda', 'UPDATE', payload.agendaId, 'Ubah agenda ' + payload.judul);
      return [updatedAgenda];
    }

    var batchId = dates.length > 1 ? ('BATCH-AGD-' + Date.now()) : '';
    var createdItems = [];

    for (var d2 = 0; d2 < dates.length; d2++) {
      var dateItem = dates[d2];
      var pinjamMobilId = '';

      // 2. Alokasi mobil dinas / peralatan otomatis atau sesuai rincian form pop-up
      if (payload.butuhMobil) {
        var ld = payload.loanDetails || null;
        if (ld && ld.asetId && d2 === 0) {
          var lJenis = ld.jenisAset === 'Peralatan' ? 'Peralatan' : 'Kendaraan';
          var lTglMulai = ld.tanggalMulai || dateItem;
          var lTglSelesai = ld.tanggalSelesai || lTglMulai;
          var lJamMulai = ld.jamMulai || payload.jamMulai;
          var lJamSelesai = ld.jamSelesai || payload.jamSelesai;
          if (toMinutes_(lJamSelesai) <= toMinutes_(lJamMulai)) {
            throw new Error('Jam selesai peminjaman harus lebih besar dari jam mulai.');
          }
          if (lTglSelesai < lTglMulai) {
            throw new Error('Tanggal selesai peminjaman tidak boleh sebelum tanggal mulai.');
          }
          if (lJenis === 'Kendaraan') {
            var chosenVehGas = null;
            for (var cv = 0; cv < vehicles.length; cv++) {
              if (String(vehicles[cv].kendaraanId) === String(ld.asetId)) { chosenVehGas = vehicles[cv]; break; }
            }
            if (!chosenVehGas) throw new Error('Unit kendaraan dinas yang dipilih tidak ditemukan.');
            if (chosenVehGas.status === 'Perawatan') {
              throw new Error(chosenVehGas.merkJenis + ' (' + chosenVehGas.nopol + ') sedang dalam status Perawatan.');
            }
          } else {
            var eqRowsGas = readTable_('DB_CORE', 'Peralatan');
            var chosenEqGas = null;
            for (var ce = 0; ce < eqRowsGas.length; ce++) {
              if (String(eqRowsGas[ce].alatId) === String(ld.asetId)) { chosenEqGas = eqRowsGas[ce]; break; }
            }
            if (!chosenEqGas) throw new Error('Unit peralatan yang dipilih tidak ditemukan.');
            if (chosenEqGas.kondisi === 'Perbaikan') {
              throw new Error(chosenEqGas.namaAlat + ' sedang dalam kondisi Perbaikan.');
            }
            try {
              var sipRowsGas = readTable_('DB_OPERATIONAL', 'SipLaptop');
              for (var si = 0; si < sipRowsGas.length; si++) {
                var sipItem = sipRowsGas[si];
                if (String(sipItem.alatId) !== String(ld.asetId) || sipItem.status !== 'Aktif') continue;
                var sipStart = sipItem.tanggalMulai || '1900-01-01';
                var sipEnd = sipItem.tanggalBerakhir || '9999-12-31';
                if (lTglMulai <= sipEnd && lTglSelesai >= sipStart) {
                  throw new Error(chosenEqGas.namaAlat + ' sedang dipinjam melalui SIP Laptop aktif oleh ' + sipItem.namaPeminjam + '.');
                }
              }
            } catch (eSipChk) {
              if (eSipChk && String(eSipChk.message || '').indexOf('SIP Laptop aktif') !== -1) throw eSipChk;
            }
          }
          var ldConflict = false;
          for (var lc = 0; lc < existingLoans.length; lc++) {
            var ln0 = existingLoans[lc];
            if (ln0.jenisAset !== lJenis || ln0.asetId !== ld.asetId) continue;
            if (['Ditolak', 'Dibatalkan', 'Selesai'].indexOf(ln0.status) !== -1) continue;
            if (lTglMulai <= ln0.tanggalSelesai && lTglSelesai >= ln0.tanggalMulai &&
                timeOverlaps_(lJamMulai, lJamSelesai, ln0.jamMulai, ln0.jamSelesai)) {
              ldConflict = true;
              break;
            }
          }
          if (ldConflict) {
            throw new Error('Aset ' + (ld.namaAset || ld.asetId) + ' bentrok pada jadwal peminjaman tersebut.');
          }
          pinjamMobilId = 'PJM-AUTO-' + Date.now() + '-' + d2;
          var customLoanRecord = {
            pinjamId: pinjamMobilId,
            jenisAset: lJenis,
            asetId: ld.asetId,
            namaAset: ld.namaAset || ld.asetId,
            pemohonId: actor.userId,
            namaPemohon: actor.nama,
            unitId: payload.unitId,
            tanggalMulai: lTglMulai,
            tanggalSelesai: lTglSelesai,
            jamMulai: lJamMulai,
            jamSelesai: lJamSelesai,
            tujuan: ld.tujuan || payload.lokasi,
            keperluan: ld.keperluan || ('Alokasi Agenda Pimpinan: ' + payload.judul),
            penumpang: Math.max(1, Number(ld.penumpang || 3)),
            status: 'Disetujui',
            approverId: actor.userId,
            namaApprover: actor.nama,
            createdAt: new Date().toISOString()
          };
          appendRecord_('DB_OPERATIONAL', 'PeminjamanAset', customLoanRecord);
          existingLoans.push(customLoanRecord);
          try {
            if (lJenis === 'Kendaraan') {
              updateRecordById_('DB_CORE', 'Kendaraan', 'kendaraanId', ld.asetId, { status: 'Digunakan' });
            } else {
              syncGasEquipmentStatus_(ld.asetId);
            }
          } catch (eSyncAsset) {}
        } else if (ld && ld.asetId && d2 > 0) {
          pinjamMobilId = createdItems[0] ? createdItems[0].peminjamanMobilId : '';
        } else {
          var chosenVehicle = null;
          for (var v = 0; v < vehicles.length; v++) {
            var veh = vehicles[v];
            if (veh.status === 'Perawatan') continue;
            var conflict = false;
            for (var l = 0; l < existingLoans.length; l++) {
              var ln = existingLoans[l];
              if (ln.jenisAset !== 'Kendaraan' || ln.asetId !== veh.kendaraanId) continue;
              if (ln.status === 'Ditolak' || ln.status === 'Dibatalkan' || ln.status === 'Selesai') continue;
              if (dateItem >= ln.tanggalMulai && dateItem <= ln.tanggalSelesai &&
                  timeOverlaps_(payload.jamMulai, payload.jamSelesai, ln.jamMulai, ln.jamSelesai)) {
                conflict = true;
                break;
              }
            }
            if (!conflict) {
              chosenVehicle = veh;
              break;
            }
          }
          if (!chosenVehicle) {
            throw new Error('Tidak ada armada mobil dinas tersedia pada ' + dateItem + ' pukul ' + payload.jamMulai + '-' + payload.jamSelesai);
          }
          pinjamMobilId = 'PJM-AUTO-' + Date.now() + '-' + d2;
          var loanRecord = {
            pinjamId: pinjamMobilId,
            jenisAset: 'Kendaraan',
            asetId: chosenVehicle.kendaraanId,
            namaAset: chosenVehicle.merkJenis + ' (' + chosenVehicle.nopol + ')',
            pemohonId: actor.userId,
            namaPemohon: actor.nama,
            unitId: payload.unitId,
            tanggalMulai: dateItem,
            tanggalSelesai: dateItem,
            jamMulai: payload.jamMulai,
            jamSelesai: payload.jamSelesai,
            tujuan: payload.lokasi,
            keperluan: 'Alokasi Agenda Pimpinan: ' + payload.judul,
            penumpang: 3,
            status: 'Disetujui',
            approverId: actor.userId,
            namaApprover: actor.nama,
            createdAt: new Date().toISOString()
          };
          appendRecord_('DB_OPERATIONAL', 'PeminjamanAset', loanRecord);
          existingLoans.push(loanRecord);
        }
      }

      var newAgenda = {
        agendaId: payload.agendaId || ('AGD-' + Date.now() + '-' + d2),
        tanggal: dateItem,
        jamMulai: payload.jamMulai,
        jamSelesai: payload.jamSelesai,
        judul: payload.judul,
        kategoriId: payload.kategoriId,
        pimpinanId: payload.pimpinanId,
        namaPimpinan: payload.namaPimpinan,
        unitId: payload.unitId,
        ruanganId: payload.ruanganId,
        lokasi: payload.lokasi,
        isVirtual: isVirt,
        linkMeeting: cleanLinkMeeting,
        linkBahan: cleanLinkBahan,
        prioritas: payload.prioritas || 'Sedang',
        status: payload.status || 'Terjadwal',
        catatanDisposisi: payload.catatanDisposisi ? String(payload.catatanDisposisi).trim() : '',
        butuhMobil: Boolean(payload.butuhMobil),
        peminjamanMobilId: pinjamMobilId,
        batchMultiHariId: batchId,
        createdBy: actor.userId,
        createdByName: actor.nama,
        createdAt: new Date().toISOString()
      };
      appendRecord_('DB_OPERATIONAL', 'Agenda', newAgenda);
      createdItems.push(newAgenda);
    }

    createNotification_(['Pimpinan Tingkat 1', 'Pimpinan Tingkat 2', 'Sekretaris Pimpinan Tingkat 1', 'Pelaksana TURT', 'Pegawai'], '', 'Agenda Baru Direkam', payload.judul + ' (' + dates.length + ' hari)', 'dashboard', createdItems[0].agendaId);
    recordAudit_(actor.userId, actor.nama, 'Agenda', 'CREATE', createdItems[0].agendaId, 'Rekam agenda ' + payload.judul);
    return createdItems;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Pengajuan Peminjaman Kendaraan / Peralatan dengan Anti-Bentrok Multi-Hari.
 */
function saveLoanWithValidation_(actor, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (toMinutes_(payload.jamSelesai) <= toMinutes_(payload.jamMulai)) {
      throw new Error('Jam selesai harus lebih besar dari jam mulai.');
    }
    var dates = dateRangeDays_(payload.tanggalMulai, payload.tanggalSelesai || payload.tanggalMulai);
    var endRangeDate = payload.tanggalSelesai || payload.tanggalMulai;

    var isBatchPayload = Array.isArray(payload.asetItems) && payload.asetItems.length > 0;
    var rawItems = isBatchPayload
      ? payload.asetItems.map(function (it) {
          return {
            asetId: String((it && it.asetId) || '').trim(),
            namaAset: String((it && (it.namaAset || it.asetId)) || '').trim()
          };
        })
      : [
          {
            asetId: String(payload.asetId || '').trim(),
            namaAset: String(payload.namaAset || payload.asetId || '').trim()
          }
        ];

    var seenMap = {};
    var itemsToCreate = [];
    for (var ri = 0; ri < rawItems.length; ri++) {
      var item = rawItems[ri];
      if (!item.asetId || seenMap[item.asetId]) continue;
      seenMap[item.asetId] = true;
      itemsToCreate.push(item);
    }
    if (itemsToCreate.length === 0) {
      throw new Error('Pilih minimal 1 aset yang akan dipinjam.');
    }

    var activeSips = payload.jenisAset === 'Peralatan' ? readTable_('DB_OPERATIONAL', 'SipLaptop') : [];
    var existingLoans = readTable_('DB_OPERATIONAL', 'PeminjamanAset');

    for (var ii = 0; ii < itemsToCreate.length; ii++) {
      var targetItem = itemsToCreate[ii];
      if (payload.jenisAset === 'Peralatan') {
        for (var si = 0; si < activeSips.length; si++) {
          var sp = activeSips[si];
          if (String(sp.alatId) !== targetItem.asetId || sp.status !== 'Aktif') continue;
          var spStart = sp.tanggalMulai || '1900-01-01';
          var spEnd = sp.tanggalBerakhir || '9999-12-31';
          if (payload.tanggalMulai <= spEnd && endRangeDate >= spStart) {
            throw new Error(targetItem.namaAset + ' sedang dipinjam melalui SIP Laptop aktif oleh ' + sp.namaPeminjam + (sp.nomorSip ? ' (' + sp.nomorSip + ')' : '') + '.');
          }
        }
      }

      for (var d = 0; d < dates.length; d++) {
        var tgl = dates[d];
        for (var i = 0; i < existingLoans.length; i++) {
          var ln = existingLoans[i];
          if (String(ln.asetId) !== targetItem.asetId) continue;
          if (ln.status === 'Ditolak' || ln.status === 'Dibatalkan' || ln.status === 'Selesai') continue;
          if (tgl >= ln.tanggalMulai && tgl <= ln.tanggalSelesai &&
              timeOverlaps_(payload.jamMulai, payload.jamSelesai, ln.jamMulai, ln.jamSelesai)) {
            throw new Error('Bentrok peminjaman ' + targetItem.namaAset + ' pada ' + tgl + ' (' + ln.jamMulai + '-' + ln.jamSelesai + ')');
          }
        }
      }
    }

    var baseTs = Date.now();
    var nowIso = new Date().toISOString();
    var sharedBatchId = (dates.length > 1 || itemsToCreate.length > 1) ? ('BATCH-PJM-' + baseTs) : '';
    var isKendaraanLoan = payload.jenisAset === 'Kendaraan';
    var perluSupirVal = isKendaraanLoan
      ? !(payload.perluSupir === false || String(payload.perluSupir || '').trim().toUpperCase() === 'FALSE' || String(payload.perluSupir || '').trim() === '0')
      : '';
    var records = itemsToCreate.map(function (it, idx) {
      return {
        pinjamId: itemsToCreate.length > 1 ? ('PJM-' + baseTs + '-' + idx) : ('PJM-' + baseTs),
        jenisAset: payload.jenisAset,
        asetId: it.asetId,
        namaAset: it.namaAset,
        pemohonId: actor.userId,
        namaPemohon: actor.nama,
        noWaPemohon: payload.noWaPemohon || actor.noWa || '',
        unitId: actor.unitId,
        tanggalMulai: payload.tanggalMulai,
        tanggalSelesai: endRangeDate,
        jamMulai: payload.jamMulai,
        jamSelesai: payload.jamSelesai,
        tujuan: payload.tujuan,
        keperluan: payload.keperluan,
        penumpang: Number(payload.penumpang || 1),
        perluSupir: isKendaraanLoan ? perluSupirVal : '',
        status: 'Menunggu',
        batchMultiHariId: sharedBatchId,
        createdAt: nowIso
      };
    });

    appendRecordsBatch_('DB_OPERATIONAL', 'PeminjamanAset', records);
    var summaryNames = records.map(function (r) { return r.namaAset; }).join(', ');
    var supirTag = (isKendaraanLoan && perluSupirVal === false) ? ' (Tanpa Supir)' : '';
    createNotification_(
      ['Pelaksana TURT', 'Admin'],
      '',
      'Pengajuan Peminjaman ' + payload.jenisAset,
      records.length > 1
        ? actor.nama + ' mengajukan ' + records.length + ' peralatan: ' + summaryNames
        : actor.nama + ' mengajukan ' + records[0].namaAset + supirTag,
      'peminjaman',
      records[0].pinjamId
    );
    recordAudit_(
      actor.userId,
      actor.nama,
      'PeminjamanAset',
      'SUBMIT',
      records[0].pinjamId,
      records.length > 1 ? ('Pengajuan ' + records.length + ' peralatan: ' + summaryNames) : ('Pengajuan ' + records[0].namaAset + supirTag)
    );
    return isBatchPayload ? records : records[0];
  } finally {
    lock.releaseLock();
  }
}

/**
 * Persetujuan Permintaan ATK dengan Pengurangan Stok Otomatis Atomik.
 */
function processAtkApproval_(actor, reqId, decision, catatan) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (decision === 'Disetujui' && (actor.roles || []).indexOf('Pelaksana TURT') === -1) {
      throw new Error('Hanya peran Pelaksana TURT yang berwenang menyetujui permintaan ATK.');
    }
    var requests = readTable_('DB_SUPPORT', 'PermintaanATK');
    var req = null;
    for (var i = 0; i < requests.length; i++) {
      if (requests[i].reqId === reqId) {
        req = requests[i];
        break;
      }
    }
    if (!req) throw new Error('Permintaan ATK tidak ditemukan.');
    if (req.status !== 'Menunggu' && decision === 'Disetujui') throw new Error('Permohonan ATK sudah disetujui sebelumnya.');

    if (decision === 'Disetujui') {
      var items = JSON.parse(req.itemsJson || '[]');
      var masters = readTable_('DB_SUPPORT', 'ATKMaster');
      for (var j = 0; j < items.length; j++) {
        var reqItem = items[j];
        var m = null;
        for (var k = 0; k < masters.length; k++) {
          if (masters[k].atkId === reqItem.atkId) { m = masters[k]; break; }
        }
        if (!m || Number(m.stokSaatIni) < Number(reqItem.jumlah)) {
          throw new Error('Stok ATK "' + reqItem.namaBarang + '" tidak mencukupi.');
        }
      }
      // Kurangi stok secara atomik
      for (var j2 = 0; j2 < items.length; j2++) {
        var r2 = items[j2];
        for (var k2 = 0; k2 < masters.length; k2++) {
          if (masters[k2].atkId === r2.atkId) {
            var sisa = Number(masters[k2].stokSaatIni) - Number(r2.jumlah);
            updateRecordById_('DB_SUPPORT', 'ATKMaster', 'atkId', r2.atkId, { stokSaatIni: sisa });
            break;
          }
        }
      }
    }

    var updated = updateRecordById_('DB_SUPPORT', 'PermintaanATK', 'reqId', reqId, {
      status: decision,
      approverId: actor.userId,
      catatanApprover: catatan || ''
    });
    createNotification_(['Pegawai', 'Pelaksana TURT'], req.pemohonId, 'Status Permintaan ATK: ' + decision, 'Permohonan ' + reqId + ' telah ' + decision, 'atk', reqId);
    recordAudit_(actor.userId, actor.nama, 'PermintaanATK', decision.toUpperCase(), reqId, 'Status ATK -> ' + decision);
    return updated;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Persetujuan Penghunian Rumah Dinas dengan Validasi Anti-Bentrok Hunian Aktif.
 */
function processRumdinApproval_(actor, hunianId, decision, catatan) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var list = readTable_('DB_RUMDIN', 'HunianRumdin');
    var target = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].hunianId === hunianId) { target = list[i]; break; }
    }
    if (!target) throw new Error('Data permohonan rumah dinas tidak ditemukan.');

    if (decision === 'Aktif') {
      for (var j = 0; j < list.length; j++) {
        var h = list[j];
        if (h.hunianId === hunianId) continue;
        if (h.rumdinId === target.rumdinId && h.status === 'Aktif') {
          if (!(target.tanggalKeluar < h.tanggalMasuk || target.tanggalMasuk > h.tanggalKeluar)) {
            throw new Error('Bentrok hunian: Rumah Dinas "' + target.namaRumah + '" masih aktif dihuni oleh ' + h.namaPenghuni);
          }
        }
      }
    }

    var updated = updateRecordById_('DB_RUMDIN', 'HunianRumdin', 'hunianId', hunianId, {
      status: decision,
      approverId: actor.userId,
      namaApprover: actor.nama,
      catatanApprover: catatan || ''
    });
    createNotification_(['Pegawai', 'Pelaksana TURT'], target.penghuniId, 'Status Rumah Dinas: ' + decision, target.namaRumah + ' -> ' + decision + ' (oleh ' + actor.nama + ')', 'rumah-dinas', hunianId);
    recordAudit_(actor.userId, actor.nama, 'HunianRumdin', decision.toUpperCase(), hunianId, 'Status Rumdin -> ' + decision);
    return updated;
  } finally {
    lock.releaseLock();
  }
}
