import type { CardBrand, CardType } from '../../constants/cardBrands';
import type { CardColorId } from '../../constants/cardColors';

/**
 * A card as stored on this device. Only safe data: never a CVV or a full card number.
 * `first4` is optional and used to detect the brand (within PCI truncation limits).
 */
export interface Card {
  id: string;
  nickname: string;
  brand: CardBrand;
  type: CardType;
  bank: string | null;
  first4: string | null;
  last4: string;
  /** 1 to 12 */
  expMonth: number;
  /** Full year, for example 2027 */
  expYear: number;
  colorId: CardColorId;
  createdAt: string;
  updatedAt: string;
}

export type CardInput = Omit<Card, 'id' | 'createdAt' | 'updatedAt'>;
