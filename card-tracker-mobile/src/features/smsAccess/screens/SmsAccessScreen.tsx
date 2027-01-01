import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, findNodeHandle, ScrollView, StyleSheet, useWindowDimensions, View, type HostInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import { ModalHeader } from '../../../components/ModalHeader';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useTheme } from '../../../hooks/useTheme';
import type { AppStackNavigation, AppStackParamList } from '../../../navigation/types';
import { useAppDispatch } from '../../../store/hooks';
import { openAppInfo, openNotificationAccessSettings } from '../../../utils/platform';
import { PrivacyPoint } from '../../onboarding/components/PrivacyPoint';
import { saveSettings } from '../../settings/settingsSlice';
import { markPendingAccessCheck, takePendingAccessCheck } from '../accessCheck';
import { DISCLOSURE, DISCLOSURE_POINTS, SMS_TITLE, SNACKBAR } from '../copy';
import { useSmsAccessStatus } from '../useSmsAccessStatus';
import { useTurnOffBankSms } from '../useTurnOffBankSms';

/**
 * The Bank SMS disclosure (5.1, AC1, AC15). Google Play's prominent disclosure: it says what is
 * read and what isn't before Android's notification-access page opens. "Continue" records
 * Card Tracker's consent flag and opens that page; "Not now" changes nothing.
 *
 * States: A setup, B still off after returning, C restricted-settings help, D settings couldn't
 * open, E paused (access still allowed after a reset: Turn on only sets the flag), F info (On).
 */
export function SmsAccessScreen() {
  const navigation = useNavigation<AppStackNavigation>();
  const route = useRoute<RouteProp<AppStackParamList, 'SmsAccess'>>();
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const { colors, layout } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { status, refresh } = useSmsAccessStatus();
  const [stillOff, setStillOff] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const awaiting = useRef(false);
  const stillOffRef = useRef<HostInstance>(null);

  const close = () => navigation.goBack();
  const turnOff = useTurnOffBankSms(refresh, close);

  const finishOn = async () => {
    try {
      await dispatch(saveSettings({ smsBannerDismissed: true })).unwrap();
    } catch {
      // The banner may show once more; Bank SMS itself is on.
    }
    snackbar.show(SNACKBAR.on);
    close();
  };

  // Back from Android settings (AC2): read the status again.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active' || !awaiting.current) return;
      awaiting.current = false;
      takePendingAccessCheck();
      if (refresh() === true) {
        void finishOn();
      } else {
        setStillOff(true);
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);

  // State B: focus goes to the warning.
  useEffect(() => {
    if (!stillOff) return;
    const id = setTimeout(() => {
      const node = stillOffRef.current ? findNodeHandle(stillOffRef.current) : null;
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }, 100);
    return () => clearTimeout(id);
  }, [stillOff]);

  const info = route.params.mode === 'info' && status === 'on';
  const paused = status === 'paused';

  async function onContinue() {
    if (busy) return;
    setBusy(true);
    setOpenFailed(false);
    try {
      // Consent first (AC15). While access is off it has no effect.
      await dispatch(saveSettings({ smsConsentAt: new Date().toISOString() })).unwrap();
    } catch {
      setBusy(false);
      snackbar.show(SNACKBAR.saveFailed);
      return;
    }
    setBusy(false);
    if (paused || status === 'on') {
      // Access is still allowed from before: nothing to do in Android settings (state E).
      void finishOn();
      return;
    }
    markPendingAccessCheck();
    awaiting.current = true;
    if (!openNotificationAccessSettings()) {
      awaiting.current = false;
      takePendingAccessCheck();
      setOpenFailed(true);
    }
  }

  const continueLabel = paused ? DISCLOSURE.turnOn : stillOff ? DISCLOSURE.tryAgain : DISCLOSURE.continue;
  const footerInline = fontScale >= 1.5;

  const buttons = info ? (
    <>
      <AppButton label={DISCLOSURE.done} onPress={close} testID="sms-access-done" />
      <AppButton
        label={DISCLOSURE.turnOff}
        variant="text"
        accessibilityHint={DISCLOSURE.opensSettingsHint}
        onPress={turnOff.start}
        testID="sms-access-turn-off"
      />
    </>
  ) : (
    <>
      <AppButton
        label={continueLabel}
        loading={busy}
        disabled={busy}
        accessibilityHint={paused ? undefined : DISCLOSURE.opensSettingsHint}
        onPress={() => void onContinue()}
        testID="sms-access-continue"
      />
      <AppButton label={DISCLOSURE.notNow} variant="text" onPress={close} testID="sms-access-not-now" />
    </>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom', 'left', 'right']} testID="sms-access-screen">
      <ModalHeader title={SMS_TITLE} onLeading={close} testID="sms-access-header" />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingHorizontal: layout.screenPadding }]}>
        <View style={[styles.inner, { maxWidth: layout.maxContentWidth }]}>
          {stillOff && !info ? (
            <View style={styles.gap}>
              <View ref={stillOffRef} accessible accessibilityLabel={DISCLOSURE.stillOff}>
                <Banner tone="warning" icon="alert-outline" message={DISCLOSURE.stillOff} live testID="sms-access-still-off" />
              </View>
              <AppButton
                label={DISCLOSURE.cantTurnOn}
                variant="text"
                expanded={helpOpen}
                onPress={() => setHelpOpen((v) => !v)}
                style={styles.linkButton}
                testID="sms-access-help-toggle"
              />
              {helpOpen ? (
                <View style={styles.help} testID="sms-access-help">
                  <AppText variant="small" color="textSecondary">
                    {DISCLOSURE.restrictedHelp}
                  </AppText>
                  <AppButton
                    label={DISCLOSURE.openAppInfo}
                    variant="text"
                    accessibilityHint={DISCLOSURE.opensSettingsHint}
                    onPress={() => {
                      if (!openAppInfo()) snackbar.show(SNACKBAR.couldNotOpen);
                    }}
                    style={styles.linkButton}
                    testID="sms-access-open-app-info"
                  />
                </View>
              ) : null}
            </View>
          ) : null}
          {openFailed ? (
            <Banner tone="danger" icon="alert-circle-outline" message={DISCLOSURE.couldNotOpen} live testID="sms-access-open-failed" />
          ) : null}

          <AppText variant="display" accessibilityRole="header" testID="sms-access-title">
            {info ? DISCLOSURE.infoTitle : DISCLOSURE.title}
          </AppText>
          {info ? null : (
            <AppText color="textSecondary" testID="sms-access-intro">
              {DISCLOSURE.intro}
            </AppText>
          )}
          {DISCLOSURE_POINTS.map((point) => (
            <PrivacyPoint key={point.heading} icon={point.icon} heading={point.heading} text={point.text} />
          ))}
          <Banner tone="neutral" icon="information-outline" message={DISCLOSURE.olderTexts} testID="sms-access-older" />
          {info ? null : paused ? (
            <Banner icon="information-outline" message={DISCLOSURE.paused} testID="sms-access-paused" />
          ) : (
            <Banner icon="shield-check-outline" message={DISCLOSURE.next} testID="sms-access-next" />
          )}
          {footerInline ? <View style={styles.inlineFooter}>{buttons}</View> : null}
        </View>
      </ScrollView>
      {footerInline ? null : (
        <View style={styles.footerWrap}>
          <View style={[styles.footer, { maxWidth: layout.maxContentWidth, paddingHorizontal: layout.screenPadding }]}>{buttons}</View>
        </View>
      )}
      {turnOff.dialog}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flexGrow: 1, paddingTop: 16, paddingBottom: 24, alignItems: 'center' },
  inner: { width: '100%', gap: 20 },
  gap: { gap: 4 },
  help: { gap: 4 },
  linkButton: { alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 48 },
  inlineFooter: { gap: 8, paddingTop: 8 },
  footerWrap: { alignItems: 'center', width: '100%' },
  footer: { width: '100%', paddingTop: 12, paddingBottom: 16, gap: 8 },
});
