import React, { useEffect, useState } from 'react';
import { callPintuApi } from '../services/pintuApi';

const driveAvatarCache = new Map<string, string>();
const driveAvatarPending = new Map<string, Promise<string>>();

async function resolveDriveAvatar(fileId: string, token: string): Promise<string> {
  if (driveAvatarCache.has(fileId)) {
    return driveAvatarCache.get(fileId) || '';
  }
  const existing = driveAvatarPending.get(fileId);
  if (existing) return existing;

  const req = callPintuApi<{ dataUrl?: string }>('getPrivateFile', { fileId }, token)
    .then((res) => {
      const url = typeof res?.dataUrl === 'string' && res.dataUrl.startsWith('data:image/')
        ? res.dataUrl
        : '';
      if (url) {
        driveAvatarCache.set(fileId, url);
      }
      return url;
    })
    .catch(() => '')
    .finally(() => {
      driveAvatarPending.delete(fileId);
    });

  driveAvatarPending.set(fileId, req);
  return req;
}

function isRenderableAvatarSrc(raw?: string | null): boolean {
  if (!raw) return false;
  const val = raw.trim();
  return (
    val.startsWith('data:image/') ||
    val.startsWith('blob:') ||
    val.startsWith('https://') ||
    val.startsWith('http://') ||
    val.startsWith('/')
  );
}

interface UserAvatarProps {
  avatarUrl?: string | null;
  nama?: string;
  token?: string | null;
  className?: string;
  fallback?: React.ReactNode;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  avatarUrl,
  nama,
  token,
  className = 'h-full w-full object-cover',
  fallback,
}) => {
  const trimmed = (avatarUrl || '').trim();
  const isDriveRef = trimmed.startsWith('drive:');
  const driveFileId = isDriveRef ? trimmed.slice(6).trim() : '';

  const [resolvedDriveUrl, setResolvedDriveUrl] = useState<string>(() =>
    driveFileId ? driveAvatarCache.get(driveFileId) || '' : '',
  );
  const [failedSrc, setFailedSrc] = useState<string>('');

  useEffect(() => {
    if (!driveFileId || !token) {
      setResolvedDriveUrl('');
      return;
    }
    const cached = driveAvatarCache.get(driveFileId);
    if (cached) {
      setResolvedDriveUrl(cached);
      return;
    }
    let active = true;
    resolveDriveAvatar(driveFileId, token).then((url) => {
      if (active) setResolvedDriveUrl(url);
    });
    return () => {
      active = false;
    };
  }, [driveFileId, token]);

  const effectiveSrc = isDriveRef
    ? resolvedDriveUrl
    : isRenderableAvatarSrc(trimmed)
      ? trimmed
      : '';

  const canRenderImg = Boolean(effectiveSrc) && failedSrc !== effectiveSrc;

  if (canRenderImg) {
    return (
      <img
        src={effectiveSrc}
        alt={nama || 'Foto Profil'}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(effectiveSrc)}
        className={className}
      />
    );
  }

  if (fallback !== undefined) {
    return <>{fallback}</>;
  }

  const initials = (nama || 'US').trim().slice(0, 2).toUpperCase() || 'US';
  return <span>{initials}</span>;
};
