import { StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';

/** A 72 dp loading placeholder row (no shimmer). */
export function SkeletonRow() {
  const { colors, radius } = useTheme();
  return (
    <View
      style={[styles.row, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

const styles = StyleSheet.create({
  row: { height: 72, width: '100%' },
});
