import { StyleSheet, View } from 'react-native';

import { AppText } from '../../../components/AppText';
import { Icon, type IconName } from '../../../components/Icon';
import { useTheme } from '../../../hooks/useTheme';

interface PrivacyPointProps {
  icon: IconName;
  heading: string;
  text: string;
}

export function PrivacyPoint({ icon, heading, text }: PrivacyPointProps) {
  const { colors, radius } = useTheme();
  return (
    <View style={styles.row} accessible accessibilityLabel={`${heading}. ${text}`}>
      <View style={[styles.circle, { backgroundColor: colors.primarySoft, borderRadius: radius.pill }]}>
        <Icon name={icon} size={22} color={colors.primary} />
      </View>
      <View style={styles.text}>
        <AppText variant="heading">{heading}</AppText>
        <AppText variant="small" color="textSecondary">
          {text}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  circle: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 4 },
});
