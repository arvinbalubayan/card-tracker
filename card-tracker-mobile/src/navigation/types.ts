import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { CompositeNavigationProp, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import type { HistoryFilters } from '../features/insights/types';
import type { SubscriptionCycle } from '../utils/money';

export type OnboardingStackParamList = {
  Welcome: undefined;
  PrivacyNotice: undefined;
  LockSetup: undefined;
};

export type CardsStackParamList = {
  CardsList: undefined;
  CardDetail: { cardId: string };
  CardSubscriptions: { cardId: string };
  SubscriptionDetail: { subscriptionId: string };
};

export type SubscriptionsStackParamList = {
  SubscriptionsList: undefined;
  SubscriptionDetail: { subscriptionId: string };
  Unassigned: undefined;
};

export type InsightsStackParamList = {
  InsightsHome: undefined;
  /** Parsed filter values only, never receipt text. */
  PaymentHistory: { filters?: HistoryFilters } | undefined;
  SubscriptionDetail: { subscriptionId: string };
};

export type SettingsStackParamList = {
  Settings: undefined;
  Privacy: undefined;
  About: undefined;
};

export type MainTabsParamList = {
  CardsTab: NavigatorScreenParams<CardsStackParamList>;
  SubscriptionsTab: NavigatorScreenParams<SubscriptionsStackParamList>;
  InsightsTab: NavigatorScreenParams<InsightsStackParamList>;
  SettingsTab: NavigatorScreenParams<SettingsStackParamList>;
};

export type CardFormParams = { mode: 'add' } | { mode: 'edit'; cardId: string };

/**
 * Parsed fields only, never receipt text (design spec, section 2). Amounts in minor units,
 * dates as "YYYY-MM-DD".
 */
export interface SubscriptionPrefill {
  serviceName?: string;
  amountMinor?: number;
  currency?: string;
  cycle?: SubscriptionCycle;
  nextChargeDate?: string;
  cardId?: string;
  manageUrl?: string;
}

export type ChargeFormParams = { mode: 'add'; cardId?: string } | { mode: 'edit'; chargeId: string };

export type SubscriptionFormParams =
  | { mode: 'add'; cardId?: string; prefill?: SubscriptionPrefill }
  | { mode: 'edit'; subscriptionId: string };

/** Above the tabs, so forms and the receipt flow open as full modals without the tab bar. */
export type AppStackParamList = {
  Tabs: NavigatorScreenParams<MainTabsParamList>;
  CardForm: CardFormParams;
  PasteReceipt: undefined;
  /** Only an id: the parsed receipt lives in memory (receiptSession), never in params. */
  ReceiptPreview: { sessionId: string; fromPaste?: boolean };
  SubscriptionForm: SubscriptionFormParams;
  /** Add a one-time charge by hand, or edit any charge (Insights 5.3). */
  ChargeForm: ChargeFormParams;
  /** The Bank SMS disclosure (setup) or what it reads (info, when On). */
  SmsAccess: { mode: 'setup' | 'info'; from: 'settings' | 'banner' };
};

export type OnboardingNavigation = NativeStackNavigationProp<OnboardingStackParamList>;

export type CardsNavigation = CompositeNavigationProp<
  NativeStackNavigationProp<CardsStackParamList>,
  CompositeNavigationProp<
    BottomTabNavigationProp<MainTabsParamList>,
    NativeStackNavigationProp<AppStackParamList>
  >
>;

export type SubscriptionsNavigation = CompositeNavigationProp<
  NativeStackNavigationProp<SubscriptionsStackParamList>,
  CompositeNavigationProp<
    BottomTabNavigationProp<MainTabsParamList>,
    NativeStackNavigationProp<AppStackParamList>
  >
>;

export type InsightsNavigation = CompositeNavigationProp<
  NativeStackNavigationProp<InsightsStackParamList>,
  CompositeNavigationProp<
    BottomTabNavigationProp<MainTabsParamList>,
    NativeStackNavigationProp<AppStackParamList>
  >
>;

export type SettingsNavigation = CompositeNavigationProp<
  NativeStackNavigationProp<SettingsStackParamList>,
  CompositeNavigationProp<
    BottomTabNavigationProp<MainTabsParamList>,
    NativeStackNavigationProp<AppStackParamList>
  >
>;

export type AppStackNavigation = NativeStackNavigationProp<AppStackParamList>;
