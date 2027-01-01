export type ColorScheme = 'light' | 'dark';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  primarySoft: string;
  danger: string;
  onDanger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
  overlay: string;
}

export type ColorToken = keyof ThemeColors;

export const lightColors: ThemeColors = {
  background: '#F6F7F9',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF1F4',
  border: '#D9DEE5',
  borderStrong: '#8A93A0',
  textPrimary: '#14181F',
  textSecondary: '#4A5361',
  textMuted: '#646C79',
  primary: '#0F6E6E',
  onPrimary: '#FFFFFF',
  primarySoft: '#E3F2F1',
  danger: '#B42318',
  onDanger: '#FFFFFF',
  dangerSoft: '#FDECEA',
  warning: '#8A5A00',
  warningSoft: '#FFF4D6',
  success: '#1E7A46',
  overlay: 'rgba(10,13,18,0.5)',
};

export const darkColors: ThemeColors = {
  background: '#0E1116',
  surface: '#171B22',
  surfaceAlt: '#20252E',
  border: '#2C323C',
  borderStrong: '#6B7482',
  textPrimary: '#E8EBF0',
  textSecondary: '#AEB6C2',
  textMuted: '#8B94A3',
  primary: '#4FC1BE',
  onPrimary: '#0E1116',
  primarySoft: '#163332',
  danger: '#FF8A80',
  onDanger: '#0E1116',
  dangerSoft: '#3A1D1B',
  warning: '#F5C451',
  warningSoft: '#3A2E10',
  success: '#6FD39A',
  overlay: 'rgba(0,0,0,0.6)',
};

/** Fixed colours used on the white status badge, identical in both themes. */
export const badgeColors = {
  expired: '#B42318',
  soon: '#8A5A00',
  background: '#FFFFFF',
} as const;
