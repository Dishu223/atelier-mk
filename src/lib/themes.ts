import type { ThemeId } from '@/types/atelier';

export interface AtelierTheme {
  id: ThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  colors: {
    bg: string;
    surface: string;
    surfaceElevated: string;
    surfaceSoft: string;
    border: string;
    borderStrong: string;
    ink: string;
    inkSecondary: string;
    inkMuted: string;
    accent: string;
    accentHover: string;
    accentSoft: string;
    accentInk: string;
    gold: string;
    goldSoft: string;
    danger: string;
  };
}

export const ATELIER_THEMES: Record<ThemeId, AtelierTheme> = {
  'buttery-roseclay': {
    id: 'buttery-roseclay',
    name: 'Buttery Roseclay',
    subtitle: 'Warm buttercream parchment & dusty terracotta rose',
    isDark: false,
    colors: {
      bg: '#FAF5EE',
      surface: '#FFFDF9',
      surfaceElevated: '#FFFFFF',
      surfaceSoft: '#F3EAE0',
      border: '#E6D9CD',
      borderStrong: '#D3C1B2',
      ink: '#241D1A',
      inkSecondary: '#6A5B53',
      inkMuted: '#998980',
      accent: '#B57B72',
      accentHover: '#9E655C',
      accentSoft: '#F4E5E2',
      accentInk: '#FFFDF9',
      gold: '#B38E56',
      goldSoft: '#F5EDE0',
      danger: '#A95248',
    },
  },
  'sage-parchment': {
    id: 'sage-parchment',
    name: 'Sage Parchment',
    subtitle: 'Muted botanical sage on warm alabaster paper',
    isDark: false,
    colors: {
      bg: '#F7F5F0',
      surface: '#FCFBF8',
      surfaceElevated: '#FFFFFF',
      surfaceSoft: '#ECE8DF',
      border: '#E0DBD0',
      borderStrong: '#C9C2B4',
      ink: '#1E1D1B',
      inkSecondary: '#5F5B54',
      inkMuted: '#8F8A81',
      accent: '#738775',
      accentHover: '#5D705F',
      accentSoft: '#E6EDE6',
      accentInk: '#FCFBF8',
      gold: '#AE8D5A',
      goldSoft: '#F3ECE0',
      danger: '#A8564B',
    },
  },
  'warm-oat': {
    id: 'warm-oat',
    name: 'Warm Oat & Sienna',
    subtitle: 'Sun-baked linen with toasted sienna clay',
    isDark: false,
    colors: {
      bg: '#F6EFE6',
      surface: '#FFFDF9',
      surfaceElevated: '#FFFFFF',
      surfaceSoft: '#EDE2D4',
      border: '#E2D4C3',
      borderStrong: '#CCB9A3',
      ink: '#251E19',
      inkSecondary: '#6B5A4E',
      inkMuted: '#9A887A',
      accent: '#B56E52',
      accentHover: '#9B5A40',
      accentSoft: '#F5E3DA',
      accentInk: '#FFFDF9',
      gold: '#BA9250',
      goldSoft: '#F5ECDC',
      danger: '#A94F45',
    },
  },
  'moonlit-espresso': {
    id: 'moonlit-espresso',
    name: 'Moonlit Espresso',
    subtitle: 'Velvet evening dark mode with muted rosewood',
    isDark: true,
    colors: {
      bg: '#171311',
      surface: '#211B18',
      surfaceElevated: '#2A221E',
      surfaceSoft: '#2E2520',
      border: '#382E28',
      borderStrong: '#4D3F37',
      ink: '#F5EDE6',
      inkSecondary: '#C6B7AC',
      inkMuted: '#8F7F75',
      accent: '#CE9288',
      accentHover: '#DC9F95',
      accentSoft: '#3A2825',
      accentInk: '#1A1311',
      gold: '#C9A874',
      goldSoft: '#342B1E',
      danger: '#D0746A',
    },
  },
};

export function applyThemeCssVars(themeId: ThemeId) {
  if (typeof document === 'undefined') return;
  const theme = ATELIER_THEMES[themeId] ?? ATELIER_THEMES['buttery-roseclay'];
  const root = document.documentElement;
  const { colors } = theme;
  root.style.setProperty('--at-bg', colors.bg);
  root.style.setProperty('--at-surface', colors.surface);
  root.style.setProperty('--at-surface-elevated', colors.surfaceElevated);
  root.style.setProperty('--at-surface-soft', colors.surfaceSoft);
  root.style.setProperty('--at-border', colors.border);
  root.style.setProperty('--at-border-strong', colors.borderStrong);
  root.style.setProperty('--at-ink', colors.ink);
  root.style.setProperty('--at-ink-secondary', colors.inkSecondary);
  root.style.setProperty('--at-ink-muted', colors.inkMuted);
  root.style.setProperty('--at-accent', colors.accent);
  root.style.setProperty('--at-accent-hover', colors.accentHover);
  root.style.setProperty('--at-accent-soft', colors.accentSoft);
  root.style.setProperty('--at-accent-ink', colors.accentInk);
  root.style.setProperty('--at-gold', colors.gold);
  root.style.setProperty('--at-gold-soft', colors.goldSoft);
  root.style.setProperty('--at-danger', colors.danger);
  root.dataset.theme = themeId;
}
