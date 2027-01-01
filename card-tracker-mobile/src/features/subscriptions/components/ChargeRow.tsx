import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText } from '../../../components/AppText';
import { Icon } from '../../../components/Icon';
import { formatSources } from '../../../constants/sources';
import { useTheme } from '../../../hooks/useTheme';
import { cardLabel, getChargeA11yLabel } from '../../../utils/a11y';
import type { Card } from '../../cards/types';
import { formatShortDate } from '../../../utils/dates';
import { formatMoney } from '../../../utils/money';
import type { Charge } from '../types';

export function SourceLine({ sources, unconfirmed = false }: { sources: Charge['sources']; unconfirmed?: boolean }) {
  const { colors } = useTheme();
  if (sources.length === 0) return null;
  return (
    <View style={styles.sourceLine}>
      <Icon name={unconfirmed ? 'alert-circle-outline' : 'source-branch'} size={14} color={colors.textMuted} />
      <AppText variant="small" color="textSecondary" testID={unconfirmed ? 'charge-unconfirmed' : undefined}>
        {formatSources(sources, { unconfirmed })}
      </AppText>
    </View>
  );
}

interface ChargeRowProps {
  charge: Charge;
  /** Hidden in a subscription's history, where every charge is the same service. */
  showMerchant?: boolean;
  /** Payment history: a card line (the card, or "Unassigned"). Pass the charge's card. */
  showCard?: boolean;
  card?: Pick<Card, 'nickname' | 'last4'> | null;
  /** Opens the charge actions (Confirm, Edit, Move to another card, Delete charge). */
  onPress?: () => void;
  testID?: string;
}

/** A charge in Recent charges (5.6) or a subscription's history (5.7). */
export function ChargeRow({ charge, showMerchant = true, showCard = false, card = null, onPress, testID }: ChargeRowProps) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const amountBelow = fontScale >= 1.3;
  const date = formatShortDate(charge.chargedAt);
  const kind = charge.subscriptionId ? 'Subscription' : 'One-time';
  const title = showMerchant ? charge.merchant : date;
  const second = showMerchant ? `${date} · ${kind}` : null;
  const unconfirmed = charge.reviewState === 'unconfirmed';

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={getChargeA11yLabel(charge, showCard ? { showMerchant, card } : { showMerchant })}
      accessibilityHint={onPress ? 'Opens actions for this charge' : undefined}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
    >
      <View style={styles.body}>
        <View style={[styles.line, amountBelow ? styles.stack : null]}>
          <AppText variant="bodyStrong" numberOfLines={2} style={styles.name}>
            {title}
          </AppText>
          <AppText variant="bodyStrong" color={unconfirmed && showCard ? 'textSecondary' : 'textPrimary'} style={styles.amount}>
            {formatMoney(charge.amountMinor, charge.currency)}
          </AppText>
        </View>
        {second ? (
          <AppText variant="small" color="textSecondary">
            {second}
          </AppText>
        ) : null}
        {showCard ? (
          card ? (
            <AppText variant="small" color="textSecondary" testID={testID ? `${testID}-card` : undefined}>
              {cardLabel(card)}
            </AppText>
          ) : (
            <View style={styles.sourceLine}>
              <Icon name="alert-circle-outline" size={14} color={colors.warning} />
              <AppText variant="small" color="warning" testID={testID ? `${testID}-card` : undefined}>
                Unassigned
              </AppText>
            </View>
          )
        ) : null}
        <SourceLine sources={charge.sources} unconfirmed={unconfirmed} />
      </View>
      {onPress ? <Icon name="dots-vertical" color={colors.textSecondary} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  body: { flex: 1, gap: 2 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  stack: { flexDirection: 'column', gap: 0 },
  name: { flexShrink: 1 },
  amount: { fontVariant: ['tabular-nums'] },
  sourceLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
