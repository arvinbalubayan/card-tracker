import { createContext, useMemo, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';

import { darkColors, lightColors, type ColorScheme, type ThemeColors } from './colors';
import { elevation, layout, radius, spacing, type ElevationLevel } from './spacing';
import { typography } from './typography';

export interface AppTheme {
  scheme: ColorScheme;
  isDark: boolean;
  colors: ThemeColors;
  typography: typeof typography;
  spacing: typeof spacing;
  radius: typeof radius;
  layout: typeof layout;
  elevation: (level: ElevationLevel) => ReturnType<typeof elevation>;
}

export function buildTheme(scheme: ColorScheme): AppTheme {
  const isDark = scheme === 'dark';
  return {
    scheme,
    isDark,
    colors: isDark ? darkColors : lightColors,
    typography,
    spacing,
    radius,
    layout,
    elevation: (level) => elevation(level, isDark),
  };
}

export const ThemeContext = createContext<AppTheme>(buildTheme('light'));

/** Follows the system light or dark setting (AC14). */
export function ThemeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme();
  const scheme: ColorScheme = systemScheme === 'dark' ? 'dark' : 'light';
  const theme = useMemo(() => buildTheme(scheme), [scheme]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}
