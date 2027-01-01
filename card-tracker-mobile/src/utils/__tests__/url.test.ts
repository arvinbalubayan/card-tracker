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

describe('punycode and hostname edge cases', () => {
  it('encodes labels with no ASCII letters, and long ones, as RFC 3492 does', () => {
    // Reference values from Node's url.domainToASCII.
    expect(toAsciiHostname('他们为什么不说中文.example')).toBe('xn--ihqwcrb4cv8a8dqg056pqjye.example');
    expect(toAsciiHostname('ليهمابتكلموشعربي؟.example')).toBe('xn--egbpdaj6bu4bxfgehfvwxn.example');
    expect(toAsciiHostname('日本語.JP')).toBe('xn--wgv71a119e.jp');
    expect(toAsciiHostname('MÜNCHEN.de')).toBe('xn--mnchen-3ya.de');
  });

  it('accepts an internationalised top-level domain', () => {
    expect(displayHostname('https://example.日本')).toBe('example.xn--wgv71a');
  });

  it('rejects bad labels and ports outside 1 to 65535', () => {
    expect(isValidHttpsUrl('https://-bad.example.com/')).toBe(false);
    expect(isValidHttpsUrl('https://a..example.com/')).toBe(false);
    expect(isValidHttpsUrl('https://example.com:0/')).toBe(false);
    expect(isValidHttpsUrl('https://example.com:65536/')).toBe(false);
    expect(isValidHttpsUrl('https://example.com:443/')).toBe(true);
    expect(isValidHttpsUrl('   ')).toBe(false);
  });
});
