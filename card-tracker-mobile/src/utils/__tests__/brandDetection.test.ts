import { detectBrand } from '../brandDetection';

describe('detectBrand', () => {
  it('Visa: 4', () => {
    expect(detectBrand('4000')).toBe('visa');
    expect(detectBrand('4111')).toBe('visa');
    expect(detectBrand('4999')).toBe('visa');
  });

  it('Mastercard: 51–55', () => {
    for (const p of ['5100', '5199', '5200', '5300', '5400', '5500', '5599']) {
      expect(detectBrand(p)).toBe('mastercard');
    }
    expect(detectBrand('5099')).toBeNull();
    expect(detectBrand('5600')).toBeNull();
  });

  it('Mastercard: 2221–2720', () => {
    for (const p of ['2221', '2500', '2720']) expect(detectBrand(p)).toBe('mastercard');
    expect(detectBrand('2220')).toBeNull();
    expect(detectBrand('2721')).toBeNull();
  });

  it('Amex: 34 and 37', () => {
    expect(detectBrand('3400')).toBe('amex');
    expect(detectBrand('3499')).toBe('amex');
    expect(detectBrand('3700')).toBe('amex');
    expect(detectBrand('3799')).toBe('amex');
    expect(detectBrand('3500')).toBeNull();
    expect(detectBrand('3600')).toBeNull();
  });

  it('JCB: 3528–3589', () => {
    for (const p of ['3528', '3550', '3589']) expect(detectBrand(p)).toBe('jcb');
    expect(detectBrand('3527')).toBeNull();
    expect(detectBrand('3590')).toBeNull();
  });

  it('Discover: 6011', () => {
    expect(detectBrand('6011')).toBe('discover');
    expect(detectBrand('6010')).toBeNull();
    expect(detectBrand('6012')).toBeNull();
  });

  it('Discover: 644–649', () => {
    for (const p of ['6440', '6450', '6460', '6470', '6480', '6499']) expect(detectBrand(p)).toBe('discover');
    expect(detectBrand('6439')).toBeNull();
  });

  it('Discover: 65', () => {
    expect(detectBrand('6500')).toBe('discover');
    expect(detectBrand('6599')).toBe('discover');
  });

  it('UnionPay: 62', () => {
    expect(detectBrand('6200')).toBe('unionpay');
    expect(detectBrand('6222')).toBe('unionpay');
    expect(detectBrand('6299')).toBe('unionpay');
  });

  it('returns null for unknown prefixes', () => {
    for (const p of ['0000', '1234', '3000', '6100', '6300', '6600', '7000', '8000', '9999']) {
      expect(detectBrand(p)).toBeNull();
    }
  });

  it('returns null unless the input is exactly 4 digits', () => {
    expect(detectBrand('')).toBeNull();
    expect(detectBrand('4')).toBeNull();
    expect(detectBrand('411')).toBeNull();
    expect(detectBrand('41111')).toBeNull();
    expect(detectBrand('41a1')).toBeNull();
  });
});
