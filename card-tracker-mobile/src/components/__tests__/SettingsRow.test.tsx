import { fireEvent, screen, within } from '@testing-library/react-native';
import { Text } from 'react-native';

import { renderWithProviders } from '../../../test/renderWithProviders';
import { SettingsRow, SettingsSection } from '../SettingsRow';

// The row variants' behaviour: what is pressable, what is read out, and the large-font layout.
let mockDimensions = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockDimensions }));
const setFontScale = (fontScale: number) => {
  mockDimensions = { ...mockDimensions, fontScale };
};
beforeEach(() => {
  mockDimensions = { width: 390, height: 844, scale: 2, fontScale: 1 };
});

describe('SettingsRow', () => {
  it('a switch row flips its value, and does nothing when disabled', async () => {
    const onValueChange = jest.fn();
    await renderWithProviders(
      <SettingsSection title="Alerts">
        <SettingsRow variant="switch" label="Charge alerts" subLabel="When the app is closed" value onValueChange={onValueChange} testID="on" below={<Text>Below</Text>} />
        <SettingsRow variant="switch" label="Locked" value={false} disabled onValueChange={onValueChange} testID="off" />
      </SettingsSection>,
    );
    await fireEvent.press(screen.getByTestId('on'));
    expect(onValueChange).toHaveBeenCalledWith(false);
    expect(screen.getByTestId('on').props.accessibilityHint).toBe('When the app is closed');
    expect(screen.getByText('Below')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('off'));
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it('a value row reads its value and opens choices, unless disabled', async () => {
    const onPress = jest.fn();
    await renderWithProviders(
      <>
        <SettingsRow variant="value" label="Currency" subLabel="For new charges" value="PHP" onPress={onPress} testID="v" />
        <SettingsRow variant="value" label="Week starts" value="Sunday" onPress={onPress} disabled testID="d" />
      </>,
    );
    expect(screen.getByTestId('v').props.accessibilityLabel).toBe('Currency, PHP.');
    expect(screen.getByTestId('v').props.accessibilityHint).toBe('For new charges. Opens choices');
    expect(screen.getByTestId('d').props.accessibilityHint).toBe('Opens choices');
    await fireEvent.press(screen.getByTestId('v'));
    await fireEvent.press(screen.getByTestId('d'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('a status row is a button only when it can be pressed', async () => {
    const onPress = jest.fn();
    await renderWithProviders(
      <>
        <SettingsRow
          variant="status"
          label="Bank SMS"
          subLabel="Reads bank texts"
          pill={{ label: 'On', tone: 'primary' }}
          onPress={onPress}
          accessibilityLabel="Bank SMS, on"
          accessibilityHint="Opens Bank SMS"
          testID="s"
        />
        <SettingsRow variant="status" label="Checking" pill={null} disabled onPress={onPress} accessibilityHint="Hidden" testID="n" below={<Text>Note</Text>} />
      </>,
    );
    expect(screen.getByTestId('s').props.accessibilityRole).toBe('button');
    expect(screen.getByTestId('s').props.accessibilityLabel).toBe('Bank SMS, on');
    expect(screen.getByTestId('s-pill')).toBeTruthy();
    expect(screen.getByTestId('n').props.accessibilityRole).toBeUndefined();
    expect(screen.getByTestId('n').props.accessibilityHint).toBeUndefined();
    expect(screen.getByTestId('n').props.accessibilityLabel).toBe('Checking');
    expect(screen.queryByTestId('n-pill')).toBeNull();
    expect(screen.getByText('Note')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('n'));
    expect(onPress).not.toHaveBeenCalled();
  });

  // The label's column: the nearest View around the label text.
  const columnOf = (text: string) => {
    let node = screen.getByText(text).parent;
    while (node && node.type !== 'View') node = node.parent;
    return node!;
  };
  const rows = () => (
    <>
      <SettingsRow variant="value" label="Currency" value="PHP" onPress={jest.fn()} testID="v" />
      <SettingsRow variant="status" label="Bank SMS" subLabel="Sub" pill={{ label: 'Off', tone: 'neutral' }} testID="s" />
    </>
  );

  it('keeps the value and the pill beside the label at normal font sizes', async () => {
    await renderWithProviders(rows());
    expect(within(columnOf('Currency')).queryByTestId('v-value')).toBeNull();
    expect(within(columnOf('Bank SMS')).queryByTestId('s-pill')).toBeNull();
  });

  it('at large font sizes puts the value and the pill under the label', async () => {
    setFontScale(2);
    await renderWithProviders(rows());
    expect(within(columnOf('Currency')).getByTestId('v-value')).toBeTruthy();
    expect(within(columnOf('Bank SMS')).getByTestId('s-pill')).toBeTruthy();
  });

  it('a coming-soon row says so and a navigate row opens its screen', async () => {
    const onPress = jest.fn();
    await renderWithProviders(
      <>
        <SettingsRow variant="comingSoon" label="Email" subLabel="Later" testID="c" />
        <SettingsRow variant="navigate" label="About" subLabel="Version" icon="information-outline" onPress={onPress} testID="a" />
      </>,
    );
    expect(screen.getByTestId('c').props.accessibilityLabel).toBe('Email, coming soon');
    await fireEvent.press(screen.getByTestId('a'));
    expect(onPress).toHaveBeenCalled();
  });
});
