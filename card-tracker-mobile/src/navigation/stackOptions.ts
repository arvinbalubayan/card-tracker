import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';

import type { AppTheme } from '../theme/ThemeProvider';

/** Native headers: surface background, primary text, no shadow. Fades when motion is reduced. */
export function stackScreenOptions(theme: AppTheme, reduceMotion: boolean): NativeStackNavigationOptions {
  return {
    headerStyle: { backgroundColor: theme.colors.surface },
    headerTintColor: theme.colors.textPrimary,
    headerTitleStyle: { color: theme.colors.textPrimary, fontWeight: '600' },
    headerShadowVisible: false,
    contentStyle: { backgroundColor: theme.colors.background },
    animation: reduceMotion ? 'fade' : 'default',
  };
}
