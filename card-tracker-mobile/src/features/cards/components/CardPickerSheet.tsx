import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { BottomSheet } from '../../../components/BottomSheet';
import { Icon } from '../../../components/Icon';
import { getBrandLabel } from '../../../constants/cardBrands';
import { getCardColor } from '../../../constants/cardColors';
import { useTheme } from '../../../hooks/useTheme';
import { spellDigits } from '../../../utils/a11y';
import { getExpiryStatus } from '../../../utils/expiry';
import type { Card } from '../types';

interface CardPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  /** In the Cards list order. */
  cards: readonly Card[];
  selectedId: string | null;
  /** Called with the picked card, or null for "No card (Unassigned)". */
  onSelect: (cardId: string | null) => void;
  /** Shows "No card (Unassigned)" (Preview and Form only). */
  allowNone?: boolean;
  /** The last 4 the receipt gave: marks "Matches the receipt", or warns when the pick differs. */
  receiptLast4?: string | null;
  onAddCard?: () => void;
  title?: string;
  testID?: string;
}

/** Choose a card (5.11). Shared by the Preview, Unassigned, Subscription detail and the Form. */
export function CardPickerSheet({
  visible,
  onClose,
  cards,
  selectedId,
  onSelect,
  allowNone = false,
  receiptLast4,
  onAddCard,
  title = 'Choose a card',
  testID = 'card-picker',
}: CardPickerSheetProps) {
  const { colors, radius } = useTheme();
  const noMatch = receiptLast4 ? !cards.some((c) => c.last4 === receiptLast4) : false;

  return (
    <BottomSheet visible={visible} onClose={onClose} title={title} testID={testID}>
      {receiptLast4 && noMatch ? (
        <AppText variant="small" color="warning" style={styles.note}>
          {`This receipt says the card ends in ${receiptLast4}.`}
        </AppText>
      ) : null}
      {cards.length === 0 ? (
        <View style={styles.empty}>
          <AppText color="textSecondary">{"You haven't added any cards yet."}</AppText>
          {onAddCard ? <AppButton label="Add a card" onPress={onAddCard} testID={`${testID}-add-first`} /> : null}
        </View>
      ) : (
        <View accessibilityRole="radiogroup">
          {cards.map((card) => {
            const checked = card.id === selectedId;
            const matches = receiptLast4 === card.last4;
            const expired = getExpiryStatus(card.expMonth, card.expYear) === 'expired';
            const tags = [matches ? 'Matches the receipt' : null, expired ? 'Expired' : null].filter(Boolean);
            const detail = [`${getBrandLabel(card.brand)} •••• ${card.last4}`, ...tags].join(' · ');
            const a11y = [
              card.nickname,
              `${getBrandLabel(card.brand)} ending in ${spellDigits(card.last4)}`,
              matches ? 'matches the receipt' : null,
              expired ? 'expired' : null,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <Pressable
                key={card.id}
                testID={`${testID}-card-${card.id}`}
                onPress={() => onSelect(card.id)}
                accessibilityRole="radio"
                accessibilityLabel={a11y}
                accessibilityState={{ checked }}
                style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
              >
                <View style={[styles.swatch, { backgroundColor: getCardColor(card.colorId).hex, borderRadius: 2 }]} />
                <View style={styles.text}>
                  <AppText color={checked ? 'primary' : 'textPrimary'} variant={checked ? 'bodyStrong' : 'body'}>
                    {card.nickname}
                  </AppText>
                  <AppText variant="small" color={matches ? 'primary' : 'textSecondary'}>
                    {detail}
                  </AppText>
                </View>
                {checked ? <Icon name="check" color={colors.primary} /> : null}
              </Pressable>
            );
          })}
          {allowNone ? (
            <Pressable
              testID={`${testID}-none`}
              onPress={() => onSelect(null)}
              accessibilityRole="radio"
              accessibilityLabel="No card, Unassigned"
              accessibilityState={{ checked: selectedId === null }}
              style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
            >
              <View style={[styles.swatch, { borderColor: colors.borderStrong, borderWidth: 1, borderRadius: radius.pill }]} />
              <View style={styles.text}>
                <AppText color={selectedId === null ? 'primary' : 'textPrimary'}>No card (Unassigned)</AppText>
              </View>
              {selectedId === null ? <Icon name="check" color={colors.primary} /> : null}
            </Pressable>
          ) : null}
        </View>
      )}
      {cards.length > 0 && onAddCard ? (
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
      ) : null}
      {cards.length > 0 && onAddCard ? (
        <AppButton label="Add a card" icon="plus" variant="text" onPress={onAddCard} testID={`${testID}-add`} style={styles.add} />
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  note: { paddingHorizontal: 16, paddingBottom: 8 },
  empty: { padding: 16, gap: 12 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  swatch: { width: 12, height: 12 },
  text: { flex: 1 },
  divider: { height: StyleSheet.hairlineWidth, marginTop: 8 },
  add: { alignSelf: 'flex-start', marginLeft: 4 },
});
