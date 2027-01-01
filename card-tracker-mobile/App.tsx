import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider as ReduxProvider } from 'react-redux';

import { SnackbarProvider } from './src/context/SnackbarContext';
import { useTheme } from './src/hooks/useTheme';
import { navigationRef } from './src/navigation/navigationRef';
import { RootNavigator } from './src/navigation/RootNavigator';
import { store } from './src/store';
import { buildNavigationTheme } from './src/theme/navigationTheme';
import { ThemeProvider } from './src/theme/ThemeProvider';

function ThemedApp() {
  const theme = useTheme();
  const navigationTheme = useMemo(() => buildNavigationTheme(theme.colors, theme.isDark), [theme]);
  return (
    <NavigationContainer ref={navigationRef} theme={navigationTheme}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <SnackbarProvider>
        <RootNavigator />
      </SnackbarProvider>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ReduxProvider store={store}>
        <ThemeProvider>
          <ThemedApp />
        </ThemeProvider>
      </ReduxProvider>
    </SafeAreaProvider>
  );
}
