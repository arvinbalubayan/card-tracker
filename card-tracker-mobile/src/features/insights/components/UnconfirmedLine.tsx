import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '../../../components/AppText';
import { Icon } from '../../../components/Icon';
import { useTheme } from '../../../hooks/useTheme';
import { INSIGHTS, unconfirmedLine } from '../copy';

/** "2 unconfirmed charges, not counted" (5.1, AC2). Opens history filtered to unconfirmed. */
export function UnconfirmedLine({ count, onPress }: { count: number; onPress: () => void }) {
  const { colors, radius } = useTheme();
  const label = unconfirmedLine(count);
  return (
    <Pressable
      testID="unconfirmed-line"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${INSIGHTS.unconfirmedSub}.`}
      accessibilityHint={INSIGHTS.unconfirmedHint}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.md }]}
    >
      <Icon name="alert-circle-outline" color={colors.warning} />
      <View style={styles.text}>
        <AppText>{label}</AppText>
        <AppText variant="small" color="textSecondary">
          {INSIGHTS.unconfirmedSub}
        </AppText>
      </View>
      <Icon name="chevron-right" color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  text: { flex: 1, gap: 2 },
});
