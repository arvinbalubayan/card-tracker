import type { Ref } from 'react';
import { Text, type TextInstance, type TextProps } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import type { ColorToken } from '../theme/colors';
import type { TypographyToken } from '../theme/typography';

export interface AppTextProps extends TextProps {
  variant?: TypographyToken;
  color?: ColorToken;
  /** A raw colour, for text on card tiles. Wins over `color`. */
  rawColor?: string;
  align?: 'left' | 'center' | 'right';
  ref?: Ref<TextInstance>;
}

export function AppText({ variant = 'body', color = 'textPrimary', rawColor, align, style, ...rest }: AppTextProps) {
  const theme = useTheme();
  return (
    <Text
      style={[theme.typography[variant], { color: rawColor ?? theme.colors[color], textAlign: align }, style]}
      {...rest}
    />
  );
}
