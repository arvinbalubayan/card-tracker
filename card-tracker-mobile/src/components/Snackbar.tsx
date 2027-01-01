import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { Icon } from './Icon';

/** Cross-platform snackbar (not ToastAndroid). Sits above the tab bar and the FAB. */
export function Snackbar({ message }: { message: string | null }) {
  const { colors, radius, elevation, layout } = useTheme();
  const insets = useSafeAreaInsets();
  if (!message) return null;
  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { bottom: insets.bottom + layout.tabBarHeight + layout.fabSpace }]}
    >
      <View
        testID="snackbar"
        style={[
          styles.bar,
          { backgroundColor: colors.textPrimary, borderRadius: radius.md, maxWidth: layout.maxContentWidth },
          elevation('e2'),
        ]}
      >
        <Icon name="check-circle-outline" size={20} color={colors.surface} />
        <AppText variant="small" rawColor={colors.surface} style={styles.text}>
          {message}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 14, width: '100%' },
  text: { flex: 1 },
});
