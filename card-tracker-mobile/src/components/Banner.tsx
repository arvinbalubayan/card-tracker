import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type BannerTone = 'info' | 'warning' | 'danger' | 'neutral';

interface BannerProps {
  tone?: BannerTone;
  icon?: IconName;
  /** Optional bold first line (the Bank SMS banner). Read together with the message. */
  title?: string;
  message: string;
  children?: ReactNode;
  testID?: string;
  live?: boolean;
}

export function Banner({ tone = 'info', icon, title, message, children, testID, live = false }: BannerProps) {
  const { colors, radius } = useTheme();
  const tones = {
    info: { bg: colors.primarySoft, fg: 'textPrimary' as const, icon: colors.primary },
    warning: { bg: colors.warningSoft, fg: 'textPrimary' as const, icon: colors.warning },
    danger: { bg: colors.dangerSoft, fg: 'textPrimary' as const, icon: colors.danger },
    neutral: { bg: colors.surfaceAlt, fg: 'textSecondary' as const, icon: colors.textSecondary },
  }[tone];

  return (
    <View
      testID={testID}
      style={[styles.banner, { backgroundColor: tones.bg, borderRadius: radius.md }]}
      accessibilityLiveRegion={live ? 'polite' : 'none'}
    >
      {icon ? <Icon name={icon} size={20} color={tones.icon} /> : null}
      <View style={styles.body}>
        {title ? (
          <View accessible accessibilityLabel={`${title}. ${message}`} style={styles.text}>
            <AppText variant="bodyStrong" color="textPrimary">
              {title}
            </AppText>
            <AppText variant="small" color={tones.fg}>
              {message}
            </AppText>
          </View>
        ) : (
          <AppText variant="small" color={tones.fg}>
            {message}
          </AppText>
        )}
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', gap: 12, padding: 12, alignItems: 'flex-start' },
  body: { flex: 1 },
  text: { gap: 2 },
});
