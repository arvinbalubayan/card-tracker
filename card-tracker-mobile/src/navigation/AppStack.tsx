import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { CardFormScreen } from '../features/cards/screens/CardFormScreen';
import { PasteReceiptScreen } from '../features/receipts/screens/PasteReceiptScreen';
import { ReceiptPreviewScreen } from '../features/receipts/screens/ReceiptPreviewScreen';
import { SmsAccessScreen } from '../features/smsAccess/screens/SmsAccessScreen';
import { ChargeFormScreen } from '../features/subscriptions/screens/ChargeFormScreen';
import { SubscriptionFormScreen } from '../features/subscriptions/screens/SubscriptionFormScreen';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { useTheme } from '../hooks/useTheme';
import { MainTabs } from './MainTabs';
import { stackScreenOptions } from './stackOptions';
import type { AppStackParamList } from './types';

const Stack = createNativeStackNavigator<AppStackParamList>();

export function AppStack() {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const modal = { presentation: 'modal', animation: reduceMotion ? 'fade' : 'slide_from_bottom' } as const;
  return (
    <Stack.Navigator screenOptions={{ ...stackScreenOptions(theme, reduceMotion), headerShown: false }}>
      <Stack.Screen name="Tabs" component={MainTabs} />
      <Stack.Screen name="CardForm" component={CardFormScreen} options={modal} />
      <Stack.Screen name="PasteReceipt" component={PasteReceiptScreen} options={modal} />
      <Stack.Screen name="ReceiptPreview" component={ReceiptPreviewScreen} options={modal} />
      <Stack.Screen name="SubscriptionForm" component={SubscriptionFormScreen} options={modal} />
      <Stack.Screen name="SmsAccess" component={SmsAccessScreen} options={modal} />
      <Stack.Screen name="ChargeForm" component={ChargeFormScreen} options={modal} />
    </Stack.Navigator>
  );
}
