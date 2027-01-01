import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppDialog } from '../../../components/AppDialog';
import { AppText } from '../../../components/AppText';
import { DetailGroup, DetailRow } from '../../../components/DetailRow';
import { Icon } from '../../../components/Icon';
import { Pill } from '../../../components/Pill';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useTheme } from '../../../hooks/useTheme';
import type { AppStackParamList } from '../../../navigation/types';
import { useAppDispatch } from '../../../store/hooks';
import { cardLabel, cardLabelA11y } from '../../../utils/a11y';
import { formatLongDate, formatNextCharge, formatShortDate } from '../../../utils/dates';
import { CYCLE_LABELS, CYCLE_SUFFIX, formatMoney, formatMoneyA11y } from '../../../utils/money';
import { displayHostname } from '../../../utils/url';
import { CardPickerSheet } from '../../cards/components/CardPickerSheet';
import { useCards } from '../../cards/useCards';
import { ReminderRow } from '../../reminders/components/ReminderRow';
import { ChargeActions } from '../components/ChargeActions';
import { ChargeRow } from '../components/ChargeRow';
import { ServiceAvatar } from '../components/ServiceAvatar';
import { loadSubscriptionDetail, setSubscriptionCard } from '../ledgerService';
import { ledgerChanged } from '../ledgerSlice';
import type { Charge } from '../types';
import { useLedgerQuery } from '../useLedgerQuery';

type DetailParams = { SubscriptionDetail: { subscriptionId: string } };
type DetailNavigation = NativeStackNavigationProp<DetailParams & AppStackParamList>;

/** Subscription detail (5.7): fields, Manage subscription, charge history (AC13, AC15, AC22). */
export function SubscriptionDetailScreen() {
  const navigation = useNavigation<DetailNavigation>();
  const route = useRoute<RouteProp<DetailParams, 'SubscriptionDetail'>>();
  const { subscriptionId } = route.params;
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const { colors, radius } = useTheme();
  const { cards } = useCards();
  const query = useLedgerQuery(() => loadSubscriptionDetail(subscriptionId), [subscriptionId]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [actionCharge, setActionCharge] = useState<Charge | null>(null);
  const leaving = useRef(false);

  const subscription = query.data?.subscription ?? null;
  const charges = query.data?.charges ?? [];
  const card = subscription?.cardId ? (cards.find((c) => c.id === subscription.cardId) ?? null) : null;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: subscription?.serviceName ?? '',
      headerRight: subscription
        ? () => (
            <Pressable
              onPress={() => navigation.navigate('SubscriptionForm', { mode: 'edit', subscriptionId })}
              accessibilityRole="button"
              accessibilityLabel="Edit"
              hitSlop={8}
              style={styles.headerButton}
              testID="edit-subscription"
            >
              <AppText variant="bodyStrong" color="primary">
                Edit
              </AppText>
            </Pressable>
          )
        : undefined,
    });
  }, [navigation, subscription, subscriptionId]);

  // Deleted (here or elsewhere): back to the list.
  useEffect(() => {
    if (query.status === 'ready' && !subscription && !leaving.current) {
      leaving.current = true;
      navigation.goBack();
    }
  }, [navigation, query.status, subscription]);

  if (!subscription) {
    if (query.status === 'error') {
      return (
        <ScreenContainer edges={['left', 'right']}>
          <AppText color="danger" align="center" style={styles.error}>
            {"We couldn't load this subscription."}
          </AppText>
          <AppButton label="Try again" onPress={query.reload} />
        </ScreenContainer>
      );
    }
    return null;
  }

  const cancelled = subscription.status === 'cancelled';
  const amount =
    subscription.amountMinor !== null && subscription.currency
      ? `${formatMoney(subscription.amountMinor, subscription.currency)}${subscription.cycle ? ` ${CYCLE_SUFFIX[subscription.cycle]}` : ''}`
      : null;
  const amountA11y =
    subscription.amountMinor !== null && subscription.currency
      ? `${formatMoneyA11y(subscription.amountMinor, subscription.currency)}${subscription.cycle ? ` ${CYCLE_LABELS[subscription.cycle].toLowerCase()}` : ''}`
      : undefined;
  const host = subscription.manageUrl ? displayHostname(subscription.manageUrl) : null;

  async function openManage() {
    setConfirmOpen(false);
    if (!subscription?.manageUrl || !host) return;
    try {
      await Linking.openURL(subscription.manageUrl);
    } catch {
      snackbar.show('No browser found to open this link.');
    }
  }

  async function chooseCard(cardId: string | null) {
    setPickerOpen(false);
    if (!subscription || !cardId) return;
    try {
      await setSubscriptionCard(subscription, cardId);
      dispatch(ledgerChanged());
      const picked = cards.find((c) => c.id === cardId);
      snackbar.show(`Moved to ${picked?.nickname ?? 'the card'}. ${subscription.serviceName} receipts without card digits will go there too.`);
    } catch {
      snackbar.show("That didn't work. Please try again.");
    }
  }

  let nextValue: string;
  let nextSub: string | undefined;
  if (cancelled) {
    nextValue = '—';
    nextSub = 'Not counted in your monthly total';
  } else if (subscription.nextChargeDate) {
    nextValue = formatShortDate(subscription.nextChargeDate);
    const relative = formatNextCharge(subscription.nextChargeDate);
    nextSub = relative !== nextValue ? relative : undefined;
  } else {
    nextValue = 'Not set';
  }

  return (
    <ScreenContainer scroll edges={['left', 'right']} testID="subscription-detail-screen">
      <View style={styles.hero}>
        <ServiceAvatar name={subscription.serviceName} size={56} />
        <View style={styles.heroText}>
          <AppText variant="title" accessibilityRole="header">
            {subscription.serviceName}
          </AppText>
          {amount ? (
            <AppText variant="heading" accessibilityLabel={amountA11y} testID="detail-amount">
              {amount}
            </AppText>
          ) : null}
          <Pill label={cancelled ? 'Cancelled' : 'Active'} tone={cancelled ? 'neutral' : 'primary'} testID="status-pill" />
        </View>
      </View>

      <DetailGroup testID="subscription-fields">
        <DetailRow
          label="Next charge"
          value={nextValue}
          muted={!cancelled && !subscription.nextChargeDate}
          sub={nextSub}
          a11yLabel={
            cancelled
              ? 'Next charge, none, not counted in your monthly total'
              : subscription.nextChargeDate
                ? `Next charge, ${formatLongDate(subscription.nextChargeDate)}`
                : 'Next charge, not set'
          }
        />
        <DetailRow
          label="Card"
          value={cardLabel(card)}
          a11yLabel={`Card, ${cardLabelA11y(card)}`}
          valueNode={
            card ? undefined : (
              <View style={styles.unassigned}>
                <Icon name="alert-circle-outline" size={16} color={colors.warning} />
                <AppText variant="bodyStrong" color="warning">
                  Unassigned
                </AppText>
              </View>
            )
          }
          action={
            card ? undefined : (
              <AppButton label="Choose card" variant="text" onPress={() => setPickerOpen(true)} testID="choose-card" />
            )
          }
        />
        <DetailRow label="Billing" value={subscription.cycle ? CYCLE_LABELS[subscription.cycle] : 'Not set'} muted={!subscription.cycle} />
        <ReminderRow subscription={subscription} />
        <DetailRow label="Added" value={formatShortDate(subscription.createdAt)} />
        <DetailRow label="From" value={subscription.origin === 'manual' ? 'Added by hand' : 'Receipts'} />
        {!host ? <DetailRow label="Manage link" value="Not set" muted sub="Add one with Edit" /> : null}
      </DetailGroup>

      {host ? (
        <View style={styles.manage}>
          <AppButton
            label="Manage subscription"
            icon="open-in-new"
            variant="secondary"
            accessibilityLabel={`Manage subscription, opens ${host} in your browser`}
            onPress={() => setConfirmOpen(true)}
            testID="manage-subscription"
          />
          <AppText variant="caption" color="textMuted" align="center" style={styles.host}>
            {host}
          </AppText>
        </View>
      ) : null}

      <AppText variant="caption" color="textSecondary" style={styles.section} accessibilityRole="header">
        Charge history
      </AppText>
      {charges.length === 0 ? (
        <AppText color="textSecondary" testID="no-charges">
          {`No charges recorded yet. They'll show here when you share or paste a ${subscription.serviceName} receipt.`}
        </AppText>
      ) : (
        <View style={[styles.group, { backgroundColor: colors.surface, borderRadius: radius.md }]} testID="charge-history">
          {charges.map((charge, i) => (
            <Fragment key={charge.id}>
              {i > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
              <ChargeRow
                charge={charge}
                showMerchant={false}
                onPress={() => setActionCharge(charge)}
                testID={`charge-row-${charge.id}`}
              />
            </Fragment>
          ))}
        </View>
      )}

      <AppDialog
        visible={confirmOpen}
        testID="manage-dialog"
        title={`Open ${host ?? ''}?`}
        body={`This opens the ${subscription.serviceName} website in your browser so you can change or cancel your plan. Card Tracker doesn't send anything to the site.`}
        cancel={{ label: 'Cancel', onPress: () => setConfirmOpen(false), testID: 'manage-cancel' }}
        confirm={{ label: 'Open', onPress: () => void openManage(), testID: 'manage-open' }}
      />
      <CardPickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        cards={cards}
        selectedId={subscription.cardId}
        onSelect={(id) => void chooseCard(id)}
        onAddCard={() => {
          setPickerOpen(false);
          navigation.navigate('CardForm', { mode: 'add' });
        }}
      />
      <ChargeActions charge={actionCharge} onClose={() => setActionCharge(null)} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  hero: { flexDirection: 'row', gap: 16, paddingVertical: 16, alignItems: 'flex-start' },
  heroText: { flex: 1, gap: 4 },
  unassigned: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  manage: { marginTop: 16 },
  host: { marginTop: 6 },
  section: { textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  group: { overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  error: { marginVertical: 24 },
});
