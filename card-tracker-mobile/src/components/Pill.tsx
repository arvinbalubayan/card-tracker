import { StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';

interface PillProps {
  label?: string;
  /** `primary`: the "Active" status pill. `neutral`: everything else ("Coming soon", "Cancelled"). */
  tone?: 'neutral' | 'primary';
  testID?: string;
}

export function Pill({ label = 'Coming soon', tone = 'neutral', testID }: PillProps) {
  const { colors, radius } = useTheme();
  const primary = tone === 'primary';
  return (
    <View
      testID={testID}
      style={[
        styles.pill,
        {
          backgroundColor: primary ? colors.primarySoft : colors.surfaceAlt,
          borderRadius: radius.pill,
          borderColor: primary ? colors.primarySoft : colors.border,
        },
      ]}
    >
      <AppText variant="caption" color={primary ? 'primary' : 'textSecondary'}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, alignSelf: 'flex-start' },
});
