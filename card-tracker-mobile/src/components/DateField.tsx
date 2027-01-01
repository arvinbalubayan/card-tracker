import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { formatLongDate, formatShortDate, parseDateOnly, toDateOnly } from '../utils/dates';
import { datePickerPresentation, openDatePicker } from '../utils/platform';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { FieldError } from './FieldError';
import { Icon } from './Icon';

interface DateFieldProps {
  label: string;
  /** Calendar date, "YYYY-MM-DD", or null. */
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  helper?: string | null;
  helperTone?: 'default' | 'warning';
  error?: string | null;
  /** Shows "Clear" when there is a value. Default true. */
  clearable?: boolean;
  /** The latest date the picker offers (the charge form: today). */
  maximumDate?: Date;
  testID?: string;
}

/**
 * A date field that opens the system date picker (Android dialog; inline calendar in a sheet on
 * iOS), with "Clear". No typing, so the day/month order of the locale can't confuse anyone.
 */
export function DateField({
  label,
  value,
  onChange,
  placeholder = 'Not set',
  helper,
  helperTone,
  error,
  clearable = true,
  maximumDate,
  testID,
}: DateFieldProps) {
  const { colors, radius } = useTheme();
  const [sheetOpen, setSheetOpen] = useState(false);
  const current = value ? parseDateOnly(value) : null;

  async function open() {
    if (datePickerPresentation === 'sheet') {
      setSheetOpen(true);
      return;
    }
    const picked = await openDatePicker(current ?? new Date(), { maximumDate });
    if (picked) onChange(toDateOnly(picked));
  }

  return (
    <View style={styles.wrapper}>
      <AppText variant="small" color="textSecondary" style={styles.label} importantForAccessibility="no">
        {label}
      </AppText>
      <Pressable
        testID={testID}
        onPress={() => void open()}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value ? formatLongDate(value) : placeholder}`}
        accessibilityHint={error ?? 'Opens the date picker'}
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
        <AppText color={value ? 'textPrimary' : 'textMuted'} style={styles.value}>
          {value ? formatShortDate(value) : placeholder}
        </AppText>
        <Icon name="calendar-month-outline" color={colors.textSecondary} />
      </Pressable>
      <View style={styles.below}>
        <View style={styles.belowText}>
          {error ? (
            <FieldError message={error} testID={testID ? `${testID}-error` : undefined} />
          ) : helper ? (
            <AppText
              variant="small"
              color={helperTone === 'warning' ? 'warning' : 'textSecondary'}
              style={styles.helper}
              accessibilityLiveRegion="polite"
            >
              {helper}
            </AppText>
          ) : null}
        </View>
        {value && clearable ? (
          <AppButton
            label="Clear"
            variant="text"
            accessibilityLabel={`Clear ${label.toLowerCase()}`}
            onPress={() => onChange(null)}
            testID={testID ? `${testID}-clear` : undefined}
            style={styles.clear}
          />
        ) : null}
      </View>
      {datePickerPresentation === 'sheet' ? (
        <BottomSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={label}>
          <DateTimePicker
            value={current ?? new Date()}
            mode="date"
            display="inline"
            maximumDate={maximumDate}
            onChange={(_event, date) => {
              if (date) onChange(toDateOnly(date));
            }}
          />
          <AppButton label="Done" onPress={() => setSheetOpen(false)} style={styles.done} />
        </BottomSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: 16 },
  label: { marginBottom: 6 },
  field: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  value: { flex: 1 },
  below: { flexDirection: 'row', alignItems: 'flex-start' },
  belowText: { flex: 1 },
  helper: { marginTop: 6 },
  clear: { minHeight: 48, paddingHorizontal: 8 },
  done: { margin: 16 },
});
