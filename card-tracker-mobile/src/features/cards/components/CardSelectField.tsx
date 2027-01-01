import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '../../../components/AppText';
import { Icon } from '../../../components/Icon';
import { useTheme } from '../../../hooks/useTheme';
import { cardLabel, cardLabelA11y } from '../../../utils/a11y';
import type { Card } from '../types';
import { CardPickerSheet } from './CardPickerSheet';

interface CardSelectFieldProps {
  label: string;
  cards: readonly Card[];
  value: string | null;
  onChange: (cardId: string | null) => void;
  onAddCard?: () => void;
  /** Offer "No card (Unassigned)". Default true. Edit charge turns it off for a charge on a card. */
  allowNone?: boolean;
  /** A line under the field. */
  helper?: string | null;
  testID?: string;
}

/** Looks like AppSelect; opens the CardPickerSheet with "No card". */
export function CardSelectField({
  label,
  cards,
  value,
  onChange,
  onAddCard,
  allowNone = true,
  helper,
  testID = 'select-card',
}: CardSelectFieldProps) {
  const { colors, radius } = useTheme();
  const [open, setOpen] = useState(false);
  const card = cards.find((c) => c.id === value) ?? null;
  return (
    <View style={styles.wrapper}>
      <AppText variant="small" color="textSecondary" style={styles.label} importantForAccessibility="no">
        {label}
      </AppText>
      <Pressable
        testID={testID}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${card ? cardLabelA11y(card) : 'no card'}`}
        accessibilityHint="Opens the list of cards"
        style={[styles.field, { borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface }]}
      >
        <AppText color={card ? 'textPrimary' : 'textMuted'} style={styles.value}>
          {card ? cardLabel(card) : 'No card'}
        </AppText>
        <Icon name="chevron-down" color={colors.textSecondary} />
      </Pressable>
      {helper ? (
        <AppText variant="small" color="textSecondary" style={styles.helper} accessibilityLiveRegion="polite" testID={`${testID}-helper`}>
          {helper}
        </AppText>
      ) : null}
      <CardPickerSheet
        visible={open}
        onClose={() => setOpen(false)}
        cards={cards}
        selectedId={value}
        allowNone={allowNone}
        onSelect={(id) => {
          setOpen(false);
          onChange(id);
        }}
        onAddCard={
          onAddCard
            ? () => {
                setOpen(false);
                onAddCard();
              }
            : undefined
        }
        testID={`${testID}-picker`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  helper: { marginTop: 6 },
  wrapper: { marginBottom: 16 },
  label: { marginBottom: 6 },
  field: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderWidth: 1 },
  value: { flex: 1 },
});
