import { StyleSheet, View } from 'react-native';

import { useTheme } from '../../../hooks/useTheme';

/**
 * A simple share bar (5.1): fill width = the share of the currency total, at least 4 dp when
 * non-zero. Decorative: the row's label carries the percent. No animation.
 */
export function ShareBar({ part, total }: { part: number; total: number }) {
  const { colors, radius } = useTheme();
  const ratio = total > 0 ? Math.min(1, Math.max(0, part / total)) : 0;
  return (
    <View
      style={[styles.track, { backgroundColor: colors.surfaceAlt, borderRadius: radius.pill }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {ratio > 0 ? (
        <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: colors.primary, borderRadius: radius.pill }]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, width: '100%', overflow: 'hidden', marginTop: 6 },
  fill: { height: 8, minWidth: 4 },
});
