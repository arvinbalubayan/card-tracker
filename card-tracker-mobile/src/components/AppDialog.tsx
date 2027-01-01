import { useEffect, useRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInstance,
  useWindowDimensions,
  View,
} from 'react-native';

import { usePrivacyCovered, useRegisterAppModal } from '../context/PrivacyCoverContext';
import { useTheme } from '../hooks/useTheme';
import { AppButton, type AppButtonVariant } from './AppButton';
import { AppText } from './AppText';

export interface DialogAction {
  label: string;
  onPress: () => void;
  variant?: AppButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
}

interface AppDialogProps {
  visible: boolean;
  title: string;
  body: string;
  /** The safe action (Cancel / Go back). Also used for back and scrim taps. */
  cancel: DialogAction;
  confirm: DialogAction;
  /** Extra content between the body and the buttons, for example a typed confirmation. */
  children?: ReactNode;
  testID?: string;
}

export function AppDialog({ visible, title, body, cancel, confirm, children, testID }: AppDialogProps) {
  const { colors, radius, elevation, layout } = useTheme();
  const { width, height } = useWindowDimensions();
  const titleRef = useRef<TextInstance>(null);
  const stack = width < layout.narrowBreakpoint;
  const covered = usePrivacyCovered();
  useRegisterAppModal(visible);
  const shown = visible && !covered;

  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => {
      const node = titleRef.current ? findNodeHandle(titleRef.current) : null;
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }, 100);
    return () => clearTimeout(id);
  }, [shown]);

  const cancelButton = (
    <AppButton
      key="cancel"
      label={cancel.label}
      onPress={cancel.onPress}
      variant={cancel.variant ?? 'secondary'}
      testID={cancel.testID}
      style={stack ? undefined : styles.flex}
    />
  );
  const confirmButton = (
    <AppButton
      key="confirm"
      label={confirm.label}
      onPress={confirm.onPress}
      variant={confirm.variant ?? 'primary'}
      disabled={confirm.disabled}
      loading={confirm.loading}
      testID={confirm.testID}
      style={stack ? undefined : styles.flex}
    />
  );

  return (
    <Modal visible={shown} transparent animationType="fade" statusBarTranslucent onRequestClose={cancel.onPress}>
      <View style={styles.center} testID={testID}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={cancel.onPress}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.dialog,
            // Never taller than the window: the body scrolls, the buttons stay in view (200% font,
            // short screens, the Reset dialog's Bank SMS note).
            { maxHeight: Math.max(0, height - 48) },
            { backgroundColor: colors.surface, borderRadius: radius.lg, borderColor: colors.border },
            elevation('e3'),
          ]}
        >
          <AppText ref={titleRef} variant="heading" accessibilityRole="header">
            {title}
          </AppText>
          <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" testID={testID ? `${testID}-scroll` : undefined}>
            <AppText color="textSecondary" style={styles.body}>
              {body}
            </AppText>
            {children}
          </ScrollView>
          <View style={[stack ? styles.stacked : styles.row, styles.actions]}>
            {stack ? [confirmButton, cancelButton] : [cancelButton, confirmButton]}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 420, padding: 24, borderWidth: StyleSheet.hairlineWidth },
  body: { marginTop: 12, marginBottom: 24 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  actions: { marginTop: 8 },
  row: { flexDirection: 'row', gap: 12 },
  stacked: { gap: 8 },
  flex: { flex: 1 },
});
