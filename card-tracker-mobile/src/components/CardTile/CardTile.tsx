import { Pressable, StyleSheet, Text, View, type TextStyle } from 'react-native';

import { getCardTypeLabel, type CardBrand, type CardType } from '../../constants/cardBrands';
import { getCardColor, type CardColorId } from '../../constants/cardColors';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { useTheme } from '../../hooks/useTheme';
import { getCardA11yLabel } from '../../utils/a11y';
import { getExpiryStatus } from '../../utils/expiry';
import { formatExpiry } from '../../utils/validation';
import { BrandLogo } from './BrandLogo';
import { StatusBadge } from './StatusBadge';

/** What a tile needs. Form previews pass partial values and get placeholders. */
export interface TileCard {
  nickname: string;
  brand: CardBrand | null;
  type: CardType | null;
  bank: string | null;
  last4: string;
  expMonth: number | null;
  expYear: number | null;
  colorId: CardColorId;
}

interface CardTileProps {
  card: TileCard;
  variant?: 'compact' | 'full';
  onPress?: () => void;
  preview?: boolean;
  testID?: string;
}

const MAX_SCALE = 1.6;
const WHITE = '#FFFFFF';

export function CardTile({ card, variant = 'compact', onPress, preview = false, testID }: CardTileProps) {
  const { isDark, radius, typography, elevation } = useTheme();
  const reduceMotion = useReduceMotion();
  const color = getCardColor(card.colorId);
  const secondary = `rgba(255,255,255,${color.secondaryTextOpacity})`;
  const hasExpiry = card.expMonth !== null && card.expYear !== null;
  const status = hasExpiry ? getExpiryStatus(card.expMonth as number, card.expYear as number) : 'ok';
  const full = variant === 'full';

  const text = (style: TextStyle, c: string = WHITE): TextStyle[] => [style, { color: c }];

  const content = (
    <View style={[styles.content, full ? styles.fullContent : null]}>
      <View style={styles.topRow}>
        <Text style={[text(typography.caption, secondary), styles.flex]} numberOfLines={1} maxFontSizeMultiplier={MAX_SCALE}>
          {card.bank ?? ''}
        </Text>
        <BrandLogo brand={card.brand} size={full ? 'full' : 'compact'} />
      </View>
      {full ? <View style={styles.spacer} /> : null}
      <Text
        style={text(full ? typography.heading : typography.bodyStrong)}
        numberOfLines={1}
        maxFontSizeMultiplier={MAX_SCALE}
      >
        {card.nickname.trim() || (preview ? 'Card nickname' : '')}
      </Text>
      <View style={styles.row}>
        <Text style={text(typography.digits)} maxFontSizeMultiplier={MAX_SCALE}>
          {`•••• ${card.last4.length === 4 ? card.last4 : '----'}`}
        </Text>
        <Text style={text(typography.digits)} maxFontSizeMultiplier={MAX_SCALE}>
          {`Exp ${hasExpiry ? formatExpiry(card.expMonth as number, card.expYear as number) : '--/--'}`}
        </Text>
      </View>
      <View style={styles.row}>
        <Text style={text(typography.caption, secondary)} maxFontSizeMultiplier={MAX_SCALE}>
          {card.type ? getCardTypeLabel(card.type) : ''}
        </Text>
        <StatusBadge status={status} />
      </View>
    </View>
  );

  const tileStyle = [
    styles.tile,
    {
      backgroundColor: color.hex,
      borderRadius: radius.lg,
      padding: full ? 20 : 16,
      borderWidth: isDark ? 1 : 0,
      borderColor: 'rgba(255,255,255,0.12)',
    },
    full ? styles.full : styles.compact,
    !preview && !full ? elevation('e1') : null,
  ];

  const decoration = full ? (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.circle, styles.circleA]} />
      <View style={[styles.circle, styles.circleB]} />
    </View>
  ) : null;

  if (preview) {
    return (
      <View
        style={tileStyle}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID={testID}
      >
        {decoration}
        {content}
      </View>
    );
  }

  const label =
    card.brand && card.type && hasExpiry
      ? getCardA11yLabel({
          nickname: card.nickname,
          brand: card.brand,
          type: card.type,
          bank: card.bank,
          last4: card.last4,
          expMonth: card.expMonth as number,
          expYear: card.expYear as number,
        })
      : card.nickname;

  if (!onPress) {
    return (
      <View style={tileStyle} accessible accessibilityLabel={label} testID={testID}>
        {decoration}
        {content}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens card details"
      android_ripple={{ color: 'rgba(255,255,255,0.15)' }}
      style={({ pressed }) => [
        tileStyle,
        pressed ? { opacity: 0.9, transform: reduceMotion ? [] : [{ scale: 0.98 }] } : null,
      ]}
    >
      {decoration}
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { overflow: 'hidden', width: '100%' },
  compact: { minHeight: 128 },
  full: { aspectRatio: 1.586 },
  content: { gap: 6 },
  fullContent: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 30 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  flex: { flex: 1 },
  spacer: { flex: 1 },
  circle: { position: 'absolute', borderRadius: 999 },
  circleA: { width: 220, height: 220, right: -80, top: -110, backgroundColor: 'rgba(255,255,255,0.06)' },
  circleB: { width: 160, height: 160, right: -40, top: -60, backgroundColor: 'rgba(255,255,255,0.10)' },
});
