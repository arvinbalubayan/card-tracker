import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useState } from 'react';

import { ActionSheet } from '../../../components/ActionSheet';
import { AppDialog } from '../../../components/AppDialog';
import { useSnackbar } from '../../../context/SnackbarContext';
import type { AppStackNavigation } from '../../../navigation/types';
import { useAppDispatch } from '../../../store/hooks';
import { formatShortDate } from '../../../utils/dates';
import { formatMoney } from '../../../utils/money';
import { CardPickerSheet } from '../../cards/components/CardPickerSheet';
import { confirmCharge } from '../../receipts/receiptService';
import { useCards } from '../../cards/useCards';
import { deleteCharge, moveCharge } from '../ledgerService';
import { ledgerChanged } from '../ledgerSlice';
import type { Charge } from '../types';

export const MOVE_FAILED = 'That didn\'t work. Please try again.';

/** AC19: a charge read from a Messages text only. */
export const CONFIRM_COPY = {
  label: 'Confirm charge',
  subLabel: 'Only if your bank shows this charge',
  done: 'Charge confirmed.',
} as const;

/** Insights AC5: Edit charge. */
export const EDIT_COPY = {
  label: 'Edit charge',
  subLabel: 'Merchant, amount, date or card',
} as const;

/**
 * Fixing one charge (AC22): "Move to another card" (remembered for the service, AC8) and
 * "Delete charge" (asks first). A charge read from a Messages text only also has "Confirm
 * charge" (AC19), after which it can join a subscription. Pass the charge to open the actions;
 * `onClose` clears it.
 */
export function ChargeActions({
  charge,
  onClose,
  showSubscriptionLink = false,
  subscriptionName,
}: {
  charge: Charge | null;
  onClose: () => void;
  /** Payment history only (Insights 5.4): "View subscription" for a subscription's charge. */
  showSubscriptionLink?: boolean;
  /** The sub-label of "View subscription". */
  subscriptionName?: string;
}) {
  const navigation = useNavigation<AppStackNavigation>();
  const stack = useNavigation<NativeStackNavigationProp<{ SubscriptionDetail: { subscriptionId: string } }>>();
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const { cards } = useCards();
  const [step, setStep] = useState<'menu' | 'move' | 'delete'>('menu');
  const [busy, setBusy] = useState(false);

  const close = () => {
    setStep('menu');
    setBusy(false);
    onClose();
  };

  async function move(cardId: string | null) {
    if (!charge || !cardId || busy) return;
    setBusy(true);
    try {
      await moveCharge(charge, cardId);
      dispatch(ledgerChanged());
      const card = cards.find((c) => c.id === cardId);
      snackbar.show(
        `Moved to ${card?.nickname ?? 'the card'}. ${charge.merchant} receipts without card digits will go there too.`,
      );
    } catch {
      snackbar.show(MOVE_FAILED);
    }
    close();
  }

  async function confirm() {
    if (!charge || busy) return;
    setBusy(true);
    try {
      await confirmCharge(charge.id);
      dispatch(ledgerChanged());
      snackbar.show(CONFIRM_COPY.done);
    } catch {
      snackbar.show(MOVE_FAILED);
    }
    close();
  }

  async function remove() {
    if (!charge || busy) return;
    setBusy(true);
    try {
      await deleteCharge(charge.id);
      dispatch(ledgerChanged());
      snackbar.show('Charge deleted.');
    } catch {
      snackbar.show(MOVE_FAILED);
    }
    close();
  }

  const visible = charge !== null;
  return (
    <>
      <ActionSheet
        visible={visible && step === 'menu'}
        onClose={close}
        title={charge ? `${charge.merchant}, ${formatMoney(charge.amountMinor, charge.currency)}` : ''}
        testID="charge-actions"
        items={[
          ...(charge?.reviewState === 'unconfirmed'
            ? [
                {
                  key: 'confirm',
                  label: CONFIRM_COPY.label,
                  subLabel: CONFIRM_COPY.subLabel,
                  icon: 'check-circle-outline' as const,
                  onPress: () => void confirm(),
                  testID: 'charge-confirm',
                },
              ]
            : []),
          {
            key: 'edit',
            label: EDIT_COPY.label,
            subLabel: EDIT_COPY.subLabel,
            icon: 'pencil-outline' as const,
            onPress: () => {
              const id = charge?.id;
              close();
              if (id) navigation.navigate('ChargeForm', { mode: 'edit', chargeId: id });
            },
            testID: 'charge-edit',
          },
          {
            key: 'move',
            label: 'Move to another card',
            subLabel: 'Later receipts from this service go there too',
            icon: 'swap-horizontal',
            onPress: () => setStep('move'),
            testID: 'charge-move',
          },
          ...(showSubscriptionLink && charge?.subscriptionId
            ? [
                {
                  key: 'subscription',
                  label: 'View subscription',
                  subLabel: subscriptionName,
                  icon: 'repeat' as const,
                  onPress: () => {
                    const id = charge.subscriptionId;
                    close();
                    // Pushed in the current stack (InsightsStack has SubscriptionDetail).
                    if (id) stack.push('SubscriptionDetail', { subscriptionId: id });
                  },
                  testID: 'charge-view-subscription',
                },
              ]
            : []),
          {
            key: 'delete',
            label: 'Delete charge',
            icon: 'delete-outline',
            tone: 'danger',
            onPress: () => setStep('delete'),
            testID: 'charge-delete',
          },
        ]}
      />
      <CardPickerSheet
        visible={visible && step === 'move'}
        onClose={close}
        cards={cards.filter((c) => c.id !== charge?.cardId)}
        selectedId={null}
        receiptLast4={charge?.cardLast4}
        onSelect={(id) => void move(id)}
        onAddCard={() => {
          close();
          navigation.navigate('CardForm', { mode: 'add' });
        }}
        testID="charge-move-picker"
      />
      <AppDialog
        visible={visible && step === 'delete'}
        testID="charge-delete-dialog"
        title="Delete this charge?"
        body={
          charge
            ? `${charge.merchant}, ${formatMoney(charge.amountMinor, charge.currency)} on ${formatShortDate(charge.chargedAt)}, will be deleted from this phone. This can't be undone.`
            : ''
        }
        cancel={{ label: 'Cancel', onPress: close, testID: 'charge-delete-cancel' }}
        confirm={{ label: 'Delete', variant: 'danger', loading: busy, onPress: () => void remove(), testID: 'charge-delete-confirm' }}
      />
    </>
  );
}
