import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

interface FabProps {
  label: string;
  icon?: IconName;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}

/** The extended floating action button. It keeps its label at large font sizes and can grow taller. */
export function Fab({ label, icon = 'plus', onPress, accessibilityLabel, testID }: FabProps) {
  const { colors, radius, elevation } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        styles.fab,
        { backgroundColor: colors.primary, borderRadius: radius.pill, opacity: pressed ? 0.9 : 1 },
        elevation('e2'),
      ]}
    >
      <Icon name={icon} color={colors.onPrimary} />
      <AppText variant="bodyStrong" rawColor={colors.onPrimary}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 0,
    bottom: 16,
    minHeight: 56,
    paddingHorizontal: 20,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
