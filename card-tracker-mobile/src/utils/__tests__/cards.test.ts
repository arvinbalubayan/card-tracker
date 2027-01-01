import type { Card } from '../../features/cards/types';
import { getCardA11yLabel, spellDigits } from '../a11y';
import { attentionMessage, countAttention, findDuplicateCards, maskedNumber, sortCards } from '../cards';

const today = new Date(2026, 11, 22);

function card(partial: Partial<Card> & Pick<Card, 'id'>): Card {
  return {
    nickname: 'Card',
    brand: 'visa',
    type: 'credit',
    bank: null,
    first4: null,
    last4: '1234',
    expMonth: 8,
    expYear: 2030,
    colorId: 'midnight',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...partial,
  };
}

describe('sortCards', () => {
  it('puts expired first, then expires soon, then A to Z by nickname', () => {
    const cards = [
      card({ id: 'ok-b', nickname: 'beta' }),
      card({ id: 'soon', nickname: 'Zed', expMonth: 1, expYear: 2027 }),
      card({ id: 'ok-a', nickname: 'Alpha' }),
      card({ id: 'expired', nickname: 'Yak', expMonth: 3, expYear: 2026 }),
      card({ id: 'ok-c', nickname: 'Charlie' }),
    ];
    expect(sortCards(cards, today).map((c) => c.id)).toEqual(['expired', 'soon', 'ok-a', 'ok-b', 'ok-c']);
  });

  it('does not mutate the input', () => {
    const cards = [card({ id: 'b', nickname: 'B' }), card({ id: 'a', nickname: 'A' })];
    sortCards(cards, today);
    expect(cards.map((c) => c.id)).toEqual(['b', 'a']);
  });
});

describe('findDuplicateCards', () => {
  const cards = [
    card({ id: '1', brand: 'visa', last4: '1234' }),
    card({ id: '2', brand: 'mastercard', last4: '1234' }),
    card({ id: '3', brand: 'visa', last4: '9999' }),
  ];

  it('matches on brand and last 4', () => {
    expect(findDuplicateCards(cards, { brand: 'visa', last4: '1234' }).map((c) => c.id)).toEqual(['1']);
    expect(findDuplicateCards(cards, { brand: 'amex', last4: '1234' })).toEqual([]);
  });

  it('excludes the card being edited', () => {
    expect(findDuplicateCards(cards, { brand: 'visa', last4: '1234' }, '1')).toEqual([]);
  });
});

describe('attention banner', () => {
  it('counts expired and soon cards', () => {
    const cards = [
      card({ id: '1', expMonth: 3, expYear: 2026 }),
      card({ id: '2', expMonth: 1, expYear: 2027 }),
      card({ id: '3' }),
    ];
    expect(countAttention(cards, today)).toEqual({ expired: 1, soon: 1 });
  });

  it('builds plural-aware copy', () => {
    expect(attentionMessage({ expired: 0, soon: 0 })).toBeNull();
    expect(attentionMessage({ expired: 1, soon: 0 })).toBe('1 card has expired');
    expect(attentionMessage({ expired: 2, soon: 0 })).toBe('2 cards have expired');
    expect(attentionMessage({ expired: 0, soon: 2 })).toBe('2 cards expire soon');
    expect(attentionMessage({ expired: 0, soon: 1 })).toBe('1 card expires soon');
    expect(attentionMessage({ expired: 1, soon: 1 })).toBe('1 card has expired and 1 expires soon');
  });
});

describe('masking and accessibility', () => {
  it('masks the number', () => {
    expect(maskedNumber(null, '5678')).toBe('•••• •••• •••• 5678');
    expect(maskedNumber('1234', '5678')).toBe('1234 •••• •••• 5678');
    expect(maskedNumber('4111', '5678', 'visa')).toBe('4111 •••• •••• 5678');
    expect(maskedNumber(null, '5678', 'mastercard')).toBe('•••• •••• •••• 5678');
  });

  it('shows 7 dots for Amex (15 digits), with or without the first 4 (AC11)', () => {
    expect(maskedNumber('3712', '1234', 'amex')).toBe('3712 ••••••• 1234');
    expect(maskedNumber(null, '1234', 'amex')).toBe('••••••• 1234');
  });

  it('spells digits one by one', () => {
    expect(spellDigits('1234')).toBe('1 2 3 4');
  });

  it('builds the tile label', () => {
    const label = getCardA11yLabel(
      { nickname: 'Everyday Visa', brand: 'visa', type: 'credit', bank: 'BDO', last4: '1234', expMonth: 1, expYear: 2027 },
      today,
      'en-US',
    );
    expect(label).toBe('Everyday Visa. Visa credit card ending in 1 2 3 4. Expires January 2027. Expires soon. BDO.');
  });

  it('omits the bank when not set', () => {
    const label = getCardA11yLabel(
      { nickname: 'Debit', brand: 'mastercard', type: 'debit', bank: null, last4: '0042', expMonth: 8, expYear: 2030 },
      today,
      'en-US',
    );
    expect(label).toBe('Debit. Mastercard debit card ending in 0 0 4 2. Expires August 2030.');
  });
});
