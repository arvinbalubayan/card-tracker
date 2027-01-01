import { serviceRule } from './common';

/** ChatGPT subscription receipts from OpenAI. */
export const openaiRule = serviceRule({ id: 'chatgpt', serviceKey: 'chatgpt', detect: /\b(?:openai|chatgpt)\b/i });
