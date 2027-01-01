import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../src/theme/ThemeProvider';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

export function renderWithProviders(ui: ReactElement) {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

/**
 * Review S10: React Native loads most of its components lazily, on first render. With a cold
 * transform cache (a first run, or `--no-cache`) and every worker busy, that first render took
 * longer than the 20 s test timeout, so the first test of a screen suite failed and a rerun
 * passed. Rendering the providers and the components the screens use once, in a hook with its
 * own generous limit, moves that one-time cost out of the tests. It doesn't hide slow tests:
 * each test still has the normal 20 s.
 */
const WARM_UP_TIMEOUT_MS = 120_000;

beforeAll(async () => {
  const view = await renderWithProviders(
    <KeyboardAvoidingView>
      <ScrollView>
        <View>
          <Text>warm up</Text>
          <TextInput />
          <Pressable />
          <TouchableOpacity />
          <Switch />
          <ActivityIndicator />
          <Modal visible transparent />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>,
  );
  view.unmount();
}, WARM_UP_TIMEOUT_MS);
