import type { UiLanguage } from '../types/epub';

const INTL_LOCALES: Record<UiLanguage, string> = {
  es: 'es',
  en: 'en',
  pt: 'pt',
};

export function formatRelativeDate(
  timestamp: number | null,
  lang: UiLanguage = 'es',
): string {
  if (!timestamp) {
    if (lang === 'en') return 'Unopened';
    if (lang === 'pt') return 'Não aberto';
    return 'Sin abrir';
  }

  const diffMs = Date.now() - timestamp;
  const diffMinutes = Math.floor(diffMs / 60000);
  if (diffMinutes < 1) {
    if (lang === 'en') return 'Just now';
    if (lang === 'pt') return 'Agora mesmo';
    return 'Hace un momento';
  }
  if (diffMinutes < 60) {
    if (lang === 'en') return `${diffMinutes} min ago`;
    if (lang === 'pt') return `Há ${diffMinutes} min`;
    return `Hace ${diffMinutes} min`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    if (lang === 'en') return `${diffHours} h ago`;
    if (lang === 'pt') return `Há ${diffHours} h`;
    return `Hace ${diffHours} h`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) {
    if (lang === 'en') return 'Yesterday';
    if (lang === 'pt') return 'Ontem';
    return 'Ayer';
  }
  if (diffDays < 7) {
    if (lang === 'en') return `${diffDays} days ago`;
    if (lang === 'pt') return `Há ${diffDays} dias`;
    return `Hace ${diffDays} días`;
  }

  return new Intl.DateTimeFormat(INTL_LOCALES[lang], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

export function formatDateTime(
  timestamp: number,
  lang: UiLanguage = 'es',
): string {
  return new Intl.DateTimeFormat(INTL_LOCALES[lang], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function formatProgressLabel(
  progress: number,
  lang: UiLanguage = 'es',
): string {
  const pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  if (pct === 0) {
    if (lang === 'en') return 'New';
    if (lang === 'pt') return 'Novo';
    return 'Nuevo';
  }
  if (pct >= 99) {
    if (lang === 'en') return 'Read';
    if (lang === 'pt') return 'Lido';
    return 'Leído';
  }
  return `${pct}%`;
}

const COVER_PALETTES = [
  { bg: '#2c2520', accent: '#d4a359', text: '#faf5ec' },
  { bg: '#1e293b', accent: '#93c5fd', text: '#f8fafc' },
  { bg: '#243028', accent: '#a7c4a0', text: '#f4f7f2' },
  { bg: '#3b1f2b', accent: '#e7b2c4', text: '#fdf4f7' },
  { bg: '#2b2438', accent: '#c4b5fd', text: '#f6f4fb' },
  { bg: '#3c2a1e', accent: '#e6b88a', text: '#fcf7f0' },
  { bg: '#1f2d34', accent: '#8ecae6', text: '#f3f8fa' },
];

export function getCoverPaletteForTitle(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return COVER_PALETTES[Math.abs(hash) % COVER_PALETTES.length];
}
