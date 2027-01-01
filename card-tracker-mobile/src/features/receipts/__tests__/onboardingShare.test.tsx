import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { addShareListener, discardPendingShare, hasPendingShare } from '../../../api/sources/shareIntent';
import { resetShareDiscarded, useDiscardSharesWhileOnboarding, useShareDiscarded } from '../onboardingShare';

jest.mock('../../../api/sources/shareIntent', () => ({
  addShareListener: jest.fn(),
  discardPendingShare: jest.fn(() => true),
  hasPendingShare: jest.fn(),
  takeSharedText: jest.fn(),
}));

function Probe() {
  useDiscardSharesWhileOnboarding();
  return <Text>{useShareDiscarded() ? 'discarded' : 'none'}</Text>;
}

afterEach(() => resetShareDiscarded());

describe('shares during onboarding (F1, decision 2)', () => {
  it('discards a waiting share unread and says so', async () => {
    jest.mocked(hasPendingShare).mockReturnValue(true);
    jest.mocked(addShareListener).mockReturnValue(null);
    await renderWithProviders(<Probe />);
    expect(discardPendingShare).toHaveBeenCalled();
    expect(screen.getByText('discarded')).toBeTruthy();
  });

  it('discards a share that arrives later', async () => {
    jest.mocked(hasPendingShare).mockReturnValue(false);
    let listener: () => void = () => undefined;
    jest.mocked(addShareListener).mockImplementation((l) => {
      listener = l;
      return { remove: jest.fn() } as never;
    });
    await renderWithProviders(<Probe />);
    expect(screen.getByText('none')).toBeTruthy();
    jest.mocked(hasPendingShare).mockReturnValue(true);
    await act(async () => listener());
    expect(screen.getByText('discarded')).toBeTruthy();
  });
});
