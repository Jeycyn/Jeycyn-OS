import { AssistantConfigRecord } from './schema';

/** Used when the cms_assistant table is missing (migration 0004 not run yet) or unreachable. */
export const DEFAULT_ASSISTANT_CONFIG: AssistantConfigRecord = {
  id: 'assistant-primary',
  enabled: true,
  name: 'Jey',
  greeting:
    "Hi! I'm Jey, your guide to this portfolio. I can help you explore Jeffbyron's work, discover projects and find your way around JEYCYN OS. What would you like to explore?",
  faqs: [],
  updatedAt: '2026-11-17T00:00:00Z',
};
