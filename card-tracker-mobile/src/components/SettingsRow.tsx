import { Children, Fragment, type PropsWithChildren, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { Pill } from './Pill';

export function SettingsSection({ title, children }: PropsWithChildren<{ title: string }>) {
  const { colors, radius } = useTheme();
  const rows = Children.toArray(children);
  return (
    <View style={styles.section}>
      <AppText variant="caption" color="textSecondary" style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </AppText>
      <View style={[styles.group, { backgroundColor: colors.surface, borderRadius: radius.md }]}>
        {rows.map((row, index) => (
          <Fragment key={index}>
            {index > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

type SettingsRowProps =
  | {
      variant: 'navigate';
      label: string;
      subLabel?: string;
      icon?: IconName;
      onPress: () => void;
      testID?: string;
    }
  | {
      variant: 'switch';
      label: string;
      subLabel?: string;
      value: boolean;
      disabled?: boolean;
      onValueChange: (value: boolean) => void;
      below?: ReactNode;
      testID?: string;
    }
  | {
      variant: 'comingSoon';
      label: string;
      subLabel?: string;
      testID?: string;
    }
  | {
      /** A label with the current value on the right and a chevron; opens choices (Insights 5.6.2). */
      variant: 'value';
      label: string;
      subLabel?: string;
      value: string;
      onPress: () => void;
      disabled?: boolean;
      testID?: string;
    }
  | {
      /** A status pill on the right ("On", "Off"), pressable when `onPress` is given (Bank SMS). */
      variant: 'status';
      label: string;
      subLabel?: string;
      /** No pill while the status is being checked. */
      pill?: { label: string; tone: 'primary' | 'neutral' } | null;
      onPress?: () => void;
      disabled?: boolean;
      accessibilityLabel?: string;
      accessibilityHint?: string;
      below?: ReactNode;
      testID?: string;
    };

export function SettingsRow(props: SettingsRowProps) {
  const { colors } = useTheme();

  if (props.variant === 'comingSoon') {
    return (
      <View
        testID={props.testID}
        style={styles.row}
        accessible
        accessibilityLabel={`${props.label}, coming soon`}
        accessibilityState={{ disabled: true }}
      >
        <View style={styles.text}>
          <AppText color="textMuted">{props.label}</AppText>
          {props.subLabel ? (
            <AppText variant="small" color="textMuted">
              {props.subLabel}
            </AppText>
          ) : null}
        </View>
        <Pill />
      </View>
    );
  }

  if (props.variant === 'status') {
    return <StatusRow {...props} />;
  }

  if (props.variant === 'value') {
    return <ValueRow {...props} />;
  }

  if (props.variant === 'switch') {
    const { value, disabled = false, onValueChange } = props;
    return (
      <View>
        <Pressable
          testID={props.testID}
          onPress={() => onValueChange(!value)}
          disabled={disabled}
          accessibilityRole="switch"
          accessibilityLabel={props.label}
          accessibilityHint={props.subLabel}
          accessibilityState={{ checked: value, disabled }}
          style={styles.row}
        >
          <View style={styles.text}>
            <AppText>{props.label}</AppText>
            {props.subLabel ? (
              <AppText variant="small" color="textSecondary">
                {props.subLabel}
              </AppText>
            ) : null}
          </View>
          <Switch
            value={value}
            disabled={disabled}
            onValueChange={onValueChange}
            trackColor={{ true: colors.primary, false: colors.borderStrong }}
            thumbColor={colors.surface}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </Pressable>
        {props.below ? <View style={styles.below}>{props.below}</View> : null}
      </View>
    );
  }

  return (
    <Pressable
      testID={props.testID}
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityHint={props.subLabel}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
    >
      {props.icon ? <Icon name={props.icon} color={colors.primary} /> : null}
      <View style={styles.text}>
        <AppText>{props.label}</AppText>
        {props.subLabel ? (
          <AppText variant="small" color="textSecondary">
            {props.subLabel}
          </AppText>
        ) : null}
      </View>
      <Icon name="chevron-right" color={colors.textSecondary} />
    </Pressable>
  );
}

function ValueRow(props: Extract<SettingsRowProps, { variant: 'value' }>) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  // At large font sizes the value goes under the label (design 5.6.2).
  const stacked = fontScale >= 1.5;
  const disabled = props.disabled === true;
  const value = (
    <AppText color={disabled ? 'textMuted' : 'textSecondary'} testID={props.testID ? `${props.testID}-value` : undefined}>
      {props.value}
    </AppText>
  );
  return (
    <Pressable
      testID={props.testID}
      onPress={props.onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${props.label}, ${props.value}.`}
      accessibilityHint={`${props.subLabel ? `${props.subLabel}. ` : ''}Opens choices`}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed && !disabled ? colors.surfaceAlt : 'transparent' }]}
    >
      <View style={styles.text}>
        <AppText color={disabled ? 'textMuted' : 'textPrimary'}>{props.label}</AppText>
        {stacked ? value : null}
        {props.subLabel ? (
          <AppText variant="small" color={disabled ? 'textMuted' : 'textSecondary'}>
            {props.subLabel}
          </AppText>
        ) : null}
      </View>
      {stacked ? null : value}
      <Icon name="chevron-right" color={colors.textSecondary} />
    </Pressable>
  );
}

function StatusRow(props: Extract<SettingsRowProps, { variant: 'status' }>) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const pressable = props.onPress !== undefined && props.disabled !== true;
  // At large font sizes the pill goes under the label, so nothing is squeezed (design spec 8).
  const stacked = fontScale >= 1.5;
  const pill = props.pill ? <Pill label={props.pill.label} tone={props.pill.tone} testID={props.testID ? `${props.testID}-pill` : undefined} /> : null;
  const text = (
    <View style={styles.text}>
      <AppText color={props.disabled ? 'textMuted' : 'textPrimary'}>{props.label}</AppText>
      {stacked ? pill : null}
      {props.subLabel ? (
        <AppText variant="small" color={props.disabled ? 'textMuted' : 'textSecondary'}>
          {props.subLabel}
        </AppText>
      ) : null}
    </View>
  );
  return (
    <View>
      <Pressable
        testID={props.testID}
        onPress={props.onPress}
        disabled={!pressable}
        accessibilityRole={pressable ? 'button' : undefined}
        accessible
        accessibilityLabel={props.accessibilityLabel ?? props.label}
        accessibilityHint={pressable ? props.accessibilityHint : undefined}
        accessibilityState={{ disabled: !pressable }}
        style={({ pressed }) => [styles.row, { backgroundColor: pressed && pressable ? colors.surfaceAlt : 'transparent' }]}
      >
        {text}
        {stacked ? null : pill}
        {pressable ? <Icon name="chevron-right" color={colors.textSecondary} /> : null}
      </Pressable>
      {props.below ? <View style={styles.below}>{props.below}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 24 },
  sectionTitle: { textTransform: 'uppercase', marginBottom: 8, marginLeft: 4, letterSpacing: 0.5 },
  group: { overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  text: { flex: 1, gap: 2 },
  below: { paddingHorizontal: 16, paddingBottom: 12 },
});
