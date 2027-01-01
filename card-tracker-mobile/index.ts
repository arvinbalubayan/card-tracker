import { registerRootComponent } from 'expo';

import App from './App';
import { registerBankNotificationTask } from './src/api/sources/notificationIntake';
import { handleBankNotification } from './src/features/smsAccess/bankNotificationTask';

// Bank SMS: the notification listener runs this task for each bank text, even with the app
// closed (no UI is rendered for it). Registered before the root component.
registerBankNotificationTask(handleBankNotification);

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
