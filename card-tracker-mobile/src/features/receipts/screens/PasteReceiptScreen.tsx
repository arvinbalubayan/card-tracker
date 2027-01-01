import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View, type TextInputInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { readClipboardText } from '../../../api/clipboard/clipboard';
import { checkReceiptText, RECEIPT_TEXT_MAX } from '../../../api/parsing/text';
import { pastedMessage } from '../../../api/sources/sharedTextSource';
import { AppButton } from '../../../components/AppButton';
import { AppInput } from '../../../components/AppInput';
import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import { ModalHeader } from '../../../components/ModalHeader';
import { useTheme } from '../../../hooks/useTheme';
import type { AppStackNavigation } from '../../../navigation/types';
import { keyboardAvoidingBehavior } from '../../../utils/platform';
import { useCards } from '../../cards/useCards';
import { clearSession, startReading } from '../receiptSession';

export const PASTE_MESSAGES = {
  empty: 'Paste the text of a receipt or bank message first.',
  tooLong: 'This text is too long. Paste just the receipt or message, up to 20,000 characters.',
  clipboardEmpty: "There's nothing to paste. Copy the text first.",
} as const;

/** The counter shows from here (5.2). */
export const PASTE_COUNTER_FROM = 15_000;

function formatCount(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function lineCount(text: string): number {
  return text.length === 0 ? 0 : text.split('\n').length;
}

/**
 * Paste receipt (5.2, AC2). The text lives only in this screen's state: it is cleared when the
 * screen closes and is never logged, stored or put in params. Reading hands it to the same
 * pipeline as a share and pushes the preview with a session id.
 */
export function PasteReceiptScreen() {
  const navigation = useNavigation<AppStackNavigation>();
  const { colors, layout } = useTheme();
  const { cards } = useCards();
  const inputRef = useRef<TextInputInstance>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [helper, setHelper] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function paste() {
    const value = await readClipboardText();
    if (value.length === 0) {
      setHelper(PASTE_MESSAGES.clipboardEmpty);
      return;
    }
    setHelper(null);
    setError(null);
    setText(value);
  }

  function clear() {
    setText('');
    setError(null);
    inputRef.current?.focus();
  }

  async function read() {
    const check = checkReceiptText(text);
    if (check !== 'ok') {
      setError(check === 'empty' ? PASTE_MESSAGES.empty : PASTE_MESSAGES.tooLong);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    setReading(true);
    const { sessionId, done } = startReading(pastedMessage(text), 'pasted-text', cards);
    await done;
    // Closed while reading: no preview, and the session goes (N8).
    if (!mounted.current) {
      clearSession(sessionId);
      return;
    }
    setReading(false);
    navigation.navigate('ReceiptPreview', { sessionId, fromPaste: true });
  }

  const showCounter = text.length > PASTE_COUNTER_FROM;
  const over = text.length > RECEIPT_TEXT_MAX;
  const lines = lineCount(text);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom', 'left', 'right']}>
      <ModalHeader title="Paste receipt" onLeading={() => navigation.goBack()} testID="paste-header" />
      <KeyboardAvoidingView behavior={keyboardAvoidingBehavior} style={styles.root}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.scroll, { paddingHorizontal: layout.screenPadding }]}
        >
          <View style={[styles.inner, { maxWidth: layout.maxContentWidth }]}>
            <View style={styles.banner}>
              <Banner
                icon="shield-check-outline"
                message="The text is read on this phone and isn't saved. Only the details found, like the amount and date, are kept."
              />
            </View>
            <AppInput
              ref={inputRef}
              label="Receipt or bank text"
              value={text}
              onChangeText={(value) => {
                setText(value);
                if (error) setError(null);
                if (helper) setHelper(null);
              }}
              placeholder="Paste the text here"
              multiline
              textAlignVertical="top"
              autoComplete="off"
              importantForAutofill="no"
              autoCorrect={false}
              spellCheck={false}
              autoCapitalize="none"
              accessibilityHint={lines > 0 ? `${lines} ${lines === 1 ? 'line' : 'lines'} pasted` : undefined}
              error={error}
              helper={helper}
              inputStyle={styles.input}
              testID="paste-input"
            />
            {showCounter ? (
              <AppText
                variant="caption"
                color={over ? 'danger' : 'textMuted'}
                align="right"
                style={styles.counter}
                testID="paste-counter"
              >
                {`${formatCount(text.length)} / ${formatCount(RECEIPT_TEXT_MAX)}`}
              </AppText>
            ) : null}
            <View style={styles.actions}>
              <AppButton label="Paste" icon="content-paste" variant="secondary" onPress={() => void paste()} testID="paste-button" />
              {text.length > 0 ? <AppButton label="Clear" variant="text" onPress={clear} testID="paste-clear" /> : null}
            </View>
          </View>
        </ScrollView>
        <View style={styles.footerWrap}>
          <View style={[styles.footer, { maxWidth: layout.maxContentWidth, paddingHorizontal: layout.screenPadding }]}>
            <AppButton label="Read receipt" loading={reading} disabled={reading} onPress={() => void read()} testID="paste-read" />
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingTop: 16, paddingBottom: 24, alignItems: 'center' },
  inner: { width: '100%' },
  banner: { marginBottom: 20 },
  input: { minHeight: 200, maxHeight: 420 },
  counter: { marginTop: -8, marginBottom: 8 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  footerWrap: { alignItems: 'center' },
  footer: { width: '100%', paddingTop: 12, paddingBottom: 16 },
});
