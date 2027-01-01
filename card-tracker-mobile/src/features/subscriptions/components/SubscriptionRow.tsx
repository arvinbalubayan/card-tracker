import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText } from '../../../components/AppText';
import { Icon } from '../../../components/Icon';
import { Pill } from '../../../components/Pill';
import { getCardColor } from '../../../constants/cardColors';
import { useTheme } from '../../../hooks/useTheme';
import { cardLabel, getSubscriptionA11yLabel } from '../../../utils/a11y';
import { formatNextCharge } from '../../../utils/dates';
import { CYCLE_LABELS, formatMoney } from '../../../utils/money';
import type { Card } from '../../cards/types';
import type { Subscription } from '../types';
import { ServiceAvatar } from './ServiceAvatar';

interface SubscriptionRowProps {
  subscription: Subscription;
  card: Card | null;
  showCard?: boolean;
  onPress: () => void;
  testID?: string;
}

/** A subscription in a list (5.1, 5.6). One TalkBack element; opens the detail. */
export function SubscriptionRow({ subscription: sub, card, showCard = true, onPress, testID }: SubscriptionRowProps) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const amountBelow = fontScale >= 1.3;
  const cancelled = sub.status === 'cancelled';
  const amount = sub.amountMinor !== null && sub.currency ? formatMoney(sub.amountMinor, sub.currency) : null;
  const third = [sub.cycle ? CYCLE_LABELS[sub.cycle] : null, !cancelled && sub.nextChargeDate ? formatNextCharge(sub.nextChargeDate) : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={getSubscriptionA11yLabel(sub, card, { showCard })}
      accessibilityHint="Opens subscription details"
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
    >
      <ServiceAvatar name={sub.serviceName} />
      <View style={styles.body}>
        <View style={[styles.line, amountBelow ? styles.stack : null]}>
          <AppText variant="bodyStrong" color={cancelled ? 'textMuted' : 'textPrimary'} numberOfLines={2} style={styles.name}>
            {sub.serviceName}
          </AppText>
          {amount ? (
            <AppText variant="bodyStrong" style={styles.amount}>
              {amount}
            </AppText>
          ) : null}
        </View>
        {showCard ? (
          card ? (
            <View style={styles.cardLine}>
              <View style={[styles.dot, { backgroundColor: getCardColor(card.colorId).hex }]} />
              <AppText variant="small" color="textSecondary" style={styles.flex}>
                {cardLabel(card)}
              </AppText>
            </View>
          ) : (
            <View style={styles.cardLine}>
              <Icon name="alert-circle-outline" size={16} color={colors.warning} />
              <AppText variant="small" color="warning">
                Unassigned
              </AppText>
            </View>
          )
        ) : null}
        {third ? (
          <AppText variant="small" color="textSecondary">
            {third}
          </AppText>
        ) : null}
        {cancelled ? <Pill label="Cancelled" /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 72, flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'flex-start' },
  body: { flex: 1, gap: 2 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  stack: { flexDirection: 'column', gap: 0 },
  name: { flexShrink: 1 },
  amount: { fontVariant: ['tabular-nums'] },
  cardLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  flex: { flexShrink: 1 },
});
