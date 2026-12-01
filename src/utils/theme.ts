export interface AppColorThemePreset {
  id: string;
  name: string;
  description: string;
  warnaUtama: string;
  warnaSekunder: string;
  warnaAksen: string;
}

export const APP_COLOR_THEMES: AppColorThemePreset[] = [
  {
    id: 'navy-gold',
    name: 'Navy & Emas (Kemenkeu)',
    description: 'Identitas resmi biru dongker dan aksen emas',
    warnaUtama: '#092653',
    warnaSekunder: '#183D6B',
    warnaAksen: '#D9AA43',
  },
  {
    id: 'emerald-gold',
    name: 'Zamrud & Emas',
    description: 'Hijau zamrud teduh dengan aksen emas hangat',
    warnaUtama: '#064E3B',
    warnaSekunder: '#047857',
    warnaAksen: '#F59E0B',
  },
  {
    id: 'ocean-sky',
    name: 'Samudera & Sian',
    description: 'Biru samudera modern dengan aksen biru langit',
    warnaUtama: '#0C4A6E',
    warnaSekunder: '#0369A1',
    warnaAksen: '#38BDF8',
  },
  {
    id: 'indigo-amber',
    name: 'Indigo & Amber',
    description: 'Indigo eksekutif dengan aksen kuning amber',
    warnaUtama: '#312E81',
    warnaSekunder: '#4338CA',
    warnaAksen: '#FBBF24',
  },
  {
    id: 'maroon-gold',
    name: 'Marun Klasik & Emas',
    description: 'Merah marun elegan dengan aksen emas',
    warnaUtama: '#7F1D1D',
    warnaSekunder: '#991B1B',
    warnaAksen: '#FBBF24',
  },
  {
    id: 'graphite-teal',
    name: 'Grafit & Toska',
    description: 'Abu-abu grafit netral dengan aksen toska cerah',
    warnaUtama: '#1E293B',
    warnaSekunder: '#334155',
    warnaAksen: '#2DD4BF',
  },
];

export function normalizeHex(hex: string | undefined, fallback: string): string {
  const cleaned = String(hex || '').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return fallback.toUpperCase();
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex, '#092653').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(r1 * (1 - w) + r2 * w, g1 * (1 - w) + g2 * w, b1 * (1 - w) + b2 * w);
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getReadableContrastText(bgHex: string): string {
  return getRelativeLuminance(bgHex) > 0.36 ? '#0F172A' : '#FFFFFF';
}

export function deriveSecondaryColor(primaryHex: string): string {
  const lum = getRelativeLuminance(primaryHex);
  return lum < 0.25 ? mixHex(primaryHex, '#FFFFFF', 0.14) : mixHex(primaryHex, '#0F172A', 0.18);
}

export function getReadablePrimaryInkOnLight(primaryHex: string): string {
  return getRelativeLuminance(primaryHex) > 0.38 ? mixHex(primaryHex, '#091830', 0.55) : primaryHex;
}

export function getReadableAccentInkOnDark(accentHex: string): string {
  return getRelativeLuminance(accentHex) < 0.22 ? mixHex(accentHex, '#FFFFFF', 0.45) : accentHex;
}

export function applyThemeColorsToDocument(
  rawPrimary?: string,
  rawAccent?: string,
  rawSecondary?: string,
): void {
  if (typeof document === 'undefined') return;
  const primary = normalizeHex(rawPrimary, '#092653');
  const accent = normalizeHex(rawAccent, '#D9AA43');
  const secondary = rawSecondary ? normalizeHex(rawSecondary, '#183D6B') : deriveSecondaryColor(primary);

  const onPrimary = getReadableContrastText(primary);
  const onAccent = getReadableContrastText(accent);
  const primaryInk = getReadablePrimaryInkOnLight(primary);
  const accentInkDark = getReadableAccentInkOnDark(accent);

  const isLightPrimary = onPrimary !== '#FFFFFF';
  const onPrimaryMuted = isLightPrimary ? 'rgba(15, 23, 42, 0.72)' : 'rgba(226, 232, 240, 0.88)';
  const onPrimarySurface = isLightPrimary ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.10)';

  const root = document.documentElement;
  root.style.setProperty('--pintu-navy', primary);
  root.style.setProperty('--pintu-navy-sec', secondary);
  root.style.setProperty('--pintu-gold', accent);
  root.style.setProperty('--pintu-on-primary', onPrimary);
  root.style.setProperty('--pintu-on-primary-muted', onPrimaryMuted);
  root.style.setProperty('--pintu-on-primary-surface', onPrimarySurface);
  root.style.setProperty('--pintu-on-accent', onAccent);
  root.style.setProperty('--pintu-primary-ink', primaryInk);
  root.style.setProperty('--pintu-accent-ink-dark', accentInkDark);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', primary);
  }
}
