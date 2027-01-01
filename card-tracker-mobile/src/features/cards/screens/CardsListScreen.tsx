import { useNavigation } from '@react-navigation/native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import { CardTile } from '../../../components/CardTile';
import { EmptyState } from '../../../components/EmptyState';
import { Fab } from '../../../components/Fab';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { SkeletonTile } from '../../../components/SkeletonTile';
import { useTheme } from '../../../hooks/useTheme';
import type { CardsNavigation } from '../../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { attentionMessage, countAttention } from '../../../utils/cards';
import { ResetAppDataDialog } from '../../reset/ResetAppDataDialog';
import { loadCards } from '../cardsSlice';
import { selectCardsStatus, selectSortedCards } from '../selectors';

export function CardsListScreen() {
  const navigation = useNavigation<CardsNavigation>();
  const dispatch = useAppDispatch();
  const [resetOpen, setResetOpen] = useState(false);
  const theme = useTheme();
  const { layout } = theme;
  const { width } = useWindowDimensions();
  const status = useAppSelector(selectCardsStatus);
  const cards = useAppSelector(selectSortedCards);
  const wide = width >= layout.wideBreakpoint;
  const attention = useMemo(() => attentionMessage(countAttention(cards)), [cards]);

  useEffect(() => {
    if (status === 'idle') void dispatch(loadCards());
  }, [dispatch, status]);

  const openForm = () => navigation.navigate('CardForm', { mode: 'add' });

  const header = (
    <View style={styles.header}>
      <AppText variant="title" accessibilityRole="header">
        Cards
      </AppText>
      {status === 'ready' && cards.length > 0 ? (
        <AppText variant="small" color="textSecondary">
          {cards.length === 1 ? '1 card' : `${cards.length} cards`}
        </AppText>
      ) : null}
      {status === 'ready' && attention ? (
        <View style={styles.attention}>
          <Banner tone="warning" icon="alert-outline" message={attention} testID="attention-banner" />
        </View>
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (status === 'error') {
    body = (
      <EmptyState
        testID="cards-error"
        icon="alert-circle-outline"
        title="We couldn't open your cards"
        body="Something went wrong reading the secure storage on this phone."
        action={
          <View style={styles.errorActions}>
            <AppButton label="Try again" onPress={() => void dispatch(loadCards())} />
            <AppButton
              label="Reset app data"
              variant="dangerText"
              onPress={() => setResetOpen(true)}
              testID="cards-reset"
            />
            <ResetAppDataDialog visible={resetOpen} onClose={() => setResetOpen(false)} />
          </View>
        }
      />
    );
  } else if (status !== 'ready') {
    body = (
      <View style={styles.skeletons} accessibilityLabel="Loading cards">
        <SkeletonTile />
        <SkeletonTile />
      </View>
    );
  } else if (cards.length === 0) {
    body = (
      <EmptyState
        testID="cards-empty"
        icon="credit-card-plus-outline"
        title="Add your first card"
        body="Track your cards with just the first and last 4 digits and the expiry date. No full card number. No CVV."
        action={<AppButton label="Add a card" onPress={openForm} testID="add-first-card" />}
      />
    );
  } else {
    body = (
      <FlatList
        key={wide ? 'wide' : 'narrow'}
        testID="cards-list"
        data={cards}
        numColumns={wide ? 2 : 1}
        keyExtractor={(card) => card.id}
        columnWrapperStyle={wide ? styles.columns : undefined}
        contentContainerStyle={[styles.listContent, { paddingBottom: layout.fabSpace + 16 }]}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <View style={wide ? styles.flex : undefined}>
            <CardTile
              card={item}
              testID={`card-tile-${item.id}`}
              onPress={() => navigation.navigate('CardDetail', { cardId: item.id })}
            />
          </View>
        )}
      />
    );
  }

  const showFab = status === 'ready' && cards.length > 0;

  return (
    <ScreenContainer edges={['top', 'left', 'right']} testID="cards-list-screen">
      {status === 'ready' && cards.length > 0 ? null : header}
      {body}
      {showFab ? <Fab label="Add card" onPress={openForm} testID="add-card-fab" /> : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: 16, paddingBottom: 16, gap: 4 },
  attention: { marginTop: 12 },
  listContent: { gap: 12 },
  columns: { gap: 12 },
  flex: { flex: 1 },
  skeletons: { gap: 12 },
  errorActions: { gap: 8 },
});
