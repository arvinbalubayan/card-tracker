import { CommonActions, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { MatchReason } from '../../../api/matching/cardMatch';
import { nextChargeAfter } from '../../../api/matching/subscriptionDetection';
import { hasHints, type ReceiptHints } from '../../../api/parsing/hints';
import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import { DetailGroup, DetailRow } from '../../../components/DetailRow';
import { Icon, type IconName } from '../../../components/Icon';
import { ModalHeader } from '../../../components/ModalHeader';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { getCardColor } from '../../../constants/cardColors';
import { formatSourcesSpoken, sourceLabel, sourceSpoken, type ChargeSource } from '../../../constants/sources';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useTheme } from '../../../hooks/useTheme';
import type { AppStackNavigation, AppStackParamList, SubscriptionPrefill } from '../../../navigation/types';
import { useAppDispatch, useAppStore } from '../../../store/hooks';
import { cardLabel, cardLabelA11y } from '../../../utils/a11y';
import { formatLongDate, formatShortDate } from '../../../utils/dates';
import { CYCLE_LABELS, formatMoney, formatMoneyA11y, type SubscriptionCycle } from '../../../utils/money';
import { displayHostname } from '../../../utils/url';
import { CardPickerSheet } from '../../cards/components/CardPickerSheet';
import type { Card } from '../../cards/types';
import { useCards } from '../../cards/useCards';
import { noticeForSavedSubscription } from '../../reminders/permission';
import { ledgerChanged } from '../../subscriptions/ledgerSlice';
import { clearSession, setPreviewOpen, useReceiptSession, type ReceiptSession } from '../receiptSession';
import {
  defaultCycle,
  detectedSubscription,
  outlookForCard,
  plannedSubscription,
  receiptNextChargeDate,
  saveReceipt,
  type CardOutlook,
  type ReadReceipt,
  type ReceiptAnalysis,
  type SaveOutcome,
} from '../receiptService';

const CYCLE_OPTIONS = (['weekly', 'monthly', 'yearly'] as const).map((id) => ({
  id,
  label: CYCLE_LABELS[id],
}));
const TYPE_OPTIONS = [
  { id: 'subscription', label: 'Subscription' },
  { id: 'one-time', label: 'One-time' },
] as const;

export const PREVIEW_MESSAGES = {
  saveError: "We couldn't save this. Please try again.",
  unassigned: 'Saved to Unassigned. You can pick a card anytime.',
  merged: 'Added as a second source for this charge.',
  duplicate: "You've saved this text before, so nothing new was added.",
  duplicateSms: 'Card Tracker already recorded this from your bank text, so nothing new was added.',
} as const;

/** The merge banner (5.4; Bank SMS 5.4): the spoken source forms read well inline. */
export function mergeMessage(merge: { chargedAt: string; sources: readonly ChargeSource[] }, source: ChargeSource): string {
  const spoken = formatSourcesSpoken(merge.sources);
  const from = spoken ? `, ${spoken.startsWith('from ') ? `recorded ${spoken}` : spoken}` : '';
  return `You already have this charge from ${formatShortDate(merge.chargedAt)}${from}. Saving adds ${sourceSpoken(source)} as a second source.`;
}

/** The Snackbar after Save (5.4). */
export function saveMessage(outcome: SaveOutcome, merchant: string, cards: readonly Card[]): string {
  const nickname = (id: string | null) => (id ? cards.find((c) => c.id === id)?.nickname : undefined);
  switch (outcome.kind) {
    case 'duplicate':
      return PREVIEW_MESSAGES.duplicate;
    case 'merged':
      return PREVIEW_MESSAGES.merged;
    case 'subscriptionUpdated':
      return outcome.nextChargeDate
        ? `${merchant} updated. Next charge ${formatShortDate(outcome.nextChargeDate)}.`
        : `${merchant} updated.`;
    case 'subscriptionCreated': {
      const name = nickname(outcome.cardId);
      return name ? `${merchant} added to ${name}.` : PREVIEW_MESSAGES.unassigned;
    }
    case 'oneTime': {
      const name = nickname(outcome.cardId);
      return name ? `Charge saved to ${name}.` : PREVIEW_MESSAGES.unassigned;
    }
  }
}

/** The card row's sub-label (5.4). */
export function matchLabel(reason: MatchReason | 'chosen', merchant: string): string | null {
  switch (reason) {
    case 'last4':
      return 'Matched by the last 4 digits';
    case 'last4-brand':
      return 'Matched by the last 4 digits and brand';
    case 'remembered':
      return `Your usual card for ${merchant}`;
    case 'chosen':
      return 'You chose this card';
    default:
      return null;
  }
}

/** Why no card was picked (5.4, State B). */
export function noCardReason(analysis: ReceiptAnalysis, receipt: ReadReceipt, chosenNone: boolean): string {
  if (chosenNone) return 'You chose no card.';
  if (analysis.match.reason === 'ambiguous' && receipt.cardLast4) {
    return `${analysis.match.matchCount} of your cards end in ${receipt.cardLast4}.`;
  }
  if (receipt.cardLast4) return `No card ending in ${receipt.cardLast4}.`;
  return "The receipt doesn't say which card.";
}

/**
 * Review receipt (5.4, AC4, AC6, AC8, AC9, AC10). Gets only a session id; the parsed fields
 * live in memory and the text itself was dropped when reading ended. The session is cleared
 * when this screen closes.
 */
export function ReceiptPreviewScreen() {
  const navigation = useNavigation<AppStackNavigation>();
  const route = useRoute<RouteProp<AppStackParamList, 'ReceiptPreview'>>();
  const { sessionId, fromPaste = false } = route.params;
  const session = useReceiptSession(sessionId);
  const { colors } = useTheme();

  useEffect(() => {
    setPreviewOpen(sessionId);
    return () => clearSession(sessionId);
  }, [sessionId]);

  // Cleared elsewhere (Reset app data, or a newer share replaced it): close.
  useEffect(() => {
    if (!session) navigation.goBack();
  }, [navigation, session]);

  /** Save, Cancel and Done close the whole flow, Paste included (F2 step 4). */
  const closeFlow = () => {
    navigation.dispatch((state) => {
      const routes = state.routes.filter((r) => r.name !== 'ReceiptPreview' && r.name !== 'PasteReceipt');
      return CommonActions.reset({
        ...state,
        routes,
        index: routes.length - 1,
      } as Parameters<typeof CommonActions.reset>[0]);
    });
  };

  if (!session) return <View style={{ flex: 1, backgroundColor: colors.background }} />;

  const leading = fromPaste ? 'back' : 'close';
  const onLeading = fromPaste ? () => navigation.goBack() : closeFlow;

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: colors.background }]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <ModalHeader title="Review receipt" leading={leading} onLeading={onLeading} testID="preview-header" />
      {/* Keyed by session, so nothing chosen for one receipt carries over to the next share. */}
      <PreviewBody key={session.id} session={session} closeFlow={closeFlow} />
    </SafeAreaView>
  );
}

function PreviewBody({ session, closeFlow }: { session: ReceiptSession; closeFlow: () => void }) {
  const { state } = session;
  switch (state.status) {
    case 'reading':
      return <Reading source={session.source} />;
    case 'empty':
      return (
        <StatusView
          icon="text-box-remove-outline"
          title="There's no text to read"
          body="Try sharing the message again."
          onDone={closeFlow}
          testID="preview-empty"
        />
      );
    case 'tooLong':
      return (
        <StatusView
          icon="text-box-remove-outline"
          title="This text is too long to read"
          body="Share just the receipt or message, up to 20,000 characters. Nothing has been saved."
          onDone={closeFlow}
          testID="preview-too-long"
        />
      );
    case 'error':
      return (
        <StatusView
          icon="alert-circle-outline"
          title="We couldn't read this text"
          body="Something went wrong on this phone. Nothing has been saved. Please try again."
          onDone={closeFlow}
          testID="preview-error"
        />
      );
    case 'unreadable':
      return <Unreadable hints={state.hints} closeFlow={closeFlow} />;
    case 'ready':
      if (state.analysis.duplicate)
        return <AlreadyAdded receipt={state.receipt} analysis={state.analysis} closeFlow={closeFlow} />;
      return (
        <ReadyPreview
          receipt={state.receipt}
          fingerprint={state.fingerprint}
          analysis={state.analysis}
          source={session.source}
          closeFlow={closeFlow}
        />
      );
  }
}

function Reading({ source }: { source: ChargeSource }) {
  const { colors } = useTheme();
  return (
    <View
      style={styles.center}
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={source === 'shared-text' ? 'Reading the shared text' : 'Reading the pasted text'}
      testID="preview-reading"
    >
      <ActivityIndicator color={colors.primary} size="large" />
      <AppText color="textSecondary">Reading…</AppText>
    </View>
  );
}

function Scroll({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const { layout } = useTheme();
  return (
    <>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingHorizontal: layout.screenPadding }]}>
        <View style={[styles.inner, { maxWidth: layout.maxContentWidth }]}>{children}</View>
      </ScrollView>
      {footer ? (
        <View style={styles.footerWrap}>
          <View
            style={[
              styles.footer,
              {
                maxWidth: layout.maxContentWidth,
                paddingHorizontal: layout.screenPadding,
              },
            ]}
          >
            {footer}
          </View>
        </View>
      ) : null}
    </>
  );
}

function IconCircle({ icon }: { icon: IconName }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.iconCircle, { backgroundColor: colors.primarySoft }]}>
      <Icon name={icon} size={44} color={colors.primary} />
    </View>
  );
}

function StatusView({
  icon,
  title,
  body,
  onDone,
  children,
  extraActions,
  testID,
}: {
  icon: IconName;
  title: string;
  body: string;
  onDone: () => void;
  children?: ReactNode;
  extraActions?: ReactNode;
  testID: string;
}) {
  return (
    <Scroll
      footer={
        <>
          <AppButton label="Done" onPress={onDone} testID="preview-done" />
          {extraActions}
        </>
      }
    >
      <View style={styles.status} testID={testID}>
        <IconCircle icon={icon} />
        <AppText variant="title" align="center" accessibilityRole="header">
          {title}
        </AppText>
        <AppText color="textSecondary" align="center">
          {body}
        </AppText>
      </View>
      {children}
    </Scroll>
  );
}

function Unreadable({ hints, closeFlow }: { hints: ReceiptHints; closeFlow: () => void }) {
  const navigation = useNavigation<AppStackNavigation>();
  const { cards } = useCards();

  function addByHand() {
    const prefill: SubscriptionPrefill = {};
    if (hints.amountMinor !== undefined && hints.currency) {
      prefill.amountMinor = hints.amountMinor;
      prefill.currency = hints.currency;
    }
    // The form starts on Monthly, so the next charge is a month after the charge found.
    if (hints.chargedAt) prefill.nextChargeDate = nextChargeAfter(hints.chargedAt, 'monthly');
    if (hints.cardLast4) {
      const matches = cards.filter((c) => c.last4 === hints.cardLast4);
      if (matches.length === 1 && matches[0]) prefill.cardId = matches[0].id;
    }
    // Replaces the preview (and Paste under it) with the form (F3).
    navigation.dispatch((state) => {
      const kept = state.routes.filter((r) => r.name !== 'ReceiptPreview' && r.name !== 'PasteReceipt');
      const routes = [
        ...kept,
        {
          key: `SubscriptionForm-${Date.now()}`,
          name: 'SubscriptionForm',
          params: { mode: 'add', prefill },
        },
      ];
      return CommonActions.reset({
        ...state,
        routes,
        index: routes.length - 1,
      } as Parameters<typeof CommonActions.reset>[0]);
    });
  }

  const found = hasHints(hints);
  return (
    <Scroll
      footer={
        <>
          <AppButton label="Add by hand" onPress={addByHand} testID="preview-add-by-hand" />
          <AppButton label="Cancel" variant="text" onPress={closeFlow} testID="preview-cancel" />
        </>
      }
    >
      <View style={styles.status} testID="preview-unreadable">
        <IconCircle icon="file-question-outline" />
        <AppText variant="title" align="center" accessibilityRole="header">
          {"We couldn't read this one"}
        </AppText>
        <AppText color="textSecondary" align="center">
          {"Card Tracker doesn't know this format yet. You can add the details yourself. Nothing has been saved."}
        </AppText>
      </View>
      {found ? (
        <>
          <AppText variant="caption" color="textSecondary" style={styles.section} accessibilityRole="header">
            We found
          </AppText>
          <DetailGroup testID="preview-hints">
            {hints.amountMinor !== undefined && hints.currency ? (
              <DetailRow
                label="Amount"
                value={formatMoney(hints.amountMinor, hints.currency)}
                a11yLabel={`Amount, ${formatMoneyA11y(hints.amountMinor, hints.currency)}`}
              />
            ) : null}
            {hints.chargedAt ? (
              <DetailRow
                label="Date"
                value={formatShortDate(hints.chargedAt)}
                a11yLabel={`Date, ${formatLongDate(hints.chargedAt)}`}
              />
            ) : null}
            {hints.cardLast4 ? <DetailRow label="Card ending" value={hints.cardLast4} /> : null}
          </DetailGroup>
        </>
      ) : null}
    </Scroll>
  );
}

function AlreadyAdded({
  receipt,
  analysis,
  closeFlow,
}: {
  receipt: ReadReceipt;
  analysis: ReceiptAnalysis;
  closeFlow: () => void;
}) {
  const navigation = useNavigation<AppStackNavigation>();
  const { cards } = useCards();
  const charge = analysis.duplicate?.charge ?? null;
  const card = charge?.cardId ? cards.find((c) => c.id === charge.cardId) : undefined;
  const subscriptionId = charge?.subscriptionId ?? null;

  return (
    <StatusView
      icon="check-circle-outline"
      title="Already added"
      body={(charge?.sources ?? []).includes('sms-notification') ? PREVIEW_MESSAGES.duplicateSms : PREVIEW_MESSAGES.duplicate}
      onDone={closeFlow}
      testID="preview-duplicate"
      extraActions={
        subscriptionId ? (
          <AppButton
            label="View subscription"
            variant="secondary"
            onPress={() =>
              // Pops the flow's modals (Paste included) and opens the detail in the existing tabs,
              // in one step. `navigate('Tabs')` from here would push a second Tabs (B1).
              navigation.popTo('Tabs', {
                screen: 'SubscriptionsTab',
                params: {
                  screen: 'SubscriptionDetail',
                  params: { subscriptionId },
                  initial: false,
                },
              })
            }
            testID="preview-view-subscription"
          />
        ) : null
      }
    >
      {charge ? (
        <AppText color="textSecondary" align="center" style={styles.summary} testID="preview-duplicate-summary">
          {[
            charge.merchant || receipt.merchant,
            formatMoney(charge.amountMinor, charge.currency),
            formatShortDate(charge.chargedAt),
            card?.nickname ?? 'Unassigned',
          ].join(' · ')}
        </AppText>
      ) : null}
    </StatusView>
  );
}

function ReadyPreview({
  receipt,
  fingerprint,
  analysis,
  source,
  closeFlow,
}: {
  receipt: ReadReceipt;
  fingerprint: string;
  analysis: ReceiptAnalysis;
  source: ChargeSource;
  closeFlow: () => void;
}) {
  const navigation = useNavigation<AppStackNavigation>();
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const snackbar = useSnackbar();
  const { colors, radius } = useTheme();
  const { cards } = useCards();

  const [cardId, setCardId] = useState<string | null>(analysis.match.cardId);
  const [cardChosen, setCardChosen] = useState(false);
  const [typeChoice, setTypeChoice] = useState<'subscription' | 'one-time' | null>(null);
  const [cycleChoice, setCycleChoice] = useState<SubscriptionCycle | null>(null);
  // Keyed by the card it was read for, so a card change shows nothing stale while it reloads.
  const [outlookState, setOutlookState] = useState<{
    cardId: string | null;
    value: CardOutlook;
  } | null>(null);
  const outlook = outlookState && outlookState.cardId === cardId ? outlookState.value : null;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    let active = true;
    outlookForCard(receipt, cardId)
      .then((value) => {
        if (active) setOutlookState({ cardId, value });
      })
      .catch(() => {
        if (active)
          setOutlookState({
            cardId,
            value: {
              mergeWith: null,
              repeat: null,
              hasSubscription: false,
              plan: { existing: null, earlier: [] },
            },
          });
      });
    return () => {
      active = false;
    };
  }, [receipt, cardId]);

  const card = cardId ? (cards.find((c) => c.id === cardId) ?? null) : null;
  const repeat = outlook?.repeat ?? null;
  // The same defaults a save with no preview uses (defaultSaveChoices, Bank SMS).
  const detected = detectedSubscription(receipt, repeat);
  const type = typeChoice ?? (detected ? 'subscription' : 'one-time');
  const isSubscription = type === 'subscription';
  const cycle: SubscriptionCycle = cycleChoice ?? defaultCycle(receipt, repeat);
  const nextChargeDate = useMemo(() => receiptNextChargeDate(receipt, cycle), [receipt, cycle]);
  // The date the save will store: the newest of this charge and the subscription's (or the
  // earlier one-offs that join it), worked out the same way the save does (R7).
  const shownNextChargeDate = useMemo(() => {
    if (!outlook) return nextChargeDate;
    return plannedSubscription(receipt, outlook.plan, cycle, nextChargeDate).nextChargeDate ?? nextChargeDate;
  }, [outlook, receipt, cycle, nextChargeDate]);
  const host = receipt.manageUrl ? displayHostname(receipt.manageUrl) : null;
  const merge = outlook?.mergeWith ?? null;

  async function save() {
    setSaving(true);
    setSaveError(false);
    try {
      const outcome = await saveReceipt(receipt, fingerprint, source, {
        cardId,
        cardChosen,
        isSubscription,
        cycle,
        nextChargeDate: isSubscription ? nextChargeDate : null,
      });
      dispatch(ledgerChanged());
      const message = saveMessage(outcome, receipt.merchant, cards);
      closeFlow();
      if (outcome.kind === 'subscriptionCreated' || outcome.kind === 'subscriptionUpdated') {
        // F7: the automatic ask, once, after a Preview save of a subscription that gets a reminder.
        void noticeForSavedSubscription(outcome.subscriptionId, message, store.getState().settings, dispatch)
          .catch(() => message)
          .then(snackbar.show);
      } else {
        snackbar.show(message);
      }
    } catch {
      setSaving(false);
      setSaveError(true);
    }
  }

  const sub = card ? matchLabel(cardChosen ? 'chosen' : analysis.match.reason, receipt.merchant) : null;

  return (
    <>
      <Scroll
        footer={
          <>
            <AppButton
              label="Save"
              loading={saving}
              disabled={saving || outlook === null}
              onPress={() => void save()}
              testID="preview-save"
            />
            <AppButton label="Cancel" variant="text" disabled={saving} onPress={closeFlow} testID="preview-cancel" />
          </>
        }
      >
        {saveError ? (
          <View style={styles.banner}>
            <Banner
              tone="danger"
              icon="alert-circle-outline"
              message={PREVIEW_MESSAGES.saveError}
              live
              testID="preview-save-error"
            />
          </View>
        ) : null}

        <View style={styles.hero}>
          <AppText variant="title" accessibilityRole="header" testID="preview-merchant">
            {receipt.merchant}
          </AppText>
          <AppText
            variant="display"
            accessibilityLabel={formatMoneyA11y(receipt.amountMinor, receipt.currency)}
            testID="preview-amount"
          >
            {formatMoney(receipt.amountMinor, receipt.currency)}
          </AppText>
          <AppText color="textSecondary" accessibilityLabel={formatLongDate(receipt.chargedAt)} testID="preview-date">
            {formatShortDate(receipt.chargedAt)}
          </AppText>
        </View>

        {merge ? (
          <View style={styles.banner}>
            <Banner
              icon="information-outline"
              message={mergeMessage(merge, source)}
              testID="preview-merge"
            />
          </View>
        ) : null}

        <View
          style={[styles.cardBox, { backgroundColor: colors.surface, borderRadius: radius.md }]}
          testID="preview-card"
        >
          <AppText variant="small" color="textSecondary">
            Card
          </AppText>
          {card ? (
            <View
              style={styles.cardLine}
              accessible
              accessibilityLabel={`Card, ${cardLabelA11y(card)}${sub ? `, ${sub}` : ''}`}
            >
              <View style={[styles.swatch, { backgroundColor: getCardColor(card.colorId).hex }]} />
              <AppText variant="bodyStrong" style={styles.flex} testID="preview-card-label">
                {cardLabel(card)}
              </AppText>
            </View>
          ) : (
            <View style={styles.cardLine}>
              <Icon name="alert-outline" size={20} color={colors.warning} />
              <AppText variant="bodyStrong" style={styles.flex} testID="preview-card-label">
                No matching card
              </AppText>
            </View>
          )}
          {card ? (
            sub ? (
              <AppText variant="small" color="textSecondary" testID="preview-card-reason">
                {sub}
              </AppText>
            ) : null
          ) : (
            <AppText variant="small" color="textSecondary" testID="preview-card-reason">
              {`${noCardReason(analysis, receipt, cardChosen)} It'll go to Unassigned, or choose a card now.`}
            </AppText>
          )}
          {cardChosen && card ? (
            <AppText variant="small" color="textSecondary" accessibilityLiveRegion="polite" testID="preview-remember">
              {`${receipt.merchant} receipts without card digits will go to this card.`}
            </AppText>
          ) : null}
          <View style={styles.cardAction}>
            <AppButton
              label={card ? 'Change' : 'Choose card'}
              variant="text"
              accessibilityLabel={card ? 'Change card' : 'Choose card'}
              disabled={saving}
              onPress={() => setPickerOpen(true)}
              testID="preview-change-card"
            />
          </View>
        </View>

        {/* A merge only adds a source to the existing charge, so Type and Billing have no effect. */}
        {merge ? null : (
          <SegmentedControl
            label="Type"
            options={TYPE_OPTIONS}
            value={type}
            onChange={(value) => setTypeChoice(value)}
            helper={
              isSubscription && repeat
                ? `Looks like a ${repeat.cycle} charge: you were charged ${formatMoney(repeat.previous.amountMinor, repeat.previous.currency)} on ${formatShortDate(repeat.previous.chargedAt)} too.`
                : null
            }
            testID="preview-type"
          />
        )}
        {isSubscription && !merge ? (
          <SegmentedControl
            label="Billing"
            options={CYCLE_OPTIONS}
            value={cycle}
            onChange={(value) => setCycleChoice(value)}
            layout="auto"
            testID="preview-cycle"
          />
        ) : null}

        <DetailGroup testID="preview-fields">
          {isSubscription && !merge ? (
            <DetailRow
              label="Next charge"
              value={formatShortDate(shownNextChargeDate)}
              a11yLabel={`Next charge, ${formatLongDate(shownNextChargeDate)}`}
              testID="preview-next-charge"
            />
          ) : null}
          {host ? <DetailRow label="Manage link" value={host} /> : null}
          <DetailRow label="Source" value={sourceLabel(source)} testID="preview-source" />
        </DetailGroup>

        <View style={styles.privacy}>
          <Icon name="shield-check-outline" size={16} color={colors.textMuted} />
          <AppText variant="caption" color="textMuted" style={styles.flex}>
            {"Read on this phone. The text itself isn't saved."}
          </AppText>
        </View>
      </Scroll>

      <CardPickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        cards={cards}
        selectedId={cardId}
        allowNone
        receiptLast4={receipt.cardLast4 ?? null}
        onSelect={(id) => {
          setPickerOpen(false);
          setCardId(id);
          setCardChosen(true);
        }}
        onAddCard={() => {
          setPickerOpen(false);
          navigation.navigate('CardForm', { mode: 'add' });
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  scroll: { paddingTop: 16, paddingBottom: 24, alignItems: 'center' },
  inner: { width: '100%' },
  footerWrap: { alignItems: 'center' },
  footer: { width: '100%', paddingTop: 12, paddingBottom: 16, gap: 8 },
  status: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  section: {
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 8,
    marginBottom: 8,
    marginLeft: 4,
  },
  summary: { marginBottom: 16 },
  banner: { marginBottom: 16 },
  hero: { gap: 4, marginBottom: 16 },
  cardBox: { padding: 16, gap: 6, marginBottom: 16 },
  cardLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  swatch: { width: 16, height: 16, borderRadius: 2 },
  cardAction: { alignItems: 'flex-end' },
  privacy: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    marginTop: 16,
  },
});
