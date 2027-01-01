import { StyleSheet, Text, View } from 'react-native';

import { BRAND_LOGOS } from '../../assets/brands';
import type { CardBrand } from '../../constants/cardBrands';

/** Width in dp. Check each brand's minimum size when the official files are added. */
export const LOGO_WIDTH = { compact: 40, full: 48 } as const;
const ASPECT = 40 / 64;

interface BrandLogoProps {
  brand: CardBrand | null;
  size?: keyof typeof LOGO_WIDTH;
}

/**
 * Official brand logo from src/assets/brands (placeholders until the owner adds the real
 * files). "Other" shows a plain "CARD" text wordmark. Decorative: the tile's label names the brand.
 */
export function BrandLogo({ brand, size = 'compact' }: BrandLogoProps) {
  if (!brand) return null;
  const width = LOGO_WIDTH[size];
  const height = Math.round(width * ASPECT);

  if (brand === 'other') {
    return (
      <View
        style={[styles.box, { width, height }]}
        testID="brand-logo-other"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text
          style={[styles.wordmark, { fontSize: Math.round(height * 0.45) }]}
          numberOfLines={1}
          allowFontScaling={false}
        >
          CARD
        </Text>
      </View>
    );
  }

  const Logo = BRAND_LOGOS[brand];
  return (
    <View
      style={[styles.box, { width, height }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Logo width={width} height={height} testID={`brand-logo-${brand}`} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'flex-end', justifyContent: 'center' },
  wordmark: { color: '#FFFFFF', fontWeight: '800', fontStyle: 'italic', letterSpacing: 0.5 },
});
