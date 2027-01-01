import { StyleSheet, View } from 'react-native';

import { AppText } from '../../../components/AppText';
import { useTheme } from '../../../hooks/useTheme';

/** The service's first letter in a circle. Decorative. */
export function ServiceAvatar({ name, size = 40 }: { name: string; size?: number }) {
  const { colors, radius } = useTheme();
  const letter = Array.from(name.trim())[0]?.toUpperCase() ?? '?';
  return (
    <View
      style={[styles.circle, { width: size, height: size, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <AppText variant="heading" color="textSecondary">
        {letter}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
});
