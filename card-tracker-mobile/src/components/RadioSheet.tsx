import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';

export interface RadioOption<T extends string | number> {
  id: T;
  label: string;
  /** A second line, for example "Visa •••• 1234". */
  subLabel?: string;
  /** Before the label, for example a card colour square (decorative). */
  leading?: ReactNode;
  testID?: string;
}

interface RadioSheetProps<T extends string | number> {
  visible: boolean;
  title: string;
  options: readonly RadioOption<T>[];
  value: T | null;
  onSelect: (value: T) => void;
  onClose: () => void;
  /** A caption under the options. */
  note?: string;
  testID?: string;
}

/**
 * A generic radio list in a bottom sheet (Insights design 7): the history filters, the reminder
 * defaults and the per-subscription override. Picking a row applies it and closes the sheet.
 */
export function RadioSheet<T extends string | number>({
  visible,
  title,
  options,
  value,
  onSelect,
  onClose,
  note,
  testID,
}: RadioSheetProps<T>) {
  const { colors } = useTheme();
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title} testID={testID}>
      <View accessibilityRole="radiogroup">
        {options.map((option) => {
          const checked = option.id === value;
          return (
            <Pressable
              key={String(option.id)}
              testID={option.testID ?? (testID ? `${testID}-option-${option.id}` : undefined)}
              onPress={() => {
                onSelect(option.id);
                onClose();
              }}
              accessibilityRole="radio"
              accessibilityLabel={option.subLabel ? `${option.label}, ${option.subLabel}` : option.label}
              accessibilityState={{ checked }}
              style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
            >
              {option.leading}
              <View style={styles.text}>
                <AppText color={checked ? 'primary' : 'textPrimary'} variant={checked ? 'bodyStrong' : 'body'}>
                  {option.label}
                </AppText>
                {option.subLabel ? (
                  <AppText variant="small" color="textSecondary">
                    {option.subLabel}
                  </AppText>
                ) : null}
              </View>
              {checked ? <Icon name="check" color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </View>
      {note ? (
        <AppText variant="caption" color="textMuted" style={styles.note}>
          {note}
        </AppText>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  text: { flex: 1, gap: 2 },
  note: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
});
