import { StyleSheet, View } from 'react-native';

import { AppText } from '../../../components/AppText';
import { DetailGroup } from '../../../components/DetailRow';
import { formatMoney, formatMoneyA11y, type MonthlyTotal } from '../../../utils/money';

function countText(count: number): string {
  return count === 1 ? '1 subscription' : `${count} subscriptions`;
}

function totalA11y(total: MonthlyTotal): string {
  return `Monthly total, ${formatMoneyA11y(total.monthlyMinor, total.currency)} a month, from ${countText(total.count)}.`;
}

/** One line per currency (AC11). `compact` is the card screen's version: no group, no counts. */
export function MonthlyTotals({ totals, compact = false }: { totals: readonly MonthlyTotal[]; compact?: boolean }) {
  if (compact) {
    return (
      <View style={styles.compact}>
        {totals.map((t) => (
          <AppText key={t.currency} variant="bodyStrong" accessibilityLabel={totalA11y(t)} testID={`total-${t.currency}`}>
            {`${formatMoney(t.monthlyMinor, t.currency)} / month`}
          </AppText>
        ))}
      </View>
    );
  }
  return (
    <DetailGroup testID="monthly-totals">
      {totals.map((t) => (
        <View key={t.currency} style={styles.line} accessible accessibilityLabel={totalA11y(t)} testID={`total-${t.currency}`}>
          <AppText variant="heading" style={styles.amount}>{`${formatMoney(t.monthlyMinor, t.currency)} / month`}</AppText>
          <AppText variant="small" color="textSecondary">
            {countText(t.count)}
          </AppText>
        </View>
      ))}
    </DetailGroup>
  );
}

const styles = StyleSheet.create({
  compact: { gap: 2 },
  line: { paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  amount: { fontVariant: ['tabular-nums'] },
});
