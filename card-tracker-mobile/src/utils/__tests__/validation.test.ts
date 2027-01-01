import {
  formatExpiry,
  formatExpiryInput,
  getExpiryMonthError,
  messages,
  parseExpiry,
  sanitizeFourDigitInput,
  validateBank,
  validateBrand,
  validateExpiry,
  validateFirst4,
  validateLast4,
  validateNickname,
  validateType,
} from '../validation';

describe('validateLast4', () => {
  it('accepts exactly 4 digits', () => {
    expect(validateLast4('1234')).toBeNull();
    expect(validateLast4('0000')).toBeNull();
  });

  it.each([
    ['abcd', messages.digitsOnly],
    ['12a4', messages.digitsOnly],
    ['12 4', messages.digitsOnly],
    ['1 234', messages.digitsOnly],
    ['-123', messages.digitsOnly],
    ['123', messages.fourDigitsIncomplete],
    ['1', messages.fourDigitsIncomplete],
    ['12345', messages.last4TooLong],
    ['4111111111111111', messages.last4TooLong],
    ['4111 1111 1111 1111', messages.last4TooLong],
    ['', messages.last4Required],
  ])('rejects %p', (value, message) => {
    expect(validateLast4(value)).toBe(message);
  });
});

describe('validateFirst4', () => {
  it('is optional', () => {
    expect(validateFirst4('')).toBeNull();
  });

  it('accepts exactly 4 digits', () => {
    expect(validateFirst4('4111')).toBeNull();
  });

  it.each([
    ['41a1', messages.digitsOnly],
    ['4 11', messages.digitsOnly],
    ['411', messages.fourDigitsIncomplete],
    ['41111', messages.first4TooLong],
    ['4111-1111-1111-1111', messages.first4TooLong],
  ])('rejects %p', (value, message) => {
    expect(validateFirst4(value)).toBe(message);
  });
});

describe('sanitizeFourDigitInput', () => {
  it('accepts up to 4 digits', () => {
    expect(sanitizeFourDigitInput('1', '')).toEqual({ value: '1', rejection: null });
    expect(sanitizeFourDigitInput('1234', '123')).toEqual({ value: '1234', rejection: null });
  });

  it('allows clearing', () => {
    expect(sanitizeFourDigitInput('', '1234')).toEqual({ value: '', rejection: null });
  });

  it('keeps the previous value when a 5th digit is typed', () => {
    expect(sanitizeFourDigitInput('12345', '1234')).toEqual({ value: '1234', rejection: 'too-long' });
  });

  it('keeps the previous value, and none of the pasted digits, on a long paste', () => {
    expect(sanitizeFourDigitInput('4111111111111111', '')).toEqual({ value: '', rejection: 'too-long' });
    expect(sanitizeFourDigitInput('12 4111 1111 1111 1111', '12')).toEqual({ value: '12', rejection: 'too-long' });
  });

  it('never cuts a paste down to 4 digits', () => {
    const result = sanitizeFourDigitInput('5555444433332222', '');
    expect(result.value).not.toBe('5555');
    expect(result.value).not.toBe('2222');
  });

  it('rejects letters, spaces and dashes, keeping the previous value', () => {
    expect(sanitizeFourDigitInput('12a', '12')).toEqual({ value: '12', rejection: 'non-digit' });
    expect(sanitizeFourDigitInput('12 ', '12')).toEqual({ value: '12', rejection: 'non-digit' });
    expect(sanitizeFourDigitInput('1-2', '1')).toEqual({ value: '1', rejection: 'non-digit' });
  });
});

describe('formatExpiryInput', () => {
  it('turns a first digit of 2 to 9 into 0X/', () => {
    expect(formatExpiryInput('2', '')).toBe('02/');
    expect(formatExpiryInput('9', '')).toBe('09/');
  });

  it('keeps a first digit of 0 or 1', () => {
    expect(formatExpiryInput('0', '')).toBe('0');
    expect(formatExpiryInput('1', '')).toBe('1');
  });

  it('inserts the slash after two digits', () => {
    expect(formatExpiryInput('08', '0')).toBe('08/');
    expect(formatExpiryInput('08/2', '08/')).toBe('08/2');
    expect(formatExpiryInput('08/27', '08/2')).toBe('08/27');
  });

  it('removes the slash and the digit before it on backspace', () => {
    expect(formatExpiryInput('08', '08/')).toBe('0');
  });

  it('ignores non-digits and caps at MM/YY', () => {
    expect(formatExpiryInput('0a', '0')).toBe('0');
    expect(formatExpiryInput('08/279', '08/27')).toBe('08/27');
  });
});

describe('expiry parsing and validation', () => {
  it('parses MM/YY as 20YY', () => {
    expect(parseExpiry('08/27')).toEqual({ month: 8, year: 2027 });
    expect(parseExpiry('12/30')).toEqual({ month: 12, year: 2030 });
  });

  it.each(['00/27', '13/27', '8/27', '08/2', '0827', ''])('does not parse %p', (value) => {
    expect(parseExpiry(value)).toBeNull();
  });

  it('formats month and year', () => {
    expect(formatExpiry(8, 2027)).toBe('08/27');
    expect(formatExpiry(12, 2030)).toBe('12/30');
  });

  it('validates', () => {
    expect(validateExpiry('08/27')).toBeNull();
    expect(validateExpiry('01/20')).toBeNull(); // past expiries are allowed
    expect(validateExpiry('')).toBe(messages.expiryRequired);
    expect(validateExpiry('08/')).toBe(messages.expiryFormat);
    expect(validateExpiry('13/27')).toBe(messages.expiryMonth);
    expect(validateExpiry('00/')).toBe(messages.expiryMonth);
  });

  it('shows the month error as soon as two digits are typed', () => {
    expect(getExpiryMonthError('1')).toBeNull();
    expect(getExpiryMonthError('13/')).toBe(messages.expiryMonth);
    expect(getExpiryMonthError('12/')).toBeNull();
  });
});

describe('other fields', () => {
  it('nickname is required, trimmed, at most 30 characters', () => {
    expect(validateNickname('Everyday Visa')).toBeNull();
    expect(validateNickname('')).toBe(messages.nicknameRequired);
    expect(validateNickname('   ')).toBe(messages.nicknameRequired);
    expect(validateNickname('a'.repeat(30))).toBeNull();
    expect(validateNickname('a'.repeat(31))).toBe(messages.nicknameTooLong);
  });

  it('bank is optional, at most 40 characters', () => {
    expect(validateBank('')).toBeNull();
    expect(validateBank('b'.repeat(40))).toBeNull();
    expect(validateBank('b'.repeat(41))).toBe(messages.bankTooLong);
  });

  it('brand and type are required', () => {
    expect(validateBrand(null)).toBe(messages.brandRequired);
    expect(validateBrand('visa')).toBeNull();
    expect(validateType(null)).toBe(messages.typeRequired);
    expect(validateType('debit')).toBeNull();
  });
});

describe('formatExpiryInput: more than 4 digits', () => {
  it('rejects a change carrying more than 4 digits and keeps the previous value', () => {
    expect(formatExpiryInput('08/279', '08/27')).toBe('08/27');
    expect(formatExpiryInput('08/2', '08/')).toBe('08/2');
    // A pasted value is not cut down to its first 4 digits.
    expect(formatExpiryInput('4111111111111111', '')).toBe('');
    expect(formatExpiryInput('12/2030', '1')).toBe('1');
    expect(formatExpiryInput('0827', '')).toBe('08/27');
  });
});

describe('nickname and bank: no card numbers', () => {
  it.each(['4111111111111111', '4111 1111 1111 1111', '4111-1111-1111-1111', 'Visa 411111111111', 'a1234 5678 9012b'])(
    'rejects %p',
    (text) => {
      expect(validateNickname(text)).toBe(messages.looksLikeCardNumber);
      expect(validateBank(text)).toBe(messages.looksLikeCardNumber);
    },
  );

  it.each(['Visa 1234', 'BDO 2026', '12345678901', 'Card 1234 5678', '1234 / 5678 / 9012'])('accepts %p', (text) => {
    expect(validateNickname(text)).toBeNull();
    expect(validateBank(text)).toBeNull();
  });
});
