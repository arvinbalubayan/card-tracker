import { usePreventRemove, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppDialog } from '../../../components/AppDialog';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useTheme } from '../../../hooks/useTheme';
import type { AppStackNavigation, AppStackParamList } from '../../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { useCards } from '../../cards/useCards';
import { noticeAfterSubscriptionFormSave } from '../../reminders/permission';
import { useReminderPermission } from '../../reminders/useReminderPermission';
import { SubscriptionForm } from '../components/SubscriptionForm';
import { addSubscription, deleteSubscription, loadSubscriptionForm, updateSubscription } from '../ledgerService';
import { ledgerChanged } from '../ledgerSlice';
import { initialSubscriptionValues, type SubscriptionFormValues } from '../subscriptionFormState';
import type { Subscription, SubscriptionInput } from '../types';

interface Loaded {
  subscription?: Subscription;
  existing: Subscription[];
  chargeCount: number;
  initial: SubscriptionFormValues;
}

/** Add by hand or edit a subscription (5.8). Opened as a modal above the tabs. */
export function SubscriptionFormScreen() {
  const navigation = useNavigation<AppStackNavigation>();
  const route = useRoute<RouteProp<AppStackParamList, 'SubscriptionForm'>>();
  const params = route.params;
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const { colors } = useTheme();
  const { cards } = useCards();
  const settings = useAppSelector((s) => s.settings);
  const permission = useReminderPermission();
  const editId = params.mode === 'edit' ? params.subscriptionId : undefined;

  // Read once when the form opens, so a later change can't reset what the user is typing.
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [discardAction, setDiscardAction] = useState<Parameters<typeof navigation.dispatch>[0] | null>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { existing, subscription, chargeCount } = await loadSubscriptionForm(editId);
        if (editId) {
          if (!subscription) {
            if (active) setMissing(true);
            return;
          }
          if (active) setLoaded({ subscription, existing, chargeCount, initial: initialSubscriptionValues({ subscription }) });
        } else if (params.mode === 'add' && active) {
          setLoaded({
            existing,
            chargeCount: 0,
            initial: initialSubscriptionValues({ prefill: params.prefill, cardId: params.cardId }),
          });
        }
      } catch {
        if (active) setMissing(true);
      }
    })();
    return () => {
      active = false;
    };
    // Read once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (missing) navigation.goBack();
  }, [missing, navigation]);

  usePreventRemove(dirty && !closing, ({ data }) => setDiscardAction(data.action));

  useEffect(() => {
    if (closing) navigation.goBack();
  }, [closing, navigation]);

  const onSubmit = useCallback(
    async (input: SubscriptionInput) => {
      const saved = editId ? await updateSubscription(editId, input) : await addSubscription(input);
      const base = editId ? 'Changes saved.' : `${input.serviceName} added.`;
      dispatch(ledgerChanged());
      setClosing(true);
      // F7: the automatic ask, once, over the screen the user returns to. The snackbar follows it.
      // A Reminder changed to a day value is an explicit ask too (N2).
      const before = loaded?.subscription?.reminderLeadDays ?? null;
      const lead = saved.reminderLeadDays;
      const overrideRaised = lead !== null && lead > 0 && lead !== before;
      void noticeAfterSubscriptionFormSave(saved, base, settings, dispatch, overrideRaised)
        .catch(() => base)
        .then(snackbar.show);
    },
    [dispatch, editId, loaded, settings, snackbar],
  );

  const onDelete = useCallback(async () => {
    if (!editId) return;
    await deleteSubscription(editId);
    snackbar.show('Subscription deleted.');
    // The detail screen underneath sees it is gone and goes back to its list.
    dispatch(ledgerChanged());
    setClosing(true);
  }, [dispatch, editId, snackbar]);

  if (!loaded) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} accessibilityLabel="Loading" />
      </View>
    );
  }

  return (
    <>
      <SubscriptionForm
        mode={params.mode}
        initial={loaded.initial}
        subscription={loaded.subscription}
        cards={cards}
        existing={loaded.existing}
        chargeCount={loaded.chargeCount}
        prefilled={params.mode === 'add' && params.prefill !== undefined}
        onSubmit={onSubmit}
        onDelete={editId ? onDelete : undefined}
        onCancel={() => navigation.goBack()}
        onDirtyChange={setDirty}
        onAddCard={() => navigation.navigate('CardForm', { mode: 'add' })}
        reminderDefaultDays={settings.renewalLeadDays}
        notificationsBlocked={permission.state === 'blocked' || permission.state === 'channelOff'}
      />
      <AppDialog
        visible={discardAction !== null}
        testID="subscription-discard-dialog"
        title="Discard changes?"
        body={params.mode === 'add' ? "This subscription won't be saved." : "Your changes to this subscription won't be saved."}
        cancel={{ label: 'Keep editing', onPress: () => setDiscardAction(null), testID: 'subscription-discard-keep' }}
        confirm={{
          label: 'Discard',
          variant: 'danger',
          testID: 'subscription-discard-confirm',
          onPress: () => {
            const action = discardAction;
            setDiscardAction(null);
            if (action) navigation.dispatch(action);
          },
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
