import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import {
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';

import { AppText } from '../../../components/AppText';
import { FieldError } from '../../../components/FieldError';
import type { CardBrand } from '../../../constants/cardBrands';
import { useTheme } from '../../../hooks/useTheme';
import { messages } from '../../../utils/validation';

export type CardNumberPart = 'first4' | 'last4';

export interface CardNumberInputHandle {
  focus: (part: CardNumberPart) => void;
}

interface CardNumberInputProps {
  first4: string;
  last4: string;
  /** Amex cards have 15 digits, so the masked middle shows 7 dots instead of 8. */
  brand: CardBrand | null;
  onChangeFirst4: (text: string) => void;
  onChangeLast4: (text: string) => void;
  onBlurFirst4: () => void;
  onBlurLast4: () => void;
  first4Error: string | null;
  last4Error: string | null;
  /** Next on the last segment. */
  onSubmitLast4?: () => void;
}

/** Segment width at 100% font size. */
const SEGMENT_WIDTH = 64;

export const MIDDLE_DOTS = { default: '•••• ••••', amex: '•••••••' } as const;

/** Messages that don't say which part they are about get the part named in front. */
function namePart(part: CardNumberPart, message: string | null): string | null {
  if (message === messages.digitsOnly || message === messages.fourDigitsIncomplete) {
    return `${part === 'first4' ? 'First 4 digits' : 'Last 4 digits'}: ${message}`;
  }
  return message;
}

/**
 * One "Card number" box: [first 4] •••• •••• [last 4]. Only the two 4-digit segments are
 * editable. The masked middle is plain text: not focusable, not selectable, hidden from screen
 * readers. Each segment is sanitised by the parent (digits only, at most 4, a longer paste is
 * rejected), so the form never holds more than these 8 digits.
 *
 * - When the first segment reaches 4 digits, focus moves to the last segment.
 * - Backspace in an empty last segment moves focus back to the first.
 * - No maxLength on either segment: it would cut a pasted number down to its first digits.
 */
export const CardNumberInput = forwardRef<CardNumberInputHandle, CardNumberInputProps>(function CardNumberInput(
  {
    first4,
    last4,
    brand,
    onChangeFirst4,
    onChangeLast4,
    onBlurFirst4,
    onBlurLast4,
    first4Error,
    last4Error,
    onSubmitLast4,
  },
  ref,
) {
  const { colors, radius, typography } = useTheme();
  const { fontScale } = useWindowDimensions();
  // Each segment grows with the font so 4 digits always fit (AC10).
  const segmentWidth = Math.ceil(SEGMENT_WIDTH * Math.max(1, fontScale));
  const [focused, setFocused] = useState<CardNumberPart | null>(null);
  const first4Ref = useRef<TextInputInstance>(null);
  const last4Ref = useRef<TextInputInstance>(null);

  useImperativeHandle(ref, () => ({
    focus: (part) => (part === 'first4' ? first4Ref : last4Ref).current?.focus(),
  }));

  const firstError = namePart('first4', first4Error);
  const lastError = namePart('last4', last4Error);
  const hasError = Boolean(firstError ?? lastError);
  const borderColor = hasError ? colors.danger : focused ? colors.primary : colors.border;

  const segmentProps: Partial<TextInputProps> = {
    keyboardType: 'number-pad',
    inputMode: 'numeric',
    autoComplete: 'off',
    importantForAutofill: 'no',
    textContentType: 'none',
    autoCorrect: false,
    contextMenuHidden: false,
    placeholderTextColor: colors.textMuted,
    style: [styles.segment, typography.digits, { color: colors.textPrimary, minWidth: segmentWidth }],
  };

  return (
    <View style={styles.wrapper}>
      <AppText variant="small" color="textSecondary" style={styles.label} importantForAccessibility="no">
        Card number
      </AppText>
      <View
        testID="card-number-field"
        style={[
          styles.field,
          {
            borderColor,
            borderWidth: hasError || focused ? 2 : 1,
            borderRadius: radius.md,
            backgroundColor: colors.surface,
          },
        ]}
      >
        <TextInput
          {...segmentProps}
          ref={first4Ref}
          testID="input-first4"
          accessibilityLabel="First 4 digits of card number, optional"
          accessibilityHint={firstError ?? 'Used to detect the card brand'}
          aria-invalid={Boolean(firstError)}
          placeholder="1234"
          value={first4}
          onChangeText={(text) => {
            const wasComplete = first4.length === 4;
            onChangeFirst4(text);
            // Auto-advance only when this change completes the 4 digits (text is checked again
            // by the parent; a rejected change leaves `first4` as it was).
            if (!wasComplete && /^\d{4}$/.test(text)) last4Ref.current?.focus();
          }}
          onFocus={() => setFocused('first4')}
          onBlur={() => {
            setFocused(null);
            onBlurFirst4();
          }}
          returnKeyType="next"
          onSubmitEditing={() => last4Ref.current?.focus()}
        />
        <AppText
          variant="digits"
          color="textMuted"
          style={styles.middle}
          selectable={false}
          // Decorative, so the dots stay at their normal size and leave room for the digits.
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID="card-number-middle"
        >
          {brand === 'amex' ? MIDDLE_DOTS.amex : MIDDLE_DOTS.default}
        </AppText>
        <TextInput
          {...segmentProps}
          ref={last4Ref}
          testID="input-last4"
          accessibilityLabel="Last 4 digits of card number"
          accessibilityHint={lastError ?? undefined}
          aria-invalid={Boolean(lastError)}
          placeholder="5678"
          value={last4}
          onChangeText={onChangeLast4}
          onKeyPress={(e) => {
            if (e.nativeEvent.key === 'Backspace' && last4 === '') first4Ref.current?.focus();
          }}
          onFocus={() => setFocused('last4')}
          onBlur={() => {
            setFocused(null);
            onBlurLast4();
          }}
          returnKeyType="next"
          onSubmitEditing={onSubmitLast4}
        />
      </View>
      <FieldError message={firstError} testID="input-first4-error" />
      <FieldError message={lastError} testID="input-last4-error" />
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: { marginBottom: 16 },
  label: { marginBottom: 6 },
  // At large font sizes the last segment wraps onto a second line inside the same box.
  field: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: 12,
  },
  segment: { paddingVertical: 12, textAlign: 'center' },
  middle: { marginHorizontal: 12 },
});
