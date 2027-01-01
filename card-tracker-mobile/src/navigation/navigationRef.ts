import { createNavigationContainerRef } from '@react-navigation/native';

import type { AppStackParamList } from './types';

/**
 * The root navigation, for code outside the screens (ShareIntentHandler opens the receipt
 * preview with it).
 */
export const navigationRef = createNavigationContainerRef<AppStackParamList>();
