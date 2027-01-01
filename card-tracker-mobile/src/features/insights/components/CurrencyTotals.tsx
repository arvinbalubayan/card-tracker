import { Fragment } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText } from '../../../components/AppText';
import { useTheme } from '../../../hooks/useTheme';
import { formatMoney } from '../../../utils/money';
import { chargeCount, currencyBlockA11y, INSIGHTS } from '../copy';
import type { CurrencySummary } from '../types';

function Line({ label, minor, currency }: { label: string; minor: number; currency: string }) {
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= 1.3;
  return (
    <View style={[styles.line, stacked ? styles.stacked : null]}>
      <AppText>{label}</AppText>
      <AppText variant="bodyStrong" color={minor === 0 ? 'textMuted' : 'textPrimary'} style={styles.num}>
        {formatMoney(minor, currency)}
      </AppText>
    </View>
  );
}

/** The "Spent this month" card (5.1): one block per currency, never added together. */
export function CurrencyTotals({ totals }: { totals: readonly CurrencySummary[] }) {
  const { colors, radius } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.md }]} testID="currency-totals">
      {totals.map((t, i) => (
        <Fragment key={t.currency}>
          {i > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
          <View accessible accessibilityLabel={currencyBlockA11y(t)} style={styles.block} testID={`currency-total-${t.currency}`}>
            <AppText variant="heading" style={styles.num}>
              {formatMoney(t.totalMinor, t.currency)}
            </AppText>
            <AppText variant="small" color="textSecondary">
              {chargeCount(t.count)}
            </AppText>
            <Line label={INSIGHTS.subscriptions} minor={t.subscriptionMinor} currency={t.currency} />
            <Line label={INSIGHTS.oneTime} minor={t.oneTimeMinor} currency={t.currency} />
          </View>
        </Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16 },
  block: { gap: 4 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 12 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  stacked: { flexDirection: 'column', gap: 0 },
  num: { fontVariant: ['tabular-nums'] },
});
