import { forwardRef, useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextInputInstance, type TextInputProps, type TextStyle } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { FieldError } from './FieldError';

export interface AppInputProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Screen reader label, defaults to `label`. */
  a11yLabel?: string;
  helper?: string | null;
  helperTone?: 'default' | 'warning' | 'danger';
  error?: string | null;
  /** Shows "n/max" under the field. */
  counterMax?: number;
  /** A static slot before the input, for example the masked "•••• •••• ••••". */
  prefix?: ReactNode;
  /** A static slot after the input, for example the masked rest of the number after the first 4. */
  suffix?: ReactNode;
  /** Extra input style, for example a multiline field's minimum height. */
  inputStyle?: StyleProp<TextStyle>;
}

export const AppInput = forwardRef<TextInputInstance, AppInputProps>(function AppInput(
  {
    label,
    a11yLabel,
    helper,
    helperTone = 'default',
    error,
    counterMax,
    prefix,
    suffix,
    inputStyle,
    value,
    onFocus,
    onBlur,
    accessibilityHint,
    testID,
    ...rest
  },
  ref,
) {
  const { colors, radius, typography } = useTheme();
  const [focused, setFocused] = useState(false);
  const hasError = Boolean(error);
  const borderColor = hasError ? colors.danger : focused ? colors.primary : colors.border;
  const helperColor = helperTone === 'warning' ? 'warning' : helperTone === 'danger' ? 'danger' : 'textSecondary';

  return (
    <View style={styles.wrapper}>
      <AppText variant="small" color="textSecondary" style={styles.label} importantForAccessibility="no">
        {label}
      </AppText>
      <View
        style={[
          styles.field,
          {
            borderColor,
            borderWidth: hasError || focused ? 2 : 1,
            borderRadius: radius.md,
            backgroundColor: colors.surface,
          },
        ]}
      >
        {prefix}
        <TextInput
          ref={ref}
          testID={testID}
          value={value}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={a11yLabel ?? label}
          accessibilityHint={error ?? accessibilityHint}
          aria-invalid={hasError}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, typography.body, { color: colors.textPrimary }, inputStyle]}
          {...rest}
        />
        {suffix}
      </View>
      <View style={styles.below}>
        <View style={styles.belowText}>
          {hasError ? (
            <FieldError message={error} testID={testID ? `${testID}-error` : undefined} />
          ) : helper ? (
            <AppText variant="small" color={helperColor} style={styles.helper} accessibilityLiveRegion="polite">
              {helper}
            </AppText>
          ) : null}
        </View>
        {counterMax !== undefined ? (
          <AppText variant="caption" color="textMuted" style={styles.counter} importantForAccessibility="no">
            {`${value?.length ?? 0}/${counterMax}`}
          </AppText>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: { marginBottom: 16 },
  label: { marginBottom: 6 },
  field: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 12 },
  input: { flex: 1, paddingVertical: 12 },
  below: { flexDirection: 'row' },
  belowText: { flex: 1 },
  helper: { marginTop: 6 },
  counter: { marginTop: 6, marginLeft: 8 },
});
