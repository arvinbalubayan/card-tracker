import { Children, Fragment, type PropsWithChildren, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';

/** A group of detail rows on a surface, with hairline dividers. */
export function DetailGroup({ children, testID }: PropsWithChildren<{ testID?: string }>) {
  const { colors, radius } = useTheme();
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View testID={testID} style={[styles.group, { backgroundColor: colors.surface, borderRadius: radius.md }]}>
      {rows.map((row, index) => (
        <Fragment key={index}>
          {index > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

interface DetailRowProps {
  label: string;
  value: string;
  /** Muted value text, for "Not set". */
  muted?: boolean;
  /** A line under the value. */
  sub?: string;
  /** What TalkBack reads for the row. Defaults to "label, value, sub". */
  a11yLabel?: string;
  /** Something after the value, for example a "Change" button. */
  action?: ReactNode;
  /** Replaces the value text, for example a coloured "Unassigned". */
  valueNode?: ReactNode;
  testID?: string;
}

/** Label and value side by side; stacked when the font is 150% or larger (AC19). */
export function DetailRow({ label, value, muted, sub, a11yLabel, action, valueNode, testID }: DetailRowProps) {
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= 1.5;
  return (
    <View style={styles.rowWrap}>
      <View
        testID={testID}
        style={[styles.row, stacked ? styles.stacked : null]}
        accessible
        accessibilityLabel={a11yLabel ?? [label, value, sub].filter(Boolean).join(', ')}
      >
        <AppText color="textSecondary">{label}</AppText>
        <View style={[styles.value, stacked ? styles.valueStacked : null]}>
          {valueNode ?? (
            <AppText variant="bodyStrong" color={muted ? 'textMuted' : 'textPrimary'} style={stacked ? null : styles.right}>
              {value}
            </AppText>
          )}
          {sub ? (
            <AppText variant="small" color="textSecondary" style={stacked ? null : styles.right}>
              {sub}
            </AppText>
          ) : null}
        </View>
      </View>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  rowWrap: { paddingHorizontal: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 52, gap: 12, paddingVertical: 8 },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  value: { flexShrink: 1, alignItems: 'flex-end' },
  valueStacked: { alignItems: 'flex-start' },
  right: { textAlign: 'right' },
  action: { alignItems: 'flex-end', paddingBottom: 4 },
});
