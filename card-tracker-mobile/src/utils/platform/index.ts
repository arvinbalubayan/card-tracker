import { Platform } from 'react-native';

export {
  openAppInfo,
  openAppNotificationSettings,
  openNotificationAccessSettings,
  openReminderChannelSettings,
} from './notificationSettings';
export { openSecuritySettings } from './openSecuritySettings';

/** Android uses `height`, iOS uses `padding` for KeyboardAvoidingView. */
export const keyboardAvoidingBehavior: 'height' | 'padding' = Platform.OS === 'ios' ? 'padding' : 'height';

/** Android-only window focus events, used to raise the privacy cover before the recents snapshot. */
export const supportsWindowBlurEvents: boolean = Platform.OS === 'android';
export { datePickerPresentation, openDatePicker } from './datePicker';
export { openTimePicker, timePickerPresentation } from './timePicker';
