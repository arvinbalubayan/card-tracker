import type { InboundMessage } from '../sources/MessageSource';
import type { ParsedReceipt, ReceiptParser } from './ReceiptParser';

/** Phase 3: Gemini Nano on Android (Apple Intelligence later on iOS). Stub for now. */
export class OnDeviceAIParser implements ReceiptParser {
  readonly id = 'on-device-ai';

  parse(_message: InboundMessage): ParsedReceipt | null {
    return null;
  }
}
