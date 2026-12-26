import { AssistantConfigRecord } from './schema';

/** Used when the cms_assistant table is missing (migration 0004 not run yet) or unreachable. */
export const DEFAULT_ASSISTANT_CONFIG: AssistantConfigRecord = {
  id: 'assistant-primary',
  enabled: true,
  name: 'Jey',
  greeting: 'Hi! I can help you find your way around. What are you looking for?',
  faqs: [],
  updatedAt: '2026-11-17T00:00:00Z',
};
