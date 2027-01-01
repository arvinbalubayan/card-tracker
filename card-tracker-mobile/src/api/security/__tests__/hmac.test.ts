import { fromHex, hmacSha256, toHex, utf8Bytes } from '../hmac';

const bytes = (n: number, value: number) => new Uint8Array(n).fill(value);
const ascii = (text: string) => utf8Bytes(text);

// RFC 4231, HMAC-SHA-256 test cases 1 to 4, 6 and 7 (case 5 is a truncated output).
const VECTORS: [string, Uint8Array, Uint8Array, string][] = [
  ['1', bytes(20, 0x0b), ascii('Hi There'), 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'],
  ['2', ascii('Jefe'), ascii('what do ya want for nothing?'), '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'],
  ['3', bytes(20, 0xaa), bytes(50, 0xdd), '773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe'],
  [
    '4',
    Uint8Array.from({ length: 25 }, (_, i) => i + 1),
    bytes(50, 0xcd),
    '82558a389a443c0ea4cc819899f2083a85f0faa3e578f8077a2e3ff46729665b',
  ],
  [
    '6',
    bytes(131, 0xaa),
    ascii('Test Using Larger Than Block-Size Key - Hash Key First'),
    '60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54',
  ],
  [
    '7',
    bytes(131, 0xaa),
    ascii(
      'This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm.',
    ),
    '9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2',
  ],
];

describe('hmacSha256 (RFC 2104)', () => {
  it.each(VECTORS)('matches RFC 4231 test case %s', async (_name, key, data, expected) => {
    expect(toHex(await hmacSha256(key, data))).toBe(expected);
  });

  it('encodes UTF-8 like the platform', () => {
    expect(toHex(utf8Bytes('₱ é 😀'))).toBe('e282b120c3a920f09f9880');
  });

  it('round-trips hex', () => {
    expect(fromHex('00ff10')).toEqual(Uint8Array.from([0, 255, 16]));
    expect(fromHex('zz')).toBeNull();
  });
});
