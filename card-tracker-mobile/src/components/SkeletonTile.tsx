import { StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';

/** Static loading placeholder (no shimmer, respects reduced motion). */
export function SkeletonTile() {
  const { colors, radius } = useTheme();
  return (
    <View
      style={[styles.tile, { backgroundColor: colors.surfaceAlt, borderRadius: radius.lg }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

const styles = StyleSheet.create({
  tile: { minHeight: 128, width: '100%' },
});
