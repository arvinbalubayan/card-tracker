import type { IconName } from '../../components/Icon';
import { BANK_NAMES_TEXT, MESSAGING_APPS_TEXT } from '../../constants/bankSenders';

/**
 * Every Bank SMS string (design spec 2026-12-24, sections 5 and 6). The bank and app names come
 * from the same file the listener reads (constants/bankSenders), so the disclosure can't drift
 * from what the code reads (AC16).
 */
export const SMS_TITLE = 'Bank SMS';

export const DISCLOSURE = {
  title: 'Record charges from your bank texts',
  infoTitle: 'What Card Tracker reads',
  intro:
    "Card Tracker can save your card charges as soon as your bank texts you. To do that, it needs Android's notification access.",
  olderTexts: 'Only texts that arrive after you turn this on are read. To add older ones, share or paste them.',
  next: `Next, Android opens Notification access. Turn on Card Tracker there. Android will warn that the app can read all notifications. That's Android's standard message. Card Tracker only reads the bank texts above.`,
  paused:
    'Notification access is still allowed for Card Tracker from before. Tap Turn on to start recording again.',
  stillOff: 'Notification access is still off for Card Tracker, so nothing will be read.',
  cantTurnOn: "Can't turn it on?",
  restrictedHelp:
    'If Card Tracker is greyed out in the list, open its App info page, tap ⋮ at the top right, then Allow restricted settings. Then tap Try again.',
  openAppInfo: 'Open App info',
  couldNotOpen:
    "Couldn't open Android settings. Open your phone's Settings, search for Notification access, and turn on Card Tracker.",
  continue: 'Continue',
  tryAgain: 'Try again',
  turnOn: 'Turn on',
  notNow: 'Not now',
  done: 'Done',
  turnOff: 'Turn off',
  opensSettingsHint: 'Opens Android settings',
} as const;

export const DISCLOSURE_POINTS: readonly { icon: IconName; heading: string; text: string }[] = [
  {
    icon: 'message-text-outline',
    heading: 'What Card Tracker reads',
    text: `New texts in ${MESSAGING_APPS_TEXT} from ${BANK_NAMES_TEXT}, and alerts from those banks' own apps. From a charge it keeps only the shop, amount, date and the card's last 4 digits.`,
  },
  {
    icon: 'eye-off-outline',
    heading: 'Everything else is ignored',
    text: "Your personal texts, chats and other apps' notifications are skipped without being read. Bank messages that aren't charges, like one-time PINs (OTPs), balance alerts and promos, are dropped and nothing from them is kept.",
  },
  {
    icon: 'cellphone-lock',
    heading: 'Read on this phone, text not kept',
    text: "Each text is read on this phone the moment it arrives, even when Card Tracker is closed or locked. The charge is saved in Card Tracker's encrypted storage. The text itself is never saved.",
  },
  {
    icon: 'cloud-off-outline',
    heading: 'Nothing leaves your phone',
    text: 'Nothing is sent to us, to your bank or to anyone else.',
  },
  {
    icon: 'toggle-switch-off-outline',
    heading: 'Turn it off any time',
    text: "In Card Tracker, go to Settings, then Bank SMS, then Turn off. Or remove Card Tracker from Notification access in your phone's settings. Charges already recorded stay until you delete them.",
  },
];

export const SNACKBAR = {
  on: 'Bank SMS is on. New charges from your bank texts will be recorded.',
  stillOff: 'Notification access is still off, so Bank SMS is off.',
  off: 'Bank SMS is off. Charges already recorded are kept.',
  couldNotOpen: "Couldn't open Android settings. Search for Notification access in your phone's Settings.",
  bannerHidden: 'Hidden. You can turn on Bank SMS any time in Settings.',
  chargeRecorded: 'New charge recorded from a bank text.',
  alertsOn: 'Alerts are on. They never show the amount, shop or card.',
  alertsOff: 'Alerts are off.',
  saveFailed: "Couldn't save the setting. Please try again.",
} as const;

export const STATUS_ROW = {
  label: 'Bank SMS',
  on: 'Recording charges from new bank texts',
  off: 'Record charges from bank texts as they arrive',
  paused: 'Notification access is still allowed. Tap to turn Bank SMS back on.',
  unavailable: "iPhones don't let apps read texts. Share or paste them instead.",
  pillOn: 'On',
  pillOff: 'Off',
  pillUnavailable: 'Not available',
  infoHint: 'Shows what Card Tracker reads',
  setupHint: 'Opens setup',
  turnOffLabel: 'Turn off Bank SMS',
} as const;

export const ALERT_ROW = {
  label: 'Notify me when a charge is recorded',
  subLabel: 'A private alert with no amount, shop or card',
  needsSms: 'Available when Bank SMS is on',
  refused:
    "Notifications are off for Card Tracker, so it can't alert you. You can allow them in your phone's settings.",
  stopped: "Alerts stopped because notifications for Card Tracker were turned off in your phone's settings.",
  openSettings: 'Open phone settings',
} as const;

export const TURN_OFF_DIALOG = {
  title: 'Turn off Bank SMS?',
  body: 'Android settings will open. Turn off Card Tracker there. Charges already recorded stay in the app.',
  cancel: 'Cancel',
  confirm: 'Open settings',
} as const;

export const BANNER = {
  title: 'Record bank charges automatically',
  message: `Card Tracker can save charges from your ${BANK_NAMES_TEXT} texts as they arrive. They're read on this phone.`,
  turnOn: 'Turn on',
  turnOnA11y: 'Turn on Bank SMS',
  noThanks: 'No thanks',
  noThanksA11y: 'No thanks, hide this',
} as const;

export const RESET_NOTE = {
  message:
    'Notification access for Card Tracker stays on until you remove it in Android settings. After the reset, nothing is recorded until you set up the app and turn on Bank SMS again.',
  button: 'Open Android settings',
  hint: 'Opens Notification access',
} as const;

/** The Subscriptions empty state while Bank SMS is on (5.6). */
export const EMPTY_BODY_SMS_ON =
  "Charges from your bank texts will show here as they arrive. For older texts, share or paste them. They're read on this phone and the text isn't saved.";
