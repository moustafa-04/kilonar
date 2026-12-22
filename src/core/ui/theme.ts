import { DarkTheme, DefaultTheme, type Theme } from 'expo-router';
import { createContext, use } from 'react';
import { useColorScheme } from 'react-native';

/**
 * The gym's own materials: rubber floor, steel, chalk, and one plate color
 * per thing that's logged, so a number is recognizable at a glance. Green,
 * yellow and red stay free for verdicts; no plate wears them.
 */
const dark = {
  /** Rubber floor. */
  background: '#15181B',
  surface: '#1F2327',
  surfaceMuted: '#2A2F34',
  surfaceRaised: '#3A4047',
  /** A number or a note straight on the page, with no card around it. */
  field: '#2A2F34',
  border: '#343A41',
  track: '#30363C',
  /** Chalk. */
  text: '#F4F2EC',
  textMuted: '#A5ACB4',
  /** Replaced by the tab's own color, see TINTS. */
  primary: '#2FCFB4',
  onPrimary: '#04251F',
  /** The bar and its sleeve. */
  steel: '#7C858E',
  steelDark: '#4A5158',
  /** What's written on a plate. */
  onPlate: '#15181B',
  success: '#3DD67F',
  warning: '#FFC94A',
  danger: '#FF6B6B',
  recoveryHigh: '#3DD67F',
  recoveryMid: '#FFC94A',
  recoveryLow: '#FF6B6B',
  energy: '#FF9245',
  sleep: '#B594FA',
  weight: '#2FCFB4',
  steps: '#4DB8F2',
  heart: '#FF7F9C',
  training: '#8399FF',
  digestion: '#E58CC9',
  tape: '#D6C49B',
};

const light: typeof dark = {
  background: '#E9ECEE',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF0F2',
  surfaceRaised: '#DCE0E4',
  field: '#FFFFFF',
  border: '#D5DADF',
  track: '#E1E5E9',
  text: '#15181B',
  textMuted: '#59626B',
  primary: '#0B8573',
  onPrimary: '#FFFFFF',
  steel: '#8F98A1',
  steelDark: '#B4BCC4',
  onPlate: '#FFFFFF',
  success: '#0F8A45',
  warning: '#9A6A00',
  danger: '#CC2F3A',
  recoveryHigh: '#0F8A45',
  recoveryMid: '#9A6A00',
  recoveryLow: '#CC2F3A',
  energy: '#CF5510',
  sleep: '#7550D8',
  weight: '#0B8573',
  steps: '#1B76B8',
  heart: '#CF3560',
  training: '#4259D6',
  digestion: '#B0438F',
  tape: '#80693A',
};

export type Colors = typeof dark;
export type ColorName = keyof Colors;

/**
 * Loaded in the root layout; names match the @expo-google-fonts keys. Changa
 * is square and heavy like the numbers cast into a plate: titles and numbers.
 * IBM Plex Sans Arabic is for reading.
 */
export const fonts = {
  display: 'Changa_700Bold',
  displaySemi: 'Changa_600SemiBold',
  regular: 'IBMPlexSansArabic_400Regular',
  medium: 'IBMPlexSansArabic_500Medium',
  semibold: 'IBMPlexSansArabic_600SemiBold',
  bold: 'IBMPlexSansArabic_700Bold',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 16, lg: 24, pill: 999 } as const;

/** Minimum touch target, per Android guidelines. */
export const touchTarget = 48;

/** Each tab's color: its buttons, its section bar and the lines of its charts. The first tab is plain chalk. */
export type Tint = 'home' | 'food' | 'body' | 'gym';

const TINTS: Record<Tint, Record<'light' | 'dark', Pick<Colors, 'primary' | 'onPrimary'>>> = {
  home: { dark: { primary: dark.text, onPrimary: dark.background }, light: { primary: light.text, onPrimary: '#FFFFFF' } },
  food: { dark: { primary: dark.energy, onPrimary: '#2B1300' }, light: { primary: light.energy, onPrimary: '#FFFFFF' } },
  body: { dark: { primary: dark.weight, onPrimary: '#04251F' }, light: { primary: light.weight, onPrimary: '#FFFFFF' } },
  gym: { dark: { primary: dark.training, onPrimary: '#0C1233' }, light: { primary: light.training, onPrimary: '#FFFFFF' } },
};

/** `<ThemeTint value="gym">`: everything inside takes that tab's color. */
export const ThemeTint = createContext<Tint>('body');

export interface AppTheme {
  scheme: 'light' | 'dark';
  colors: Colors;
  navigation: Theme;
}

function navigationTheme(scheme: 'light' | 'dark', colors: Colors): Theme {
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
      notification: colors.danger,
    },
  };
}

function tinted(scheme: 'light' | 'dark', tint: Tint): AppTheme {
  const colors = { ...(scheme === 'dark' ? dark : light), ...TINTS[tint][scheme] };
  return { scheme, colors, navigation: navigationTheme(scheme, colors) };
}

const themesOf = (scheme: 'light' | 'dark'): Record<Tint, AppTheme> => ({
  home: tinted(scheme, 'home'),
  food: tinted(scheme, 'food'),
  body: tinted(scheme, 'body'),
  gym: tinted(scheme, 'gym'),
});
const themes = { light: themesOf('light'), dark: themesOf('dark') };

/** Follows the phone's light/dark setting, in the color of the tab it's used on. */
export function useTheme(): AppTheme {
  const tint = use(ThemeTint);
  return themes[useColorScheme() === 'dark' ? 'dark' : 'light'][tint];
}

/** WHOOP-style recovery color, matching the readiness bands: green ≥ 75, yellow 50–74, red below. */
export function recoveryColor(colors: Colors, score: number): string {
  return score >= 75 ? colors.recoveryHigh : score >= 50 ? colors.recoveryMid : colors.recoveryLow;
}
