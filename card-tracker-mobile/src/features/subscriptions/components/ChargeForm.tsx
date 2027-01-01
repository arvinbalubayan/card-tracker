import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '../../../components/AppButton';
import { AppDialog } from '../../../components/AppDialog';
import { AppInput } from '../../../components/AppInput';
import { AppSelect } from '../../../components/AppSelect';
import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import { DateField } from '../../../components/DateField';
import { Icon } from '../../../components/Icon';
import { currencyOptions } from '../../../constants/currencies';
import { useTheme } from '../../../hooks/useTheme';
import { cardLabel } from '../../../utils/a11y';
import { formatShortDate, parseDateOnly, toDateOnly } from '../../../utils/dates';
import { currencyPrefix, formatMoney } from '../../../utils/money';
import { keyboardAvoidingBehavior } from '../../../utils/platform';
import { CardSelectField } from '../../cards/components/CardSelectField';
import type { Card } from '../../cards/types';
import { CHARGE_FORM } from '../chargeCopy';
import {
  CHARGE_FIELD_ORDER,
  isChargeFormDirty,
  toChargeInput,
  validateChargeForm,
  visibleChargeError,
  type ChargeFormField,
  type ChargeFormValues,
} from '../chargeFormState';
import type { ChargeInput } from '../ledgerService';
import type { Charge, Subscription } from '../types';
import { SERVICE_NAME_MAX } from '../validation';

const NO_AUTOFILL = { autoComplete: 'off', importantForAutofill: 'no', autoCorrect: false, spellCheck: false } as const;

export interface ChargeFormProps {
  mode: 'add' | 'edit';
  initial: ChargeFormValues;
  /** Edit: the charge, its subscription and whether it is the newest of it. */
  charge?: Charge;
  subscription?: Subscription | null;
  newest?: boolean;
  cards: readonly Card[];
  /** Add: a charge that may already be here (design 5.3.4), or null. */
  findDuplicate?: (input: ChargeInput) => Promise<Charge | null>;
  /** Edit: whether the service has an active subscription on a card (the card helper). */
  hasSubscriptionOn?: (cardId: string) => Promise<boolean>;
  onSubmit: (input: ChargeInput) => Promise<void>;
  onDelete?: () => Promise<void>;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onAddCard?: () => void;
  /** For tests: today's date. */
  today?: Date;
}

/** Add a one-time charge by hand, or edit any charge (5.3, AC4, AC5). */
export function ChargeForm({
  mode,
  initial,
  charge,
  subscription = null,
  newest = false,
  cards,
  findDuplicate,
  hasSubscriptionOn,
  onSubmit,
  onDelete,
  onCancel,
  onDirtyChange,
  onAddCard,
  today: todayDate,
}: ChargeFormProps) {
  const { colors, layout } = useTheme();
  const todayValue = useMemo(() => todayDate ?? new Date(), [todayDate]);
  const today = toDateOnly(todayValue);
  const maximumDate = useMemo(() => parseDateOnly(today) ?? new Date(), [today]);
  const [values, setValues] = useState<ChargeFormValues>(initial);
  const [touched, setTouched] = useState<Partial<Record<ChargeFormField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [duplicate, setDuplicate] = useState<{ match: Charge; input: ChargeInput } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [joinsLookup, setJoinsLookup] = useState<{ cardId: string; has: boolean } | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const merchantRef = useRef<TextInputInstance>(null);
  const amountRef = useRef<TextInputInstance>(null);
  const currencies = useMemo(() => currencyOptions(initial.currency), [initial.currency]);

  const cardChanged = mode === 'edit' && values.cardId !== initial.cardId && values.cardId !== null;
  useEffect(() => {
    let active = true;
    const cardId = values.cardId;
    if (cardChanged && subscription && cardId && hasSubscriptionOn) {
      void hasSubscriptionOn(cardId)
        .then((has) => {
          if (active) setJoinsLookup({ cardId, has });
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [cardChanged, subscription, values.cardId, hasSubscriptionOn]);
  // Only the answer for the card now chosen counts (none while it is being checked).
  const joinsOnNewCard =
    cardChanged && subscription && joinsLookup && joinsLookup.cardId === values.cardId ? joinsLookup.has : null;

  const update = (next: ChargeFormValues) => {
    setValues(next);
    onDirtyChange?.(isChargeFormDirty(next, initial));
  };
  const blur = (field: ChargeFormField) => setTouched((t) => ({ ...t, [field]: true }));
  const errorFor = (field: ChargeFormField) => visibleChargeError(field, values, touched, submitted, today);

  async function save(input: ChargeInput) {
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

  async function onSave() {
    if (saving) return;
    setSubmitted(true);
    const errors = validateChargeForm(values, today);
    const first = CHARGE_FIELD_ORDER.find((f) => errors[f]);
    const input = toChargeInput(values, today);
    if (first || !input) {
      if (first === 'merchant') merchantRef.current?.focus();
      else if (first === 'amount') amountRef.current?.focus();
      AccessibilityInfo.announceForAccessibility(CHARGE_FORM.checkFields);
      return;
    }
    if (mode === 'add' && findDuplicate) {
      setSaving(true);
      const match = await findDuplicate(input).catch(() => null);
      setSaving(false);
      if (match) {
        setDuplicate({ match, input });
        return;
      }
    }
    await save(input);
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

  const service = subscription?.serviceName ?? '';
  const selectedCard = cards.find((c) => c.id === values.cardId) ?? null;
  const originalCard = cards.find((c) => c.id === initial.cardId) ?? null;

  let banner: { tone: 'warning' | 'info' | 'neutral'; icon: 'alert-circle-outline' | 'repeat' | 'information-outline'; text: string } | null = null;
  if (mode === 'edit' && charge?.reviewState === 'unconfirmed') {
    banner = { tone: 'warning', icon: 'alert-circle-outline', text: CHARGE_FORM.bannerUnconfirmed };
  } else if (mode === 'edit' && subscription) {
    banner = newest
      ? { tone: 'info', icon: 'repeat', text: CHARGE_FORM.bannerNewest(service) }
      : { tone: 'neutral', icon: 'information-outline', text: CHARGE_FORM.bannerOlder(service) };
  }

  let cardHelper: string | null = null;
  if (mode === 'add') cardHelper = values.cardId ? null : CHARGE_FORM.noCardHelper;
  else if (cardChanged && selectedCard) {
    if (!subscription) cardHelper = CHARGE_FORM.moveOneTime(values.merchant.trim() || (charge?.merchant ?? ''));
    else if (joinsOnNewCard === true) cardHelper = CHARGE_FORM.moveJoins(service, selectedCard.nickname);
    else if (joinsOnNewCard === false) {
      cardHelper = CHARGE_FORM.moveLeaves(service, originalCard?.nickname ?? 'Unassigned');
    }
  }

  const merchantHelper =
    mode === 'edit' && subscription && values.merchant !== initial.merchant ? CHARGE_FORM.staysPart(service) : null;

  const dupCard = duplicate ? (cards.find((c) => c.id === duplicate.match.cardId) ?? null) : null;
  const dupBody = duplicate
    ? `${CHARGE_FORM.duplicateBody(
        duplicate.match.merchant,
        formatMoney(duplicate.match.amountMinor, duplicate.match.currency),
        formatShortDate(duplicate.match.chargedAt),
        dupCard ? cardLabel(dupCard) : 'Unassigned',
      )}${duplicate.match.reviewState === 'unconfirmed' ? ` ${CHARGE_FORM.duplicateUnconfirmed}` : ''}`
    : '';

  const title = mode === 'add' ? CHARGE_FORM.addTitle : CHARGE_FORM.editTitle;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom', 'left', 'right']}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
          hitSlop={8}
          style={styles.headerButton}
          testID="charge-form-cancel"
        >
          <Icon name="close" color={colors.textPrimary} />
        </Pressable>
        <AppText variant="heading" style={styles.headerTitle} accessibilityRole="header" numberOfLines={1}>
          {title}
        </AppText>
        <Pressable
          onPress={() => void onSave()}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Save"
          accessibilityState={{ disabled: saving }}
          style={styles.headerButton}
          testID="charge-form-save-header"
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
              <View style={styles.banner}>
                <Banner tone="danger" icon="alert-circle-outline" message={CHARGE_FORM.saveError} testID="charge-save-error" live />
              </View>
            ) : null}
            {banner ? (
              <View style={styles.banner}>
                <Banner tone={banner.tone} icon={banner.icon} message={banner.text} testID="charge-form-banner" />
              </View>
            ) : null}

            <AppInput
              ref={merchantRef}
              testID="input-merchant"
              label={CHARGE_FORM.merchantLabel}
              placeholder={CHARGE_FORM.merchantPlaceholder}
              value={values.merchant}
              onChangeText={(merchant) => update({ ...values, merchant })}
              onBlur={() => blur('merchant')}
              autoCapitalize="words"
              {...NO_AUTOFILL}
              counterMax={SERVICE_NAME_MAX}
              returnKeyType="next"
              onSubmitEditing={() => amountRef.current?.focus()}
              error={errorFor('merchant')}
              helper={merchantHelper}
            />
            <AppInput
              ref={amountRef}
              testID="input-charge-amount"
              label={CHARGE_FORM.amountLabel}
              a11yLabel={`Amount in ${values.currency}`}
              placeholder="549.00"
              value={values.amount}
              onChangeText={(amount) => update({ ...values, amount })}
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
            <AppSelect
              testID="select-charge-currency"
              label={CHARGE_FORM.currencyLabel}
              placeholder="Choose the currency"
              options={currencies}
              value={values.currency}
              onChange={(currency) => update({ ...values, currency })}
            />
            <DateField
              testID="input-charge-date"
              label={CHARGE_FORM.dateLabel}
              value={values.chargedAt}
              onChange={(chargedAt) => update({ ...values, chargedAt })}
              clearable={false}
              maximumDate={maximumDate}
              error={errorFor('chargedAt')}
            />
            <CardSelectField
              label={CHARGE_FORM.cardLabel}
              cards={cards}
              value={values.cardId}
              onChange={(cardId) => update({ ...values, cardId })}
              onAddCard={onAddCard}
              // A charge on a card never goes back to Unassigned (Move rules).
              allowNone={mode === 'add' || initial.cardId === null}
              helper={cardHelper}
              testID="select-charge-card"
            />

            <AppButton
              label={mode === 'add' ? CHARGE_FORM.saveAdd : CHARGE_FORM.saveEdit}
              onPress={() => void onSave()}
              loading={saving}
              testID="charge-form-save"
              style={styles.save}
            />
            {mode === 'edit' && onDelete ? (
              <AppButton
                label={CHARGE_FORM.delete}
                variant="dangerText"
                onPress={() => setConfirmDelete(true)}
                testID="charge-form-delete"
                style={styles.save}
              />
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <AppDialog
        visible={duplicate !== null}
        testID="charge-duplicate-dialog"
        title={CHARGE_FORM.duplicateTitle}
        body={dupBody}
        cancel={{ label: CHARGE_FORM.goBack, onPress: () => setDuplicate(null), testID: 'charge-duplicate-back' }}
        confirm={{
          label: CHARGE_FORM.addAnyway,
          testID: 'charge-duplicate-add',
          onPress: () => {
            const input = duplicate?.input;
            setDuplicate(null);
            if (input) void save(input);
          },
        }}
      />
      <AppDialog
        visible={confirmDelete}
        testID="charge-form-delete-dialog"
        title="Delete this charge?"
        body={
          charge
            ? `${charge.merchant}, ${formatMoney(charge.amountMinor, charge.currency)} on ${formatShortDate(charge.chargedAt)}, will be deleted from this phone. This can't be undone.`
            : ''
        }
        cancel={{ label: 'Cancel', onPress: () => setConfirmDelete(false), testID: 'charge-form-delete-cancel' }}
        confirm={{
          label: 'Delete',
          variant: 'danger',
          loading: deleting,
          onPress: () => void doDelete(),
          testID: 'charge-form-delete-confirm',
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
});
