/**
 * PINTU v3.0 — Google Apps Script Backend
 * File: 06_Code.gs
 * Entry point Web App (doGet & doPost) dengan otorisasi RBAC terpusat.
 */

function jsonResponse_(ok, dataOrError) {
  var payload = ok ? { ok: true, data: dataOrError } : { ok: false, error: String(dataOrError) };
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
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
        configured: Boolean(getDbIds_().DB_CORE)
      });
    }
    if (action === 'bootstrap') {
      var token = e.parameter.token || '';
      var actor = token ? verifySessionToken_(token) : null;
      return jsonResponse_(true, getBootstrapSnapshot_(actor));
    }
    return jsonResponse_(false, 'Aksi GET tidak dikenal: ' + action);
  } catch (err) {
    return jsonResponse_(false, err.message || err);
  }
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var ids = getDbIds_();
    if (ids.API_SECRET && body.apiSecret !== ids.API_SECRET) {
      return jsonResponse_(false, 'Unauthorized API secret.');
    }

    var action = body.action;
    var payload = body.payload || {};

    // Endpoint Publik (tanpa session token)
    if (action === 'ping') {
      return jsonResponse_(true, {
        app: PINTU_CONFIG.APP_NAME,
        version: PINTU_CONFIG.VERSION,
        instansi: PINTU_CONFIG.INSTANSI,
        timestamp: new Date().toISOString(),
        configured: Boolean(ids.DB_CORE)
      });
    }
    if (action === 'getUserRoles') {
      return jsonResponse_(true, getUserRolesByUsername_(payload.username));
    }
    if (action === 'login') {
      return jsonResponse_(true, authenticateUser_(payload.username, payload.password, payload.role));
    }
    if (action === 'register') {
      return jsonResponse_(true, registerUser_(payload));
    }
    if (action === 'requestReset') {
      return jsonResponse_(true, requestPasswordReset_(payload.email));
    }
    if (action === 'confirmReset') {
      return jsonResponse_(true, confirmPasswordReset_(payload.email, payload.code, payload.newPassword));
    }
    if (action === 'bootstrap') {
      var optActor = body.token ? verifySessionToken_(body.token) : null;
      return jsonResponse_(true, getBootstrapSnapshot_(optActor));
    }

    // Endpoint Terautentikasi
    var session = verifySessionToken_(body.token);
    if (!session) {
      return jsonResponse_(false, 'Sesi tidak valid atau telah kedaluwarsa. Silakan login kembali.');
    }

    var users = readTable_('DB_CORE', 'Users');
    var actor = null;
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].userId) === String(session.userId)) { actor = sanitizeUser_(users[i]); break; }
    }
    if (!actor || actor.statusAkun !== 'Aktif') {
      return jsonResponse_(false, 'Akun pengguna tidak aktif.');
    }

    var roles = actor.roles || [];
    actor.availableRoles = roles.slice();
    if (session.roles && session.roles.length > 0) {
      var scopedRoles = session.roles.filter(function (r) { return roles.indexOf(r) !== -1; });
      if (scopedRoles.length > 0) {
        roles = scopedRoles;
        actor.roles = scopedRoles;
      }
    }
    function requireRoles(allowed) {
      var ok = roles.some(function (r) { return allowed.indexOf(r) !== -1; });
      if (!ok) throw new Error('Akses ditolak. Peran Anda tidak memiliki izin untuk aksi ini.');
    }

    switch (action) {
      case 'switchRole':
        return jsonResponse_(
          true,
          typeof switchUserRole_ === 'function'
            ? switchUserRole_(actor.userId, payload.role)
            : executeSwitchRoleFallback_(actor.userId, payload.role)
        );
      case 'saveAgenda':
        requireRoles(['Admin', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2']);
        return jsonResponse_(true, saveAgendaWithValidation_(actor, payload));

      case 'updateAgendaStatus':
        requireRoles(['Admin', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2', 'Pimpinan Tingkat 1', 'Pimpinan Tingkat 2']);
        if (payload.updates && ('delegasiUnitId' in payload.updates || 'delegasiNama' in payload.updates)) {
          requireRoles(['Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 1', 'Admin']);
        }
        var updatedAgd = updateRecordById_('DB_OPERATIONAL', 'Agenda', 'agendaId', payload.agendaId, payload.updates);
        if (payload.updates && payload.updates.delegasiUnitId) {
          var delUnitId = String(payload.updates.delegasiUnitId).trim();
          var allUnits = readTable_('DB_CORE', 'UnitKerja');
          var delUnit = null;
          for (var ui = 0; ui < allUnits.length; ui++) {
            if (allUnits[ui].unitId === delUnitId) { delUnit = allUnits[ui]; break; }
          }
          var allUsers = readTable_('DB_CORE', 'Users');
          var delTitle = 'Delegasi Kehadiran Agenda';
          var delMsg = actor.nama + ' mendelegasikan agenda "' + (updatedAgd.judul || payload.agendaId) + '" (' + (updatedAgd.tanggal || '') + ', ' + (updatedAgd.jamMulai || '') + '–' + (updatedAgd.jamSelesai || '') + ' WIB) kepada ' + (updatedAgd.delegasiNama || delUnitId) + '.';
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
        recordAudit_(actor.userId, actor.nama, 'Agenda', 'UPDATE', payload.agendaId, 'Pembaruan agenda');
        return jsonResponse_(true, updatedAgd);

      case 'deleteAgenda':
        requireRoles(['Admin', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2']);
        deleteRecordById_('DB_OPERATIONAL', 'Agenda', 'agendaId', payload.agendaId);
        recordAudit_(actor.userId, actor.nama, 'Agenda', 'DELETE', payload.agendaId, 'Hapus agenda');
        return jsonResponse_(true, true);

      case 'createLoan':
        requireRoles(['Admin', 'Pegawai', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2', 'Pelaksana TURT', 'Approver']);
        return jsonResponse_(true, saveLoanWithValidation_(actor, payload));

      case 'approveLoan':
        requireRoles(['Approver', 'Pelaksana TURT']);
        var loanUpd = updateRecordById_('DB_OPERATIONAL', 'PeminjamanAset', 'pinjamId', payload.pinjamId, payload.updates);
        recordAudit_(actor.userId, actor.nama, 'PeminjamanAset', 'APPROVE', payload.pinjamId, 'Update status peminjaman');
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
        return jsonResponse_(true, mntResult);

      case 'deletePemeliharaanKendaraan':
        requireRoles(['Admin', 'Pelaksana TURT']);
        deleteRecordById_('DB_OPERATIONAL', 'PemeliharaanKendaraan', 'maintenanceId', payload.maintenanceId);
        recordAudit_(actor.userId, actor.nama, 'PemeliharaanKendaraan', 'DELETE', payload.maintenanceId, 'Hapus catatan pemeliharaan/BBM');
        return jsonResponse_(true, true);

      case 'createAtkRequest':
        requireRoles(['Admin', 'Pegawai', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2', 'Pelaksana TURT', 'Approver']);
        var reqAtk = {
          reqId: 'REQ-ATK-' + Date.now(),
          pemohonId: actor.userId,
          namaPemohon: actor.nama,
          unitId: actor.unitId,
          tanggal: new Date().toISOString().slice(0, 10),
          itemsJson: JSON.stringify(payload.items || []),
          keperluan: payload.keperluan || '',
          status: 'Menunggu',
          createdAt: new Date().toISOString()
        };
        appendRecord_('DB_SUPPORT', 'PermintaanATK', reqAtk);
        createNotification_(['Approver', 'Pelaksana TURT'], '', 'Permintaan ATK Baru', actor.nama + ' mengajukan permintaan ATK.', 'atk', reqAtk.reqId);
        return jsonResponse_(true, reqAtk);

      case 'approveAtkRequest':
        requireRoles(['Approver', 'Pelaksana TURT']);
        return jsonResponse_(true, processAtkApproval_(actor, payload.reqId, payload.decision, payload.catatan));

      case 'createRumdinRequest':
        requireRoles(['Admin', 'Pegawai', 'Pelaksana TURT', 'Approver', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2']);
        var hun = {
          hunianId: 'HUN-' + Date.now(),
          rumdinId: payload.rumdinId,
          namaRumah: payload.namaRumah,
          penghuniId: actor.userId,
          namaPenghuni: actor.nama,
          nipPenghuni: actor.nip,
          unitId: actor.unitId,
          tanggalMasuk: payload.tanggalMasuk,
          tanggalKeluar: payload.tanggalKeluar,
          keperluan: payload.keperluan || '',
          status: 'Menunggu',
          createdAt: new Date().toISOString()
        };
        appendRecord_('DB_RUMDIN', 'HunianRumdin', hun);
        createNotification_(['Approver', 'Pelaksana TURT'], '', 'Permohonan Rumah Dinas Baru', actor.nama + ' mengajukan ' + payload.namaRumah, 'rumah-dinas', hun.hunianId);
        return jsonResponse_(true, hun);

      case 'approveRumdin':
        requireRoles(['Approver']);
        return jsonResponse_(true, processRumdinApproval_(actor, payload.hunianId, payload.decision, payload.catatan));

      case 'createKetidakhadiran':
        requireRoles(['Admin', 'Pelaksana SDM']);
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
        requireRoles(['Admin', 'Pelaksana SDM']);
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
        recordAudit_(actor.userId, actor.nama, 'PenunjukanPlh', 'CREATE', plh.plhId, plh.jenis + ' ' + plh.namaPejabatPlh);
        return jsonResponse_(true, plh);

      case 'createLembur':
        requireRoles(['Pegawai', 'Admin', 'Pelaksana TURT', 'Approver', 'Sekretaris Pimpinan Tingkat 1', 'Sekretaris Pimpinan Tingkat 2', 'Pelaksana SDM']);
        var lmbStartParts = String(payload.jamMulai || '00:00').split(':');
        var lmbEndParts = String(payload.jamSelesai || '00:00').split(':');
        var lmbDiff = ((Number(lmbEndParts[0]) || 0) * 60 + (Number(lmbEndParts[1]) || 0)) - ((Number(lmbStartParts[0]) || 0) * 60 + (Number(lmbStartParts[1]) || 0));
        if (lmbDiff <= 0) {
          return jsonResponse_(false, 'Jam selesai lembur harus lebih besar dari jam mulai.');
        }
        var rawLmbDoc = payload.docBase64 || payload.docDataUrl || '';
        var lmbDocId = rawLmbDoc ? savePrivateDriveFile_(rawLmbDoc, payload.namaDokumen || ('lembur_' + Date.now() + '.pdf'), 'SuratLembur') : '';
        var lmb = {
          lemburId: 'LMB-' + Date.now(),
          pegawaiId: actor.userId,
          namaPegawai: actor.nama,
          nip: actor.nip || '-',
          unitId: actor.unitId,
          tanggal: payload.tanggal,
          jamMulai: payload.jamMulai,
          jamSelesai: payload.jamSelesai,
          durasiJam: Number((lmbDiff / 60).toFixed(2)),
          uraianTugas: payload.uraianTugas || '',
          outputLembur: payload.outputLembur || '',
          namaDokumen: payload.namaDokumen || '',
          docDriveId: lmbDocId,
          status: 'Diajukan',
          konfirmatorId: '',
          namaKonfirmator: '',
          confirmedAt: '',
          createdAt: new Date().toISOString()
        };
        appendRecord_('DB_KEPEGAWAIAN', 'PengajuanLembur', lmb);
        createNotification_(['Pelaksana SDM', 'Admin'], '', 'Pengajuan Lembur Pegawai', actor.nama + ' mengajukan lembur pada ' + lmb.tanggal, 'kehadiran-lembur', lmb.lemburId);
        recordAudit_(actor.userId, actor.nama, 'PengajuanLembur', 'CREATE', lmb.lemburId, 'Pengajuan lembur ' + lmb.namaPegawai);
        return jsonResponse_(true, lmb);

      case 'confirmLembur':
        requireRoles(['Pelaksana SDM', 'Admin']);
        var updatedLmb = updateRecordById_('DB_KEPEGAWAIAN', 'PengajuanLembur', 'lemburId', payload.lemburId, {
          status: 'Terkonfirmasi',
          konfirmatorId: actor.userId,
          namaKonfirmator: actor.nama,
          confirmedAt: new Date().toISOString()
        });
        createNotification_(['Pegawai'], updatedLmb.pegawaiId, 'Pengajuan Lembur Terkonfirmasi', 'Pengajuan lembur Anda pada ' + updatedLmb.tanggal + ' telah dikonfirmasi.', 'kehadiran-lembur', updatedLmb.lemburId);
        recordAudit_(actor.userId, actor.nama, 'PengajuanLembur', 'CONFIRM', updatedLmb.lemburId, 'Konfirmasi lembur ' + updatedLmb.namaPegawai);
        return jsonResponse_(true, updatedLmb);

      case 'saveRencanaBelanja':
        requireRoles(['Admin', 'Pelaksana Keuangan', 'Sekretaris Pimpinan Tingkat 2']);
        var rncBulan = Number(payload.bulan);
        var validRncBulan = rncBulan >= 1 && rncBulan <= 12 ? Math.round(rncBulan) : '';
        var rncTw = validRncBulan ? Math.ceil(validRncBulan / 3) : (Number(payload.triwulan) || 1);
        var rnc = Object.assign({ rencanaId: 'RNC-' + Date.now(), updatedAt: new Date().toISOString() }, payload, {
          triwulan: rncTw,
          bulan: validRncBulan
        });
        appendRecord_('DB_SUPPORT', 'RencanaBelanja', rnc);
        return jsonResponse_(true, rnc);

      case 'saveRealisasiBelanja':
        requireRoles(['Admin', 'Pelaksana Keuangan']);
        var rls = Object.assign({ realisasiId: 'RLS-' + Date.now(), createdBy: actor.userId, createdAt: new Date().toISOString() }, payload);
        appendRecord_('DB_SUPPORT', 'RealisasiBelanja', rls);
        return jsonResponse_(true, rls);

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

      case 'importPokBelanja':
        var pokMode = payload.importMode === 'revisi' ? 'revisi' : 'rencana';
        requireRoles(
          pokMode === 'revisi'
            ? ['Admin', 'Pelaksana Keuangan']
            : ['Admin', 'Pelaksana Keuangan', 'Sekretaris Pimpinan Tingkat 2']
        );
        var pokTahun = Number(payload.tahun || new Date().getFullYear());
        var pokTw = Number(payload.triwulan || 1);
        var pokItems = Array.isArray(payload.items) ? payload.items : [];
        if (pokItems.length === 0) return jsonResponse_(false, 'Tidak ada data POK untuk diimpor.');
        var pokNow = new Date().toISOString();
        var pokTs = Date.now();
        var pokBatch = [];
        for (var pi = 0; pi < pokItems.length; pi++) {
          var pRow = pokItems[pi] || {};
          if (pokMode === 'rencana') {
            var pPagu = Math.round(Number(pRow.pagu) || 0);
            if (!pRow.akunBelanja || !pRow.uraian || pPagu <= 0) continue;
            pokBatch.push({
              rencanaId: 'RNC-POK-' + pokTs + '-' + pi,
              tahun: pokTahun,
              triwulan: pokTw,
              unitId: pRow.unitId || payload.defaultUnitId || 'UNIT-UMUM',
              jenisBelanja: pRow.jenisBelanja || '52',
              akunBelanja: String(pRow.akunBelanja),
              uraian: String(pRow.uraian),
              pagu: pPagu,
              targetRealisasi: Math.round(Number(pRow.targetRealisasi) || pPagu),
              updatedAt: pokNow
            });
          } else {
            var pRevNom = Math.round(Number(pRow.nominalRevisi) || 0);
            if (!pRow.akunBelanja || pRevNom <= 0) continue;
            pokBatch.push({
              revisiId: 'REV-POK-' + pokTs + '-' + pi,
              tahun: pokTahun,
              triwulan: pokTw,
              tanggalRevisi: payload.tanggalRevisi || pokNow.slice(0, 10),
              unitId: pRow.unitId || payload.defaultUnitId || 'UNIT-UMUM',
              jenisBelanja: pRow.jenisBelanja || '52',
              akunBelanja: String(pRow.akunBelanja),
              uraian: pRow.uraian ? String(pRow.uraian) : '',
              jenisRevisi: pRow.jenisRevisi === 'Pengurangan' ? 'Pengurangan' : 'Penambahan',
              nominalRevisi: pRevNom,
              nomorDokumen: payload.nomorDokumen || '',
              keterangan: pRow.keterangan || 'Impor Revisi POK',
              createdBy: actor.userId,
              createdAt: pokNow
            });
          }
        }
        if (pokBatch.length === 0) return jsonResponse_(false, 'Tidak ada baris POK yang valid untuk disimpan.');
        appendRecordsBatch_('DB_SUPPORT', pokMode === 'revisi' ? 'RevisiBelanja' : 'RencanaBelanja', pokBatch);
        var pokCount = pokBatch.length;
        recordAudit_(actor.userId, actor.nama, pokMode === 'revisi' ? 'RevisiBelanja' : 'RencanaBelanja', 'IMPORT_POK', 'POK-' + pokTs, 'Impor ' + pokCount + ' baris POK (' + pokMode + ')');
        return jsonResponse_(true, { importMode: pokMode, insertedCount: pokCount });

      case 'manageUser':
        requireRoles(['Admin']);
        if (payload.mode === 'create') {
          var newUsrName = String(payload.username || '').trim().toLowerCase();
          var newEmail = String(payload.email || '').trim().toLowerCase();
          if (!payload.nama || !newEmail || !newUsrName || !payload.password || String(payload.password).length < 6) {
            return jsonResponse_(false, 'Nama, username, email, dan kata sandi (min 6 karakter) wajib diisi.');
          }
          var existingUsers = readTable_('DB_CORE', 'Users');
          for (var eu = 0; eu < existingUsers.length; eu++) {
            if (String(existingUsers[eu].email || '').toLowerCase() === newEmail || String(existingUsers[eu].username || '').toLowerCase() === newUsrName) {
              return jsonResponse_(false, 'Username atau email sudah terdaftar.');
            }
          }
          var newUserId = 'USR-' + Date.now();
          var newSalt = generateRandomHex_(16);
          var newUserRec = {
            userId: newUserId,
            username: newUsrName,
            email: newEmail,
            nama: String(payload.nama).trim(),
            nip: String(payload.nip || '-'),
            jabatan: String(payload.jabatan || 'Pegawai'),
            unitId: String(payload.unitId || 'UNIT-UMUM'),
            rolesJson: JSON.stringify(Array.isArray(payload.roles) && payload.roles.length > 0 ? payload.roles : ['Pegawai']),
            passwordHash: hashPasswordKdf_(String(payload.password), newSalt),
            salt: newSalt,
            statusAkun: payload.statusAkun || 'Aktif',
            noWa: payload.noWa || '',
            createdAt: new Date().toISOString()
          };
          appendRecord_('DB_CORE', 'Users', newUserRec);
          recordAudit_(actor.userId, actor.nama, 'Users', 'CREATE', newUserId, 'Rekam akun ' + newUsrName);
          return jsonResponse_(true, sanitizeUser_(newUserRec));
        }
        if (payload.mode === 'update') {
          var upd = {};
          if (payload.nama) upd.nama = String(payload.nama).trim();
          if (payload.username) upd.username = String(payload.username).trim().toLowerCase();
          if (payload.email) upd.email = String(payload.email).trim().toLowerCase();
          if (payload.nip !== undefined) upd.nip = String(payload.nip || '-');
          if (payload.jabatan !== undefined) upd.jabatan = String(payload.jabatan || 'Pegawai');
          if (payload.noWa !== undefined) upd.noWa = String(payload.noWa || '');
          if (payload.statusAkun) upd.statusAkun = payload.statusAkun;
          if (payload.roles) upd.rolesJson = JSON.stringify(payload.roles);
          if (payload.unitId) upd.unitId = payload.unitId;
          if (payload.newPassword && String(payload.newPassword).length >= 6) {
            var slt = generateRandomHex_(16);
            upd.salt = slt;
            upd.passwordHash = hashPasswordKdf_(payload.newPassword, slt);
          }
          var updatedUsr = updateRecordById_('DB_CORE', 'Users', 'userId', payload.userId, upd);
          recordAudit_(actor.userId, actor.nama, 'Users', 'UPDATE', payload.userId, 'Perbarui akun ' + (upd.username || payload.userId));
          return jsonResponse_(true, sanitizeUser_(updatedUsr));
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
        var targetDbKey = payload.dbKey || resolvedMaster.dbKey;
        var targetSheetName = payload.sheetName || resolvedMaster.sheetName;
        if (!targetDbKey || !targetSheetName) {
          return jsonResponse_(false, 'Target database/sheet master tidak valid.');
        }
        requireRoles(targetSheetName === 'UnitKerja' ? ['Admin'] : ['Admin', 'Pelaksana TURT']);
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

      case 'updateConfig':
        requireRoles(['Admin']);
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
        if (newCfgBatch.length > 0) {
          appendRecordsBatch_('DB_CORE', 'Config', newCfgBatch);
        }
        recordAudit_(actor.userId, actor.nama, 'Config', 'UPDATE', 'APP_CONFIG', 'Pembaruan konfigurasi aplikasi');
        return jsonResponse_(true, Object.assign({}, payload));

      case 'getPrivateFile':
        requireRoles(['Admin', 'Pimpinan Tingkat 1', 'Pelaksana SDM', 'Pelaksana TURT', 'Approver']);
        return jsonResponse_(true, readPrivateDriveFile_(payload.fileId));

      default:
        return jsonResponse_(false, 'Aksi tidak dikenali: ' + action);
    }
  } catch (err) {
    return jsonResponse_(false, err.message || err);
  }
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
  sanitized.availableRoles = roles.slice();
  sanitized.roles = activeRoles;
  return {
    token: token,
    user: sanitized
  };
}
