import { forwardRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { Icon } from './Icon';

interface FilterChipProps {
  /** "Card", or "Card: Everyday Visa" when set. */
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * A filter chip (Insights 5.2.2): 40 dp visual in a 48 dp hit area. Unset: outline and a
 * chevron. Set: filled, with a tick, so the state never relies on colour alone.
 */
export const FilterChip = forwardRef<ViewInstance, FilterChipProps>(function FilterChip(
  { label, selected, onPress, accessibilityHint, testID },
  ref,
) {
  const { colors, radius } = useTheme();
  return (
    <Pressable
      ref={ref}
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={selected ? `${label}, filter on` : label}
      accessibilityHint={accessibilityHint ?? 'Opens the choices'}
      hitSlop={4}
      style={styles.hit}
    >
      <View
        style={[
          styles.chip,
          {
            borderRadius: radius.sm,
            backgroundColor: selected ? colors.primarySoft : colors.surface,
            borderColor: selected ? colors.primary : colors.borderStrong,
          },
        ]}
      >
        {selected ? <Icon name="check" size={16} color={colors.primary} /> : null}
        <AppText variant="small" color={selected ? 'primary' : 'textPrimary'}>
          {label}
        </AppText>
        {selected ? null : <Icon name="chevron-down" size={16} color={colors.textSecondary} />}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  hit: { minHeight: 48, justifyContent: 'center' },
  chip: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderWidth: 1 },
});
