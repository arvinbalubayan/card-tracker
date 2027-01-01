import { useNavigation } from '@react-navigation/native';
import { Fragment, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, Pressable, ScrollView, StyleSheet, View, type TextInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionSheet } from '../../../components/ActionSheet';
import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { CountBadge } from '../../../components/CountBadge';
import { EmptyState } from '../../../components/EmptyState';
import { Fab } from '../../../components/Fab';
import { Icon } from '../../../components/Icon';
import { SkeletonRow } from '../../../components/SkeletonRow';
import { useTheme } from '../../../hooks/useTheme';
import type { SubscriptionsNavigation } from '../../../navigation/types';
import { monthlyTotals } from '../../../utils/money';
import { useCards } from '../../cards/useCards';
import { SmsAccessBanner } from '../../smsAccess/components/SmsAccessBanner';
import { EMPTY_BODY_SMS_ON } from '../../smsAccess/copy';
import { useSmsAccessStatus } from '../../smsAccess/useSmsAccessStatus';
import { MonthlyTotals } from '../components/MonthlyTotals';
import { SubscriptionRow } from '../components/SubscriptionRow';
import { loadOverview } from '../ledgerService';
import { sortActive, sortCancelled } from '../sorting';
import { useLedgerQuery } from '../useLedgerQuery';

export const EMPTY_BODY =
  "Share a bank text or receipt to Card Tracker, or paste one here. It's read on this phone and the text isn't saved.";

const HINTS = ['Open the text or email.', 'Tap Share, then Card Tracker.', 'Check the details and tap Save.'];

/** The Subscriptions tab (5.1): every subscription, monthly totals per currency, Unassigned (AC11, AC16). */
export function SubscriptionsListScreen() {
  const navigation = useNavigation<SubscriptionsNavigation>();
  const { colors, radius, layout } = useTheme();
  const { cards } = useCards();
  const query = useLedgerQuery(() => loadOverview(), []);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);
  const titleRef = useRef<TextInstance>(null);
  const smsOn = useSmsAccessStatus().status === 'on';

  const data = query.data;
  const active = useMemo(() => sortActive(data?.subscriptions ?? []), [data]);
  const cancelled = useMemo(() => sortCancelled(data?.subscriptions ?? []), [data]);
  const totals = useMemo(() => monthlyTotals(active), [active]);
  const cardById = (id: string | null) => (id ? (cards.find((c) => c.id === id) ?? null) : null);
  const unassignedCount = data?.unassignedCount ?? 0;

  const openPaste = () => {
    setSheetOpen(false);
    navigation.navigate('PasteReceipt');
  };
  const openManual = () => {
    setSheetOpen(false);
    navigation.navigate('SubscriptionForm', { mode: 'add' });
  };
  const openCharge = () => {
    setSheetOpen(false);
    navigation.navigate('ChargeForm', { mode: 'add' });
  };

  const header = (
    <View style={styles.header}>
      <AppText ref={titleRef} variant="title" accessibilityRole="header">
        Subscriptions
      </AppText>
      {data && active.length > 0 ? (
        <AppText variant="small" color="textSecondary">
          {`${active.length} active`}
        </AppText>
      ) : null}
    </View>
  );

  const unassignedRow =
    unassignedCount > 0 ? (
      <Pressable
        testID="unassigned-row"
        onPress={() => navigation.navigate('Unassigned')}
        accessibilityRole="button"
        accessibilityLabel={`Unassigned, ${unassignedCount} to sort out. Charges that didn't match a card.`}
        style={({ pressed }) => [
          styles.unassigned,
          { backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.md },
        ]}
      >
        <Icon name="tray-alert" color={colors.warning} />
        <View style={styles.flex}>
          <AppText>Unassigned</AppText>
          <AppText variant="small" color="textSecondary">
            {"Charges that didn't match a card"}
          </AppText>
        </View>
        <CountBadge count={unassignedCount} testID="unassigned-count" />
        <Icon name="chevron-right" color={colors.textSecondary} />
      </Pressable>
    ) : null;

  let body: React.ReactNode;
  if (query.status === 'error' && !data) {
    body = (
      <EmptyState
        testID="subscriptions-error"
        icon="alert-circle-outline"
        title="We couldn't open your subscriptions"
        body="Something went wrong reading the secure storage on this phone."
        action={<AppButton label="Try again" onPress={query.reload} testID="subscriptions-retry" />}
      />
    );
  } else if (!data) {
    body = (
      <View style={styles.skeletons} accessible accessibilityLabel="Loading subscriptions">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </View>
    );
  } else if (active.length === 0 && cancelled.length === 0) {
    body = (
      <EmptyState
        testID="subscriptions-empty"
        icon="repeat"
        title="No subscriptions yet"
        body={smsOn ? EMPTY_BODY_SMS_ON : EMPTY_BODY}
        action={
          <View style={styles.emptyActions}>
            <View style={styles.hints}>
              {HINTS.map((hint, i) => (
                <AppText key={hint} variant="small" color="textSecondary">{`${i + 1}. ${hint}`}</AppText>
              ))}
            </View>
            <AppButton label="Paste receipt" onPress={openPaste} testID="empty-paste" />
            <AppButton label="Add by hand" variant="secondary" onPress={openManual} testID="empty-manual" />
          </View>
        }
      />
    );
  } else {
    body = (
      <>
        {active.length > 0 ? (
          <>
            <AppText variant="caption" color="textSecondary" style={styles.section} accessibilityRole="header">
              Monthly total
            </AppText>
            <MonthlyTotals totals={totals} />
            <AppText variant="caption" color="textMuted" style={styles.note}>
              {"Yearly and weekly plans are counted as a monthly average. Currencies aren't added together."}
            </AppText>
            <AppText variant="caption" color="textSecondary" style={styles.section} accessibilityRole="header">
              Upcoming
            </AppText>
            <View style={[styles.group, { backgroundColor: colors.surface, borderRadius: radius.md }]} testID="subscription-list">
              {active.map((sub, i) => (
                <Fragment key={sub.id}>
                  {i > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
                  <SubscriptionRow
                    subscription={sub}
                    card={cardById(sub.cardId)}
                    testID={`subscription-row-${sub.id}`}
                    onPress={() => navigation.navigate('SubscriptionDetail', { subscriptionId: sub.id })}
                  />
                </Fragment>
              ))}
            </View>
          </>
        ) : (
          <AppText color="textSecondary" style={styles.section} testID="no-active">
            No active subscriptions.
          </AppText>
        )}
        {cancelled.length > 0 ? (
          <View style={styles.cancelledBlock}>
            <Pressable
              testID="toggle-cancelled"
              onPress={() => setShowCancelled((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showCancelled }}
              accessibilityLabel={showCancelled ? 'Hide cancelled' : `Show cancelled (${cancelled.length})`}
              style={[styles.disclosure, { backgroundColor: colors.surface, borderRadius: radius.md }]}
            >
              <AppText style={styles.flex}>{showCancelled ? 'Hide cancelled' : `Show cancelled (${cancelled.length})`}</AppText>
              <Icon name={showCancelled ? 'chevron-up' : 'chevron-down'} color={colors.textSecondary} />
            </Pressable>
            {showCancelled ? (
              <View style={[styles.group, { backgroundColor: colors.surface, borderRadius: radius.md }]}>
                {cancelled.map((sub, i) => (
                  <Fragment key={sub.id}>
                    {i > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
                    <SubscriptionRow
                      subscription={sub}
                      card={cardById(sub.cardId)}
                      testID={`subscription-row-${sub.id}`}
                      onPress={() => navigation.navigate('SubscriptionDetail', { subscriptionId: sub.id })}
                    />
                  </Fragment>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </>
    );
  }

  const showFab = data !== undefined && (active.length > 0 || cancelled.length > 0);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.root, { backgroundColor: colors.background }]} testID="subscriptions-screen">
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { maxWidth: layout.maxContentWidth, paddingHorizontal: layout.screenPadding, paddingBottom: layout.fabSpace + 16 },
        ]}
      >
        {header}
        {/* Bank SMS offer (5.3): only once the data is loaded, not over the skeleton or the error. */}
        {data ? (
          <SmsAccessBanner
            onTurnOn={() => navigation.navigate('SmsAccess', { mode: 'setup', from: 'banner' })}
            onHidden={() => {
              const node = titleRef.current ? findNodeHandle(titleRef.current) : null;
              if (node) AccessibilityInfo.setAccessibilityFocus(node);
            }}
          />
        ) : null}
        {unassignedRow}
        {body}
      </ScrollView>
      {showFab ? (
        <View style={[styles.fabWrap, { left: layout.screenPadding, right: layout.screenPadding }]} pointerEvents="box-none">
          <Fab label="Add" accessibilityLabel="Add a subscription or charge" onPress={() => setSheetOpen(true)} testID="add-subscription-fab" />
        </View>
      ) : null}
      <ActionSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Add"
        testID="add-sheet"
        note="Tip: you can also share a text to Card Tracker from Messages."
        items={[
          {
            key: 'paste',
            label: 'Paste receipt',
            subLabel: 'Read a receipt or bank text you copied',
            icon: 'content-paste',
            onPress: openPaste,
            testID: 'add-paste',
          },
          {
            key: 'manual',
            label: 'Add a subscription by hand',
            subLabel: 'A plan that renews, like Netflix',
            icon: 'pencil-outline',
            onPress: openManual,
            testID: 'add-manual',
          },
          {
            key: 'charge',
            label: 'Add a one-time charge',
            subLabel: 'A single purchase, like groceries',
            icon: 'receipt-text-plus-outline',
            onPress: openCharge,
            testID: 'add-charge',
          },
        ]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { width: '100%', alignSelf: 'center', flexGrow: 1 },
  header: { paddingTop: 16, paddingBottom: 16, gap: 4 },
  unassigned: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 8 },
  flex: { flex: 1 },
  section: { textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 16, marginBottom: 8, marginLeft: 4 },
  note: { marginTop: 8, marginHorizontal: 4 },
  group: { overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
  skeletons: { gap: 12 },
  emptyActions: { gap: 8 },
  hints: { gap: 4, marginBottom: 12 },
  cancelledBlock: { marginTop: 16, gap: 8 },
  disclosure: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  fabWrap: { position: 'absolute', bottom: 0, height: 88 },
});
