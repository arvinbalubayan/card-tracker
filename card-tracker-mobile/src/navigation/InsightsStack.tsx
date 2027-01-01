import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { InsightsScreen } from '../features/insights/screens/InsightsScreen';
import { PaymentHistoryScreen } from '../features/insights/screens/PaymentHistoryScreen';
import { SubscriptionDetailScreen } from '../features/subscriptions/screens/SubscriptionDetailScreen';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { useTheme } from '../hooks/useTheme';
import { stackScreenOptions } from './stackOptions';
import type { InsightsStackParamList } from './types';

const Stack = createNativeStackNavigator<InsightsStackParamList>();

/** Insights tab (Insights and reminders design 2): the summary, Payment history, and "View subscription". */
export function InsightsStack() {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  return (
    <Stack.Navigator screenOptions={stackScreenOptions(theme, reduceMotion)}>
      <Stack.Screen name="InsightsHome" component={InsightsScreen} options={{ headerShown: false, title: 'Insights' }} />
      <Stack.Screen name="PaymentHistory" component={PaymentHistoryScreen} options={{ title: 'Payment history' }} />
      <Stack.Screen name="SubscriptionDetail" component={SubscriptionDetailScreen} options={{ title: '' }} />
    </Stack.Navigator>
  );
}
