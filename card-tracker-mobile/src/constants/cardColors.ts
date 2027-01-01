export type CardColorId =
  | 'midnight'
  | 'ocean'
  | 'teal'
  | 'forest'
  | 'gold'
  | 'ember'
  | 'berry'
  | 'plum';

export interface CardColor {
  id: CardColorId;
  name: string;
  hex: string;
  /** Opacity for secondary white text; slightly higher on the lighter colours. */
  secondaryTextOpacity: number;
}

/** Fixed palette. The DB stores the id, never the hex, so the palette can change later. */
export const CARD_COLORS: readonly CardColor[] = [
  { id: 'midnight', name: 'Midnight', hex: '#1E2A44', secondaryTextOpacity: 0.8 },
  { id: 'ocean', name: 'Ocean', hex: '#1D5B8F', secondaryTextOpacity: 0.8 },
  { id: 'teal', name: 'Teal', hex: '#0F6E6E', secondaryTextOpacity: 0.8 },
  { id: 'forest', name: 'Forest', hex: '#2E6B3F', secondaryTextOpacity: 0.8 },
  { id: 'gold', name: 'Gold', hex: '#8A6A12', secondaryTextOpacity: 0.85 },
  { id: 'ember', name: 'Ember', hex: '#B2471A', secondaryTextOpacity: 0.85 },
  { id: 'berry', name: 'Berry', hex: '#A3245B', secondaryTextOpacity: 0.8 },
  { id: 'plum', name: 'Plum', hex: '#6B3FA0', secondaryTextOpacity: 0.8 },
];

export const DEFAULT_CARD_COLOR: CardColorId = 'midnight';

const fallback = CARD_COLORS[0] as CardColor;

export function getCardColor(id: string): CardColor {
  return CARD_COLORS.find((c) => c.id === id) ?? fallback;
}

export function isCardColorId(value: unknown): value is CardColorId {
  return typeof value === 'string' && CARD_COLORS.some((c) => c.id === value);
}
