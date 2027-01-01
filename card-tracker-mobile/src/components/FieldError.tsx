import { StyleSheet, View } from 'react-native';

import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { Icon } from './Icon';

interface FieldErrorProps {
  message: string | null | undefined;
  nativeID?: string;
  testID?: string;
}

/** Inline error under a field: icon plus text, announced politely. */
export function FieldError({ message, nativeID, testID }: FieldErrorProps) {
  const { colors } = useTheme();
  if (!message) return null;
  return (
    <View style={styles.row}>
      <Icon name="alert-circle" size={16} color={colors.danger} />
      <AppText
        nativeID={nativeID}
        testID={testID}
        variant="small"
        color="danger"
        accessibilityLiveRegion="polite"
        style={styles.text}
      >
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 6 },
  text: { flex: 1 },
});
