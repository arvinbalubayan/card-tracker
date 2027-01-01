import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { AboutScreen } from '../features/settings/screens/AboutScreen';
import { PrivacyScreen } from '../features/settings/screens/PrivacyScreen';
import { SettingsScreen } from '../features/settings/screens/SettingsScreen';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { useTheme } from '../hooks/useTheme';
import { stackScreenOptions } from './stackOptions';
import type { SettingsStackParamList } from './types';

const Stack = createNativeStackNavigator<SettingsStackParamList>();

export function SettingsStack() {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  return (
    <Stack.Navigator screenOptions={stackScreenOptions(theme, reduceMotion)}>
      <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
      <Stack.Screen name="Privacy" component={PrivacyScreen} options={{ title: 'Privacy' }} />
      <Stack.Screen name="About" component={AboutScreen} options={{ title: 'About' }} />
    </Stack.Navigator>
  );
}
