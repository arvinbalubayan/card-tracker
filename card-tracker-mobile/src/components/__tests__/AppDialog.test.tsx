import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '../../../test/renderWithProviders';
import { AppDialog } from '../AppDialog';

// The dialog's button order by width, and the ways it closes.
let mockDimensions = { width: 390, height: 800, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockDimensions }));
const setWidth = (width: number) => {
  mockDimensions = { ...mockDimensions, width };
};
beforeEach(() => {
  mockDimensions = { width: 390, height: 800, scale: 2, fontScale: 1 };
});

async function setup() {
  const onCancel = jest.fn();
  const onConfirm = jest.fn();
  await renderWithProviders(
    <AppDialog
      visible
      title="Delete card?"
      body="This can't be undone."
      cancel={{ label: 'Cancel', onPress: onCancel, testID: 'cancel' }}
      confirm={{ label: 'Delete', variant: 'danger', onPress: onConfirm, testID: 'confirm' }}
      testID="dialog"
    />,
  );
  return { onCancel, onConfirm };
}

const order = () => screen.getAllByRole('button').map((b) => b.props.testID as string | undefined).filter(Boolean);

describe('AppDialog', () => {
  it('puts Cancel before the action side by side on a wide screen', async () => {
    setWidth(800);
    await setup();
    expect(order()).toEqual(['cancel', 'confirm']);
  });

  it('stacks the action above Cancel on a narrow screen', async () => {
    setWidth(200);
    await setup();
    expect(order()).toEqual(['confirm', 'cancel']);
  });

  it('confirms with the action, and cancels from the button or the back gesture', async () => {
    const { onCancel, onConfirm } = await setup();
    await fireEvent.press(screen.getByTestId('confirm'));
    expect(onConfirm).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('cancel'));
    await fireEvent(screen.getByTestId('dialog'), 'requestClose');
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
