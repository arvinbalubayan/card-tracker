import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { CardDetailScreen } from '../features/cards/screens/CardDetailScreen';
import { CardsListScreen } from '../features/cards/screens/CardsListScreen';
import { CardSubscriptionsScreen } from '../features/cards/screens/CardSubscriptionsScreen';
import { SubscriptionDetailScreen } from '../features/subscriptions/screens/SubscriptionDetailScreen';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { useTheme } from '../hooks/useTheme';
import { stackScreenOptions } from './stackOptions';
import type { CardsStackParamList } from './types';

const Stack = createNativeStackNavigator<CardsStackParamList>();

export function CardsStack() {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  return (
    <Stack.Navigator screenOptions={stackScreenOptions(theme, reduceMotion)}>
      <Stack.Screen name="CardsList" component={CardsListScreen} options={{ headerShown: false, title: 'Cards' }} />
      <Stack.Screen name="CardDetail" component={CardDetailScreen} options={{ title: '' }} />
      <Stack.Screen name="CardSubscriptions" component={CardSubscriptionsScreen} options={{ title: '' }} />
      <Stack.Screen name="SubscriptionDetail" component={SubscriptionDetailScreen} options={{ title: '' }} />
    </Stack.Navigator>
  );
}
