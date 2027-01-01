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

import { AppButton } from '../../../components/AppButton';
import { AppDialog } from '../../../components/AppDialog';
import { AppInput } from '../../../components/AppInput';
import { AppSelect } from '../../../components/AppSelect';
import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import { CardTile } from '../../../components/CardTile';
import { ColorSwatchPicker } from '../../../components/ColorSwatchPicker';
import { Icon } from '../../../components/Icon';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { CARD_BRANDS, CARD_TYPES, getBrandLabel } from '../../../constants/cardBrands';
import { BANK_MAX, NICKNAME_MAX } from '../../../constants/limits';
import { useTheme } from '../../../hooks/useTheme';
import { findDuplicateCards } from '../../../utils/cards';
import { getExpiryStatus } from '../../../utils/expiry';
import { keyboardAvoidingBehavior } from '../../../utils/platform';
import {
  formatExpiryInput,
  parseExpiry,
  rejectionMessage,
  sanitizeFirst4Input,
  sanitizeLast4Input,
} from '../../../utils/validation';
import {
  applyFirst4,
  FIELD_ORDER,
  initialValues,
  isDirty,
  toCardInput,
  validateAll,
  visibleError,
  type CardFormField,
  type CardFormValues,
} from '../cardFormState';
import type { Card, CardInput } from '../types';
import { CardNumberInput, type CardNumberInputHandle } from './CardNumberInput';

export interface CardFormProps {
  mode: 'add' | 'edit';
  card?: Card;
  existingCards: readonly Card[];
  onSubmit: (input: CardInput) => Promise<void>;
  /** Called by the close button. The screen decides whether to ask to discard. */
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export const SAFE_DATA_MESSAGE =
  'We only ask for the first and last 4 digits and expiry. Never your full number or CVV.';
export const SAVE_ERROR_MESSAGE = "We couldn't save this card. Please try again.";

export function CardForm({ mode, card, existingCards, onSubmit, onCancel, onDirtyChange }: CardFormProps) {
  const { colors, layout } = useTheme();
  const initial = useMemo(() => initialValues(card), [card]);
  const [values, setValues] = useState<CardFormValues>(initial);
  const [touched, setTouched] = useState<Partial<Record<CardFormField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [first4Rejection, setFirst4Rejection] = useState<string | null>(null);
  const [last4Rejection, setLast4Rejection] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [duplicates, setDuplicates] = useState<Card[] | null>(null);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const positions = useRef<Partial<Record<CardFormField, number>>>({});
  const nicknameRef = useRef<TextInputInstance>(null);
  const cardNumberRef = useRef<CardNumberInputHandle>(null);
  const expiryRef = useRef<TextInputInstance>(null);
  const bankRef = useRef<TextInputInstance>(null);
  const brandRef = useRef<ViewInstance>(null);
  const typeRef = useRef<ViewInstance>(null);

  const update = (next: CardFormValues) => {
    setValues(next);
    onDirtyChange?.(isDirty(next, initial));
  };
  const blur = (field: CardFormField) => setTouched((t) => ({ ...t, [field]: true }));
  const errorFor = (field: CardFormField) => visibleError(field, values, touched, submitted);

  const onFirst4Change = (text: string) => {
    const result = sanitizeFirst4Input(text, values.first4);
    setFirst4Rejection(result.rejection ? rejectionMessage(result.rejection, 'first4') : null);
    if (result.value !== values.first4) update(applyFirst4(values, result.value));
  };

  const onLast4Change = (text: string) => {
    const result = sanitizeLast4Input(text, values.last4);
    setLast4Rejection(result.rejection ? rejectionMessage(result.rejection, 'last4') : null);
    if (result.value !== values.last4) update({ ...values, last4: result.value });
  };

  const parsedExpiry = parseExpiry(values.expiry);
  const expiryStatus = parsedExpiry ? getExpiryStatus(parsedExpiry.month, parsedExpiry.year) : null;
  const expiryError = errorFor('expiry');
  const expiryHelper =
    !expiryError && expiryStatus === 'expired'
      ? { text: 'This card has expired. You can still save it.', tone: 'danger' as const }
      : !expiryError && expiryStatus === 'soon'
        ? { text: 'This card expires soon.', tone: 'warning' as const }
        : null;

  function focusField(field: CardFormField) {
    const y = positions.current[field];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
    if (field === 'first4' || field === 'last4') {
      cardNumberRef.current?.focus(field);
      return;
    }
    const inputs: Partial<Record<CardFormField, React.RefObject<TextInputInstance | null>>> = {
      nickname: nicknameRef,
      expiry: expiryRef,
      bank: bankRef,
    };
    const input = inputs[field];
    if (input?.current) {
      input.current.focus();
      return;
    }
    const group = field === 'brand' ? brandRef.current : field === 'type' ? typeRef.current : null;
    const node = group ? findNodeHandle(group) : null;
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  }

  async function save(input: CardInput) {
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
    const errors = validateAll(values);
    const firstInvalid = FIELD_ORDER.find((f) => errors[f]);
    const input = toCardInput(values);
    if (firstInvalid || !input) {
      if (firstInvalid) focusField(firstInvalid);
      AccessibilityInfo.announceForAccessibility('Check the highlighted fields.');
      return;
    }
    const matches = findDuplicateCards(existingCards, { brand: input.brand, last4: input.last4 }, card?.id);
    if (matches.length > 0) {
      setDuplicates(matches);
      return;
    }
    void save(input);
  }

  const record = (field: CardFormField, e: { nativeEvent: { layout: { y: number } } }) => {
    positions.current[field] = e.nativeEvent.layout.y;
  };

  const duplicateBody = duplicates?.[0]
    ? `You already have a ${getBrandLabel(duplicates[0].brand)} card ending in ${duplicates[0].last4} ("${duplicates[0].nickname}")${
        duplicates.length > 1 ? ` and ${duplicates.length - 1} other` : ''
      }. Save it anyway?`
    : '';

  const title = mode === 'add' ? 'Add card' : 'Edit card';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom', 'left', 'right']}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
          hitSlop={8}
          style={styles.headerButton}
          testID="form-cancel"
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
          testID="form-save-header"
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
              <Banner tone="danger" icon="alert-circle-outline" message={SAVE_ERROR_MESSAGE} testID="save-error" live />
            ) : null}

            <View style={styles.preview}>
              <CardTile
                preview
                variant="full"
                testID="card-preview"
                card={{
                  nickname: values.nickname,
                  brand: values.brand,
                  type: values.type,
                  bank: values.bank.trim() || null,
                  last4: values.last4,
                  expMonth: parsedExpiry?.month ?? null,
                  expYear: parsedExpiry?.year ?? null,
                  colorId: values.colorId,
                }}
              />
            </View>

            <View style={styles.banner}>
              <Banner tone="info" icon="shield-check-outline" message={SAFE_DATA_MESSAGE} />
            </View>

            <View onLayout={(e) => record('nickname', e)}>
              <AppInput
                ref={nicknameRef}
                testID="input-nickname"
                label="Nickname"
                placeholder="e.g. Everyday Visa"
                value={values.nickname}
                onChangeText={(text) => update({ ...values, nickname: text })}
                onBlur={() => blur('nickname')}
                autoCapitalize="words"
                // No keyboard learning or autofill: people sometimes type card details here.
                autoComplete="off"
                importantForAutofill="no"
                autoCorrect={false}
                spellCheck={false}
                maxLength={NICKNAME_MAX}
                counterMax={NICKNAME_MAX}
                returnKeyType="next"
                onSubmitEditing={() => cardNumberRef.current?.focus('first4')}
                error={errorFor('nickname')}
              />
            </View>

            <View
              onLayout={(e) => {
                record('first4', e);
                record('last4', e);
              }}
            >
              <CardNumberInput
                ref={cardNumberRef}
                first4={values.first4}
                last4={values.last4}
                brand={values.brand}
                onChangeFirst4={onFirst4Change}
                onChangeLast4={onLast4Change}
                onBlurFirst4={() => {
                  blur('first4');
                  setFirst4Rejection(null);
                }}
                onBlurLast4={() => {
                  blur('last4');
                  setLast4Rejection(null);
                }}
                first4Error={first4Rejection ?? errorFor('first4')}
                last4Error={last4Rejection ?? errorFor('last4')}
                onSubmitLast4={() => expiryRef.current?.focus()}
              />
            </View>

            <View onLayout={(e) => record('brand', e)}>
              <AppSelect
                ref={brandRef}
                testID="select-brand"
                label="Brand"
                placeholder="Choose the card brand"
                options={CARD_BRANDS}
                value={values.brand}
                onChange={(brand) => update({ ...values, brand, brandDetected: false })}
                error={errorFor('brand')}
                helper={
                  values.brandDetected ? (
                    <AppText variant="small" color="textSecondary" style={styles.note} testID="brand-detected-note">
                      Detected from the first digits
                    </AppText>
                  ) : null
                }
              />
            </View>

            <View onLayout={(e) => record('type', e)}>
              <SegmentedControl
                ref={typeRef}
                testID="segment-type"
                label="Type"
                options={CARD_TYPES}
                value={values.type}
                onChange={(type) => update({ ...values, type })}
                error={errorFor('type')}
              />
            </View>

            <View onLayout={(e) => record('expiry', e)}>
              <AppInput
                ref={expiryRef}
                testID="input-expiry"
                label="Expiry date"
                a11yLabel="Expiry date, month and year"
                accessibilityHint="Format: two digit month, slash, two digit year"
                placeholder="MM/YY"
                value={values.expiry}
                onChangeText={(text) => update({ ...values, expiry: formatExpiryInput(text, values.expiry) })}
                onBlur={() => blur('expiry')}
                keyboardType="number-pad"
                inputMode="numeric"
                autoComplete="off"
                importantForAutofill="no"
                textContentType="none"
                returnKeyType="next"
                onSubmitEditing={() => bankRef.current?.focus()}
                error={expiryError}
                helper={expiryHelper?.text}
                helperTone={expiryHelper?.tone}
              />
            </View>

            <View onLayout={(e) => record('bank', e)}>
              <AppInput
                ref={bankRef}
                testID="input-bank"
                label="Bank or issuer (optional)"
                placeholder="e.g. BDO, Chase"
                value={values.bank}
                onChangeText={(text) => update({ ...values, bank: text })}
                onBlur={() => blur('bank')}
                autoCapitalize="words"
                autoComplete="off"
                importantForAutofill="no"
                autoCorrect={false}
                spellCheck={false}
                maxLength={BANK_MAX}
                counterMax={BANK_MAX}
                returnKeyType="done"
                error={errorFor('bank')}
              />
            </View>

            <ColorSwatchPicker value={values.colorId} onChange={(colorId) => update({ ...values, colorId })} />

            <AppButton
              label={mode === 'add' ? 'Save card' : 'Save changes'}
              onPress={onSave}
              loading={saving}
              testID="form-save"
              style={styles.save}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <AppDialog
        visible={duplicates !== null}
        testID="duplicate-dialog"
        title="This card may already exist"
        body={duplicateBody}
        cancel={{ label: 'Go back', onPress: () => setDuplicates(null), testID: 'duplicate-go-back' }}
        confirm={{
          label: 'Save anyway',
          testID: 'duplicate-save-anyway',
          onPress: () => {
            setDuplicates(null);
            const input = toCardInput(values);
            if (input) void save(input);
          },
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  headerTitle: { flex: 1, textAlign: 'center' },
  scroll: { paddingTop: 16, paddingBottom: 32, alignItems: 'center' },
  inner: { width: '100%', gap: 0 },
  preview: { width: '70%', alignSelf: 'center', marginBottom: 16, marginTop: 8 },
  banner: { marginBottom: 20 },
  note: { marginTop: 6 },
  save: { marginTop: 8 },
});
