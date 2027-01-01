import { requireOptionalNativeModule, type EventSubscription, type NativeModule } from 'expo';

/**
 * Card Tracker's share target (Android). The native side keeps a shared text in memory until
 * it is taken; see ShareIntakeModule.kt. On platforms without the module (iOS for now, Jest)
 * every call reports that nothing is waiting.
 */
export interface SharedTextPayload {
  text: string;
  subject: string | null;
  /** Over 20,000 characters: the native side kept only this flag, `text` is empty. */
  tooLong?: boolean;
}

type ShareIntakeEvents = {
  onShareReceived: () => void;
};

declare class ShareIntakeNativeModule extends NativeModule<ShareIntakeEvents> {
  hasPendingShare(): boolean;
  takeSharedText(): SharedTextPayload | null;
  discardPendingShare(): boolean;
}

const native = requireOptionalNativeModule<ShareIntakeNativeModule>('ShareIntake');

export function isShareIntakeAvailable(): boolean {
  return native !== null;
}

export function hasPendingShare(): boolean {
  return native?.hasPendingShare() ?? false;
}

export function takeSharedText(): SharedTextPayload | null {
  return native?.takeSharedText() ?? null;
}

export function discardPendingShare(): boolean {
  return native?.discardPendingShare() ?? false;
}

/** Called (with no data) when a new share arrives while the app is running. */
export function addShareListener(listener: () => void): EventSubscription | null {
  return native?.addListener('onShareReceived', listener) ?? null;
}
