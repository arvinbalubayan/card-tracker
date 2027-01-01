import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { Banner } from '../../../components/Banner';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { saveSettings } from '../../settings/settingsSlice';
import { BANNER, SNACKBAR } from '../copy';
import { useSmsAccessStatus } from '../useSmsAccessStatus';

/**
 * The one-time Bank SMS offer on the Subscriptions tab (5.3, AC3). Shown on Android while Bank
 * SMS is off (or paused after a reset) and the banner hasn't been dismissed. "No thanks", or
 * Bank SMS being turned on by any route, hides it for good; Reset app data brings it back
 * (the flag is in the database).
 */
export function SmsAccessBanner({ onTurnOn, onHidden }: { onTurnOn: () => void; onHidden?: () => void }) {
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const dismissed = useAppSelector((s) => s.settings.smsBannerDismissed);
  const { status, refresh } = useSmsAccessStatus();

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  // Turned on another way (Settings, or access allowed before): never offer it again.
  useEffect(() => {
    if (status === 'on' && !dismissed) void dispatch(saveSettings({ smsBannerDismissed: true }));
  }, [status, dismissed, dispatch]);

  if (dismissed || (status !== 'off' && status !== 'paused')) return null;

  const noThanks = async () => {
    try {
      await dispatch(saveSettings({ smsBannerDismissed: true })).unwrap();
    } catch {
      snackbar.show(SNACKBAR.saveFailed);
      return;
    }
    onHidden?.();
    snackbar.show(SNACKBAR.bannerHidden);
  };

  return (
    <View style={styles.wrap}>
      <Banner tone="info" icon="message-text-outline" title={BANNER.title} message={BANNER.message} testID="sms-banner">
        <View style={styles.actions}>
          <AppButton
            label={BANNER.turnOn}
            variant="text"
            accessibilityLabel={BANNER.turnOnA11y}
            onPress={onTurnOn}
            style={styles.button}
            testID="sms-banner-turn-on"
          />
          <AppButton
            label={BANNER.noThanks}
            variant="text"
            accessibilityLabel={BANNER.noThanksA11y}
            onPress={() => void noThanks()}
            style={styles.button}
            testID="sms-banner-no-thanks"
          />
        </View>
      </Banner>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  button: { paddingHorizontal: 0, minHeight: 48 },
});
