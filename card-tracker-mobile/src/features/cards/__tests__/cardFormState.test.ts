import { applyFirst4, initialValues, isDirty, toCardInput, visibleError } from '../cardFormState';
import type { Card } from '../types';

const card: Card = {
  id: 'c1',
  nickname: 'Everyday',
  brand: 'visa',
  type: 'debit',
  bank: null,
  first4: '4111',
  last4: '1234',
  expMonth: 8,
  expYear: 2030,
  colorId: 'teal',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('cardFormState', () => {
  it('prefills edit values, marking a brand that matches the first 4 as detected', () => {
    expect(initialValues(card)).toMatchObject({ expiry: '08/30', bank: '', first4: '4111', brandDetected: true });
    expect(initialValues({ ...card, brand: 'other' }).brandDetected).toBe(false);
  });

  it('round-trips an existing card to the same input', () => {
    const { id, createdAt, updatedAt, ...input } = card;
    expect(toCardInput(initialValues(card))).toEqual(input);
  });

  it('applyFirst4 overrides a hand-picked brand only on a recognised prefix', () => {
    const picked = { ...initialValues(), brand: 'other' as const, brandDetected: false };
    expect(applyFirst4(picked, '3782')).toMatchObject({ brand: 'amex', brandDetected: true });
    expect(applyFirst4(picked, '9999')).toMatchObject({ brand: 'other', brandDetected: false });
  });

  it('isDirty compares every field', () => {
    const base = initialValues(card);
    expect(isDirty(base, base)).toBe(false);
    expect(isDirty({ ...base, colorId: 'plum' }, base)).toBe(true);
    expect(isDirty({ ...base, last4: '9999' }, base)).toBe(true);
  });

  it('hides required errors until blur with a value, or Save', () => {
    const empty = initialValues();
    expect(visibleError('last4', empty, { last4: true }, false)).toBeNull();
    expect(visibleError('last4', { ...empty, last4: '12' }, { last4: true }, false)).toBe('Enter all 4 digits.');
    expect(visibleError('last4', empty, {}, true)).toBe('Enter the last 4 digits of your card.');
  });
});
