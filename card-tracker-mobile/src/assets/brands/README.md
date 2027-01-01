# Card brand logos

**The SVG files in this folder are PLACEHOLDERS, not the official logos.** Each one is a
dashed rounded rectangle with the brand name and the word "PLACEHOLDER". The developer did
not draw or copy any real brand artwork.

## For the owner: replacing them

Download each brand's official acceptance mark from its own brand or media center, and
replace the file with the same name:

| File | Brand |
|---|---|
| `visa.svg` | Visa |
| `mastercard.svg` | Mastercard |
| `amex.svg` | American Express |
| `jcb.svg` | JCB |
| `discover.svg` | Discover |
| `unionpay.svg` | UnionPay |

Then set `BRAND_LOGOS_ARE_PLACEHOLDERS` to `false` in `index.ts`.

Follow each brand's usage rules:
- Use the artwork as supplied: no recolouring, no distortion, no cropping.
- Keep the required clear space around the mark.
- Respect the minimum size. `BrandLogo` renders logos at 40 dp wide (list and form preview) and
  48 dp wide (card detail). If a brand's minimum is larger, change `LOGO_WIDTH` in
  `src/components/CardTile/BrandLogo.tsx`.
- Some marks require a specific background (for example a white or full-colour version on
  dark backgrounds). The tiles have coloured backgrounds, so pick the variant the brand allows.

"Other" has no logo: `BrandLogo` shows a generic card icon instead.

The files are imported as React components through `react-native-svg-transformer`
(see `metro.config.js`). In Jest they are replaced by `test/svgMock.tsx`.
