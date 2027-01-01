import { usePreventRemove, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';

import { AppDialog } from '../../../components/AppDialog';
import { useSnackbar } from '../../../context/SnackbarContext';
import type { AppStackNavigation, AppStackParamList } from '../../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { addCard, updateCard } from '../cardsSlice';
import { CardForm } from '../components/CardForm';
import { selectCards } from '../selectors';
import type { CardInput } from '../types';

export function CardFormScreen() {
  const navigation = useNavigation<AppStackNavigation>();
  const route = useRoute<RouteProp<AppStackParamList, 'CardForm'>>();
  const params = route.params;
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const cards = useAppSelector(selectCards);
  const editId = params.mode === 'edit' ? params.cardId : undefined;
  const card = editId ? cards.find((c) => c.id === editId) : undefined;
  // Keep the card as it was when the form opened, so a store update can't reset the form.
  const [initialCard] = useState(card);

  const [dirty, setDirty] = useState(false);
  const [discardAction, setDiscardAction] = useState<Parameters<typeof navigation.dispatch>[0] | null>(null);
  // Set after a successful save; the screen closes once the guard below is released.
  const [closing, setClosing] = useState(false);

  // Card deleted elsewhere while editing.
  useEffect(() => {
    if (params.mode === 'edit' && !initialCard) navigation.goBack();
  }, [initialCard, navigation, params.mode]);

  usePreventRemove(dirty && !closing, ({ data }) => setDiscardAction(data.action));

  useEffect(() => {
    if (closing) navigation.goBack();
  }, [closing, navigation]);

  const onSubmit = useCallback(
    async (input: CardInput) => {
      if (params.mode === 'edit' && editId) {
        await dispatch(updateCard({ id: editId, input })).unwrap();
        snackbar.show('Changes saved.');
      } else {
        await dispatch(addCard(input)).unwrap();
        snackbar.show('Card added.');
      }
      setClosing(true);
    },
    [dispatch, editId, params.mode, snackbar],
  );

  if (params.mode === 'edit' && !initialCard) return null;

  return (
    <>
      <CardForm
        mode={params.mode}
        card={initialCard}
        existingCards={cards}
        onSubmit={onSubmit}
        onCancel={() => navigation.goBack()}
        onDirtyChange={setDirty}
      />
      <AppDialog
        visible={discardAction !== null}
        testID="discard-dialog"
        title="Discard changes?"
        body={params.mode === 'add' ? "This card won't be saved." : "Your changes to this card won't be saved."}
        cancel={{ label: 'Keep editing', onPress: () => setDiscardAction(null), testID: 'discard-keep' }}
        confirm={{
          label: 'Discard',
          variant: 'danger',
          testID: 'discard-confirm',
          onPress: () => {
            const action = discardAction;
            setDiscardAction(null);
            if (action) navigation.dispatch(action);
          },
        }}
      />
    </>
  );
}
