import { Platform, type ViewStyle } from 'react-native';

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const layout = {
  screenPadding: spacing.lg,
  sectionGap: spacing.xl,
  maxContentWidth: 560,
  minTouchTarget: 48,
  buttonHeight: 52,
  tabBarHeight: 64,
  fabHeight: 56,
  fabSpace: 88,
  wideBreakpoint: 600,
  narrowBreakpoint: 360,
} as const;

export type ElevationLevel = 'e0' | 'e1' | 'e2' | 'e3';

const androidElevation: Record<ElevationLevel, number> = { e0: 0, e1: 2, e2: 6, e3: 12 };

/**
 * Elevation is applied in light mode only. In dark mode surfaces use colour steps instead.
 */
export function elevation(level: ElevationLevel, isDark: boolean): ViewStyle {
  if (isDark || level === 'e0') return {};
  return Platform.select<ViewStyle>({
    android: { elevation: androidElevation[level] },
    default: {
      shadowColor: '#000000',
      shadowOpacity: 0.12,
      shadowRadius: androidElevation[level] * 1.5,
      shadowOffset: { width: 0, height: Math.max(1, androidElevation[level] / 2) },
    },
  });
}
