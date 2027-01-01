import { Pressable, StyleSheet, View } from 'react-native';

import { CARD_COLORS, type CardColorId } from '../constants/cardColors';
import { useTheme } from '../hooks/useTheme';
import { AppText } from './AppText';
import { Icon } from './Icon';

interface ColorSwatchPickerProps {
  value: CardColorId;
  onChange: (value: CardColorId) => void;
}

export function ColorSwatchPicker({ value, onChange }: ColorSwatchPickerProps) {
  const { colors, radius } = useTheme();
  return (
    <View style={styles.wrapper}>
      <AppText variant="small" color="textSecondary" style={styles.label}>
        Color
      </AppText>
      <View accessibilityRole="radiogroup" accessibilityLabel="Color" style={styles.row}>
        {CARD_COLORS.map((color) => {
          const selected = color.id === value;
          return (
            <Pressable
              key={color.id}
              testID={`color-${color.id}`}
              onPress={() => onChange(color.id)}
              accessibilityRole="radio"
              accessibilityLabel={color.name}
              accessibilityState={{ checked: selected }}
              hitSlop={4}
              style={[
                styles.swatch,
                {
                  backgroundColor: color.hex,
                  borderRadius: radius.pill,
                  borderColor: selected ? colors.textPrimary : 'transparent',
                },
              ]}
            >
              {selected ? <Icon name="check" size={20} color="#FFFFFF" /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: 16 },
  label: { marginBottom: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatch: { width: 40, height: 40, margin: 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
