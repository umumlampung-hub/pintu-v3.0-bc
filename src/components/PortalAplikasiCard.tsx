import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  GripVertical,
  LayoutGrid,
  Plus,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import type { PortalAppLink } from '../types/pintu';
import { safeExternalUrl } from '../utils/formatters';
import {
  reorderPortalAppsList,
  resolvePortalAppIcon,
  resolvePortalAppTheme,
} from '../utils/portalApps';

interface PortalAplikasiCardProps {
  apps: PortalAppLink[];
  isAdmin?: boolean;
  isSekelik?: boolean;
  compact?: boolean;
  onManageLinks?: () => void;
  onReorderApps?: (nextApps: PortalAppLink[]) => void;
}

function getHostnameLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return 'Web App';
  }
}

export const PortalAplikasiCard: React.FC<PortalAplikasiCardProps> = ({
  apps,
  isAdmin = false,
  isSekelik = false,
  compact = false,
  onManageLinks,
  onReorderApps,
}) => {
  const [searchText, setSearchText] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const visibleApps = useMemo(
    () =>
      (apps || []).filter(
        (app) => app && app.aktif !== false && (!isSekelik || Boolean(app.tampilUntukTamu)),
      ),
    [apps, isSekelik],
  );

  const filteredApps = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return visibleApps;
    return visibleApps.filter(
      (app) =>
        app.nama.toLowerCase().includes(q) ||
        app.kategori.toLowerCase().includes(q) ||
        app.deskripsi.toLowerCase().includes(q),
    );
  }, [visibleApps, searchText]);

  const canDragReorder = Boolean(
    isAdmin && onReorderApps && !searchText.trim() && visibleApps.length > 1,
  );

  const handleDropReorder = (targetId: string) => {
    if (!canDragReorder || !draggingId || draggingId === targetId || !onReorderApps) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const reordered = reorderPortalAppsList(apps || [], draggingId, targetId);
    onReorderApps(reordered);
    setDraggingId(null);
    setDragOverId(null);
  };

  if (visibleApps.length === 0 && !isAdmin) {
    return null;
  }

  if (compact) {
    return (
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold whitespace-nowrap text-slate-900 dark:text-slate-100">
            Portal Aplikasi Terkait
          </h3>
          {isAdmin && onManageLinks && (
            <button
              type="button"
              onClick={onManageLinks}
              className="inline-flex h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#E5EAF1] bg-white px-2.5 text-[11px] font-semibold whitespace-nowrap text-pintu-ink transition active:scale-[0.98] dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-pintu-accent-dark dark:hover:bg-[#152A4A]"
            >
              <Settings2 className="h-3.5 w-3.5 shrink-0" />
              Kelola
            </button>
          )}
        </div>

        {visibleApps.length > 4 && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              aria-label="Cari aplikasi terkait"
              placeholder="Cari aplikasi..."
              className="min-h-[38px] w-full rounded-xl border border-[#E5EAF1] bg-white py-1.5 pr-8 pl-8.5 text-xs text-slate-900 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="Hapus pencarian aplikasi"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {visibleApps.length === 0 ? (
          <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-dashed border-[#E5EAF1] bg-white p-4 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38]">
            <div className="space-y-0.5 text-xs">
              <p className="font-semibold text-slate-800 dark:text-slate-100">
                Belum ada aplikasi eksternal yang ditautkan
              </p>
              <p className="text-slate-500 dark:text-slate-300">
                Tambahkan pintasan seperti Web App AKSARA, SAKTI, atau OM-SPAN agar muncul di Beranda.
              </p>
            </div>
            {onManageLinks && (
              <button
                type="button"
                onClick={onManageLinks}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary transition active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5 text-pintu-accent" />
                Tambah Aplikasi
              </button>
            )}
          </div>
        ) : filteredApps.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E5EAF1] bg-white py-6 text-center text-xs text-slate-500 transition-colors duration-200 dark:border-[#243B61] dark:bg-[#0F1F38] dark:text-slate-300">
            Tidak ada tautan aplikasi yang sesuai dengan pencarian "{searchText}".
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filteredApps.map((app) => {
              const Icon = resolvePortalAppIcon(app.ikon, app.kategori);
              const theme = resolvePortalAppTheme(app.warna, app.kategori);
              const hostLabel = getHostnameLabel(app.url);
              return (
                <a
                  key={app.id}
                  href={safeExternalUrl(app.url) || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={app.deskripsi ? `${app.nama} — ${app.deskripsi}` : `${app.nama} (${hostLabel})`}
                  className={`group flex aspect-[16/9] flex-col justify-between overflow-hidden rounded-2xl border p-2.5 text-left shadow-xs transition active:scale-[0.98] sm:p-3 ${theme.cardClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 ${theme.iconBoxClass}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <ExternalLink
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${theme.externalIconClass}`}
                    />
                  </div>

                  <div className="min-w-0">
                    <p
                      className={`truncate font-display text-[13px] font-bold leading-tight text-slate-900 dark:text-slate-100 ${theme.titleHoverClass}`}
                    >
                      {app.nama}
                    </p>
                    <p className={`mt-0.5 truncate text-[10px] font-medium ${theme.metaTextClass}`}>
                      {app.kategori || hostLabel}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-[#E5EAF1] bg-white p-4 transition-colors duration-200 sm:p-5 dark:border-[#243B61] dark:bg-[#0F1F38]">
      <div className="flex flex-col gap-3 border-b border-[#E5EAF1] pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#243B61]">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            <LayoutGrid className="h-4 w-4 shrink-0 text-pintu-ink dark:text-pintu-accent-dark" />
            Portal Aplikasi Terkait
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Pintasan cepat menuju web app layanan dan aplikasi pendukung Kanwil di tab baru
            {canDragReorder ? ' · Seret kartu untuk mengubah urutan' : ''}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {visibleApps.length > 4 && (
            <div className="relative min-w-[180px]">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                aria-label="Cari aplikasi terkait"
                placeholder="Cari aplikasi..."
                className="min-h-[34px] w-full rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] py-1 pr-7 pl-8 text-xs text-slate-900 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-100"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  aria-label="Hapus pencarian aplikasi"
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {isAdmin && onManageLinks && (
            <button
              type="button"
              onClick={onManageLinks}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E5EAF1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-pintu-ink transition hover:bg-slate-100 sm:min-h-0 dark:border-[#29436E] dark:bg-[#152A4A] dark:text-pintu-accent-dark dark:hover:bg-[#1B355C]"
            >
              <Settings2 className="h-3.5 w-3.5 shrink-0" />
              Kelola Tautan
            </button>
          )}
        </div>
      </div>

      {visibleApps.length === 0 ? (
        <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-[#E5EAF1] bg-[#F8FAFC] p-4 sm:flex-row sm:items-center dark:border-[#243B61] dark:bg-[#0A162B]">
          <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-slate-800 dark:text-slate-100">
              Belum ada aplikasi eksternal yang ditautkan
            </p>
            <p className="text-slate-500 dark:text-slate-300">
              Tambahkan pintasan seperti Web App AKSARA, SAKTI, OM-SPAN, atau aplikasi internal lainnya agar langsung muncul di Beranda.
            </p>
          </div>
          {onManageLinks && (
            <button
              type="button"
              onClick={onManageLinks}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-pintu-primary px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-pintu-on-primary transition hover:bg-pintu-secondary sm:min-h-0"
            >
              <Plus className="h-3.5 w-3.5 text-pintu-accent" />
              Tambah Aplikasi
            </button>
          )}
        </div>
      ) : filteredApps.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-[#E5EAF1] py-6 text-center text-xs text-slate-500 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-300">
          Tidak ada tautan aplikasi yang sesuai dengan pencarian "{searchText}".
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filteredApps.map((app) => {
            const Icon = resolvePortalAppIcon(app.ikon, app.kategori);
            const theme = resolvePortalAppTheme(app.warna, app.kategori);
            const hostLabel = getHostnameLabel(app.url);
            const isDragging = draggingId === app.id;
            const isDragTarget = dragOverId === app.id && draggingId && draggingId !== app.id;
            return (
              <div
                key={app.id}
                draggable={canDragReorder}
                onDragStart={(e) => {
                  if (!canDragReorder) return;
                  setDraggingId(app.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', app.id);
                }}
                onDragOver={(e) => {
                  if (!canDragReorder) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverId !== app.id) setDragOverId(app.id);
                }}
                onDragLeave={() => {
                  if (dragOverId === app.id) setDragOverId(null);
                }}
                onDrop={(e) => {
                  if (!canDragReorder) return;
                  e.preventDefault();
                  handleDropReorder(app.id);
                }}
                onDragEnd={() => {
                  setDraggingId(null);
                  setDragOverId(null);
                }}
                className={`group relative rounded-xl border transition duration-150 motion-safe:hover:-translate-y-0.5 ${
                  isDragging
                    ? 'border-pintu-primary opacity-45 dark:border-pintu-accent'
                    : isDragTarget
                      ? 'border-dashed border-pintu-primary bg-[#F4F8FC] dark:border-pintu-accent dark:bg-[#152A4A]'
                      : theme.cardClass
                }`}
              >
                <a
                  href={safeExternalUrl(app.url) || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  draggable={false}
                  className="flex min-h-[82px] items-start justify-between gap-3 p-3.5"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {canDragReorder && (
                      <span
                        title="Seret kartu untuk mengubah urutan"
                        className="mt-2 hidden shrink-0 cursor-grab text-slate-400/70 transition group-hover:text-slate-600 active:cursor-grabbing sm:inline-flex dark:text-slate-400 dark:group-hover:text-slate-200"
                      >
                        <GripVertical className="h-4 w-4" />
                      </span>
                    )}
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 motion-safe:group-hover:scale-105 ${theme.iconBoxClass}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-sm font-semibold text-slate-900 transition-colors dark:text-slate-100 ${theme.titleHoverClass}`}
                      >
                        {app.nama}
                      </p>
                      <p className={`mt-0.5 truncate text-[11px] font-medium ${theme.metaTextClass}`}>
                        {app.kategori} · {hostLabel}
                      </p>
                      {app.deskripsi && (
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                          {app.deskripsi}
                        </p>
                      )}
                    </div>
                  </div>
                  <ExternalLink
                    className={`mt-0.5 h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${theme.externalIconClass}`}
                  />
                </a>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
