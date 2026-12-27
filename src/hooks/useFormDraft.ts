import { useCallback, useEffect, useRef, useState } from 'react';

interface DraftEnvelope<T> {
  data: T;
  savedAt: string;
}

const DRAFT_PREFIX = 'pintu:draft:v1:';

function buildDraftKey(formKey: string, userId?: string): string {
  const safeUser = (userId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeForm = formKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${DRAFT_PREFIX}${safeUser}:${safeForm}`;
}

export function readStoredDraft<T>(formKey: string, userId?: string): DraftEnvelope<T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(buildDraftKey(formKey, userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftEnvelope<T>;
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearStoredDraft(formKey: string, userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(buildDraftKey(formKey, userId));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

interface UseFormDraftOptions<T> {
  formKey: string;
  userId?: string;
  /** Whether the form is currently open/active for drafting */
  enabled: boolean;
  /** Current form values to persist offline */
  value: T;
  /** Only persist when the user has entered meaningful content */
  hasContent: (val: T) => boolean;
  /** Called once when an existing draft is found upon opening */
  onRestore: (draft: T) => void;
  debounceMs?: number;
}

/**
 * Persists half-filled form inputs in localStorage so PWA users never lose
 * work when switching apps, losing connectivity, or accidentally reloading.
 */
export function useFormDraft<T>({
  formKey,
  userId,
  enabled,
  value,
  hasContent,
  onRestore,
  debounceMs = 350,
}: UseFormDraftOptions<T>) {
  const [restoredAt, setRestoredAt] = useState<string | null>(null);
  const [hasSavedDraft, setHasSavedDraft] = useState<boolean>(false);
  const didRestoreForSessionRef = useRef(false);
  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;
  const hasContentRef = useRef(hasContent);
  hasContentRef.current = hasContent;

  // Check initial draft presence when key changes
  useEffect(() => {
    setHasSavedDraft(Boolean(readStoredDraft<T>(formKey, userId)));
  }, [formKey, userId]);

  // Restore once per modal open session
  useEffect(() => {
    if (!enabled) {
      didRestoreForSessionRef.current = false;
      setRestoredAt(null);
      return;
    }
    if (didRestoreForSessionRef.current) return;
    didRestoreForSessionRef.current = true;
    const existing = readStoredDraft<T>(formKey, userId);
    if (existing) {
      onRestoreRef.current(existing.data);
      setRestoredAt(existing.savedAt);
      setHasSavedDraft(true);
    }
  }, [enabled, formKey, userId]);

  // Auto-save changes while enabled
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      if (!hasContentRef.current(value)) return;
      try {
        const savedAt = new Date().toISOString();
        const envelope: DraftEnvelope<T> = { data: value, savedAt };
        window.localStorage.setItem(buildDraftKey(formKey, userId), JSON.stringify(envelope));
        setHasSavedDraft(true);
      } catch {
        // Ignore storage errors silently
      }
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [enabled, value, formKey, userId, debounceMs]);

  const clearDraft = useCallback(() => {
    clearStoredDraft(formKey, userId);
    setRestoredAt(null);
    setHasSavedDraft(false);
  }, [formKey, userId]);

  return {
    restoredAt,
    hasSavedDraft,
    clearDraft,
  };
}
