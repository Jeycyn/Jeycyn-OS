import type { ContentRepository } from '../../cms/repository';
import type {
  AssistantConfigRecord,
  AssistantFaqRecord,
  ContactInformationRecord,
  ProfileRecord,
  ProjectRecord,
  SpecialtyRecord,
} from '../../cms/schema';
import { isSafeHttpUrl, sanitizeChannelHref, sanitizeMailtoHref } from '../../cms/urlSanitizers';
import {
  GlobalSearchResult,
  normalizeQueryText,
  searchGlobalContent,
  tokenizeMeaningfulQuery,
} from '../../os/searchEngine';
import type { AppLaunchIntent, OSAppId, ProfileSectionIntent } from '../../os/types';

export type AssistantIntentKind =
  | 'profile'
  | 'projects'
  | 'project-detail'
  | 'experiments'
  | 'services'
  | 'experience'
  | 'achievements'
  | 'community'
  | 'contact'
  | 'os-guide'
  | 'faq'
  | 'search'
  | 'unavailable'
  | 'unknown';

export interface AssistantAction {
  id: string;
  label: string;
  kind: 'app' | 'external' | 'mailto';
  appId?: OSAppId;
  intent?: Omit<AppLaunchIntent, 'id'>;
  href?: string;
}

export interface AssistantAnswer {
  id: string;
  intent: AssistantIntentKind;
  title: string;
  message: string;
  details?: string[];
  actions: AssistantAction[];
  relatedResults?: GlobalSearchResult[];
  followUps?: string[];
  matchedProjectId?: string;
}

export interface BotQuickAction {
  id: string;
  label: string;
  /** Opens an app inside the OS. */
  appId?: 'projects' | 'contact';
  /** Opens an external page in a new tab. Always http(s). */
  href?: string;
}

export const UNSUPPORTED_QUERY_MESSAGE =
  "I'm not quite sure what you're looking for yet. I can help you explore Jeffbyron's profile, projects, services or contact information.";

const NAV_VERB_REGEX =
  /\b(take me|go to|open|navigate|bring me|show me|where can i (?:find|see|view|read|check)|where is|where are|jump to|launch)\b/i;

const SPECIALTY_KEYWORD_MAP: Array<{
  appIds: OSAppId[];
  keywords: RegExp;
  label: string;
}> = [
  {
    appIds: ['software-lab'],
    keywords:
      /\b(software|web|website|websites|webapp|frontend|backend|fullstack|full stack|react|typescript|app development|build apps|build websites)\b/i,
    label: 'Software & Web Development',
  },
  {
    appIds: ['cloud-studio'],
    keywords:
      /\b(cloud|devops|kubernetes|docker|aws|azure|gcp|serverless|infrastructure|deployment|ci cd|cicd|terraform)\b/i,
    label: 'Cloud & Infrastructure',
  },
  {
    appIds: ['ai-lab'],
    keywords:
      /\b(ai|ml|artificial intelligence|machine learning|llm|neural|deep learning|nlp|computer vision|data science|model)\b/i,
    label: 'AI & Machine Learning',
  },
  {
    appIds: ['robotics-lab'],
    keywords:
      /\b(robotics|robot|robots|hardware|iot|embedded|arduino|esp32|raspberry|sensor|sensors|automation|electronics)\b/i,
    label: 'Robotics & Hardware',
  },
  {
    appIds: ['security-centre'],
    keywords:
      /\b(security|cybersecurity|cyber|infosec|pentest|penetration|threat|vulnerability|appsec|secops|encryption)\b/i,
    label: 'Cybersecurity',
  },
];

function isPublished(record: unknown): boolean {
  if (!record || typeof record !== 'object') return false;
  const candidate = record as { status?: string; published?: boolean; isPublic?: boolean };
  if (candidate.status && candidate.status !== 'published') return false;
  if (typeof candidate.published === 'boolean' && !candidate.published) return false;
  if (typeof candidate.isPublic === 'boolean' && !candidate.isPublic) return false;
  return true;
}

/** Collapse spaces, hyphens, and punctuation so "blind run" matches "BlindRun". */
function compactKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function truncateText(text: string, maxLen = 220): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

function getOpenableAppIds(repository: ContentRepository): Set<OSAppId> {
  return new Set(repository.getDesktopApps().map((app) => app.appId));
}

function makeAppAction(
  openable: Set<OSAppId>,
  id: string,
  label: string,
  intent: Omit<AppLaunchIntent, 'id'>,
  fallbackAppId?: OSAppId
): AssistantAction | null {
  if (openable.has(intent.appId)) {
    return { id, label, kind: 'app', appId: intent.appId, intent };
  }
  if (fallbackAppId && openable.has(fallbackAppId)) {
    return {
      id,
      label,
      kind: 'app',
      appId: fallbackAppId,
      intent: { ...intent, appId: fallbackAppId },
    };
  }
  return null;
}

function compactActions(items: Array<AssistantAction | null | undefined>): AssistantAction[] {
  const seen = new Set<string>();
  const result: AssistantAction[] = [];
  for (const item of items) {
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

/**
 * FAQs ranked by meaningful token coverage and phrase matching after stripping
 * punctuation, possessives, and conversational filler words.
 */
export function matchFaqs(faqs: AssistantFaqRecord[], rawQuery: string): AssistantFaqRecord[] {
  const normalizedQuery = normalizeQueryText(rawQuery);
  const tokens = tokenizeMeaningfulQuery(rawQuery);
  if (tokens.length === 0) return [];

  const scored = faqs
    .map((faq) => {
      const qNorm = normalizeQueryText(faq.question);
      const aNorm = normalizeQueryText(faq.answer);
      const combined = `${qNorm} ${aNorm}`.trim();
      if (!combined) return { faq, score: 0 };

      let score = 0;
      const matched = new Set<string>();

      if (normalizedQuery && qNorm.includes(normalizedQuery)) score += 60;
      else if (normalizedQuery && aNorm.includes(normalizedQuery)) score += 35;

      for (const token of tokens) {
        if (qNorm.includes(token)) {
          matched.add(token);
          score += qNorm.split(' ').includes(token) ? 18 : 12;
        } else if (aNorm.includes(token)) {
          matched.add(token);
          score += aNorm.split(' ').includes(token) ? 10 : 7;
        }
      }

      const minRequired = tokens.length <= 2 ? 1 : Math.ceil(tokens.length * 0.5);
      if (matched.size === 0 || (tokens.length > 2 && matched.size < minRequired && score < 35)) {
        return { faq, score: 0 };
      }

      const coverage = matched.size / tokens.length;
      return { faq, score: Math.round(score * (0.65 + 0.35 * coverage)) };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.map((entry) => entry.faq);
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

/**
 * Up to 5 interactive starter questions grounded in the live published portfolio snapshot.
 */
export function buildStarterQuestions(repository: ContentRepository): string[] {
  const profile = repository.getProfile();
  const firstName = (profile.fullName || 'Jeffbyron').trim().split(/\s+/)[0] || 'Jeffbyron';
  const featured = repository.getProjects({ featuredOnly: true }).filter(isPublished);
  const allPublished = repository.getProjects().filter(isPublished);
  const highlightProject = featured[0] ?? allPublished[0];

  const questions: string[] = [
    `Who is ${firstName}?`,
    'Explore his projects',
    'What services does he offer?',
  ];

  if (highlightProject) {
    questions.push(`Tell me about ${highlightProject.title}`);
  }

  questions.push('How can I get in touch?');
  return questions.slice(0, 5);
}

function getProfileAliasNames(profile: ProfileRecord): string[] {
  const names = new Set<string>(['jeffbyron', 'jeff', 'onyango', 'jeycyn']);
  const fullParts = normalizeQueryText(profile.fullName).split(' ').filter((p) => p.length >= 3);
  for (const part of fullParts) names.add(part);
  const aliasParts = normalizeQueryText(profile.alias).split(' ').filter((p) => p.length >= 3);
  for (const part of aliasParts) names.add(part);
  return Array.from(names);
}

function matchPublishedProjectEntity(
  repository: ContentRepository,
  normalizedQuery: string,
  tokens: string[]
): ProjectRecord | null {
  const projects = [
    ...repository.getProjects().filter(isPublished),
    ...repository.getExperiments().filter(isPublished),
  ];
  const seen = new Set<string>();
  const uniqueProjects = projects.filter((p) => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });

  const queryCompact = compactKey(normalizedQuery);
  if (!queryCompact) return null;

  let best: { project: ProjectRecord; score: number } | null = null;

  for (const project of uniqueProjects) {
    const titleNorm = normalizeQueryText(project.title);
    const titleCompact = compactKey(project.title);
    const slugCompact = compactKey(project.slug);
    const titleTokens = titleNorm.split(' ').filter((t) => t.length >= 2);

    let score = 0;

    if (
      (titleNorm.length >= 3 && normalizedQuery === titleNorm) ||
      (titleCompact.length >= 4 && queryCompact === titleCompact) ||
      (slugCompact.length >= 4 && queryCompact === slugCompact)
    ) {
      score = 100;
    } else if (
      (titleNorm.length >= 4 && ` ${normalizedQuery} `.includes(` ${titleNorm} `)) ||
      (titleCompact.length >= 5 && queryCompact.includes(titleCompact)) ||
      (slugCompact.length >= 5 && queryCompact.includes(slugCompact))
    ) {
      score = 88;
    } else if (titleTokens.length >= 2) {
      const hits = titleTokens.filter((t) => tokens.includes(t)).length;
      if (hits === titleTokens.length) score = 82;
      else if (hits >= Math.ceil(titleTokens.length * 0.75) && hits >= 2) score = 68;
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { project, score };
    }
  }

  return best?.project ?? null;
}

function buildProjectDetailAnswer(
  project: ProjectRecord,
  repository: ContentRepository,
  openable: Set<OSAppId>,
  isNavRequest: boolean
): AssistantAnswer {
  const specialties = repository.getSpecialties().filter(isPublished);
  const specialty = specialties.find((s) => s.id === project.specialtyId);
  const isExperiment = project.kind === 'experiment';

  const primaryAction = isExperiment
    ? makeAppAction(
        openable,
        `open-exp-${project.id}`,
        `Open ${project.title}`,
        { appId: 'experiments', projectId: project.id, projectSlug: project.slug },
        'projects'
      )
    : makeAppAction(
        openable,
        `open-proj-${project.id}`,
        `Open ${project.title}`,
        { appId: 'projects', projectId: project.id, projectSlug: project.slug }
      );

  const specialtyAction =
    specialty && specialty.appId !== 'projects' && specialty.appId !== 'experiments'
      ? makeAppAction(openable, `open-spec-${specialty.id}`, `Open ${specialty.title}`, {
          appId: specialty.appId,
          projectId: project.id,
        })
      : null;

  const liveHref = project.liveUrl && isSafeHttpUrl(project.liveUrl) ? project.liveUrl : undefined;
  const repoHref =
    project.repositoryUrl && isSafeHttpUrl(project.repositoryUrl)
      ? project.repositoryUrl
      : undefined;

  const details: string[] = [];
  if (specialty) details.push(`Area: ${specialty.title}`);
  if (project.category) details.push(`Category: ${project.category}`);
  if (project.technologies.length > 0) {
    details.push(`Stack: ${project.technologies.slice(0, 6).join(', ')}`);
  }

  const prefix = isNavRequest ? `You can open ${project.title} directly in the portfolio.` : '';
  const message = prefix
    ? `${prefix} ${truncateText(project.summary, 180)}`
    : truncateText(project.summary, 240);

  return {
    id: `project-detail:${project.id}`,
    intent: 'project-detail',
    title: project.title,
    message,
    details: details.length > 0 ? details : undefined,
    matchedProjectId: project.id,
    actions: compactActions([
      primaryAction,
      specialtyAction,
      liveHref ? { id: 'project-live', label: 'Live demo', kind: 'external', href: liveHref } : null,
      repoHref ? { id: 'project-repo', label: 'Source code', kind: 'external', href: repoHref } : null,
    ]),
    followUps: ['Explore his projects', 'What services does he offer?', 'How can I get in touch?'],
  };
}

function describeSpecialtyPlainly(spec: SpecialtyRecord): string {
  switch (spec.appId) {
    case 'software-lab':
      return 'Building practical web applications, backend tools, and dependable software systems';
    case 'cloud-studio':
      return 'Setting up reliable cloud hosting, automated deployments, and scalable online services';
    case 'ai-lab':
      return 'Applying AI tools and automation to solve practical problems and test prototypes';
    case 'robotics-lab':
      return 'Creating connected hardware, sensors, and hands-on physical prototypes';
    case 'security-centre':
      return 'Reviewing systems for risks, strengthening defenses, and researching security issues';
    default:
      return spec.summary?.trim() || spec.title;
  }
}

function buildSpecialtyAnswer(
  specMatches: SpecialtyRecord[],
  repository: ContentRepository,
  openable: Set<OSAppId>,
  isNavRequest: boolean
): AssistantAnswer {
  const allProjects = repository.getProjects().filter(isPublished);

  if (specMatches.length === 1) {
    const spec = specMatches[0];
    const relatedProjects = allProjects.filter((p) => p.specialtyId === spec.id).slice(0, 3);
    const plainDescription = describeSpecialtyPlainly(spec);
    const details: string[] = [];
    if (spec.focusAreas.length > 0) {
      details.push(`Technical focus: ${spec.focusAreas.slice(0, 5).join(', ')}`);
    }
    if (relatedProjects.length > 0) {
      details.push(`Published work: ${relatedProjects.map((p) => p.title).join(', ')}`);
    }
    const labAction = makeAppAction(
      openable,
      `open-lab-${spec.id}`,
      `Open ${spec.title}`,
      { appId: spec.appId },
      allProjects.length > 0 ? 'projects' : undefined
    );
    const projectsAction =
      allProjects.length > 0
        ? makeAppAction(openable, 'open-projects', 'Browse all projects', {
            appId: 'projects',
          })
        : null;

    return {
      id: `service:${spec.id}`,
      intent: 'services',
      title: spec.title,
      message: isNavRequest
        ? `Opening ${spec.title} lets you explore work in this area. ${truncateText(plainDescription, 180)}.`
        : `${truncateText(plainDescription, 220)}.`,
      details: details.length > 0 ? details : undefined,
      actions: compactActions([
        labAction,
        labAction?.appId !== 'projects' ? projectsAction : null,
        makeAppAction(openable, 'open-contact', 'Discuss a project', { appId: 'contact' }),
      ]),
      followUps: ['Explore his projects', 'What services does he offer?', 'How can I get in touch?'],
    };
  }

  const lines = specMatches.map((spec) => `${spec.title} — ${describeSpecialtyPlainly(spec)}`);

  return {
    id: 'services:overview',
    intent: 'services',
    title: 'Services & specialties',
    message:
      specMatches.length > 0
        ? `Jeffbyron works across ${specMatches.length} core ${
            specMatches.length === 1 ? 'area' : 'areas'
          } represented in this portfolio — explained plainly below.`
        : 'You can explore Jeffbyron’s profile or reach out through Contact to discuss what he works on.',
    details: lines.length > 0 ? lines : undefined,
    actions: compactActions([
      ...specMatches.slice(0, 2).map((s) =>
        makeAppAction(openable, `open-spec-${s.id}`, s.title, { appId: s.appId })
      ),
      allProjects.length > 0
        ? makeAppAction(openable, 'open-projects', 'Explore projects', { appId: 'projects' })
        : makeAppAction(openable, 'open-profile', 'Open Profile', { appId: 'profile' }),
      makeAppAction(openable, 'open-contact', 'Get in touch', { appId: 'contact' }),
    ]),
    followUps: ['Explore his projects', 'Who is Jeffbyron?', 'How can I get in touch?'],
  };
}

function buildContactAnswer(
  repository: ContentRepository,
  openable: Set<OSAppId>,
  normalizedQuery: string
): AssistantAnswer {
  const contact = repository.getContactInformation();
  const profile = repository.getProfile();
  const asksEmail = /\b(email|e mail|mail|inbox)\b/i.test(normalizedQuery);
  const asksSocial = /\b(social|socials|github|linkedin|twitter|x\.com|links|profiles)\b/i.test(
    normalizedQuery
  );

  const safeEmailHref = sanitizeMailtoHref(contact.primaryEmail);
  const socialLinks = (profile.professionalLinks ?? []).filter((l) => isSafeHttpUrl(l.url));
  const safeChannels = (contact.channels ?? []).filter(
    (c) => c.href && sanitizeChannelHref(c.href)
  );
  const whatsapp = safeChannels.find((c) => /wa\.me|whatsapp/i.test(`${c.href} ${c.label}`));

  const details: string[] = [];
  if (contact.primaryEmail) details.push(`Email: ${contact.primaryEmail}`);

  const availabilityNote = contact.availabilityNote?.trim() || '';
  const responseWindowNote = contact.preferences?.responseWindowNote?.trim() || '';

  let message =
    availabilityNote ||
    'You can reach Jeffbyron directly through the Contact app or any of the published channels below.';
  let title = 'Get in touch';

  if (asksEmail && contact.primaryEmail) {
    title = 'Email contact';
    message = `You can email Jeffbyron directly at ${contact.primaryEmail}.`;
  } else if (asksSocial) {
    title = 'Social & professional links';
    message =
      socialLinks.length > 0
        ? `Here are the published links for ${profile.fullName}.`
        : 'Published links and channels are available in the Profile and Contact apps.';
    for (const link of socialLinks.slice(0, 4)) {
      details.push(`${link.label}: ${link.handleOrDomain}`);
    }
  }

  const normalizedMessage = message.trim().toLowerCase();
  if (responseWindowNote && !normalizedMessage.includes(responseWindowNote.toLowerCase())) {
    details.push(`Response time: ${responseWindowNote}`);
  } else if (
    availabilityNote &&
    !normalizedMessage.includes(availabilityNote.toLowerCase())
  ) {
    details.push(truncateText(availabilityNote, 140));
  }

  const actions = compactActions([
    makeAppAction(openable, 'open-contact', 'Open Contact', { appId: 'contact' }),
    safeEmailHref
      ? { id: 'email-direct', label: 'Send email', kind: 'mailto', href: safeEmailHref }
      : null,
    whatsapp?.href
      ? { id: 'whatsapp-direct', label: 'WhatsApp', kind: 'external', href: whatsapp.href }
      : null,
    asksSocial
      ? makeAppAction(openable, 'open-profile-links', 'All links in Profile', {
          appId: 'profile',
          profileSection: 'links-media',
        })
      : null,
    ...socialLinks.slice(0, asksSocial ? 3 : 1).map((link) => ({
      id: `social-${link.id}`,
      label: link.label,
      kind: 'external' as const,
      href: link.url,
    })),
  ]);

  return {
    id: 'intent:contact',
    intent: 'contact',
    title,
    message: truncateText(message, 240),
    details: details.length > 0 ? details : undefined,
    actions: actions.slice(0, 5),
    followUps: ['Who is Jeffbyron?', 'Explore his projects', 'What services does he offer?'],
  };
}

function buildProfileAnswer(
  repository: ContentRepository,
  openable: Set<OSAppId>,
  section: ProfileSectionIntent,
  isNavRequest: boolean
): AssistantAnswer {
  const profile = repository.getProfile();
  const cv = (profile.professionalLinks ?? []).find(
    (l) => l.category === 'cv' && isSafeHttpUrl(l.url)
  );
  const details: string[] = [];
  if (profile.headline) details.push(profile.headline);
  if (profile.locationLabel) details.push(`Based in ${profile.locationLabel}`);

  const message = isNavRequest
    ? `You can view ${profile.fullName}’s profile in the Profile app.${
        profile.headline ? ` ${profile.headline}.` : ''
      }`
    : truncateText(
        profile.summary ||
          `${profile.fullName}${profile.headline ? ` — ${profile.headline}.` : '.'}`,
        240
      );

  return {
    id: `intent:profile:${section}`,
    intent: 'profile',
    title: profile.fullName || 'Jeffbyron',
    message,
    details: details.length > 0 ? details : undefined,
    actions: compactActions([
      makeAppAction(openable, 'open-profile', 'Open Profile', {
        appId: 'profile',
        profileSection: section,
      }),
      makeAppAction(openable, 'open-projects', 'See projects', { appId: 'projects' }),
      cv ? { id: 'open-cv', label: 'Download CV', kind: 'external', href: cv.url } : null,
    ]),
    followUps: ['Explore his projects', 'What services does he offer?', 'How can I get in touch?'],
  };
}

function buildExperienceAnswer(
  repository: ContentRepository,
  openable: Set<OSAppId>,
  isNavRequest: boolean
): AssistantAnswer {
  const experience = repository.getExperience().filter(isPublished);
  const profile = repository.getProfile();
  const cv = (profile.professionalLinks ?? []).find(
    (l) => l.category === 'cv' && isSafeHttpUrl(l.url)
  );

  const details = experience
    .slice(0, 3)
    .map((item) => `${item.role} at ${item.organization} (${item.periodLabel})`);

  const message =
    experience.length > 0
      ? isNavRequest
        ? 'You can browse the full experience timeline inside the Profile app.'
        : `${profile.fullName}’s published timeline highlights ${experience.length} ${
            experience.length === 1 ? 'role' : 'roles'
          } across engineering and technology.`
      : 'No experience entries are published yet, though you can check the Profile app or download the CV if available.';

  return {
    id: 'intent:experience',
    intent: 'experience',
    title: 'Experience',
    message,
    details: details.length > 0 ? details : undefined,
    actions: compactActions([
      makeAppAction(openable, 'open-experience', 'View experience', {
        appId: 'profile',
        profileSection: 'experience',
      }),
      cv ? { id: 'open-cv', label: 'Download CV', kind: 'external', href: cv.url } : null,
    ]),
    followUps: ['Explore his projects', 'What achievements does he have?', 'How can I get in touch?'],
  };
}

function buildAchievementsAnswer(
  repository: ContentRepository,
  openable: Set<OSAppId>,
  isNavRequest: boolean
): AssistantAnswer {
  const achievements = repository.getAchievements().filter(isPublished);
  const details = achievements.slice(0, 3).map((item) => {
    const meta = [item.issuerOrContext, item.dateLabel].filter(Boolean).join(' · ');
    return meta ? `${item.title} (${meta})` : item.title;
  });

  const message =
    achievements.length > 0
      ? isNavRequest
        ? 'Achievements are listed inside the Profile app.'
        : `There ${achievements.length === 1 ? 'is' : 'are'} ${achievements.length} published ${
            achievements.length === 1 ? 'achievement' : 'achievements'
          } in this portfolio.`
      : 'No achievements are currently published in this portfolio.';

  return {
    id: 'intent:achievements',
    intent: 'achievements',
    title: 'Achievements',
    message,
    details: details.length > 0 ? details : undefined,
    actions: compactActions([
      makeAppAction(openable, 'open-achievements', 'View achievements', {
        appId: 'profile',
        profileSection: 'achievements',
      }),
      makeAppAction(openable, 'open-projects', 'Explore projects', { appId: 'projects' }),
    ]),
    followUps: ['Who is Jeffbyron?', 'Explore his projects', 'How can I get in touch?'],
  };
}

function buildCommunityAnswer(
  repository: ContentRepository,
  openable: Set<OSAppId>,
  isNavRequest: boolean
): AssistantAnswer {
  const activities = repository.getCommunityActivities().filter(isPublished);
  const details = activities.slice(0, 3).map((a) => `${a.title} (${a.dateLabel})`);

  return {
    id: 'intent:community',
    intent: 'community',
    title: 'Community & activities',
    message:
      activities.length > 0
        ? isNavRequest
          ? 'Open the Community app to explore talks, mentorship, and events.'
          : `There ${activities.length === 1 ? 'is' : 'are'} ${activities.length} published community ${
              activities.length === 1 ? 'activity' : 'activities'
            }.`
        : 'No community activities are currently published.',
    details: details.length > 0 ? details : undefined,
    actions: compactActions([
      makeAppAction(openable, 'open-community', 'Open Community', { appId: 'community' }, 'profile'),
      makeAppAction(openable, 'open-contact', 'Get in touch', { appId: 'contact' }),
    ]),
    followUps: ['Who is Jeffbyron?', 'Explore his projects', 'How can I get in touch?'],
  };
}

function buildProjectsAnswer(
  repository: ContentRepository,
  openable: Set<OSAppId>,
  isNavRequest: boolean,
  experimentsOnly: boolean
): AssistantAnswer {
  const allProjects = repository.getProjects().filter(isPublished);

  if (experimentsOnly) {
    const experiments = repository.getExperiments().filter(isPublished);
    const details = experiments.slice(0, 3).map((e) => e.title);
    const hasExperiments = experiments.length > 0;
    const hasAnyProjects = allProjects.length > 0;
    return {
      id: 'intent:experiments',
      intent: 'experiments',
      title: 'Experiments',
      message: hasExperiments
        ? isNavRequest
          ? 'Open Experiments to browse active prototypes and investigations.'
          : `There ${experiments.length === 1 ? 'is' : 'are'} ${experiments.length} published ${
              experiments.length === 1 ? 'experiment' : 'experiments'
            } you can inspect.`
        : hasAnyProjects
          ? 'There are no published experiments yet. You can still browse the main Projects archive.'
          : 'There are no published experiments available right now. You can explore Profile or reach out via Contact.',
      details: details.length > 0 ? details : undefined,
      actions: compactActions(
        hasExperiments
          ? [
              makeAppAction(openable, 'open-experiments', 'Open Experiments', { appId: 'experiments' }, 'projects'),
              hasAnyProjects
                ? makeAppAction(openable, 'open-projects', 'Browse projects', { appId: 'projects' })
                : null,
            ]
          : hasAnyProjects
            ? [
                makeAppAction(openable, 'open-projects', 'Browse projects', { appId: 'projects' }),
                makeAppAction(openable, 'open-contact', 'Get in touch', { appId: 'contact' }),
              ]
            : [
                makeAppAction(openable, 'open-profile', 'Open Profile', { appId: 'profile' }),
                makeAppAction(openable, 'open-contact', 'Get in touch', { appId: 'contact' }),
              ]
      ),
      followUps: ['Explore his projects', 'What services does he offer?', 'How can I get in touch?'],
    };
  }

  const featured = repository.getProjects({ featuredOnly: true }).filter(isPublished);
  const list = (featured.length > 0 ? featured : allProjects).slice(0, 3);
  const details = list.map((p) => p.title);

  const message =
    allProjects.length > 0
      ? isNavRequest
        ? `Open the Projects app to browse all ${allProjects.length} published ${
            allProjects.length === 1 ? 'project' : 'projects'
          }.`
        : `You can explore ${allProjects.length} published ${
            allProjects.length === 1 ? 'project' : 'projects'
          }${featured.length > 0 ? ', including featured work below' : ''}.`
      : 'There are no published projects available right now. You can learn more in Profile or reach out via Contact.';

  return {
    id: 'intent:projects',
    intent: 'projects',
    title: featured.length > 0 ? 'Featured & published projects' : 'Projects',
    message,
    details: details.length > 0 ? details : undefined,
    actions: compactActions(
      allProjects.length > 0
        ? [
            makeAppAction(openable, 'open-projects', 'Open Projects', { appId: 'projects' }),
            ...list.slice(0, 2).map((p) =>
              makeAppAction(openable, `open-proj-${p.id}`, p.title, {
                appId: 'projects',
                projectId: p.id,
                projectSlug: p.slug,
              })
            ),
          ]
        : [
            makeAppAction(openable, 'open-profile', 'Open Profile', { appId: 'profile' }),
            makeAppAction(openable, 'open-contact', 'Get in touch', { appId: 'contact' }),
          ]
    ),
    followUps: ['What services does he offer?', 'Who is Jeffbyron?', 'How can I get in touch?'],
  };
}

function buildOsGuideAnswer(
  repository: ContentRepository,
  openable: Set<OSAppId>
): AssistantAnswer {
  const apps = repository.getDesktopApps().filter((a) => a.appId !== 'settings');
  return {
    id: 'intent:os-guide',
    intent: 'os-guide',
    title: 'How JEYCYN OS works',
    message:
      'JEYCYN OS works like a lightweight desktop portfolio. Open any app from the desktop, taskbar, Start menu, or right here through Jey.',
    details: apps.slice(0, 5).map((app) => `${app.shortLabel} — ${app.subtitle}`),
    actions: compactActions([
      makeAppAction(openable, 'open-profile', 'Profile', { appId: 'profile' }),
      makeAppAction(openable, 'open-projects', 'Projects', { appId: 'projects' }),
      makeAppAction(openable, 'open-contact', 'Contact', { appId: 'contact' }),
    ]),
    followUps: ['Who is Jeffbyron?', 'Explore his projects', 'How can I get in touch?'],
  };
}

function buildFallbackAnswer(
  openable: Set<OSAppId>,
  title: string,
  message: string,
  intent: AssistantIntentKind
): AssistantAnswer {
  return {
    id: `fallback:${intent}`,
    intent,
    title,
    message,
    actions: compactActions([
      makeAppAction(openable, 'open-profile', 'Profile', { appId: 'profile' }),
      makeAppAction(openable, 'open-projects', 'Projects', { appId: 'projects' }),
      makeAppAction(openable, 'open-contact', 'Contact', { appId: 'contact' }),
    ]),
    followUps: [
      'Who is Jeffbyron?',
      'Explore his projects',
      'What services does he offer?',
      'How can I get in touch?',
    ],
  };
}

/**
 * Resolves a visitor's natural-language question locally against the live published CMS repository.
 * No external API calls, no conversation storage, and no fabricated project descriptions.
 */
export function resolveAssistantQuery(
  repository: ContentRepository,
  assistant: Pick<AssistantConfigRecord, 'faqs'>,
  rawQuery: string
): AssistantAnswer {
  const trimmed = rawQuery.trim();
  const normalized = normalizeQueryText(trimmed);
  const tokens = tokenizeMeaningfulQuery(trimmed);
  const openable = getOpenableAppIds(repository);

  if (!normalized || tokens.length === 0) {
    return buildFallbackAnswer(openable, 'How can I help?', UNSUPPORTED_QUERY_MESSAGE, 'unknown');
  }

  const isNavRequest = NAV_VERB_REGEX.test(trimmed);
  const profile = repository.getProfile();
  const specialties = repository.getSpecialties().filter(isPublished);

  // 1. Named published project / experiment match ("What is BlindRun?", "blind run", etc.)
  const matchedProject = matchPublishedProjectEntity(repository, normalized, tokens);
  if (matchedProject) {
    return buildProjectDetailAnswer(matchedProject, repository, openable, isNavRequest);
  }

  // 2. Contact / email / social links / hiring
  if (
    /\b(contact|reach|email|e mail|mail|phone|whatsapp|message|hire|hiring|freelance|book|inquiry|enquiry|social|socials|github|linkedin|twitter|get in touch|connect)\b/i.test(
      normalized
    )
  ) {
    return buildContactAnswer(repository, openable, normalized);
  }

  // 3. Experience / CV / career timeline
  if (/\b(experience|career|history|roles?|resume|cv|background|worked|employer)\b/i.test(normalized)) {
    return buildExperienceAnswer(repository, openable, isNavRequest);
  }

  // 4. Achievements / awards
  if (/\b(achievement|achievements|award|awards|recognition|certifications?|certificates?|honou?rs?|milestone|milestones)\b/i.test(normalized)) {
    return buildAchievementsAnswer(repository, openable, isNavRequest);
  }

  // 5. Community / talks / events / mentorship
  if (/\b(community|events?|talks?|speaking|mentorship|mentor|collaboration|workshops?|open source)\b/i.test(normalized)) {
    return buildCommunityAnswer(repository, openable, isNavRequest);
  }

  // 6. Specific specialty / capability ("Can you build websites?", "cloud work", "robotics")
  for (const mapping of SPECIALTY_KEYWORD_MAP) {
    if (mapping.keywords.test(normalized)) {
      const matchedSpecs = specialties.filter((s) => mapping.appIds.includes(s.appId));
      if (matchedSpecs.length > 0) {
        return buildSpecialtyAnswer(matchedSpecs, repository, openable, isNavRequest);
      }
      // Honest answer when the specialty isn't currently published in CMS
      return buildFallbackAnswer(
        openable,
        mapping.label,
        `I don't see a published ${mapping.label.toLowerCase()} section right now. You can browse the available projects or ask Jeffbyron directly through Contact.`,
        'unavailable'
      );
    }
  }

  // 7. General services / specialties overview
  if (/\b(services?|skills?|specialties?|specialty|capabilities|expertise|offer|offers|stack|disciplines?|what do you do|what does he do)\b/i.test(normalized)) {
    return buildSpecialtyAnswer(specialties, repository, openable, isNavRequest);
  }

  // 8. Experiments vs Projects archive
  const genericProjectTokens = new Set([
    'project', 'projects', 'portfolio', 'case', 'study', 'studies', 'work', 'works',
    'build', 'builds', 'app', 'apps', 'creation', 'creations', 'showcase', 'showcases',
    'experiment', 'experiments', 'prototype', 'prototypes', 'sandbox', 'sandboxes',
    'investigation', 'investigations', 'featured', 'latest', 'recent', 'best', 'top',
    'all', 'main', 'active', 'published', 'jeff', 'jeffbyron', 'onyango', 'jeycyn',
    'explore', 'browse', 'view', 'list',
  ]);
  const asksSpecificUnknownEntity =
    /^(?:what is|what s|tell me about|explain|info on|information about)\s+/i.test(normalized) &&
    tokens.some((token) => !genericProjectTokens.has(token));

  if (!asksSpecificUnknownEntity) {
    if (/\b(experiments?|prototypes?|sandboxes?|investigations?)\b/i.test(normalized)) {
      return buildProjectsAnswer(repository, openable, isNavRequest, true);
    }
    if (/\b(projects?|portfolio|case stud(?:y|ies)|work|builds?|apps?|creations?|showcases?)\b/i.test(normalized)) {
      return buildProjectsAnswer(repository, openable, isNavRequest, false);
    }
  }

  // 9. Profile / biography / "Who is Jeffbyron?" / "Tell me about Jeff."
  const aliasNames = getProfileAliasNames(profile);
  const mentionsOwner = tokens.some((token) => aliasNames.includes(token));
  const asksAboutOwner =
    /\b(who (?:are you|is (?:he|this|behind|the owner|the creator|the author|the founder|the developer)|built|made|created|owns|runs)|tell me about (?:yourself|you|him|this portfolio)|about (?:yourself|you|him|this portfolio))\b/i.test(
      normalized
    );
  const isStrongProfileKeyword = /\b(profile|bio|biography|owner|author|creator|founder|based in|where (?:are you|is he|does he) (?:based|located|live))\b/i.test(
    normalized
  );
  if (
    (mentionsOwner && !/\b(weather|news|score|stock|price)\b/i.test(normalized)) ||
    isStrongProfileKeyword ||
    asksAboutOwner
  ) {
    const section: ProfileSectionIntent = /\b(bio|biography|story)\b/i.test(normalized)
      ? 'biography'
      : 'overview';
    return buildProfileAnswer(repository, openable, section, isNavRequest);
  }

  // 10. How JEYCYN OS works / desktop guide
  if (/\b(jeycyn os|desktop|taskbar|start menu|navigate|guide|help|how does this work|how to use|windows?)\b/i.test(normalized)) {
    return buildOsGuideAnswer(repository, openable);
  }

  // 11. Admin-configured FAQs
  const faqMatches = matchFaqs(assistant.faqs, trimmed);
  if (faqMatches.length > 0) {
    const topFaq = faqMatches[0];
    const faqAction = topFaq.actionAppId
      ? makeAppAction(openable, `faq-${topFaq.id}`, topFaq.actionLabel || 'Open', {
          appId: topFaq.actionAppId,
        })
      : null;
    return {
      id: `faq:${topFaq.id}`,
      intent: 'faq',
      title: topFaq.question,
      message: topFaq.answer,
      actions: compactActions([
        faqAction,
        makeAppAction(openable, 'open-projects', 'Projects', { appId: 'projects' }),
      ]),
      followUps: ['Explore his projects', 'What services does he offer?', 'How can I get in touch?'],
    };
  }

  // 12. Global search across published CMS content (strictly avoids fabricating missing items)
  const searchResponse = searchGlobalContent(repository, trimmed, { maxPerGroup: 3 });
  if (searchResponse.flatResults.length > 0) {
    const results = searchResponse.flatResults.slice(0, 5);
    return {
      id: `search:${normalized}`,
      intent: 'search',
      title: `Matches for “${trimmed}”`,
      message: `I found ${results.length} published ${
        results.length === 1 ? 'item' : 'items'
      } related to your search.`,
      relatedResults: results,
      actions: compactActions([
        makeAppAction(openable, 'open-projects', 'Browse projects', { appId: 'projects' }),
        makeAppAction(openable, 'open-contact', 'Get in touch', { appId: 'contact' }),
      ]),
      followUps: ['Who is Jeffbyron?', 'Explore his projects', 'How can I get in touch?'],
    };
  }

  // 13. Specific named-project/topic inquiry with zero published matches — be honest, never fabricate
  const askedAboutSpecificThing =
    /^(?:what is|what s|tell me about|explain|info on|information about|where is|find)\s+(.+)$/i.exec(
      normalized
    );
  if (askedAboutSpecificThing) {
    const subject = askedAboutSpecificThing[1].trim();
    if (subject.length >= 2 && !/\b(weather|time|news|stock|price|recipe|joke|capital)\b/i.test(subject)) {
      return buildFallbackAnswer(
        openable,
        'Not published yet',
        `I couldn't find published details about “${subject}” in this portfolio yet. You can browse the published projects or ask Jeffbyron directly through Contact.`,
        'unavailable'
      );
    }
  }

  // 14. Friendly unsupported fallback
  return buildFallbackAnswer(openable, 'Let’s try another angle', UNSUPPORTED_QUERY_MESSAGE, 'unknown');
}
