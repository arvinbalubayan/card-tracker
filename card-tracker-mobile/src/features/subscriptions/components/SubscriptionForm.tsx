import { useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { findKnownService } from '../../../api/parsing/knownServices';
import { AppButton } from '../../../components/AppButton';
import { AppDialog } from '../../../components/AppDialog';
import { AppInput } from '../../../components/AppInput';
import { AppSelect } from '../../../components/AppSelect';
import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import { DateField } from '../../../components/DateField';
import { Icon } from '../../../components/Icon';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { currencyOptions } from '../../../constants/currencies';
import { useTheme } from '../../../hooks/useTheme';
import { cardLabel } from '../../../utils/a11y';
import { daysBetween, toDateOnly } from '../../../utils/dates';
import { CYCLE_LABELS, currencyPrefix, type SubscriptionCycle } from '../../../utils/money';
import { keyboardAvoidingBehavior } from '../../../utils/platform';
import { displayHostname } from '../../../utils/url';
import { CardSelectField } from '../../cards/components/CardSelectField';
import { ReminderField } from '../../reminders/components/ReminderField';
import type { Card } from '../../cards/types';
import {
  findDuplicateSubscription,
  isSubscriptionFormDirty,
  SUBSCRIPTION_FIELD_ORDER,
  toSubscriptionInput,
  validateSubscriptionForm,
  visibleSubscriptionError,
  type SubscriptionFormField,
  type SubscriptionFormValues,
} from '../subscriptionFormState';
import type { Subscription, SubscriptionInput } from '../types';
import { SERVICE_NAME_MAX } from '../validation';

export const SUBSCRIPTION_SAVE_ERROR = "We couldn't save this subscription. Please try again.";
export const PREFILL_MESSAGE = 'Filled in from the receipt. Check the details before saving.';

const CYCLE_OPTIONS: readonly { id: SubscriptionCycle; label: string }[] = [
  { id: 'weekly', label: CYCLE_LABELS.weekly },
  { id: 'monthly', label: CYCLE_LABELS.monthly },
  { id: 'yearly', label: CYCLE_LABELS.yearly },
];

const STATUS_OPTIONS = [
  { id: 'active', label: 'Active' },
  { id: 'cancelled', label: 'Cancelled' },
] as const;

const NO_AUTOFILL = {
  autoComplete: 'off',
  importantForAutofill: 'no',
  autoCorrect: false,
  spellCheck: false,
} as const;

export interface SubscriptionFormProps {
  mode: 'add' | 'edit';
  initial: SubscriptionFormValues;
  /** The subscription being edited. */
  subscription?: Subscription;
  cards: readonly Card[];
  /** Other subscriptions, for the duplicate check on add. */
  existing: readonly Subscription[];
  /** Edit only: how many charges the subscription has, for the Delete dialog. */
  chargeCount?: number;
  prefilled?: boolean;
  onSubmit: (input: SubscriptionInput) => Promise<void>;
  onDelete?: () => Promise<void>;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onAddCard?: () => void;
  /** The Settings renewal default, for "Use default (3 days)". */
  reminderDefaultDays?: number;
  /** Notifications are blocked, so a reminder can't show (the field's helper). */
  notificationsBlocked?: boolean;
}

/** Add or edit a subscription (5.8, AC13, AC14, AC15). Nothing here shows or keeps receipt text. */
export function SubscriptionForm({
  mode,
  initial,
  subscription,
  cards,
  existing,
  chargeCount = 0,
  prefilled = false,
  onSubmit,
  onDelete,
  onCancel,
  onDirtyChange,
  onAddCard,
  reminderDefaultDays = 3,
  notificationsBlocked = false,
}: SubscriptionFormProps) {
  const { colors, layout } = useTheme();
  const [values, setValues] = useState<SubscriptionFormValues>(initial);
  const [touched, setTouched] = useState<Partial<Record<SubscriptionFormField, boolean>>>({});
  const [linkEdited, setLinkEdited] = useState(initial.manageUrl !== '');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [duplicate, setDuplicate] = useState<Subscription | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const positions = useRef<Partial<Record<SubscriptionFormField, number>>>({});
  const nameRef = useRef<TextInputInstance>(null);
  const amountRef = useRef<TextInputInstance>(null);
  const linkRef = useRef<TextInputInstance>(null);
  const cycleRef = useRef<ViewInstance>(null);

  const currencies = useMemo(() => currencyOptions(initial.currency), [initial.currency]);

  const update = (next: SubscriptionFormValues) => {
    setValues(next);
    onDirtyChange?.(isSubscriptionFormDirty(next, initial));
  };
  const blur = (field: SubscriptionFormField) => setTouched((t) => ({ ...t, [field]: true }));
  const errorFor = (field: SubscriptionFormField) => visibleSubscriptionError(field, values, touched, submitted);

  const onNameBlur = () => {
    blur('serviceName');
    // Fill in a known service's manage link, unless the user has typed one (AC15).
    if (!linkEdited && values.manageUrl.trim() === '') {
      const known = findKnownService(values.serviceName);
      if (known) update({ ...values, manageUrl: known.manageUrl });
    }
  };

  function focusField(field: SubscriptionFormField) {
    const y = positions.current[field];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
    const inputs: Partial<Record<SubscriptionFormField, React.RefObject<TextInputInstance | null>>> = {
      serviceName: nameRef,
      amount: amountRef,
      manageUrl: linkRef,
    };
    const input = inputs[field]?.current;
    if (input) {
      input.focus();
      return;
    }
    const node = cycleRef.current ? findNodeHandle(cycleRef.current) : null;
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  }

  async function save(input: SubscriptionInput) {
    setSaving(true);
    setSaveError(false);
    try {
      await onSubmit(input);
    } catch {
      setSaveError(true);
      setSaving(false);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }

  function onSave() {
    if (saving) return;
    setSubmitted(true);
    const errors = validateSubscriptionForm(values);
    const firstInvalid = SUBSCRIPTION_FIELD_ORDER.find((f) => errors[f]);
    const input = toSubscriptionInput(values);
    if (firstInvalid || !input) {
      if (firstInvalid) focusField(firstInvalid);
      AccessibilityInfo.announceForAccessibility('Check the highlighted fields.');
      return;
    }
    if (mode === 'add') {
      const match = findDuplicateSubscription(existing, input);
      if (match) {
        setDuplicate(match);
        return;
      }
    }
    void save(input);
  }

  async function doDelete() {
    if (!onDelete || deleting) return;
    setDeleting(true);
    try {
      await onDelete();
    } catch {
      setDeleting(false);
      setConfirmDelete(false);
      setSaveError(true);
    }
  }

  const record = (field: SubscriptionFormField, e: { nativeEvent: { layout: { y: number } } }) => {
    positions.current[field] = e.nativeEvent.layout.y;
  };

  const today = toDateOnly(new Date());
  const datePassed = values.nextChargeDate !== null && daysBetween(today, values.nextChargeDate) < 0;
  const linkError = errorFor('manageUrl');
  const host = values.manageUrl.trim() ? displayHostname(values.manageUrl) : null;
  const selectedCard = cards.find((c) => c.id === values.cardId) ?? null;
  const name = values.serviceName.trim() || 'This subscription';
  const subscriptionCard = subscription?.cardId ? (cards.find((c) => c.id === subscription.cardId) ?? null) : null;

  const deleteBody =
    chargeCount > 0
      ? `${name} will be removed from your subscriptions. Its ${chargeCount === 1 ? '1 charge stays' : `${chargeCount} charges stay`} ${
          subscriptionCard ? `on ${subscriptionCard.nickname}` : 'in your records'
        } as one-time charges. This can't be undone.`
      : `${name} will be removed from this phone. This can't be undone.`;

  const title = mode === 'add' ? 'Add subscription' : 'Edit subscription';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom', 'left', 'right']}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
          hitSlop={8}
          style={styles.headerButton}
          testID="subscription-form-cancel"
        >
          <Icon name="close" color={colors.textPrimary} />
        </Pressable>
        <AppText variant="heading" style={styles.headerTitle} accessibilityRole="header" numberOfLines={1}>
          {title}
        </AppText>
        <Pressable
          onPress={onSave}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Save"
          accessibilityState={{ disabled: saving }}
          style={styles.headerButton}
          testID="subscription-form-save-header"
        >
          <AppText variant="bodyStrong" color="primary" style={{ opacity: saving ? 0.5 : 1 }}>
            Save
          </AppText>
        </Pressable>
      </View>

      <KeyboardAvoidingView behavior={keyboardAvoidingBehavior} style={styles.root}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.scroll, { paddingHorizontal: layout.screenPadding }]}
        >
          <View style={[styles.inner, { maxWidth: layout.maxContentWidth }]}>
            {saveError ? (
              <Banner tone="danger" icon="alert-circle-outline" message={SUBSCRIPTION_SAVE_ERROR} testID="subscription-save-error" live />
            ) : null}
            {prefilled ? (
              <View style={styles.banner}>
                <Banner tone="info" icon="information-outline" message={PREFILL_MESSAGE} testID="prefill-banner" />
              </View>
            ) : null}

            <View onLayout={(e) => record('serviceName', e)}>
              <AppInput
                ref={nameRef}
                testID="input-service-name"
                label="Service name"
                placeholder="e.g. Netflix"
                value={values.serviceName}
                onChangeText={(text) => update({ ...values, serviceName: text })}
                onBlur={onNameBlur}
                autoCapitalize="words"
                {...NO_AUTOFILL}
                counterMax={SERVICE_NAME_MAX}
                returnKeyType="next"
                onSubmitEditing={() => amountRef.current?.focus()}
                error={errorFor('serviceName')}
              />
            </View>

            <View onLayout={(e) => record('amount', e)}>
              <AppInput
                ref={amountRef}
                testID="input-amount"
                label="Amount"
                a11yLabel={`Amount in ${values.currency}`}
                placeholder="549.00"
                value={values.amount}
                onChangeText={(text) => update({ ...values, amount: text })}
                onBlur={() => blur('amount')}
                keyboardType="decimal-pad"
                {...NO_AUTOFILL}
                prefix={
                  <AppText color="textSecondary" style={styles.prefix} importantForAccessibility="no">
                    {currencyPrefix(values.currency)}
                  </AppText>
                }
                error={errorFor('amount')}
              />
            </View>

            <AppSelect
              testID="select-currency"
              label="Currency"
              placeholder="Choose the currency"
              options={currencies}
              value={values.currency}
              onChange={(currency) => update({ ...values, currency })}
            />

            <View onLayout={(e) => record('cycle', e)}>
              <SegmentedControl
                ref={cycleRef}
                testID="segment-cycle"
                label="Billing"
                options={CYCLE_OPTIONS}
                value={values.cycle}
                layout="auto"
                onChange={(cycle) => update({ ...values, cycle })}
                error={errorFor('cycle')}
              />
            </View>

            <DateField
              testID="input-next-charge"
              label="Next charge date (optional)"
              value={values.nextChargeDate}
              onChange={(nextChargeDate) => update({ ...values, nextChargeDate })}
              helper={datePassed ? 'This date has passed.' : null}
              helperTone="warning"
            />

            <ReminderField
              value={values.reminderLeadDays}
              defaultDays={reminderDefaultDays}
              onChange={(reminderLeadDays) => update({ ...values, reminderLeadDays })}
              cancelled={values.status === 'cancelled'}
              hasDate={values.nextChargeDate !== null}
              blocked={notificationsBlocked}
            />

            <CardSelectField
              label="Card (optional)"
              cards={cards}
              value={values.cardId}
              onChange={(cardId) => update({ ...values, cardId })}
              onAddCard={onAddCard}
              testID="select-card"
            />

            <View onLayout={(e) => record('manageUrl', e)}>
              <AppInput
                ref={linkRef}
                testID="input-manage-url"
                label="Manage link (optional)"
                placeholder="https://"
                value={values.manageUrl}
                onChangeText={(text) => {
                  setLinkEdited(true);
                  update({ ...values, manageUrl: text });
                }}
                onBlur={() => blur('manageUrl')}
                keyboardType="url"
                autoCapitalize="none"
                {...NO_AUTOFILL}
                returnKeyType="done"
                error={linkError}
                helper={!linkError && host ? `Opens ${host}` : null}
              />
            </View>

            {mode === 'edit' ? (
              <SegmentedControl
                testID="segment-status"
                label="Status"
                options={STATUS_OPTIONS}
                value={values.status}
                onChange={(status) => update({ ...values, status })}
                helper={values.status === 'cancelled' ? "Cancelled subscriptions aren't counted in your monthly total." : null}
              />
            ) : null}

            <AppButton
              label={mode === 'add' ? 'Save subscription' : 'Save changes'}
              onPress={onSave}
              loading={saving}
              testID="subscription-form-save"
              style={styles.save}
            />
            {mode === 'edit' && onDelete ? (
              <AppButton
                label="Delete subscription"
                variant="dangerText"
                onPress={() => setConfirmDelete(true)}
                testID="subscription-delete"
                style={styles.delete}
              />
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <AppDialog
        visible={duplicate !== null}
        testID="subscription-duplicate-dialog"
        title={`${values.serviceName.trim()} is already on this card`}
        body={`You already have ${values.serviceName.trim()} on ${selectedCard ? cardLabel(selectedCard) : 'Unassigned'}. Add it anyway?`}
        cancel={{ label: 'Go back', onPress: () => setDuplicate(null), testID: 'subscription-duplicate-back' }}
        confirm={{
          label: 'Add anyway',
          testID: 'subscription-duplicate-add',
          onPress: () => {
            setDuplicate(null);
            const input = toSubscriptionInput(values);
            if (input) void save(input);
          },
        }}
      />
      <AppDialog
        visible={confirmDelete}
        testID="subscription-delete-dialog"
        title={`Delete ${name}?`}
        body={deleteBody}
        cancel={{ label: 'Cancel', onPress: () => setConfirmDelete(false), testID: 'subscription-delete-cancel' }}
        confirm={{
          label: 'Delete',
          variant: 'danger',
          loading: deleting,
          onPress: () => void doDelete(),
          testID: 'subscription-delete-confirm',
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  headerButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  headerTitle: { flex: 1, textAlign: 'center' },
  scroll: { paddingTop: 16, paddingBottom: 32, alignItems: 'center' },
  inner: { width: '100%' },
  banner: { marginBottom: 20 },
  prefix: { marginRight: 8 },
  save: { marginTop: 8 },
  delete: { marginTop: 8 },
});
