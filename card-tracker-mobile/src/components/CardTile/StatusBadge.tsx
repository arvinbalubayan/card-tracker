import { StyleSheet, Text, View } from 'react-native';

import { badgeColors } from '../../theme/colors';
import { typography } from '../../theme/typography';
import type { ExpiryStatus } from '../../utils/expiry';
import { Icon } from '../Icon';

/** White pill with icon plus text, readable on every card colour in both themes. */
export function StatusBadge({ status }: { status: ExpiryStatus }) {
  if (status === 'ok') return null;
  const expired = status === 'expired';
  const color = expired ? badgeColors.expired : badgeColors.soon;
  return (
    <View style={styles.badge} testID={`status-badge-${status}`}>
      <Icon name={expired ? 'alert-circle' : 'clock-alert-outline'} size={14} color={color} />
      <Text style={[typography.caption, { color }]} maxFontSizeMultiplier={1.6}>
        {expired ? 'Expired' : 'Expires soon'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: badgeColors.background,
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
});
