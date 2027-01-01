import { useNavigation } from '@react-navigation/native';
import { Fragment, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, ScrollView, StyleSheet, View, type TextInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { EmptyState } from '../../../components/EmptyState';
import { Fab } from '../../../components/Fab';
import { SettingsRow } from '../../../components/SettingsRow';
import { SkeletonRow } from '../../../components/SkeletonRow';
import { getCardColor } from '../../../constants/cardColors';
import { useTheme } from '../../../hooks/useTheme';
import type { InsightsNavigation } from '../../../navigation/types';
import { cardLabel, cardLabelA11y } from '../../../utils/a11y';
import { formatMoneyA11y } from '../../../utils/money';
import { useCards } from '../../cards/useCards';
import { useLedgerQuery } from '../../subscriptions/useLedgerQuery';
import { BreakdownRow } from '../components/BreakdownRow';
import { CurrencyTotals } from '../components/CurrencyTotals';
import { MonthSwitcher } from '../components/MonthSwitcher';
import { UnconfirmedLine } from '../components/UnconfirmedLine';
import { chargeCount, INSIGHTS, monthLabel, spendingWord } from '../copy';
import { loadMonthSummary, sharePercent, type MonthSummary } from '../insightsService';
import { monthOf, type HistoryFilters, type MonthKey } from '../types';

function spokenShare(part: number, total: number, currency: string): string {
  const share = sharePercent(part, total);
  const percent = share.text === '<1%' ? 'less than 1 percent' : `${share.value} percent`;
  return `${percent} of this month's ${spendingWord(currency)} spending`;
}

/** The Insights tab (5.1, AC1, AC2): the month's confirmed spending per currency, per card and per merchant. */
export function InsightsScreen() {
  const navigation = useNavigation<InsightsNavigation>();
  const { colors, radius, layout } = useTheme();
  const { cards } = useCards();
  const current = monthOf(new Date());
  const [month, setMonth] = useState<MonthKey>(current);
  const labelRef = useRef<TextInstance>(null);
  const query = useLedgerQuery(() => loadMonthSummary(month), [month]);
  const data: MonthSummary | undefined = query.data?.month === month ? query.data : undefined;
  const label = monthLabel(month);

  const openHistory = (params?: { filters: HistoryFilters }) => navigation.navigate('PaymentHistory', params);
  const addCharge = () => navigation.navigate('ChargeForm', { mode: 'add' });

  const bounds = data?.bounds ?? query.data?.bounds ?? null;
  const canPrevious = bounds !== null && month > bounds.earliest;
  const canNext = bounds !== null && month < current;

  const backToThisMonth = () => {
    setMonth(current);
    const node = labelRef.current ? findNodeHandle(labelRef.current) : null;
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  };

  const switcher = (
    <View style={styles.switcher}>
      <MonthSwitcher ref={labelRef} month={month} canPrevious={canPrevious} canNext={canNext} onChange={setMonth} />
      {month !== current ? (
        <AppButton label={INSIGHTS.backToThisMonth} variant="text" onPress={backToThisMonth} testID="back-to-this-month" />
      ) : null}
    </View>
  );

  const historyRow = (
    <View style={[styles.navRow, { backgroundColor: colors.surface, borderRadius: radius.md }]}>
      <SettingsRow
        variant="navigate"
        icon="history"
        label={INSIGHTS.historyLabel}
        subLabel={INSIGHTS.historySub}
        onPress={() => openHistory()}
        testID="payment-history-row"
      />
    </View>
  );

  let body: React.ReactNode;
  let showFab = false;
  let showSwitcher = true;
  if (query.status === 'error' && !data) {
    body = (
      <EmptyState
        testID="insights-error"
        icon="alert-circle-outline"
        title={INSIGHTS.errorTitle}
        body={INSIGHTS.errorBody}
        action={<AppButton label={INSIGHTS.tryAgain} onPress={query.reload} testID="insights-retry" />}
      />
    );
  } else if (!data) {
    body = (
      <View style={styles.skeletons} accessible accessibilityLabel={INSIGHTS.loading(label)} testID="insights-loading">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </View>
    );
  } else if (data.bounds === null) {
    showSwitcher = false;
    body = (
      <EmptyState
        testID="insights-empty"
        icon="chart-box-outline"
        title={INSIGHTS.emptyTitle}
        body={INSIGHTS.emptyBody}
        action={<AppButton label={INSIGHTS.addCharge} onPress={addCharge} testID="insights-empty-add" />}
      />
    );
  } else if (data.totals.length === 0) {
    showFab = true;
    const only = data.unconfirmedCount > 0;
    body = (
      <>
        <EmptyState
          testID={only ? 'insights-only-unconfirmed' : 'insights-empty-month'}
          icon="calendar-blank-outline"
          title={only ? INSIGHTS.onlyUnconfirmedTitle(label) : INSIGHTS.emptyMonthTitle(label)}
          body={only ? INSIGHTS.onlyUnconfirmedBody : INSIGHTS.emptyMonthBody}
          action={
            only ? undefined : (
              <AppButton label={INSIGHTS.addCharge} variant="secondary" onPress={addCharge} testID="insights-month-add" />
            )
          }
        />
        {only ? (
          <UnconfirmedLine
            count={data.unconfirmedCount}
            onPress={() => openHistory({ filters: { status: 'unconfirmed', month } })}
          />
        ) : null}
        {historyRow}
      </>
    );
  } else {
    showFab = true;
    const totalFor = (currency: string) => data.totals.find((t) => t.currency === currency)?.totalMinor ?? 0;
    const multi = data.totals.length > 1;
    const group = [styles.group, { backgroundColor: colors.surface, borderRadius: radius.md }];
    const currencies = data.totals.map((t) => t.currency);
    body = (
      <>
        <AppText variant="caption" color="textSecondary" style={styles.section} accessibilityRole="header">
          {INSIGHTS.spent}
        </AppText>
        <CurrencyTotals totals={data.totals} />
        <AppText variant="caption" color="textMuted" style={styles.caption}>
          {INSIGHTS.caption(label)}
        </AppText>
        {data.unconfirmedCount > 0 ? (
          <UnconfirmedLine
            count={data.unconfirmedCount}
            onPress={() => openHistory({ filters: { status: 'unconfirmed', month } })}
          />
        ) : null}
        {historyRow}

        <AppText variant="caption" color="textSecondary" style={styles.section} accessibilityRole="header">
          {INSIGHTS.byCard}
        </AppText>
        <View style={group} testID="by-card">
          {currencies.map((currency) => (
            <Fragment key={currency}>
              {multi ? (
                <AppText variant="caption" color="textSecondary" style={styles.currencyHeader} accessibilityRole="header">
                  {currency}
                </AppText>
              ) : null}
              {data.byCard
                .filter((row) => row.currency === currency)
                .map((row) => {
                  const card = row.cardId ? (cards.find((c) => c.id === row.cardId) ?? null) : null;
                  const total = totalFor(currency);
                  const share = sharePercent(row.totalMinor, total).text;
                  const name = card ? cardLabel(card) : INSIGHTS.unassigned;
                  const spokenName = card ? cardLabelA11y(card) : INSIGHTS.unassigned;
                  return (
                    <BreakdownRow
                      key={`${currency}:${row.cardId ?? 'none'}`}
                      testID={`by-card-${currency}-${row.cardId ?? 'unassigned'}`}
                      name={name}
                      color={card ? getCardColor(card.colorId).hex : undefined}
                      unassigned={!card}
                      amountMinor={row.totalMinor}
                      currency={currency}
                      totalMinor={total}
                      share={share}
                      accessibilityLabel={`${spokenName}. ${formatMoneyA11y(row.totalMinor, currency)}, ${spokenShare(row.totalMinor, total, currency)}.`}
                      onPress={() => openHistory({ filters: { cardId: card ? card.id : 'unassigned', month } })}
                    />
                  );
                })}
            </Fragment>
          ))}
        </View>

        <AppText variant="caption" color="textSecondary" style={styles.section} accessibilityRole="header">
          {INSIGHTS.topMerchants}
        </AppText>
        <View style={group} testID="top-merchants">
          {currencies.map((currency) => (
            <Fragment key={currency}>
              {multi ? (
                <AppText variant="caption" color="textSecondary" style={styles.currencyHeader} accessibilityRole="header">
                  {currency}
                </AppText>
              ) : null}
              {data.topMerchants
                .filter((row) => row.currency === currency)
                .map((row, i) => {
                  const total = totalFor(currency);
                  return (
                    <BreakdownRow
                      key={`${currency}:${row.serviceKey}`}
                      testID={`merchant-${currency}-${i + 1}`}
                      rank={i + 1}
                      name={row.merchant}
                      amountMinor={row.totalMinor}
                      currency={currency}
                      totalMinor={total}
                      countLabel={chargeCount(row.count)}
                      share={sharePercent(row.totalMinor, total).text}
                      accessibilityLabel={`Number ${i + 1}, ${row.merchant}. ${formatMoneyA11y(row.totalMinor, currency)} from ${chargeCount(
                        row.count,
                      )}, ${spokenShare(row.totalMinor, total, currency)}.`}
                      onPress={() => openHistory({ filters: { month, search: row.merchant } })}
                    />
                  );
                })}
            </Fragment>
          ))}
        </View>
      </>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.root, { backgroundColor: colors.background }]} testID="insights-screen">
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { maxWidth: layout.maxContentWidth, paddingHorizontal: layout.screenPadding, paddingBottom: layout.fabSpace + 16 },
        ]}
      >
        <AppText variant="title" accessibilityRole="header" style={styles.title}>
          {INSIGHTS.title}
        </AppText>
        {showSwitcher ? switcher : null}
        {body}
      </ScrollView>
      {showFab ? (
        <View style={[styles.fabWrap, { left: layout.screenPadding, right: layout.screenPadding }]} pointerEvents="box-none">
          <Fab label={INSIGHTS.addCharge} accessibilityLabel={INSIGHTS.addChargeA11y} onPress={addCharge} testID="insights-add-charge" />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { width: '100%', alignSelf: 'center', flexGrow: 1 },
  title: { paddingTop: 16, paddingBottom: 12 },
  switcher: { gap: 4, marginBottom: 8 },
  skeletons: { gap: 12, marginTop: 8 },
  section: { textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 16, marginBottom: 8, marginLeft: 4 },
  caption: { marginTop: 8, marginHorizontal: 4, marginBottom: 12 },
  navRow: { overflow: 'hidden', marginTop: 8 },
  group: { overflow: 'hidden' },
  currencyHeader: { paddingHorizontal: 16, paddingTop: 12, textTransform: 'uppercase' },
  fabWrap: { position: 'absolute', bottom: 0, height: 88 },
});
