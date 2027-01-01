import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { isNotificationAccessGranted } from '../../api/sources/notificationIntake';
import { AppButton } from '../../components/AppButton';
import { AppDialog } from '../../components/AppDialog';
import { Banner } from '../../components/Banner';
import { AppInput } from '../../components/AppInput';
import { FieldError } from '../../components/FieldError';
import { useAppDispatch } from '../../store/hooks';
import { openNotificationAccessSettings } from '../../utils/platform';
import { RESET_NOTE } from '../smsAccess/copy';
import { resetApp } from './resetSlice';

export const RESET_CONFIRM_WORD = 'RESET';
export const RESET_COPY = {
  title: 'Reset Card Tracker?',
  body: "This deletes all cards, subscriptions, charges and settings stored in Card Tracker on this phone, and cancels all its reminders. This can't be undone.",
  inputLabel: `Type ${RESET_CONFIRM_WORD} to confirm`,
  confirm: 'Delete everything',
  failed: "Couldn't reset Card Tracker. Please try again.",
} as const;

interface ResetAppDataDialogProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * The typed confirmation for Reset app data (AC4). "Delete everything" stays disabled until
 * the user types RESET exactly (case-sensitive). Cancel changes nothing.
 */
export function ResetAppDataDialog({ visible, onClose }: ResetAppDataDialogProps) {
  const dispatch = useAppDispatch();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Bank SMS (AC12): Android keeps notification access after a reset, so say so when it is on.
  // Read each time the dialog opens.
  const [accessOn, setAccessOn] = useState(() => visible && isNotificationAccessGranted());
  const [shownFor, setShownFor] = useState(visible);
  if (visible !== shownFor) {
    setShownFor(visible);
    if (visible) setAccessOn(isNotificationAccessGranted());
  }

  const close = () => {
    if (busy) return;
    setTyped('');
    setFailed(false);
    onClose();
  };

  const confirm = async () => {
    if (typed !== RESET_CONFIRM_WORD || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      // On success the whole app restarts at onboarding, and this dialog unmounts.
      await dispatch(resetApp()).unwrap();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <AppDialog
      visible={visible}
      testID="reset-dialog"
      title={RESET_COPY.title}
      body={RESET_COPY.body}
      cancel={{ label: 'Cancel', onPress: close, testID: 'reset-cancel' }}
      confirm={{
        label: RESET_COPY.confirm,
        variant: 'danger',
        disabled: typed !== RESET_CONFIRM_WORD,
        loading: busy,
        onPress: () => void confirm(),
        testID: 'reset-confirm',
      }}
    >
      {accessOn ? (
        <View style={styles.note}>
          <Banner tone="neutral" icon="information-outline" message={RESET_NOTE.message} testID="reset-sms-note">
            <AppButton
              label={RESET_NOTE.button}
              variant="text"
              accessibilityHint={RESET_NOTE.hint}
              onPress={() => void openNotificationAccessSettings()}
              style={styles.linkButton}
              testID="reset-open-access-settings"
            />
          </Banner>
        </View>
      ) : null}
      <AppInput
        testID="reset-confirm-input"
        label={RESET_COPY.inputLabel}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        autoComplete="off"
        importantForAutofill="no"
        autoCorrect={false}
        spellCheck={false}
        editable={!busy}
      />
      {failed ? <FieldError message={RESET_COPY.failed} testID="reset-error" /> : null}
    </AppDialog>
  );
}

const styles = StyleSheet.create({
  note: { marginBottom: 16 },
  linkButton: { alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 48 },
});
