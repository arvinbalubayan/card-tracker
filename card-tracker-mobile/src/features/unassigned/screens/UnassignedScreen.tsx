import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppDialog } from '../../../components/AppDialog';
import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import { EmptyState } from '../../../components/EmptyState';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { SkeletonRow } from '../../../components/SkeletonRow';
import { useSnackbar } from '../../../context/SnackbarContext';
import type { SubscriptionsNavigation } from '../../../navigation/types';
import { useAppDispatch } from '../../../store/hooks';
import { formatShortDate } from '../../../utils/dates';
import { formatMoney } from '../../../utils/money';
import { CardPickerSheet } from '../../cards/components/CardPickerSheet';
import { useCards } from '../../cards/useCards';
import {
  assignItem,
  dismissItem,
  listUnassignedItems,
  unassignedItemCharges,
  unassignedReason,
  type UnassignedItem as Item,
} from '../../subscriptions/ledgerService';
import { ledgerChanged } from '../../subscriptions/ledgerSlice';
import { useLedgerQuery } from '../../subscriptions/useLedgerQuery';
import { itemName, UnassignedItem } from '../components/UnassignedItem';

export const UNASSIGNED_FAILED = "That didn't work. Please try again.";

/** The Dismiss dialog's copy (5.9). */
export function dismissCopy(item: Item): { title: string; body: string } {
  if (item.kind === 'charge') {
    const c = item.charge;
    return {
      title: 'Dismiss this charge?',
      body: `${c.merchant}, ${formatMoney(c.amountMinor, c.currency)} on ${formatShortDate(c.chargedAt)}, will be deleted from this phone.`,
    };
  }
  const n = item.charges.length;
  const name = item.subscription.serviceName;
  return {
    title: n === 1 ? `Dismiss 1 ${name} charge?` : `Dismiss ${n} ${name} charges?`,
    body: `${n === 1 ? "It'll" : "They'll"} be deleted from this phone. The ${name} subscription stays in your list.`,
  };
}

/** The Unassigned inbox (5.9, AC8, AC16): charges with no card, to assign or dismiss. */
export function UnassignedScreen() {
  const navigation = useNavigation<SubscriptionsNavigation>();
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const { cards, status: cardsStatus } = useCards();
  const query = useLedgerQuery(() => listUnassignedItems(), []);
  const [assigning, setAssigning] = useState<Item | null>(null);
  const [dismissing, setDismissing] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);

  const items = query.data ?? [];

  async function assign(item: Item, cardId: string | null) {
    setAssigning(null);
    if (!cardId) return;
    setBusy(true);
    try {
      await assignItem(item, cardId);
      dispatch(ledgerChanged());
      const card = cards.find((c) => c.id === cardId);
      snackbar.show(`Moved to ${card?.nickname ?? 'the card'}. ${itemName(item)} receipts without card digits will go there too.`);
    } catch {
      snackbar.show(UNASSIGNED_FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function dismiss(item: Item) {
    setDismissing(null);
    setBusy(true);
    try {
      const count = await dismissItem(item);
      dispatch(ledgerChanged());
      snackbar.show(count === 1 ? 'Charge dismissed.' : `${count} charges dismissed.`);
    } catch {
      snackbar.show(UNASSIGNED_FAILED);
    } finally {
      setBusy(false);
    }
  }

  if (query.status === 'loading' && !query.data) {
    return (
      <ScreenContainer edges={['left', 'right']} testID="unassigned-loading">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </ScreenContainer>
    );
  }

  if (query.status === 'error' && !query.data) {
    return (
      <ScreenContainer edges={['left', 'right']} testID="unassigned-error">
        <AppText color="danger" align="center" style={styles.error}>
          {"We couldn't load unassigned charges."}
        </AppText>
        <AppButton label="Try again" onPress={query.reload} />
      </ScreenContainer>
    );
  }

  if (items.length === 0) {
    return (
      <ScreenContainer edges={['left', 'right']}>
        <EmptyState
          icon="check-all"
          title="All sorted"
          body="Every charge is on a card."
          testID="unassigned-empty"
          action={<AppButton label="Back to subscriptions" variant="secondary" onPress={() => navigation.goBack()} />}
        />
      </ScreenContainer>
    );
  }

  const dismissText = dismissing ? dismissCopy(dismissing) : null;
  const receiptLast4 = assigning ? (unassignedItemCharges(assigning).find((c) => c.cardLast4)?.cardLast4 ?? null) : null;

  return (
    <ScreenContainer scroll edges={['left', 'right']} testID="unassigned-screen">
      <AppText variant="small" color="textSecondary" style={styles.intro}>
        {"These charges didn't match any of your cards. Assign each one, or dismiss it."}
      </AppText>
      {cardsStatus === 'ready' && cards.length === 0 ? (
        <View style={styles.banner}>
          <Banner tone="neutral" icon="credit-card-plus-outline" message="Add a card to assign these charges." testID="unassigned-no-cards" />
        </View>
      ) : null}
      {items.map((item) => (
        <UnassignedItem
          key={item.key}
          item={item}
          reason={unassignedReason(item, cards)}
          disabled={busy}
          onAssign={() => setAssigning(item)}
          onDismiss={() => setDismissing(item)}
        />
      ))}

      <CardPickerSheet
        visible={assigning !== null}
        onClose={() => setAssigning(null)}
        cards={cards}
        selectedId={null}
        receiptLast4={receiptLast4}
        onSelect={(id) => {
          if (assigning) void assign(assigning, id);
        }}
        onAddCard={() => {
          setAssigning(null);
          navigation.navigate('CardForm', { mode: 'add' });
        }}
      />
      <AppDialog
        visible={dismissing !== null}
        testID="dismiss-dialog"
        title={dismissText?.title ?? ''}
        body={dismissText?.body ?? ''}
        cancel={{ label: 'Cancel', onPress: () => setDismissing(null), testID: 'dismiss-cancel' }}
        confirm={{
          label: 'Dismiss',
          variant: 'danger',
          testID: 'dismiss-confirm',
          onPress: () => {
            if (dismissing) void dismiss(dismissing);
          },
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  intro: { marginTop: 16, marginBottom: 16 },
  banner: { marginBottom: 16 },
  error: { marginVertical: 24 },
});
