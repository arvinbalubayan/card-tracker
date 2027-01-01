import { usePreventRemove, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { getRepositories } from '../../../api/db';
import { AppDialog } from '../../../components/AppDialog';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useTheme } from '../../../hooks/useTheme';
import type { AppStackNavigation, AppStackParamList } from '../../../navigation/types';
import { useAppDispatch, useAppStore } from '../../../store/hooks';
import { useCards } from '../../cards/useCards';
import { noticeForSavedSubscription } from '../../reminders/permission';
import { CHARGE_FORM, CHARGE_SAVED } from '../chargeCopy';
import { initialChargeValues, type ChargeFormValues } from '../chargeFormState';
import { ChargeForm } from '../components/ChargeForm';
import {
  addCharge,
  deleteCharge,
  editCharge,
  findActiveSubscription,
  findPossibleDuplicate,
  loadChargeForm,
  type AddChargeOutcome,
  type ChargeInput,
} from '../ledgerService';
import { ledgerChanged } from '../ledgerSlice';
import type { Charge, Subscription } from '../types';

interface Loaded {
  charge?: Charge;
  subscription: Subscription | null;
  newest: boolean;
  initial: ChargeFormValues;
}

/** Add a one-time charge by hand, or edit a charge (5.3). A modal above the tabs. */
export function ChargeFormScreen() {
  const navigation = useNavigation<AppStackNavigation>();
  const route = useRoute<RouteProp<AppStackParamList, 'ChargeForm'>>();
  const params = route.params;
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const snackbar = useSnackbar();
  const { colors } = useTheme();
  const { cards } = useCards();
  const editId = params.mode === 'edit' ? params.chargeId : undefined;

  const [loaded, setLoaded] = useState<Loaded | null>(() =>
    editId
      ? null
      : {
          subscription: null,
          newest: false,
          initial: initialChargeValues({ cardId: params.mode === 'add' ? (params.cardId ?? null) : null }),
        },
  );
  const [missing, setMissing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [discardAction, setDiscardAction] = useState<Parameters<typeof navigation.dispatch>[0] | null>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    let active = true;
    if (!editId) return;
    void loadChargeForm(editId)
      .then(({ charge, subscription, newest }) => {
        if (!active) return;
        if (!charge) setMissing(true);
        else setLoaded({ charge, subscription, newest, initial: initialChargeValues({ charge }) });
      })
      .catch(() => {
        if (active) setMissing(true);
      });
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

  const nickname = useCallback((id: string | null) => (id ? cards.find((c) => c.id === id)?.nickname : undefined), [cards]);

  const addedMessage = useCallback(
    async (outcome: AddChargeOutcome): Promise<string> => {
      if (outcome.kind === 'oneTime') {
        const name = nickname(outcome.cardId);
        return name ? CHARGE_SAVED.toCard(name) : CHARGE_SAVED.unassigned;
      }
      const subscription = await getRepositories()
        .then((r) => r.subscriptions.get(outcome.subscriptionId))
        .catch(() => null);
      const service = subscription?.serviceName ?? '';
      return outcome.kind === 'joined' ? CHARGE_SAVED.joined(service) : CHARGE_SAVED.created(service, outcome.cycle);
    },
    [nickname],
  );

  const onSubmit = useCallback(
    async (input: ChargeInput) => {
      if (editId) {
        const outcome = await editCharge(editId, input);
        dispatch(ledgerChanged());
        setClosing(true);
        const service = loaded?.subscription?.serviceName ?? input.merchant;
        let message: string = CHARGE_SAVED.edited;
        if (outcome.moved) message = CHARGE_SAVED.moved(nickname(input.cardId) ?? 'the card');
        else if (outcome.subscriptionUpdated) message = CHARGE_SAVED.editedSubscription(service);
        else if (outcome.unconfirmed) message = CHARGE_SAVED.editedUnconfirmed;
        snackbar.show(message);
        return;
      }
      const outcome = await addCharge(input);
      dispatch(ledgerChanged());
      setClosing(true);
      const message = await addedMessage(outcome);
      if (outcome.kind === 'oneTime') {
        snackbar.show(message);
        return;
      }
      // F7: a joined or new subscription that gets a reminder can bring the automatic ask.
      void noticeForSavedSubscription(outcome.subscriptionId, message, store.getState().settings, dispatch)
        .catch(() => message)
        .then(snackbar.show);
    },
    [addedMessage, dispatch, editId, loaded, nickname, snackbar, store],
  );

  const onDelete = useCallback(async () => {
    if (!editId) return;
    await deleteCharge(editId);
    dispatch(ledgerChanged());
    snackbar.show(CHARGE_SAVED.deleted);
    setClosing(true);
  }, [dispatch, editId, snackbar]);

  const serviceKey = loaded?.subscription?.serviceKey;
  const hasSubscriptionOn = useCallback(
    async (cardId: string) => (serviceKey ? (await findActiveSubscription(serviceKey, cardId)) !== null : false),
    [serviceKey],
  );

  if (!loaded) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} accessibilityLabel="Loading" />
      </View>
    );
  }

  return (
    <>
      <ChargeForm
        mode={params.mode}
        initial={loaded.initial}
        charge={loaded.charge}
        subscription={loaded.subscription}
        newest={loaded.newest}
        cards={cards}
        findDuplicate={editId ? undefined : (input) => findPossibleDuplicate(input)}
        hasSubscriptionOn={hasSubscriptionOn}
        onSubmit={onSubmit}
        onDelete={editId ? onDelete : undefined}
        onCancel={() => navigation.goBack()}
        onDirtyChange={setDirty}
        onAddCard={() => navigation.navigate('CardForm', { mode: 'add' })}
      />
      <AppDialog
        visible={discardAction !== null}
        testID="charge-discard-dialog"
        title={CHARGE_FORM.discardTitle}
        body={params.mode === 'add' ? CHARGE_FORM.discardAdd : CHARGE_FORM.discardEdit}
        cancel={{ label: 'Keep editing', onPress: () => setDiscardAction(null), testID: 'charge-discard-keep' }}
        confirm={{
          label: 'Discard',
          variant: 'danger',
          testID: 'charge-discard-confirm',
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
