/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo/android',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testTimeout: 20000,
  // jest-expo's list, plus the Redux packages, which ship ES modules.
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|react-redux|@reduxjs/toolkit|redux|immer|reselect))',
    '/node_modules/react-native-reanimated/plugin/',
    '/node_modules/@react-native/babel-preset/',
  ],
  moduleNameMapper: {
    '\\.svg$': '<rootDir>/test/svgMock.tsx',
  },
  testPathIgnorePatterns: ['/node_modules/', '/android/', '/ios/'],
  // Coverage counts every app source file, loaded by a test or not. What is left out has no
  // logic worth a unit test; each entry says why.
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    'plugins/*.js',
    '!**/__tests__/**',
    '!**/*.d.ts',
    // Type-only files: interfaces and type aliases, no runtime code.
    '!src/api/db/driver.ts',
    '!src/api/mail/MailProvider.ts',
    '!src/api/parsing/ReceiptParser.ts',
    '!src/api/parsing/rules/types.ts',
    '!src/api/sources/MessageSource.ts',
    '!src/features/cards/types.ts',
    '!src/features/subscriptions/types.ts',
    '!src/navigation/types.ts',
    // Barrel file: re-exports only.
    '!src/theme/index.ts',
    // Design tokens and static style constants.
    '!src/theme/colors.ts',
    '!src/theme/typography.ts',
    '!src/theme/spacing.ts',
    '!src/theme/navigationTheme.ts',
    '!src/navigation/stackOptions.ts',
    // Navigators: declarative screen lists (the tree is covered by RootNavigator.test.tsx).
    '!src/navigation/{AppStack,CardsStack,InsightsStack,MainTabs,OnboardingStack,SettingsStack,SubscriptionsStack}.tsx',
    '!src/navigation/navigationRef.ts',
    // iOS and TypeScript-fallback platform stubs: constant returns; the jest-expo/android
    // preset (and the Android-only app) always resolves the .android.ts file instead.
    '!src/utils/platform/*.ios.ts',
    '!src/utils/platform/{datePicker,notificationSettings,openSecuritySettings,timePicker}.ts',
    // Static presentational components and copy-only screens, no logic or state.
    '!src/components/{AppMark,SkeletonRow,SkeletonTile,StepDots}.tsx',
    '!src/features/onboarding/components/{PrivacyNoticeContent,PrivacyPoint}.tsx',
    '!src/features/onboarding/screens/PrivacyNoticeScreen.tsx',
    '!src/features/settings/screens/{AboutScreen,PrivacyScreen}.tsx',
    '!src/features/subscriptions/components/ServiceAvatar.tsx',
    // Phase 1 placeholders with no behaviour: an empty provider registry and a source that
    // returns nothing (messages are pushed to smsIntake.ts, which is tested).
    '!src/api/mail/registry.ts',
    '!src/api/sources/smsSources.ts',
    // Pass-through wrappers: one native call each (the callee is tested).
    '!src/api/app/version.ts',
    '!src/features/smsAccess/bankNotificationTask.ts',
  ],
  // Just below the totals reached (97.4 / 92.0 / 95.8 / 98.5), so a run with --coverage fails
  // when coverage drops. Raise these when coverage goes up.
  coverageThreshold: {
    global: { statements: 97, branches: 91.5, functions: 95, lines: 98 },
  },
};
