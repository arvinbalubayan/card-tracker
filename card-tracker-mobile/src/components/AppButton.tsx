import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type AppButtonVariant = 'primary' | 'secondary' | 'text' | 'danger' | 'dangerText';

export interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: AppButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** For a disclosure button ("Can't turn it on?"): whether what it shows is open. */
  expanded?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  accessibilityLabel,
  accessibilityHint,
  expanded,
  style,
  testID,
}: AppButtonProps) {
  const { colors, radius, layout } = useTheme();
  const inactive = disabled || loading;

  const palette: Record<AppButtonVariant, { bg: string; fg: string; border?: string }> = {
    primary: { bg: colors.primary, fg: colors.onPrimary },
    secondary: { bg: 'transparent', fg: colors.primary, border: colors.borderStrong },
    text: { bg: 'transparent', fg: colors.primary },
    danger: { bg: colors.danger, fg: colors.onDanger },
    dangerText: { bg: 'transparent', fg: colors.danger },
  };
  const { bg, fg, border } = palette[variant];

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={expanded === undefined ? { disabled: inactive, busy: loading } : { disabled: inactive, busy: loading, expanded }}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: layout.buttonHeight,
          borderRadius: radius.md,
          backgroundColor: bg,
          borderColor: border ?? 'transparent',
          borderWidth: border ? 1 : 0,
          opacity: inactive && !loading ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator color={fg} accessibilityElementsHidden importantForAccessibility="no" />
        ) : icon ? (
          <Icon name={icon} size={20} color={fg} />
        ) : null}
        <AppText variant="bodyStrong" rawColor={fg} align="center" style={styles.label}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  content: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flexShrink: 1 },
});
