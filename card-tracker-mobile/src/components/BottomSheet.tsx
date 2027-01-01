import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePrivacyCovered, useRegisterAppModal } from '../context/PrivacyCoverContext';
import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';

interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** Pass false when the content scrolls itself (a FlatList). */
  scroll?: boolean;
  children: ReactNode;
  testID?: string;
}

/**
 * A sheet from the bottom of the screen: scrim, max height 70%, safe-area padding. It is an
 * app modal (useRegisterAppModal) and hides itself under the privacy cover, as dialogs do.
 * Fades in, so it also respects reduced motion.
 */
export function BottomSheet({ visible, onClose, title, scroll = true, children, testID }: BottomSheetProps) {
  const { colors, radius, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const covered = usePrivacyCovered();
  useRegisterAppModal(visible);

  return (
    <Modal visible={visible && !covered} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable
        style={[styles.scrim, { backgroundColor: colors.overlay }]}
        onPress={onClose}
        accessibilityLabel="Close"
        accessibilityRole="button"
      />
      <View
        testID={testID}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            paddingBottom: insets.bottom + 8,
            borderColor: isDark ? colors.border : 'transparent',
          },
        ]}
      >
        {title ? (
          <AppText variant="heading" style={styles.title} accessibilityRole="header">
            {title}
          </AppText>
        ) : null}
        {scroll ? <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView> : children}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1 },
  sheet: { maxHeight: '70%', borderWidth: 1, borderBottomWidth: 0 },
  title: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
});
