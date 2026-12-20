import React, { useMemo } from 'react';
import { ClipboardCheck } from 'lucide-react';
import type { MtlDkroRecord, UnitKerja } from '../types/pintu';
import {
  downloadMtlDkroTemplateWorkbook,
  exportMtlDkroWorkbook,
  parseMtlDkroSpreadsheet,
} from '../utils/mtlDkroExcel';
import {
  MtlRecordsManager,
  type MtlManagerConfig,
  type MtlNormalizedRecord,
} from './MtlRecordsManager';

interface MtlDkroManagerSectionProps {
  records: MtlDkroRecord[];
  unitKerja: UnitKerja[];
  canManage: boolean;
  onSaveRecords: (next: MtlDkroRecord[]) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const DKRO_CONFIG: MtlManagerConfig = {
  shortName: 'MTL DKRO',
  idPrefix: 'DKRO',
  icon: ClipboardCheck,
  emptyTitle: 'Belum ada data MTL DKRO',
  emptySubtitle:
    'Tambahkan tindak lanjut pertama melalui form input atau unggah file Excel MTL DKRO sesuai template.',
  searchPlaceholder: 'Cari ID MTL, sumber, perihal, tindak lanjut, parameter, atau UIC...',
  detailFieldLabel: 'Tindak Lanjut MTL',
  detailFieldShort: 'Tindak Lanjut',
  detailFieldPlaceholder: 'Uraian rencana aksi atau tindak lanjut MTL DKRO yang dilakukan',
  progressFieldLabel: 'Progress MTL',
  urlFieldLabel: 'Tautan URL Dokumen Pendukung',
  idPlaceholder: 'Contoh: DKRO-2026-001',
  sumberPlaceholder: 'Contoh: Kantor Pusat DJPb / DKRO / UKI',
  perihalPlaceholder: 'Ringkasan pokok tindak lanjut MTL DKRO',
  formSubtitle: 'Isi formulir Matriks Tindak Lanjut (MTL) DKRO secara lengkap.',
  importTitle: 'Pratinjau Impor Excel MTL DKRO',
  deleteTitle: 'Hapus Data MTL DKRO',
  templateFileHint: 'Template_MTL_DKRO.xlsx',
};

function toNormalized(r: MtlDkroRecord): MtlNormalizedRecord {
  return {
    id: r.id,
    idMtl: r.idMtl,
    sumberMtl: r.sumberMtl,
    perihalMtl: r.perihalMtl,
    detailText: r.tindakLanjutMtl || '',
    parameterPenyelesaian: r.parameterPenyelesaian || '',
    uicUtama: r.uicUtama || '',
    ...(r.uicPendukung ? { uicPendukung: r.uicPendukung } : {}),
    ...(r.batasWaktu ? { batasWaktu: r.batasWaktu } : {}),
    progress: r.progress || 'Belum Dimulai',
    ...(r.tautanDokumen ? { tautanDokumen: r.tautanDokumen } : {}),
    updatedAt: r.updatedAt,
  };
}

function fromNormalized(r: MtlNormalizedRecord): MtlDkroRecord {
  return {
    id: r.id,
    idMtl: r.idMtl,
    sumberMtl: r.sumberMtl,
    perihalMtl: r.perihalMtl,
    tindakLanjutMtl: r.detailText,
    parameterPenyelesaian: r.parameterPenyelesaian,
    uicUtama: r.uicUtama,
    ...(r.uicPendukung ? { uicPendukung: r.uicPendukung } : {}),
    ...(r.batasWaktu ? { batasWaktu: r.batasWaktu } : {}),
    progress: r.progress,
    ...(r.tautanDokumen ? { tautanDokumen: r.tautanDokumen } : {}),
    updatedAt: r.updatedAt,
  };
}

export const MtlDkroManagerSection: React.FC<MtlDkroManagerSectionProps> = ({
  records,
  unitKerja,
  canManage,
  onSaveRecords,
  notify,
}) => {
  const normalized = useMemo(() => records.map(toNormalized), [records]);

  return (
    <MtlRecordsManager
      config={DKRO_CONFIG}
      records={normalized}
      unitKerja={unitKerja}
      canManage={canManage}
      onSaveRecords={async (next) => {
        await onSaveRecords(next.map(fromNormalized));
      }}
      onParseFile={async (file) => {
        const res = await parseMtlDkroSpreadsheet(file);
        return {
          sheetName: res.sheetName,
          errorCount: res.errorCount,
          validRecords: res.validRecords.map(toNormalized),
          rows: res.rows.map((row) => ({
            rowNumber: row.rowNumber,
            record: row.record ? toNormalized(row.record) : null,
            rawPreview: {
              idMtl: row.rawPreview.idMtl,
              sumberMtl: row.rawPreview.sumberMtl,
              perihalMtl: row.rawPreview.perihalMtl,
              batasWaktu: row.rawPreview.batasWaktu,
              progress: row.rawPreview.progress,
            },
            errors: row.errors,
            isValid: row.isValid,
          })),
        };
      }}
      onDownloadTemplate={downloadMtlDkroTemplateWorkbook}
      onExportWorkbook={(rows) => exportMtlDkroWorkbook(rows.map(fromNormalized))}
      notify={notify}
    />
  );
};
