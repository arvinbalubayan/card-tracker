import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  findNodeHandle,
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  View,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getRepositories } from '../../../api/db';
import { AppButton } from '../../../components/AppButton';
import { AppInput } from '../../../components/AppInput';
import { AppText } from '../../../components/AppText';
import { EmptyState } from '../../../components/EmptyState';
import { Fab } from '../../../components/Fab';
import { FilterChip } from '../../../components/FilterChip';
import { Icon } from '../../../components/Icon';
import { RadioSheet, type RadioOption } from '../../../components/RadioSheet';
import { SkeletonRow } from '../../../components/SkeletonRow';
import { getCardColor } from '../../../constants/cardColors';
import { getBrandLabel } from '../../../constants/cardBrands';
import { CHARGE_SOURCES, sourceLabel, type ChargeSource } from '../../../constants/sources';
import { useTheme } from '../../../hooks/useTheme';
import type { InsightsNavigation, InsightsStackParamList } from '../../../navigation/types';
import { useAppSelector } from '../../../store/hooks';
import { getExpiryStatus } from '../../../utils/expiry';
import { SEARCH_MAX } from '../../../utils/search';
import { useCards } from '../../cards/useCards';
import { ChargeActions } from '../../subscriptions/components/ChargeActions';
import { ChargeRow } from '../../subscriptions/components/ChargeRow';
import type { Charge } from '../../subscriptions/types';
import { HISTORY, monthLabel, monthTotalsA11y, monthTotalsLine, shortMonthLabel } from '../copy';
import {
  activeFilterCount,
  compareCurrency,
  loadHistoryMeta,
  loadHistoryPage,
  type HistoryMeta,
} from '../insightsService';
import type { HistoryCursor, HistoryFilters, MonthKey } from '../types';

const NO_AUTOFILL = { autoComplete: 'off', importantForAutofill: 'no', autoCorrect: false, spellCheck: false } as const;
const SEARCH_DELAY_MS = 300;

type Sheet = 'card' | 'month' | 'source' | 'status';

interface ListState {
  status: 'loading' | 'ready' | 'error';
  charges: Charge[];
  next: HistoryCursor | null;
  /** The first-page load `next` belongs to (R4): a cursor from before a filter change is never used. */
  nextGen: number;
  meta: HistoryMeta | null;
  loadingMore: boolean;
  moreFailed: boolean;
}

const INITIAL: ListState = {
  status: 'loading',
  charges: [],
  next: null,
  nextGen: -1,
  meta: null,
  loadingMore: false,
  moreFailed: false,
};

interface Section {
  month: MonthKey;
  data: Charge[];
}

/** Payment history (5.2, AC3): every charge, newest first, by month, with filters and search. */
export function PaymentHistoryScreen() {
  const navigation = useNavigation<InsightsNavigation>();
  const route = useRoute<RouteProp<InsightsStackParamList, 'PaymentHistory'>>();
  const { colors, radius, layout } = useTheme();
  const { cards } = useCards();
  const version = useAppSelector((s) => s.ledger.version);
  const [filters, setFilters] = useState<HistoryFilters>(() => route.params?.filters ?? {});
  const [searchText, setSearchText] = useState(() => route.params?.filters?.search ?? '');
  const [state, setState] = useState<ListState>(INITIAL);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [actionCharge, setActionCharge] = useState<Charge | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [tick, setTick] = useState(0);
  const searchRef = useRef<TextInputInstance>(null);
  const chipRefs = useRef<Partial<Record<Sheet, ViewInstance | null>>>({});
  const loadedCount = useRef(0);
  // Bumped for each first-page load, so a "load more" started before it is dropped (B4).
  const generation = useRef(0);
  const lastFilters = useRef(filters);

  // The search runs 300 ms after typing stops; only the first 40 characters count.
  useEffect(() => {
    const timer = setTimeout(() => {
      const search = searchText.slice(0, SEARCH_MAX).trim();
      setFilters((f) => ((f.search ?? '') === search ? f : { ...f, search: search === '' ? undefined : search }));
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  // First page and the month totals; again after any ledger change (keeping as many rows).
  useEffect(() => {
    let active = true;
    generation.current += 1;
    const gen = generation.current;
    // New filters start from the first page; a ledger change keeps as many rows as were loaded.
    if (lastFilters.current !== filters) {
      lastFilters.current = filters;
      loadedCount.current = 0;
    }
    const limit = Math.min(200, Math.max(50, loadedCount.current));
    void Promise.all([loadHistoryPage(filters, null, undefined, limit), loadHistoryMeta(filters)])
      .then(([page, meta]) => {
        if (!active) return;
        loadedCount.current = page.charges.length;
        setState({ status: 'ready', charges: page.charges, next: page.next, nextGen: gen, meta, loadingMore: false, moreFailed: false });
      })
      .catch(() => {
        if (active) setState((s) => ({ ...s, status: 'error' }));
      });
    return () => {
      active = false;
    };
  }, [filters, version, tick]);

  // Subscription names for "View subscription".
  useEffect(() => {
    let active = true;
    void getRepositories()
      .then((r) => r.subscriptions.list())
      .then((subs) => {
        if (active) setNames(new Map(subs.map((s) => [s.id, s.serviceName])));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [version]);

  const filterCount = activeFilterCount(filters);
  const retry = () => {
    setState((s) => ({ ...s, status: 'loading' }));
    setTick((t) => t + 1);
  };

  // TalkBack: "3 charges found" once results settle for a search or filter.
  useEffect(() => {
    if (state.status !== 'ready' || !state.meta) return;
    if (filterCount === 0) return;
    AccessibilityInfo.announceForAccessibility(HISTORY.found(state.meta.count));
  }, [state.meta, state.status, filterCount]);

  const loadMore = useCallback(() => {
    if (!state.next || state.loadingMore || state.status !== 'ready') return;
    // Between a filter change and its first page, the cursor is the old list's (R4).
    if (state.nextGen !== generation.current) return;
    const cursor = state.next;
    const started = generation.current;
    setState((s) => ({ ...s, loadingMore: true, moreFailed: false }));
    void loadHistoryPage(filters, cursor)
      .then((page) => {
        if (generation.current !== started) return; // The list was reloaded meanwhile.
        setState((s) => {
          const charges = [...s.charges, ...page.charges];
          loadedCount.current = charges.length;
          return { ...s, charges, next: page.next, loadingMore: false };
        });
      })
      .catch(() => {
        if (generation.current === started) setState((s) => ({ ...s, loadingMore: false, moreFailed: true }));
      });
  }, [filters, state.next, state.nextGen, state.loadingMore, state.status]);

  const sections = useMemo<Section[]>(() => {
    const out: Section[] = [];
    for (const charge of state.charges) {
      const month = charge.chargedAt.slice(0, 7);
      const last = out[out.length - 1];
      if (last && last.month === month) last.data.push(charge);
      else out.push({ month, data: [charge] });
    }
    return out;
  }, [state.charges]);

  const totalsByMonth = useMemo(() => {
    const map = new Map<string, { currency: string; totalMinor: number }[]>();
    for (const t of state.meta?.monthTotals ?? []) {
      const list = map.get(t.month) ?? [];
      list.push({ currency: t.currency, totalMinor: t.totalMinor });
      map.set(t.month, list);
    }
    for (const list of map.values()) list.sort((a, b) => compareCurrency(a.currency, b.currency));
    return map;
  }, [state.meta]);

  const cardById = (id: string | null) => (id ? (cards.find((c) => c.id === id) ?? null) : null);

  const clearAll = () => {
    setSearchText('');
    setFilters({});
    searchRef.current?.focus();
  };

  const closeSheet = () => {
    const which = sheet;
    setSheet(null);
    const node = which ? chipRefs.current[which] : null;
    const handle = node ? findNodeHandle(node) : null;
    if (handle) setTimeout(() => AccessibilityInfo.setAccessibilityFocus(handle), 100);
  };

  const selectedCard = filters.cardId && filters.cardId !== 'unassigned' ? cardById(filters.cardId) : null;
  const chipLabels: Record<Sheet, string | null> = {
    card: filters.cardId === 'unassigned' ? HISTORY.unassigned : (selectedCard?.nickname ?? null),
    month: filters.month ? shortMonthLabel(filters.month) : null,
    source: filters.source ? sourceLabel(filters.source) : null,
    status: filters.status ? (filters.status === 'confirmed' ? HISTORY.confirmed : HISTORY.notConfirmed) : null,
  };
  const chipNames: Record<Sheet, string> = { card: HISTORY.card, month: HISTORY.month, source: HISTORY.source, status: HISTORY.status };

  const cardOptions: RadioOption<string>[] = [
    { id: '', label: HISTORY.anyCard },
    ...cards.map((c) => ({
      id: c.id,
      label: getExpiryStatus(c.expMonth, c.expYear) === 'expired' ? `${c.nickname} (Expired)` : c.nickname,
      subLabel: `${getBrandLabel(c.brand)} •••• ${c.last4}`,
      leading: <View style={[styles.swatch, { backgroundColor: getCardColor(c.colorId).hex }]} />,
    })),
    { id: 'unassigned', label: HISTORY.unassigned },
  ];
  const monthOptions: RadioOption<string>[] = [
    { id: '', label: HISTORY.anyMonth },
    ...(state.meta?.months ?? []).map((m) => ({ id: m, label: monthLabel(m) })),
  ];
  const sourceOptions: RadioOption<string>[] = [
    { id: '', label: HISTORY.anySource },
    ...CHARGE_SOURCES.map((s) => ({ id: s, label: sourceLabel(s) })),
  ];
  const statusOptions: RadioOption<string>[] = [
    { id: '', label: HISTORY.anyStatus },
    { id: 'confirmed', label: HISTORY.confirmed },
    { id: 'unconfirmed', label: HISTORY.notConfirmed },
  ];

  const apply = (which: Sheet, id: string) => {
    setFilters((f) => {
      const next = { ...f };
      if (which === 'card') next.cardId = id === '' ? undefined : id;
      if (which === 'month') next.month = id === '' ? undefined : id;
      if (which === 'source') next.source = id === '' ? undefined : (id as ChargeSource);
      if (which === 'status') next.status = id === '' ? undefined : (id as 'confirmed' | 'unconfirmed');
      return next;
    });
  };

  const noChargesAtAll = state.status === 'ready' && state.meta?.anyCharges === false && filterCount === 0;
  const addCharge = () =>
    navigation.navigate('ChargeForm', selectedCard ? { mode: 'add', cardId: selectedCard.id } : { mode: 'add' });

  const controls = (
    <View style={styles.controls}>
      <AppInput
        ref={searchRef}
        testID="history-search"
        label={HISTORY.search}
        placeholder={HISTORY.search}
        value={searchText}
        onChangeText={setSearchText}
        returnKeyType="search"
        autoCapitalize="none"
        {...NO_AUTOFILL}
        prefix={
          <View style={styles.searchIcon} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Icon name="magnify" color={colors.textSecondary} />
          </View>
        }
        suffix={
          searchText !== '' ? (
            <Pressable
              onPress={() => {
                setSearchText('');
                searchRef.current?.focus();
              }}
              accessibilityRole="button"
              accessibilityLabel={HISTORY.clearSearch}
              style={styles.clearSearch}
              testID="history-search-clear"
            >
              <Icon name="close-circle" color={colors.textSecondary} />
            </Pressable>
          ) : null
        }
      />
      <View style={styles.chips}>
        {(['card', 'month', 'source', 'status'] as const).map((which) => (
          <FilterChip
            key={which}
            ref={(node) => {
              chipRefs.current[which] = node;
            }}
            label={chipLabels[which] ? `${chipNames[which]}: ${chipLabels[which]}` : chipNames[which]}
            selected={chipLabels[which] !== null}
            onPress={() => setSheet(which)}
            testID={`history-chip-${which}`}
          />
        ))}
      </View>
      {filterCount > 0 ? (
        <View style={styles.summary}>
          <AppText variant="caption" color="textSecondary" style={styles.flex} testID="history-summary">
            {HISTORY.summary(filterCount, state.meta?.count ?? 0)}
          </AppText>
          <AppButton label={HISTORY.clearAll} variant="text" onPress={clearAll} testID="history-clear-all" />
        </View>
      ) : null}
    </View>
  );

  let empty: React.ReactNode = null;
  if (state.status === 'loading' && state.charges.length === 0) {
    empty = (
      <View style={styles.skeletons} accessible accessibilityLabel={HISTORY.loading} testID="history-loading">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </View>
    );
  } else if (state.status === 'error' && state.charges.length === 0) {
    empty = (
      <EmptyState
        testID="history-error"
        icon="alert-circle-outline"
        title={HISTORY.errorTitle}
        body={HISTORY.errorBody}
        action={<AppButton label="Try again" onPress={retry} testID="history-retry" />}
      />
    );
  } else if (state.status === 'ready' && state.charges.length === 0 && !noChargesAtAll) {
    empty = (
      <EmptyState
        testID="history-no-match"
        icon="magnify-close"
        title={HISTORY.noMatchTitle}
        body={HISTORY.noMatchBody}
        action={<AppButton label={HISTORY.clearAll} variant="secondary" onPress={clearAll} testID="history-no-match-clear" />}
      />
    );
  }

  const footer = state.loadingMore ? (
    <View style={styles.footer} importantForAccessibility="no-hide-descendants">
      <ActivityIndicator color={colors.primary} />
      <AppText variant="small" color="textSecondary">
        {HISTORY.loadingMore}
      </AppText>
    </View>
  ) : state.moreFailed ? (
    <View style={styles.footer}>
      <AppText variant="small" color="danger">
        {HISTORY.moreFailed}
      </AppText>
      <AppButton label="Try again" variant="text" onPress={loadMore} testID="history-more-retry" />
    </View>
  ) : undefined;

  const actionSubscription = actionCharge?.subscriptionId ? names.get(actionCharge.subscriptionId) : undefined;

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={[styles.root, { backgroundColor: colors.background }]} testID="payment-history-screen">
      {noChargesAtAll ? (
        <View style={[styles.emptyWrap, { paddingHorizontal: layout.screenPadding }]}>
          <EmptyState
            testID="history-empty"
            icon="receipt-text-outline"
            title={HISTORY.emptyTitle}
            body={HISTORY.emptyBody}
            action={<AppButton label="Add charge" onPress={addCharge} testID="history-empty-add" />}
          />
        </View>
      ) : (
        <SectionList
          testID="history-list"
          sections={sections}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled
          initialNumToRender={20}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.listContent,
            { paddingHorizontal: layout.screenPadding, paddingBottom: layout.fabSpace + 16 },
          ]}
          ListHeaderComponent={controls}
          ListEmptyComponent={empty ? <>{empty}</> : undefined}
          ListFooterComponent={footer}
          renderSectionHeader={({ section }) => {
            const totals = totalsByMonth.get(section.month) ?? [];
            const label = monthLabel(section.month);
            return (
              <View
                style={[styles.sectionHeader, { backgroundColor: colors.background }]}
                accessible
                accessibilityRole="header"
                accessibilityLabel={monthTotalsA11y(label, totals)}
                testID={`history-month-${section.month}`}
              >
                <AppText variant="caption" color="textSecondary" style={styles.upper}>
                  {label}
                </AppText>
                <AppText variant="small" color="textSecondary" style={styles.num}>
                  {monthTotalsLine(totals)}
                </AppText>
              </View>
            );
          }}
          renderItem={({ item, index, section }) => (
            <View
              style={[
                { backgroundColor: colors.surface },
                index === 0 ? { borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md } : null,
                index === section.data.length - 1 ? { borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md } : null,
              ]}
            >
              {index > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
              <ChargeRow
                charge={item}
                showCard
                card={cardById(item.cardId)}
                onPress={() => setActionCharge(item)}
                testID={`history-charge-${item.id}`}
              />
            </View>
          )}
        />
      )}
      {!noChargesAtAll && state.status === 'ready' ? (
        <View style={[styles.fabWrap, { left: layout.screenPadding, right: layout.screenPadding }]} pointerEvents="box-none">
          <Fab label="Add charge" accessibilityLabel="Add a one-time charge" onPress={addCharge} testID="history-add-charge" />
        </View>
      ) : null}

      <RadioSheet
        visible={sheet === 'card'}
        title={HISTORY.cardSheet}
        options={cardOptions}
        value={filters.cardId ?? ''}
        onSelect={(id) => apply('card', id)}
        onClose={closeSheet}
        testID="history-card-sheet"
      />
      <RadioSheet
        visible={sheet === 'month'}
        title={HISTORY.monthSheet}
        options={monthOptions}
        value={filters.month ?? ''}
        onSelect={(id) => apply('month', id)}
        onClose={closeSheet}
        testID="history-month-sheet"
      />
      <RadioSheet
        visible={sheet === 'source'}
        title={HISTORY.sourceSheet}
        options={sourceOptions}
        value={filters.source ?? ''}
        onSelect={(id) => apply('source', id)}
        onClose={closeSheet}
        testID="history-source-sheet"
      />
      <RadioSheet
        visible={sheet === 'status'}
        title={HISTORY.statusSheet}
        options={statusOptions}
        value={filters.status ?? ''}
        onSelect={(id) => apply('status', id)}
        onClose={closeSheet}
        testID="history-status-sheet"
      />
      <ChargeActions
        charge={actionCharge}
        onClose={() => setActionCharge(null)}
        showSubscriptionLink
        subscriptionName={actionSubscription}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  emptyWrap: { flex: 1 },
  listContent: { flexGrow: 1 },
  controls: { paddingTop: 16, paddingBottom: 8 },
  searchIcon: { marginRight: 8 },
  clearSearch: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  skeletons: { gap: 12 },
  sectionHeader: { paddingTop: 16, paddingBottom: 8, paddingHorizontal: 4, gap: 2 },
  upper: { textTransform: 'uppercase', letterSpacing: 0.5 },
  num: { fontVariant: ['tabular-nums'] },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  footer: { alignItems: 'center', gap: 6, paddingVertical: 16 },
  swatch: { width: 16, height: 16, borderRadius: 2 },
  fabWrap: { position: 'absolute', bottom: 0, height: 88 },
});
