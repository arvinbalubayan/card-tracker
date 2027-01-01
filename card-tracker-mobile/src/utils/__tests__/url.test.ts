import { displayHostname, isValidHttpsUrl, toAsciiHostname, validateHttpsUrl, urlMessages } from '../url';

describe('manage links (AC15)', () => {
  it('accepts https links and shows the hostname', () => {
    expect(isValidHttpsUrl('https://www.netflix.com/youraccount')).toBe(true);
    expect(displayHostname('https://www.netflix.com/youraccount')).toBe('www.netflix.com');
    expect(displayHostname('https://Example.COM:8443/a?b#c')).toBe('example.com');
  });

  it.each([
    'http://www.netflix.com',
    'javascript:alert(1)',
    'https://user@evil.example.com',
    'https://192.168.1.10/',
    'https://localhost/',
    'https://',
    'netflix.com',
    `https://example.com/${'a'.repeat(2100)}`,
  ])('rejects %s', (value) => {
    expect(validateHttpsUrl(value)).toBe(urlMessages.invalid);
    expect(displayHostname(value)).toBeNull();
  });

  it('shows internationalised hostnames in punycode', () => {
    expect(toAsciiHostname('bücher.example')).toBe('xn--bcher-kva.example');
    // A Cyrillic "а" look-alike can't pass as "apple.com".
    expect(displayHostname('https://аpple.com/')).toMatch(/^xn--/);
  });
});
