import { StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';

/** A count in a pill. Hidden from screen readers: the row's label says the count. */
export function CountBadge({ count, testID }: { count: number; testID?: string }) {
  const { colors, radius } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.badge, { backgroundColor: colors.primary, borderRadius: radius.pill }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <AppText variant="caption" rawColor={colors.onPrimary}>
        {count > 99 ? '99+' : String(count)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { minWidth: 24, minHeight: 24, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
});
