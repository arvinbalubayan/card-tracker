import { takeSharedText } from '../shareIntent';
import { sharedTextSource } from '../sharedTextSource';

jest.mock('../shareIntent', () => ({
  isShareIntakeAvailable: jest.fn(() => true),
  takeSharedText: jest.fn(),
}));

const query = { since: new Date(0).toISOString() };

describe('sharedTextSource', () => {
  it('passes a too-long share on as a flag with no text (N3)', async () => {
    jest.mocked(takeSharedText).mockReturnValueOnce({ text: '', subject: null, tooLong: true });
    const [message] = await sharedTextSource.fetchMessages(query);
    expect(message).toMatchObject({ body: '', tooLong: true, sourceKind: 'shared-text' });
  });

  it('reads a share once', async () => {
    jest.mocked(takeSharedText).mockReturnValueOnce({ text: 'Made-up text', subject: 'Receipt' }).mockReturnValueOnce(null);
    expect(await sharedTextSource.fetchMessages(query)).toHaveLength(1);
    expect(await sharedTextSource.fetchMessages(query)).toEqual([]);
  });
});
