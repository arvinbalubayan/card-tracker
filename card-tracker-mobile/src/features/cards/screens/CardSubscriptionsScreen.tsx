import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { EmptyState } from '../../../components/EmptyState';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { SkeletonRow } from '../../../components/SkeletonRow';
import { getBrandLabel } from '../../../constants/cardBrands';
import { useTheme } from '../../../hooks/useTheme';
import type { CardsNavigation, CardsStackParamList } from '../../../navigation/types';
import { useAppSelector } from '../../../store/hooks';
import { spellDigits } from '../../../utils/a11y';
import { monthlyTotals } from '../../../utils/money';
import { ChargeActions } from '../../subscriptions/components/ChargeActions';
import { ChargeRow } from '../../subscriptions/components/ChargeRow';
import { MonthlyTotals } from '../../subscriptions/components/MonthlyTotals';
import { SubscriptionRow } from '../../subscriptions/components/SubscriptionRow';
import { loadCardLedger, RECENT_CHARGES_LIMIT } from '../../subscriptions/ledgerService';
import { sortActive, sortCancelled } from '../../subscriptions/sorting';
import type { Charge } from '../../subscriptions/types';
import { useLedgerQuery } from '../../subscriptions/useLedgerQuery';
import { selectCardById } from '../selectors';

/** Card → Recent subscriptions (5.6, AC12): the card's subscriptions, total and newest charges. */
export function CardSubscriptionsScreen() {
  const navigation = useNavigation<CardsNavigation>();
  const route = useRoute<RouteProp<CardsStackParamList, 'CardSubscriptions'>>();
  const { cardId } = route.params;
  const card = useAppSelector((s) => selectCardById(s, cardId));
  const { colors, radius } = useTheme();
  const query = useLedgerQuery(() => loadCardLedger(cardId), [cardId]);
  const [actionCharge, setActionCharge] = useState<Charge | null>(null);
  const leaving = useRef(false);

  const subscriptions = useMemo(() => {
    const list = query.data?.subscriptions ?? [];
    return [...sortActive(list), ...sortCancelled(list)];
  }, [query.data]);
  const totals = useMemo(() => monthlyTotals(sortActive(query.data?.subscriptions ?? [])), [query.data]);
  const charges = query.data?.charges ?? [];

  const addSubscription = () => navigation.navigate('SubscriptionForm', { mode: 'add', cardId });

  useLayoutEffect(() => {
    navigation.setOptions({
      title: card?.nickname ?? '',
      headerRight: card
        ? () => (
            <Pressable
              onPress={addSubscription}
              accessibilityRole="button"
              accessibilityLabel="Add a subscription to this card"
              hitSlop={8}
              style={styles.headerButton}
              testID="card-add-subscription"
            >
              <AppText variant="bodyStrong" color="primary">
                Add
              </AppText>
            </Pressable>
          )
        : undefined,
    });
    // addSubscription only depends on cardId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card, cardId, navigation]);

  // Card deleted while open: back (as CardDetail does).
  useEffect(() => {
    if (!card && !leaving.current) {
      leaving.current = true;
      navigation.goBack();
    }
  }, [card, navigation]);

  if (!card) return null;

  if (query.status === 'loading' && !query.data) {
    return (
      <ScreenContainer edges={['left', 'right']} testID="card-subscriptions-loading">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </ScreenContainer>
    );
  }

  if (query.status === 'error' && !query.data) {
    return (
      <ScreenContainer edges={['left', 'right']} testID="card-subscriptions-error">
        <AppText color="danger" align="center" style={styles.error}>
          {"We couldn't load this card's subscriptions."}
        </AppText>
        <AppButton label="Try again" onPress={query.reload} />
      </ScreenContainer>
    );
  }

  const cardLine = (
    <AppText
      variant="small"
      color="textSecondary"
      accessibilityLabel={`${getBrandLabel(card.brand)} ending in ${spellDigits(card.last4)}`}
    >
      {`${getBrandLabel(card.brand)} •••• ${card.last4}`}
    </AppText>
  );

  if (subscriptions.length === 0 && charges.length === 0) {
    return (
      <ScreenContainer edges={['left', 'right']} testID="card-subscriptions-screen">
        <View style={styles.top}>{cardLine}</View>
        <EmptyState
          icon="repeat"
          title="Nothing on this card yet"
          body={`Share or paste a bank text or receipt, and charges to •••• ${card.last4} will show here. The text is read on this phone and isn't saved.`}
          testID="card-subscriptions-empty"
          action={
            <View style={styles.emptyActions}>
              <AppButton label="Paste receipt" onPress={() => navigation.navigate('PasteReceipt')} testID="card-empty-paste" />
              <AppButton label="Add by hand" variant="secondary" onPress={addSubscription} testID="card-empty-manual" />
            </View>
          }
        />
      </ScreenContainer>
    );
  }

  const group = [styles.group, { backgroundColor: colors.surface, borderRadius: radius.md }];
  const divider = <View style={[styles.divider, { backgroundColor: colors.border }]} />;

  return (
    <ScreenContainer scroll edges={['left', 'right']} testID="card-subscriptions-screen">
      <View style={styles.top}>
        {cardLine}
        {totals.length > 0 ? <MonthlyTotals totals={totals} compact /> : null}
      </View>

      <AppText variant="caption" color="textSecondary" style={styles.section} accessibilityRole="header">
        {`Subscriptions (${subscriptions.length})`}
      </AppText>
      {subscriptions.length === 0 ? (
        <AppText color="textSecondary" testID="card-no-subscriptions">
          No subscriptions on this card yet.
        </AppText>
      ) : (
        <View style={group} testID="card-subscription-list">
          {subscriptions.map((s, i) => (
            <Fragment key={s.id}>
              {i > 0 ? divider : null}
              <SubscriptionRow
                subscription={s}
                card={card}
                showCard={false}
                onPress={() => navigation.navigate('SubscriptionDetail', { subscriptionId: s.id })}
                testID={`card-subscription-${s.id}`}
              />
            </Fragment>
          ))}
        </View>
      )}

      <AppText variant="caption" color="textSecondary" style={styles.section} accessibilityRole="header">
        Recent charges
      </AppText>
      {charges.length === 0 ? (
        <AppText color="textSecondary" testID="card-no-charges">
          No charges recorded yet.
        </AppText>
      ) : (
        <View style={group} testID="card-charge-list">
          {charges.map((c, i) => (
            <Fragment key={c.id}>
              {i > 0 ? divider : null}
              <ChargeRow charge={c} onPress={() => setActionCharge(c)} testID={`card-charge-${c.id}`} />
            </Fragment>
          ))}
        </View>
      )}
      {charges.length >= RECENT_CHARGES_LIMIT ? (
        <AppText variant="caption" color="textMuted" align="center" style={styles.limit} testID="card-charges-limit">
          {`Showing the ${RECENT_CHARGES_LIMIT} most recent charges.`}
        </AppText>
      ) : null}
      {charges.length > 0 ? (
        <AppButton
          label="See all charges"
          variant="text"
          accessibilityHint="Opens payment history for this card"
          // Insights AC17: Payment history filtered to this card, in the Insights tab.
          onPress={() =>
            navigation.navigate('InsightsTab', { screen: 'PaymentHistory', params: { filters: { cardId } }, initial: false })
          }
          testID="card-see-all-charges"
        />
      ) : null}

      <ChargeActions charge={actionCharge} onClose={() => setActionCharge(null)} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  top: { paddingTop: 16, gap: 4 },
  section: { textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  group: { overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  limit: { marginTop: 12 },
  error: { marginVertical: 24 },
  emptyActions: { gap: 8 },
});
