import { StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { Icon } from './Icon';

/** The app mark: a card with a check, in the primary colour. */
export function AppMark({ size = 64 }: { size?: number }) {
  const { colors, radius } = useTheme();
  return (
    <View
      style={[styles.mark, { width: size, height: size, borderRadius: radius.lg, backgroundColor: colors.primarySoft }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Icon name="credit-card-check-outline" size={size * 0.6} color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', justifyContent: 'center' },
});
