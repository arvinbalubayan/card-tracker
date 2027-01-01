import type { FC } from 'react';
import type { SvgProps } from 'react-native-svg';

import type { CardBrand } from '../../constants/cardBrands';
import AmexLogo from './amex.svg';
import DiscoverLogo from './discover.svg';
import JcbLogo from './jcb.svg';
import MastercardLogo from './mastercard.svg';
import UnionPayLogo from './unionpay.svg';
import VisaLogo from './visa.svg';

/**
 * Brand logo registry. The SVG files in this folder are PLACEHOLDERS until the owner drops
 * in the official artwork (see README.md). "Other" has no logo; BrandLogo shows a fallback.
 */
export const BRAND_LOGOS: Record<Exclude<CardBrand, 'other'>, FC<SvgProps>> = {
  visa: VisaLogo,
  mastercard: MastercardLogo,
  amex: AmexLogo,
  jcb: JcbLogo,
  discover: DiscoverLogo,
  unionpay: UnionPayLogo,
};

/** Set to false once every file here is the official artwork. */
export const BRAND_LOGOS_ARE_PLACEHOLDERS = true;
