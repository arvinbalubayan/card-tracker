import { forwardRef, useState, type ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { FieldError } from './FieldError';
import { Icon } from './Icon';

export interface SelectOption<T extends string> {
  id: T;
  label: string;
}

interface AppSelectProps<T extends string> {
  label: string;
  placeholder: string;
  options: readonly SelectOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  error?: string | null;
  helper?: ReactNode;
  testID?: string;
}

/** A dropdown: a field that opens a bottom sheet list of options (single select). */
function AppSelectInner<T extends string>(
  { label, placeholder, options, value, onChange, error, helper, testID }: AppSelectProps<T>,
  ref: React.ForwardedRef<ViewInstance>,
) {
  const { colors, radius } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.id === value);

  return (
    <View style={styles.wrapper}>
      <AppText variant="small" color="textSecondary" style={styles.label} importantForAccessibility="no">
        {label}
      </AppText>
      <Pressable
        ref={ref}
        testID={testID}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${selected ? selected.label : 'not chosen'}`}
        accessibilityHint={error ?? 'Opens the list of options'}
        aria-invalid={Boolean(error)}
        style={[
          styles.field,
          {
            borderColor: error ? colors.danger : colors.border,
            borderWidth: error ? 2 : 1,
            borderRadius: radius.md,
            backgroundColor: colors.surface,
          },
        ]}
      >
        <AppText color={selected ? 'textPrimary' : 'textMuted'} style={styles.value}>
          {selected ? selected.label : placeholder}
        </AppText>
        <Icon name="chevron-down" color={colors.textSecondary} />
      </Pressable>
      {error ? <FieldError message={error} testID={testID ? `${testID}-error` : undefined} /> : helper}

      <BottomSheet visible={open} onClose={() => setOpen(false)} title={label} scroll={false}>
        <FlatList
          data={options as SelectOption<T>[]}
          keyExtractor={(item) => item.id}
          accessibilityRole="radiogroup"
          renderItem={({ item }) => {
            const checked = item.id === value;
            return (
              <Pressable
                testID={testID ? `${testID}-option-${item.id}` : undefined}
                onPress={() => {
                  onChange(item.id);
                  setOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityLabel={item.label}
                accessibilityState={{ checked }}
                style={({ pressed }) => [styles.option, { backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
              >
                <AppText color={checked ? 'primary' : 'textPrimary'} variant={checked ? 'bodyStrong' : 'body'}>
                  {item.label}
                </AppText>
                {checked ? <Icon name="check" color={colors.primary} /> : null}
              </Pressable>
            );
          }}
        />
      </BottomSheet>
    </View>
  );
}

export const AppSelect = forwardRef(AppSelectInner) as <T extends string>(
  props: AppSelectProps<T> & { ref?: React.Ref<ViewInstance> },
) => React.ReactElement;

const styles = StyleSheet.create({
  wrapper: { marginBottom: 16 },
  label: { marginBottom: 6 },
  field: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
  value: { flex: 1 },
  option: {
    minHeight: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
