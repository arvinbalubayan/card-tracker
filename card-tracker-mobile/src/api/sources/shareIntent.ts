/**
 * The share target's native module, wrapped for the app (screens never import native modules
 * directly). See modules/share-intake.
 */
export {
  addShareListener,
  discardPendingShare,
  hasPendingShare,
  isShareIntakeAvailable,
  takeSharedText,
  type SharedTextPayload,
} from '../../../modules/share-intake';
