import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { Icon } from './Icon';

interface ModalHeaderProps {
  title: string;
  /** "close" (✕, read as Cancel) or "back" (←, read as Back). */
  leading?: 'close' | 'back';
  onLeading: () => void;
  leadingDisabled?: boolean;
  right?: ReactNode;
  testID?: string;
}

/** The header of a full-screen modal: ✕ or ← on the left, a centred title. */
export function ModalHeader({ title, leading = 'close', onLeading, leadingDisabled, right, testID }: ModalHeaderProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]} testID={testID}>
      <Pressable
        onPress={onLeading}
        disabled={leadingDisabled}
        accessibilityRole="button"
        accessibilityLabel={leading === 'close' ? 'Cancel' : 'Back'}
        accessibilityState={{ disabled: leadingDisabled === true }}
        hitSlop={8}
        style={styles.button}
        testID={testID ? `${testID}-leading` : undefined}
      >
        <Icon name={leading === 'close' ? 'close' : 'arrow-left'} color={colors.textPrimary} />
      </Pressable>
      <AppText variant="heading" style={styles.title} accessibilityRole="header" numberOfLines={1}>
        {title}
      </AppText>
      <View style={styles.button}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  button: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  title: { flex: 1, textAlign: 'center' },
});
