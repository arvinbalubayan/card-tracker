import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

interface EmptyStateProps {
  icon: IconName;
  title: string;
  body: string;
  action?: ReactNode;
  testID?: string;
}

export function EmptyState({ icon, title, body, action, testID }: EmptyStateProps) {
  const { colors, radius } = useTheme();
  return (
    <View style={styles.root} testID={testID}>
      <View style={[styles.iconCircle, { backgroundColor: colors.primarySoft, borderRadius: radius.pill }]}>
        <Icon name={icon} size={44} color={colors.primary} />
      </View>
      <AppText variant="title" align="center" accessibilityRole="header">
        {title}
      </AppText>
      <AppText color="textSecondary" align="center" style={styles.body}>
        {body}
      </AppText>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 32, gap: 12 },
  iconCircle: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  body: { maxWidth: 360 },
  action: { marginTop: 12, alignSelf: 'stretch' },
});
