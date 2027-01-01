import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from '../components/Icon';
import { useTheme } from '../hooks/useTheme';
import { CardsStack } from './CardsStack';
import { InsightsStack } from './InsightsStack';
import { SettingsStack } from './SettingsStack';
import { SubscriptionsStack } from './SubscriptionsStack';
import type { MainTabsParamList } from './types';

const Tab = createBottomTabNavigator<MainTabsParamList>();

const ICONS: Record<keyof MainTabsParamList, { outline: IconName; focused: IconName }> = {
  CardsTab: { outline: 'credit-card-outline', focused: 'credit-card' },
  SubscriptionsTab: { outline: 'repeat', focused: 'repeat' },
  InsightsTab: { outline: 'chart-box-outline', focused: 'chart-box' },
  SettingsTab: { outline: 'cog-outline', focused: 'cog' },
};

export function MainTabs() {
  const { colors, layout, typography } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: { fontSize: typography.caption.fontSize, fontWeight: '500' },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: layout.tabBarHeight + insets.bottom,
          paddingBottom: insets.bottom + 6,
          paddingTop: 6,
        },
        tabBarIcon: ({ focused, color, size }) => (
          <MaterialCommunityIcons
            name={focused ? ICONS[route.name].focused : ICONS[route.name].outline}
            color={color}
            size={size}
          />
        ),
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.textPrimary,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.background },
      })}
    >
      <Tab.Screen name="CardsTab" component={CardsStack} options={{ title: 'Cards', headerShown: false }} />
      <Tab.Screen
        name="SubscriptionsTab"
        component={SubscriptionsStack}
        options={{ title: 'Subscriptions', headerShown: false }}
      />
      <Tab.Screen name="InsightsTab" component={InsightsStack} options={{ title: 'Insights', headerShown: false }} />
      <Tab.Screen name="SettingsTab" component={SettingsStack} options={{ title: 'Settings', headerShown: false }} />
    </Tab.Navigator>
  );
}
