import { StyleSheet, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { useTheme } from '../../../hooks/useTheme';
import { getChargeA11yLabel, spellDigits } from '../../../utils/a11y';
import { formatLongDate, formatShortDate } from '../../../utils/dates';
import { CYCLE_LABELS, CYCLE_SUFFIX, formatMoney, formatMoneyA11y } from '../../../utils/money';
import { formatSourcesSpoken } from '../../../constants/sources';
import { SourceLine } from '../../subscriptions/components/ChargeRow';
import { unassignedItemCharges, type UnassignedItem as Item } from '../../subscriptions/ledgerService';

interface UnassignedItemProps {
  item: Item;
  reason: string;
  disabled?: boolean;
  onAssign: () => void;
  onDismiss: () => void;
}

/** The name an item is known by: the charge's merchant, or the subscription's service. */
export function itemName(item: Item): string {
  return item.kind === 'charge' ? item.charge.merchant : item.subscription.serviceName;
}

function a11ySummary(item: Item, reason: string): string {
  const spokenReason = reason.replace(/\d{4}/g, (digits) => spellDigits(digits));
  if (item.kind === 'charge') return `${getChargeA11yLabel(item.charge)} ${spokenReason}`;
  const sub = item.subscription;
  const parts = [`${sub.serviceName}, ${item.charges.length} ${item.charges.length === 1 ? 'charge' : 'charges'}`];
  if (sub.amountMinor !== null && sub.currency) {
    parts.push(`${formatMoneyA11y(sub.amountMinor, sub.currency)}${sub.cycle ? ` ${CYCLE_LABELS[sub.cycle].toLowerCase()}` : ''}`);
  }
  parts.push(`latest ${formatLongDate(item.latest)}`);
  const sources = [...new Set(item.charges.flatMap((c) => c.sources))];
  const spoken = formatSourcesSpoken(sources);
  const from = spoken ? ` ${spoken.charAt(0).toUpperCase()}${spoken.slice(1)}.` : '';
  return `${parts.join(', ')}. ${spokenReason}${from}`;
}

/** One item in the Unassigned inbox (5.9): a one-off charge, or a subscription's charges. */
export function UnassignedItem({ item, reason, disabled, onAssign, onDismiss }: UnassignedItemProps) {
  const { colors, radius } = useTheme();
  const name = itemName(item);
  const sources = [...new Set(unassignedItemCharges(item).flatMap((c) => c.sources))];

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.md }]} testID={`unassigned-item-${item.key}`}>
      <View accessible accessibilityLabel={a11ySummary(item, reason)} style={styles.summary}>
        {item.kind === 'charge' ? (
          <>
            <View style={styles.line}>
              <AppText variant="bodyStrong" style={styles.name}>
                {name}
              </AppText>
              <AppText variant="bodyStrong">{formatMoney(item.charge.amountMinor, item.charge.currency)}</AppText>
            </View>
            <AppText variant="small" color="textSecondary">
              {`${formatShortDate(item.charge.chargedAt)} · ${item.charge.subscriptionId ? 'Subscription' : 'One-time'}`}
            </AppText>
          </>
        ) : (
          <>
            <AppText variant="bodyStrong">{`${name} · ${item.charges.length} ${item.charges.length === 1 ? 'charge' : 'charges'}`}</AppText>
            {item.subscription.amountMinor !== null && item.subscription.currency ? (
              <AppText variant="body">
                {`${formatMoney(item.subscription.amountMinor, item.subscription.currency)}${item.subscription.cycle ? ` ${CYCLE_SUFFIX[item.subscription.cycle]}` : ''}`}
              </AppText>
            ) : null}
            <AppText variant="small" color="textSecondary">
              {`Latest ${formatShortDate(item.latest)}`}
            </AppText>
          </>
        )}
        <AppText variant="small" color="textSecondary" testID={`unassigned-reason-${item.key}`}>
          {reason}
        </AppText>
        <SourceLine sources={sources} unconfirmed={item.kind === 'charge' && item.charge.reviewState === 'unconfirmed'} />
      </View>
      <View style={styles.actions}>
        <AppButton
          label="Assign to card"
          variant="secondary"
          disabled={disabled}
          accessibilityLabel={`Assign ${name} ${item.kind === 'group' ? 'charges' : 'charge'} to a card`}
          onPress={onAssign}
          testID={`unassigned-assign-${item.key}`}
        />
        <AppButton
          label="Dismiss"
          variant="dangerText"
          disabled={disabled}
          accessibilityLabel={`Dismiss ${name} ${item.kind === 'group' ? 'charges' : 'charge'}`}
          onPress={onDismiss}
          testID={`unassigned-dismiss-${item.key}`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 12, marginBottom: 12 },
  summary: { gap: 2 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { flexShrink: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
