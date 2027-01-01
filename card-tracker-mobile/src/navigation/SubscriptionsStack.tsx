import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { SubscriptionDetailScreen } from '../features/subscriptions/screens/SubscriptionDetailScreen';
import { SubscriptionsListScreen } from '../features/subscriptions/screens/SubscriptionsListScreen';
import { UnassignedScreen } from '../features/unassigned/screens/UnassignedScreen';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { useTheme } from '../hooks/useTheme';
import { stackScreenOptions } from './stackOptions';
import type { SubscriptionsStackParamList } from './types';

const Stack = createNativeStackNavigator<SubscriptionsStackParamList>();

export function SubscriptionsStack() {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  return (
    <Stack.Navigator screenOptions={stackScreenOptions(theme, reduceMotion)}>
      <Stack.Screen
        name="SubscriptionsList"
        component={SubscriptionsListScreen}
        options={{ headerShown: false, title: 'Subscriptions' }}
      />
      <Stack.Screen name="SubscriptionDetail" component={SubscriptionDetailScreen} options={{ title: '' }} />
      <Stack.Screen name="Unassigned" component={UnassignedScreen} options={{ title: 'Unassigned' }} />
    </Stack.Navigator>
  );
}
