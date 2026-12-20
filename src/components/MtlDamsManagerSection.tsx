import React, { useMemo } from 'react';
import { ListChecks } from 'lucide-react';
import type { MtlDamsRecord, UnitKerja } from '../types/pintu';
import {
  downloadMtlDamsTemplateWorkbook,
  exportMtlDamsWorkbook,
  parseMtlDamsSpreadsheet,
} from '../utils/mtlDamsExcel';
import {
  MtlRecordsManager,
  type MtlManagerConfig,
  type MtlNormalizedRecord,
} from './MtlRecordsManager';

interface MtlDamsManagerSectionProps {
  records: MtlDamsRecord[];
  unitKerja: UnitKerja[];
  canManage: boolean;
  onSaveRecords: (next: MtlDamsRecord[]) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const DAMS_CONFIG: MtlManagerConfig = {
  shortName: 'MTL DAMS',
  idPrefix: 'MTL',
  icon: ListChecks,
  emptyTitle: 'Belum ada data MTL DAMS',
  emptySubtitle:
    'Tambahkan tindak lanjut pertama melalui form input atau unggah file Excel MTL DAMS sesuai template.',
  searchPlaceholder: 'Cari ID MTL, sumber, perihal, uraian, parameter, atau UIC...',
  detailFieldLabel: 'Uraian MTL',
  detailFieldShort: 'Uraian',
  detailFieldPlaceholder: 'Penjelasan rinci rekomendasi atau tindak lanjut yang harus dipenuhi',
  progressFieldLabel: 'Progress',
  urlFieldLabel: 'Tautan Dokumen Pendukung',
  idPlaceholder: 'Contoh: DAMS-2026-001',
  sumberPlaceholder: 'Contoh: Kantor Pusat DJPb / Itjen Kemenkeu',
  perihalPlaceholder: 'Ringkasan pokok tindak lanjut MTL DAMS',
  formSubtitle: 'Isi formulir Matriks Tindak Lanjut (MTL) DAMS secara lengkap.',
  importTitle: 'Pratinjau Impor Excel MTL DAMS',
  deleteTitle: 'Hapus Data MTL DAMS',
  templateFileHint: 'Template_MTL_DAMS.xlsx',
};

function toNormalized(r: MtlDamsRecord): MtlNormalizedRecord {
  return {
    id: r.id,
    idMtl: r.idMtl,
    sumberMtl: r.sumberMtl,
    perihalMtl: r.perihalMtl,
    detailText: r.uraianMtl || '',
    parameterPenyelesaian: r.parameterPenyelesaian || '',
    uicUtama: r.uicUtama || '',
    ...(r.uicPendukung ? { uicPendukung: r.uicPendukung } : {}),
    ...(r.batasWaktu ? { batasWaktu: r.batasWaktu } : {}),
    progress: r.progress || 'Belum Dimulai',
    ...(r.tautanDokumen ? { tautanDokumen: r.tautanDokumen } : {}),
    updatedAt: r.updatedAt,
  };
}

function fromNormalized(r: MtlNormalizedRecord): MtlDamsRecord {
  return {
    id: r.id,
    idMtl: r.idMtl,
    sumberMtl: r.sumberMtl,
    perihalMtl: r.perihalMtl,
    uraianMtl: r.detailText,
    parameterPenyelesaian: r.parameterPenyelesaian,
    uicUtama: r.uicUtama,
    ...(r.uicPendukung ? { uicPendukung: r.uicPendukung } : {}),
    ...(r.batasWaktu ? { batasWaktu: r.batasWaktu } : {}),
    progress: r.progress,
    ...(r.tautanDokumen ? { tautanDokumen: r.tautanDokumen } : {}),
    updatedAt: r.updatedAt,
  };
}

export const MtlDamsManagerSection: React.FC<MtlDamsManagerSectionProps> = ({
  records,
  unitKerja,
  canManage,
  onSaveRecords,
  notify,
}) => {
  const normalized = useMemo(() => records.map(toNormalized), [records]);

  return (
    <MtlRecordsManager
      config={DAMS_CONFIG}
      records={normalized}
      unitKerja={unitKerja}
      canManage={canManage}
      onSaveRecords={async (next) => {
        await onSaveRecords(next.map(fromNormalized));
      }}
      onParseFile={async (file) => {
        const res = await parseMtlDamsSpreadsheet(file);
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
      onDownloadTemplate={downloadMtlDamsTemplateWorkbook}
      onExportWorkbook={(rows) => exportMtlDamsWorkbook(rows.map(fromNormalized))}
      notify={notify}
    />
  );
};
