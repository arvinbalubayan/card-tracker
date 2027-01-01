import { forwardRef } from 'react';
import { Pressable, StyleSheet, View, type TextInstance } from 'react-native';

import { AppText } from '../../../components/AppText';
import { Icon } from '../../../components/Icon';
import { useTheme } from '../../../hooks/useTheme';
import { INSIGHTS, monthLabel } from '../copy';
import { nextMonth, previousMonth, type MonthKey } from '../types';

interface MonthSwitcherProps {
  month: MonthKey;
  canPrevious: boolean;
  canNext: boolean;
  onChange: (month: MonthKey) => void;
}

/** ‹ December 2026 › (5.1). The label is a live region, so a switch is announced. */
export const MonthSwitcher = forwardRef<TextInstance, MonthSwitcherProps>(function MonthSwitcher(
  { month, canPrevious, canNext, onChange },
  ref,
) {
  const { colors, radius } = useTheme();
  const prev = previousMonth(month);
  const next = nextMonth(month);
  const button = (icon: 'chevron-left' | 'chevron-right', enabled: boolean, label: string, target: MonthKey, testID: string) => (
    <Pressable
      testID={testID}
      onPress={() => onChange(target)}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
      style={styles.button}
    >
      <Icon name={icon} color={enabled ? colors.primary : colors.textMuted} />
    </Pressable>
  );
  return (
    <View style={[styles.root, { backgroundColor: colors.surface, borderRadius: radius.md }]}>
      {button('chevron-left', canPrevious, INSIGHTS.previous(monthLabel(prev)), prev, 'month-previous')}
      <AppText
        ref={ref}
        variant="heading"
        align="center"
        style={styles.label}
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        testID="month-label"
      >
        {monthLabel(month)}
      </AppText>
      {button('chevron-right', canNext, INSIGHTS.next(monthLabel(next)), next, 'month-next')}
    </View>
  );
});

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  button: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1 },
});
