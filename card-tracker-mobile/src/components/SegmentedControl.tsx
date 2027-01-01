import { forwardRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { FieldError } from './FieldError';

export interface SegmentOption<T extends string> {
  id: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  options: readonly SegmentOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  error?: string | null;
  helper?: string | null;
  /**
   * `auto`: three or more options become a vertical radio list when the font is 150% or
   * larger, or the screen is narrower than 360 dp (AC19). `row` always stays in a row.
   */
  layout?: 'row' | 'auto';
  testID?: string;
}

function SegmentedControlInner<T extends string>(
  { label, options, value, onChange, error, helper, layout = 'row', testID }: SegmentedControlProps<T>,
  ref: React.ForwardedRef<ViewInstance>,
) {
  const { colors, radius, layout: sizes } = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const vertical =
    layout === 'auto' && options.length >= 3 && (fontScale >= 1.5 || width < sizes.narrowBreakpoint);
  return (
    <View style={styles.wrapper}>
      <AppText variant="small" color="textSecondary" style={styles.label}>
        {label}
      </AppText>
      <View
        ref={ref}
        accessible={false}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={[
          styles.group,
          vertical ? styles.vertical : null,
          { borderColor: error ? colors.danger : colors.borderStrong, borderRadius: radius.md, borderWidth: error ? 2 : 1 },
        ]}
      >
        {options.map((option) => {
          const selected = option.id === value;
          return (
            <Pressable
              key={option.id}
              testID={testID ? `${testID}-${option.id}` : undefined}
              onPress={() => onChange(option.id)}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: selected }}
              style={[
                styles.segment,
                vertical ? styles.segmentVertical : null,
                { borderRadius: radius.md - 2, backgroundColor: selected ? colors.primarySoft : 'transparent' },
              ]}
            >
              {vertical ? (
                <View
                  style={[
                    styles.radio,
                    { borderColor: selected ? colors.primary : colors.borderStrong, borderRadius: radius.pill },
                  ]}
                >
                  {selected ? <View style={[styles.radioDot, { backgroundColor: colors.primary, borderRadius: radius.pill }]} /> : null}
                </View>
              ) : null}
              <AppText variant="bodyStrong" color={selected ? 'primary' : 'textSecondary'} align={vertical ? 'left' : 'center'}>
                {option.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <FieldError message={error} testID={testID ? `${testID}-error` : undefined} />
      {!error && helper ? (
        <AppText variant="small" color="textSecondary" style={styles.helper} accessibilityLiveRegion="polite">
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

export const SegmentedControl = forwardRef(SegmentedControlInner) as <T extends string>(
  props: SegmentedControlProps<T> & { ref?: React.Ref<ViewInstance> },
) => React.ReactElement;

const styles = StyleSheet.create({
  wrapper: { marginBottom: 16 },
  label: { marginBottom: 6 },
  group: { flexDirection: 'row', padding: 2 },
  segment: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  vertical: { flexDirection: 'column' },
  segmentVertical: { flex: 0, flexDirection: 'row', justifyContent: 'flex-start', gap: 12, paddingHorizontal: 12 },
  radio: { width: 20, height: 20, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10 },
  helper: { marginTop: 6 },
});
