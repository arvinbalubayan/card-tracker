import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppDialog } from '../../../components/AppDialog';
import { AppText } from '../../../components/AppText';
import { CardTile } from '../../../components/CardTile';
import { Icon, type IconName } from '../../../components/Icon';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { SettingsRow, SettingsSection } from '../../../components/SettingsRow';
import { getBrandLabel, getCardTypeLabel } from '../../../constants/cardBrands';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useTheme } from '../../../hooks/useTheme';
import type { CardsNavigation, CardsStackParamList } from '../../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import type { ColorToken } from '../../../theme/colors';
import { maskedNumber } from '../../../utils/cards';
import { formatMonthYear, formatShortDate } from '../../../utils/dates';
import { daysUntilExpiry, getExpiryStatus, isExpiringThisMonth } from '../../../utils/expiry';
import { formatExpiry } from '../../../utils/validation';
import { countForCard, type CardCounts } from '../../subscriptions/ledgerService';
import { deleteCard } from '../cardsSlice';
import { selectCardById } from '../selectors';
import type { Card } from '../types';

/** The Delete dialog's body (5.10, AC18). `counts` is null when they couldn't be read. */
export function deleteCardBody(card: Pick<Card, 'nickname' | 'last4'>, counts: CardCounts | null): string {
  const first = `"${card.nickname}" (•••• ${card.last4}) will be removed from this phone.`;
  if (!counts) return `${first} Any subscriptions and charges on it will move to Unassigned. This can't be undone.`;
  const subs = counts.subscriptions === 1 ? '1 subscription' : `${counts.subscriptions} subscriptions`;
  const charges = counts.charges === 1 ? '1 charge' : `${counts.charges} charges`;
  let what: string | null = null;
  if (counts.subscriptions > 0 && counts.charges > 0) what = `${subs} and ${charges}`;
  else if (counts.subscriptions > 0) what = subs;
  else if (counts.charges > 0) what = charges;
  if (!what) return `${first} This can't be undone.`;
  return `${first} Its ${what} will move to Unassigned, so you can put them on another card. This can't be undone.`;
}

function statusLine(card: Card): { text: string; color: ColorToken; icon?: IconName } {
  const status = getExpiryStatus(card.expMonth, card.expYear);
  const monthYear = formatMonthYear(card.expMonth, card.expYear);
  if (status === 'expired') return { text: `Expired in ${monthYear}`, color: 'danger', icon: 'alert-circle-outline' };
  if (status === 'soon') {
    const days = daysUntilExpiry(card.expMonth, card.expYear);
    const text = isExpiringThisMonth(card.expMonth, card.expYear)
      ? 'Expires this month'
      : `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
    return { text, color: 'warning', icon: 'clock-alert-outline' };
  }
  return { text: `Valid until ${monthYear}`, color: 'textSecondary' };
}

export function CardDetailScreen() {
  const navigation = useNavigation<CardsNavigation>();
  const route = useRoute<RouteProp<CardsStackParamList, 'CardDetail'>>();
  const { cardId } = route.params;
  const card = useAppSelector((s) => selectCardById(s, cardId));
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const { colors, radius } = useTheme();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [counts, setCounts] = useState<CardCounts | null>(null);
  const [deleteError, setDeleteError] = useState(false);
  const leaving = useRef(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: card?.nickname ?? '',
      headerRight: card
        ? () => (
            <Pressable
              onPress={() => navigation.navigate('CardForm', { mode: 'edit', cardId })}
              accessibilityRole="button"
              accessibilityLabel="Edit"
              hitSlop={8}
              style={styles.headerButton}
              testID="edit-card"
            >
              <AppText variant="bodyStrong" color="primary">
                Edit
              </AppText>
            </Pressable>
          )
        : undefined,
    });
  }, [card, cardId, navigation]);

  // Card not found (for example deleted elsewhere): back to the list.
  useEffect(() => {
    if (!card && !leaving.current) {
      leaving.current = true;
      navigation.goBack();
    }
  }, [card, navigation]);

  if (!card) return null;

  const line = statusLine(card);
  const rows: { label: string; value: string | null }[] = [
    { label: 'Brand', value: getBrandLabel(card.brand) },
    { label: 'Type', value: getCardTypeLabel(card.type) },
    { label: 'Bank or issuer', value: card.bank },
    { label: 'Card number', value: maskedNumber(card.first4, card.last4, card.brand) },
    { label: 'Expires', value: formatExpiry(card.expMonth, card.expYear) },
    { label: 'Added', value: formatShortDate(card.createdAt) },
  ];

  // The counts are read when Delete card is tapped; the dialog opens once they are in (5.10).
  async function askDelete() {
    try {
      setCounts(await countForCard(cardId));
    } catch {
      setCounts(null);
    }
    setConfirmDelete(true);
  }

  async function onDelete() {
    setConfirmDelete(false);
    try {
      leaving.current = true;
      await dispatch(deleteCard(cardId)).unwrap();
      snackbar.show('Card deleted.');
      navigation.goBack();
    } catch {
      leaving.current = false;
      setDeleteError(true);
    }
  }

  return (
    <ScreenContainer scroll edges={['left', 'right']} testID="card-detail-screen">
      <View style={styles.tile}>
        <CardTile card={card} variant="full" />
      </View>

      <View style={styles.status}>
        {line.icon ? <Icon name={line.icon} size={18} color={colors[line.color]} /> : null}
        <AppText color={line.color} testID="expiry-status-line">
          {line.text}
        </AppText>
      </View>

      <View style={[styles.rows, { backgroundColor: colors.surface, borderRadius: radius.md }]}>
        {rows.map((row, i) => (
          <View
            key={row.label}
            style={[styles.row, i > 0 ? { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth } : null]}
            accessible
            accessibilityLabel={`${row.label}, ${row.value ?? 'Not set'}`}
          >
            <AppText color="textSecondary">{row.label}</AppText>
            <AppText variant="bodyStrong" color={row.value ? 'textPrimary' : 'textMuted'} style={styles.value}>
              {row.value ?? 'Not set'}
            </AppText>
          </View>
        ))}
      </View>

      <SettingsSection title="Subscriptions">
        <SettingsRow
          variant="navigate"
          icon="repeat"
          label="Recent subscriptions"
          testID="recent-subscriptions"
          onPress={() => navigation.navigate('CardSubscriptions', { cardId })}
        />
      </SettingsSection>

      {deleteError ? (
        <AppText color="danger" align="center" accessibilityLiveRegion="polite" style={styles.deleteError}>
          {"We couldn't delete this card. Please try again."}
        </AppText>
      ) : null}

      <AppButton label="Delete card" variant="dangerText" onPress={() => void askDelete()} testID="delete-card" />

      <AppDialog
        visible={confirmDelete}
        testID="delete-dialog"
        title="Delete this card?"
        body={deleteCardBody(card, counts)}
        cancel={{ label: 'Cancel', onPress: () => setConfirmDelete(false), testID: 'delete-cancel' }}
        confirm={{ label: 'Delete', variant: 'danger', onPress: () => void onDelete(), testID: 'delete-confirm' }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  tile: { paddingTop: 16 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 16 },
  rows: { marginBottom: 24, overflow: 'hidden' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 52, paddingHorizontal: 16, gap: 12 },
  value: { flexShrink: 1, textAlign: 'right' },
  deleteError: { marginBottom: 8 },
});
