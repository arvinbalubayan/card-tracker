import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '../../../components/AppText';
import { Icon } from '../../../components/Icon';
import { useTheme } from '../../../hooks/useTheme';
import { formatMoney } from '../../../utils/money';
import { ShareBar } from './ShareBar';

interface BreakdownRowProps {
  /** Card label or merchant name. */
  name: string;
  /** Card colour square (decorative). */
  color?: string;
  /** Unassigned: warning icon and colour. */
  unassigned?: boolean;
  /** Merchant rank, 1 to 5. */
  rank?: number;
  amountMinor: number;
  currency: string;
  totalMinor: number;
  /** "2 charges", merchants only. */
  countLabel?: string;
  share: string;
  accessibilityLabel: string;
  onPress: () => void;
  testID?: string;
}

/** A By card or Top merchants row (5.1): name, "amount · share", and the ShareBar. */
export function BreakdownRow(props: BreakdownRowProps) {
  const { colors, radius } = useTheme();
  const detail = [formatMoney(props.amountMinor, props.currency), props.countLabel, props.share].filter(Boolean).join(' · ');
  return (
    <Pressable
      testID={props.testID}
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      accessibilityHint="Shows these charges"
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
    >
      {props.rank !== undefined ? (
        <AppText variant="caption" color="textSecondary" style={styles.rank}>
          {props.rank}
        </AppText>
      ) : null}
      <View style={styles.body}>
        <View style={styles.nameLine}>
          {props.unassigned ? <Icon name="alert-circle-outline" size={16} color={colors.warning} /> : null}
          {props.color ? <View style={[styles.square, { backgroundColor: props.color, borderRadius: radius.sm / 2 }]} /> : null}
          <AppText variant="body" color={props.unassigned ? 'warning' : 'textPrimary'} numberOfLines={2} style={styles.name}>
            {props.name}
          </AppText>
        </View>
        <AppText variant="small" color="textSecondary" style={styles.amount}>
          {detail}
        </AppText>
        <ShareBar part={props.amountMinor} total={props.totalMinor} />
      </View>
      <Icon name="chevron-right" color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  rank: { width: 24 },
  body: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  square: { width: 12, height: 12 },
  name: { flexShrink: 1 },
  amount: { fontVariant: ['tabular-nums'] },
});
