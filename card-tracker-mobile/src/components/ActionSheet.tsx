import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { Icon, type IconName } from './Icon';

export interface ActionSheetItem {
  key: string;
  label: string;
  subLabel?: string;
  icon: IconName;
  tone?: 'default' | 'danger';
  onPress: () => void;
  testID?: string;
}

interface ActionSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  items: readonly ActionSheetItem[];
  /** A short note under the rows. */
  note?: string;
  testID?: string;
}

/** A bottom sheet of actions: icon, label and sub-label, 56 dp or taller. */
export function ActionSheet({ visible, onClose, title, items, note, testID }: ActionSheetProps) {
  const { colors, radius } = useTheme();
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title} testID={testID}>
      {items.map((item) => {
        const color = item.tone === 'danger' ? colors.danger : colors.primary;
        return (
          <Pressable
            key={item.key}
            testID={item.testID}
            onPress={item.onPress}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityHint={item.subLabel}
            style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
          >
            <View style={[styles.icon, { backgroundColor: colors.surfaceAlt, borderRadius: radius.sm }]}>
              <Icon name={item.icon} color={color} />
            </View>
            <View style={styles.text}>
              <AppText variant="bodyStrong" color={item.tone === 'danger' ? 'danger' : 'textPrimary'}>
                {item.label}
              </AppText>
              {item.subLabel ? (
                <AppText variant="small" color="textSecondary">
                  {item.subLabel}
                </AppText>
              ) : null}
            </View>
          </Pressable>
        );
      })}
      {note ? (
        <AppText variant="caption" color="textMuted" style={styles.note}>
          {note}
        </AppText>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 10 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  note: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
});
