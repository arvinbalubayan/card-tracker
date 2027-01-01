import type { PropsWithChildren, ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useTheme } from '../hooks/useTheme';

interface ScreenContainerProps {
  scroll?: boolean;
  /** Safe-area edges to pad. Screens under a native header or above the tab bar skip some. */
  edges?: readonly Edge[];
  /** Pinned below the scroll content, for example onboarding buttons. */
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  padded?: boolean;
  testID?: string;
}

/** Safe area, background colour, 16 dp padding and a 560 dp max content width. */
export function ScreenContainer({
  children,
  scroll = false,
  edges = ['top', 'bottom', 'left', 'right'],
  footer,
  contentStyle,
  padded = true,
  testID,
}: PropsWithChildren<ScreenContainerProps>) {
  const { colors, layout } = useTheme();
  const inner = [
    styles.inner,
    { maxWidth: layout.maxContentWidth, paddingHorizontal: padded ? layout.screenPadding : 0 },
    contentStyle,
  ];

  return (
    <SafeAreaView edges={edges} style={[styles.root, { backgroundColor: colors.background }]} testID={testID}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={inner}>{children}</View>
        </ScrollView>
      ) : (
        <View style={[styles.fill, styles.center]}>
          <View style={[inner, styles.fill]}>{children}</View>
        </View>
      )}
      {footer ? (
        <View style={styles.center}>
          <View style={[styles.footer, { maxWidth: layout.maxContentWidth, paddingHorizontal: layout.screenPadding }]}>
            {footer}
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
  center: { alignItems: 'center', width: '100%' },
  inner: { width: '100%', alignSelf: 'center' },
  scrollContent: { flexGrow: 1, paddingBottom: 24 },
  footer: { width: '100%', paddingTop: 12, paddingBottom: 16, gap: 8 },
});
