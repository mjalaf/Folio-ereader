import type {
  FontFamilyId,
  HighlightColor,
  MarginSize,
  ReaderSettings,
  ReaderTheme,
} from '../types/epub';

export interface ThemePalette {
  id: ReaderTheme;
  label: string;
  bg: string;
  text: string;
  muted: string;
  link: string;
  swatchBg: string;
  swatchBorder: string;
  ttsHighlightBg: string;
}

export const READER_THEMES: Record<ReaderTheme, ThemePalette> = {
  light: {
    id: 'light',
    label: 'Claro',
    bg: '#ffffff',
    text: '#1c1917',
    muted: '#78716c',
    link: '#b45309',
    swatchBg: '#ffffff',
    swatchBorder: '#d6d3d1',
    ttsHighlightBg: 'rgba(245, 158, 11, 0.22)',
  },
  sepia: {
    id: 'sepia',
    label: 'Sepia',
    bg: '#f6efe2',
    text: '#3d2e1e',
    muted: '#7c6751',
    link: '#9a3412',
    swatchBg: '#f3e7d1',
    swatchBorder: '#c9b38f',
    ttsHighlightBg: 'rgba(180, 83, 9, 0.16)',
  },
  dark: {
    id: 'dark',
    label: 'Oscuro',
    bg: '#1c1c1e',
    text: '#e5e5ea',
    muted: '#98989f',
    link: '#f59e0b',
    swatchBg: '#262629',
    swatchBorder: '#52525b',
    ttsHighlightBg: 'rgba(245, 158, 11, 0.24)',
  },
  night: {
    id: 'night',
    label: 'Noche',
    bg: '#000000',
    text: '#d4d4d8',
    muted: '#8a8a93',
    link: '#fbbf24',
    swatchBg: '#09090b',
    swatchBorder: '#3f3f46',
    ttsHighlightBg: 'rgba(251, 191, 36, 0.24)',
  },
};

export const FONT_FAMILIES: Record<
  FontFamilyId,
  { id: FontFamilyId; label: string; stack: string; previewStyle: string }
> = {
  original: {
    id: 'original',
    label: 'Original',
    stack: '',
    previewStyle: 'inherit',
  },
  literata: {
    id: 'literata',
    label: 'Literata',
    stack: '"Literata", Georgia, "Times New Roman", serif',
    previewStyle: '"Literata", Georgia, serif',
  },
  lora: {
    id: 'lora',
    label: 'Lora',
    stack: '"Lora", Georgia, "Times New Roman", serif',
    previewStyle: '"Lora", Georgia, serif',
  },
  merriweather: {
    id: 'merriweather',
    label: 'Merriweather',
    stack: '"Merriweather", Georgia, "Times New Roman", serif',
    previewStyle: '"Merriweather", Georgia, serif',
  },
  inter: {
    id: 'inter',
    label: 'Inter',
    stack: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    previewStyle: '"Inter", sans-serif',
  },
  atkinson: {
    id: 'atkinson',
    label: 'Atkinson',
    stack: '"Atkinson Hyperlegible", -apple-system, BlinkMacSystemFont, sans-serif',
    previewStyle: '"Atkinson Hyperlegible", sans-serif',
  },
};

export const MARGIN_MAX_WIDTH: Record<MarginSize, string> = {
  narrow: '1120px',
  medium: '860px',
  wide: '660px',
};

export const MARGIN_PADDING_X: Record<MarginSize, string> = {
  narrow: '16px',
  medium: '36px',
  wide: '64px',
};

export const IFRAME_GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&family=Inter:wght@400;500;600;700&family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;1,7..72,400&family=Lora:ital,wght@0,400;0,600;1,400&family=Merriweather:ital,wght@0,400;0,700;1,400&display=swap';

export function buildIframeStyles(
  settings: ReaderSettings,
): Record<string, Record<string, string>> {
  const palette = READER_THEMES[settings.theme];
  const font = FONT_FAMILIES[settings.fontFamily];

  const bodyRules: Record<string, string> = {
    background: `${palette.bg} !important`,
    color: `${palette.text} !important`,
    'line-height': `${settings.lineHeight} !important`,
    'padding-top': '18px',
    'padding-bottom': '24px',
  };

  if (font.stack) {
    bodyRules['font-family'] = `${font.stack} !important`;
  }

  if (settings.textAlign !== 'original') {
    bodyRules['text-align'] = `${settings.textAlign} !important`;
  }

  const textSelectors: Record<string, string> = {
    color: `${palette.text} !important`,
    'line-height': `${settings.lineHeight} !important`,
  };
  if (font.stack) {
    textSelectors['font-family'] = `${font.stack} !important`;
  }
  if (settings.textAlign !== 'original') {
    textSelectors['text-align'] = `${settings.textAlign} !important`;
  }

  return {
    html: {
      background: `${palette.bg} !important`,
      color: `${palette.text} !important`,
    },
    body: bodyRules,
    'p, div, span, li, dt, dd, blockquote, figcaption, td, th': textSelectors,
    'h1, h2, h3, h4, h5, h6': {
      color: `${palette.text} !important`,
      ...(font.stack ? { 'font-family': `${font.stack} !important` } : {}),
    },
    'a, a *': {
      color: `${palette.link} !important`,
    },
    'img, svg': {
      'max-width': '100% !important',
      'height': 'auto !important',
    },
    'img, figure svg': {
      cursor: 'zoom-in',
    },
    'a[epub\\:type~="noteref"], a[role="doc-noteref"]': {
      'font-size': '0.78em',
      'vertical-align': 'super',
      'line-height': '1',
      'text-decoration': 'none',
      padding: '0 2px',
      'font-weight': '600',
    },
    '.folio-bionic': {
      'font-weight': '700 !important',
      color: 'inherit !important',
    },
    '.folio-tr-block': {
      display: 'block',
      'margin-top': '0.45em',
      'padding-left': '0.7em',
      'border-left': `2px solid ${palette.link}`,
      'font-size': '0.94em',
      opacity: '0.88',
    },
    '::highlight(folio-tts-word)': {
      'background-color': `${palette.link}38`,
      color: 'inherit',
    },
    '.folio-tts-active': {
      'background-color': `${palette.ttsHighlightBg} !important`,
      'border-radius': '4px',
      transition: 'background-color 180ms ease',
    },
  };
}

export const HIGHLIGHT_COLORS: Array<{
  id: HighlightColor;
  label: string;
  swatch: string;
  lightFill: string;
  darkFill: string;
}> = [
  {
    id: 'yellow',
    label: 'Amarillo',
    swatch: '#facc15',
    lightFill: '#fde047',
    darkFill: '#fde047',
  },
  {
    id: 'green',
    label: 'Verde',
    swatch: '#4ade80',
    lightFill: '#86efac',
    darkFill: '#4ade80',
  },
  {
    id: 'blue',
    label: 'Azul',
    swatch: '#60a5fa',
    lightFill: '#93c5fd',
    darkFill: '#60a5fa',
  },
  {
    id: 'pink',
    label: 'Rosa',
    swatch: '#f472b6',
    lightFill: '#f9a8d4',
    darkFill: '#f472b6',
  },
];

export function getHighlightStyle(
  color: HighlightColor,
  theme: ReaderTheme,
): Record<string, string> {
  const entry = HIGHLIGHT_COLORS.find((c) => c.id === color) ?? HIGHLIGHT_COLORS[0];
  const isDarkTheme = theme === 'dark' || theme === 'night';

  if (isDarkTheme) {
    return {
      fill: entry.darkFill,
      'fill-opacity': '0.28',
      'mix-blend-mode': 'normal',
    };
  }

  return {
    fill: entry.lightFill,
    'fill-opacity': '0.42',
    'mix-blend-mode': 'multiply',
  };
}
