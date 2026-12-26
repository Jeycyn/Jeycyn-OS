import type { AssistantFaqRecord, ContactInformationRecord, ProfileRecord } from '../../cms/schema';
import { isSafeHttpUrl } from '../../cms/validation';

/** FAQs whose question or answer contains every word the visitor typed (case-insensitive). */
export function matchFaqs(faqs: AssistantFaqRecord[], rawQuery: string): AssistantFaqRecord[] {
  const tokens = rawQuery
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1);
  if (tokens.length === 0) return [];
  return faqs.filter((faq) => {
    const haystack = `${faq.question} ${faq.answer}`.toLowerCase();
    return tokens.every((t) => haystack.includes(t));
  });
}

export interface BotQuickAction {
  id: string;
  label: string;
  /** Opens an app inside the OS. */
  appId?: 'projects' | 'contact';
  /** Opens an external page in a new tab. Always http(s). */
  href?: string;
}

/**
 * Builds the bot's quick-action buttons from CMS content: work and contact are always offered,
 * a CV and WhatsApp button only appear when the owner has added them in the admin area.
 */
export function buildQuickActions(
  profile: Pick<ProfileRecord, 'professionalLinks'>,
  contact: Pick<ContactInformationRecord, 'channels'>
): BotQuickAction[] {
  const actions: BotQuickAction[] = [
    { id: 'work', label: 'See my work', appId: 'projects' },
    { id: 'contact', label: 'Get in touch', appId: 'contact' },
  ];

  const cv = (profile.professionalLinks ?? []).find(
    (l) => l.category === 'cv' && isSafeHttpUrl(l.url)
  );
  if (cv) actions.push({ id: 'cv', label: 'Download CV', href: cv.url });

  const whatsapp = (contact.channels ?? []).find(
    (c) => c.href && /wa\.me|whatsapp/i.test(`${c.href} ${c.label}`) && isSafeHttpUrl(c.href)
  );
  if (whatsapp?.href) actions.push({ id: 'whatsapp', label: 'WhatsApp me', href: whatsapp.href });

  return actions;
}
