import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildQuickActions,
  buildStarterQuestions,
  matchFaqs,
  resolveAssistantQuery,
  UNSUPPORTED_QUERY_MESSAGE,
} from '../src/components/assistant/assistantLogic.ts';
import { DEFAULT_ASSISTANT_CONFIG } from '../src/cms/assistantDefaults.ts';
import type { PortfolioContentSnapshot } from '../src/cms/schema.ts';
import { SnapshotContentRepository } from '../src/cms/SnapshotContentRepository.ts';
import {
  normalizeQueryText,
  searchGlobalContent,
  tokenizeMeaningfulQuery,
} from '../src/os/searchEngine.ts';

function createPortfolioFixture(options?: {
  includeBlindRun?: boolean;
  includeFloodGuard?: boolean;
  hideCloudApp?: boolean;
}): SnapshotContentRepository {
  const ts = '2026-06-01T00:00:00.000Z';

  const projects: PortfolioContentSnapshot['projects'] = [
    {
      id: 'proj-web-portal',
      slug: 'campus-portal',
      title: 'Campus Portal',
      summary: 'A full-stack web platform for student resources and schedules.',
      specialtyId: 'spec-software',
      appId: 'software-lab',
      kind: 'project',
      category: 'Web Application',
      status: 'published',
      featured: true,
      galleryAssetIds: [],
      technologies: ['TypeScript', 'React', 'PostgreSQL'],
      liveUrl: 'https://campus.example.com',
      repositoryUrl: 'https://github.com/jeffbyron/campus-portal',
      updatedAt: ts,
    },
    {
      id: 'proj-secret-draft',
      slug: 'secret-draft',
      title: 'Stealth Draft Project',
      summary: 'Unpublished draft content that must never appear in Jey.',
      specialtyId: 'spec-software',
      appId: 'software-lab',
      kind: 'project',
      status: 'draft',
      featured: true,
      galleryAssetIds: [],
      technologies: ['Rust'],
      updatedAt: ts,
    },
  ];

  if (options?.includeBlindRun) {
    projects.push({
      id: 'proj-blindrun',
      slug: 'blindrun',
      title: 'BlindRun',
      summary: 'An assistive navigation prototype designed to help visually impaired users move safely.',
      specialtyId: 'spec-robotics',
      appId: 'robotics-lab',
      kind: 'project',
      category: 'Assistive Technology',
      status: 'published',
      featured: false,
      galleryAssetIds: [],
      technologies: ['ESP32', 'Ultrasonic Sensors', 'Python'],
      updatedAt: ts,
    });
  }

  if (options?.includeFloodGuard) {
    projects.push({
      id: 'proj-floodguard',
      slug: 'floodguard',
      title: 'FloodGuard',
      summary: 'An IoT early-warning monitoring system tracking water levels in flood-prone zones.',
      specialtyId: 'spec-cloud',
      appId: 'cloud-studio',
      kind: 'project',
      category: 'IoT & Cloud',
      status: 'published',
      featured: false,
      galleryAssetIds: [],
      technologies: ['AWS', 'MQTT', 'React'],
      updatedAt: ts,
    });
  }

  const desktopApps: PortfolioContentSnapshot['desktopApps'] = [
    {
      appId: 'profile',
      title: 'Profile',
      shortLabel: 'Profile',
      subtitle: 'About Jeffbyron',
      category: 'identity',
      order: 1,
      enabled: true,
      showOnDesktop: true,
      pinnedToTaskbar: true,
      pinnedToStart: true,
      defaultSize: { width: 860, height: 600 },
      defaultPositionOffset: { x: 40, y: 40 },
      cmsCollectionKey: 'profile',
      updatedAt: ts,
    },
    {
      appId: 'projects',
      title: 'Projects',
      shortLabel: 'Projects',
      subtitle: 'Published work archive',
      category: 'archive',
      order: 2,
      enabled: true,
      showOnDesktop: true,
      pinnedToTaskbar: true,
      pinnedToStart: true,
      defaultSize: { width: 920, height: 620 },
      defaultPositionOffset: { x: 60, y: 50 },
      cmsCollectionKey: 'projects',
      updatedAt: ts,
    },
    {
      appId: 'software-lab',
      title: 'Software Lab',
      shortLabel: 'Software',
      subtitle: 'Web & software engineering',
      category: 'specialty',
      order: 3,
      enabled: true,
      showOnDesktop: true,
      pinnedToTaskbar: false,
      pinnedToStart: true,
      defaultSize: { width: 860, height: 580 },
      defaultPositionOffset: { x: 70, y: 60 },
      cmsCollectionKey: 'projects',
      updatedAt: ts,
    },
    {
      appId: 'cloud-studio',
      title: 'Cloud Studio',
      shortLabel: 'Cloud',
      subtitle: 'Cloud architecture & DevOps',
      category: 'specialty',
      order: 4,
      enabled: !options?.hideCloudApp,
      showOnDesktop: true,
      pinnedToTaskbar: false,
      pinnedToStart: true,
      defaultSize: { width: 860, height: 580 },
      defaultPositionOffset: { x: 80, y: 70 },
      cmsCollectionKey: 'projects',
      updatedAt: ts,
    },
    {
      appId: 'robotics-lab',
      title: 'Robotics Lab',
      shortLabel: 'Robotics',
      subtitle: 'Embedded & hardware systems',
      category: 'specialty',
      order: 5,
      enabled: Boolean(options?.includeBlindRun),
      showOnDesktop: true,
      pinnedToTaskbar: false,
      pinnedToStart: true,
      defaultSize: { width: 860, height: 580 },
      defaultPositionOffset: { x: 90, y: 80 },
      cmsCollectionKey: 'projects',
      updatedAt: ts,
    },
    {
      appId: 'contact',
      title: 'Contact',
      shortLabel: 'Contact',
      subtitle: 'Get in touch',
      category: 'communication',
      order: 6,
      enabled: true,
      showOnDesktop: true,
      pinnedToTaskbar: true,
      pinnedToStart: true,
      defaultSize: { width: 760, height: 560 },
      defaultPositionOffset: { x: 100, y: 90 },
      cmsCollectionKey: 'contact_information',
      updatedAt: ts,
    },
  ];

  const snapshot: PortfolioContentSnapshot = {
    profile: {
      id: 'profile-1',
      fullName: 'Jeffbyron Onyango',
      alias: 'Jeycyn',
      headline: 'Software & Cloud Systems Engineer',
      philosophy: 'Build practical, resilient systems.',
      summary:
        'Jeffbyron Onyango designs software, cloud infrastructure, and connected hardware systems that solve everyday problems.',
      biography: 'Engineer focused on accessible, dependable products.',
      avatarAssetId: '',
      locationLabel: 'Nairobi, Kenya',
      professionalLinks: [
        {
          id: 'link-github',
          label: 'GitHub',
          handleOrDomain: 'github.com/jeffbyron',
          url: 'https://github.com/jeffbyron',
          category: 'code',
        },
        {
          id: 'link-cv',
          label: 'Resume PDF',
          handleOrDomain: 'cdn.example.com',
          url: 'https://cdn.example.com/jeffbyron-cv.pdf',
          category: 'cv',
        },
      ],
      mediaAssetIds: [],
      updatedAt: ts,
    },
    specialties: [
      {
        id: 'spec-software',
        appId: 'software-lab',
        slug: 'software',
        title: 'Software Engineering',
        summary: 'Full-stack web applications, APIs, and accessible interfaces.',
        focusAreas: ['Web Apps', 'TypeScript', 'APIs'],
        categories: ['Web'],
        order: 1,
        published: true,
        updatedAt: ts,
      },
      {
        id: 'spec-cloud',
        appId: 'cloud-studio',
        slug: 'cloud',
        title: 'Cloud & Infrastructure',
        summary: 'Reliable cloud deployments, automation, and scalable backends.',
        focusAreas: ['AWS', 'Containers', 'CI/CD'],
        categories: ['Cloud'],
        order: 2,
        published: true,
        updatedAt: ts,
      },
      {
        id: 'spec-robotics',
        appId: 'robotics-lab',
        slug: 'robotics',
        title: 'Robotics & Hardware',
        summary: 'Embedded sensors, microcontrollers, and assistive prototypes.',
        focusAreas: ['ESP32', 'Sensors', 'Prototyping'],
        categories: ['Hardware'],
        order: 3,
        published: true,
        updatedAt: ts,
      },
    ],
    projects,
    projectDocumentation: [],
    mediaAssets: {},
    experience: [
      {
        id: 'exp-1',
        role: 'Systems Engineer',
        organization: 'Independent Studio',
        periodLabel: '2024–Present',
        isCurrent: true,
        summary: 'Building web platforms and cloud automation tools.',
        highlights: ['Delivered scalable web portals'],
        order: 1,
        published: true,
        updatedAt: ts,
      },
    ],
    achievements: [
      {
        id: 'ach-1',
        title: 'Innovation Award Finalist',
        issuerOrContext: 'Regional Tech Showcase',
        dateLabel: '2025',
        summary: 'Recognized for practical community-focused engineering.',
        order: 1,
        published: true,
        updatedAt: ts,
      },
    ],
    communityActivities: [
      {
        id: 'com-1',
        activityType: 'talk',
        title: 'Accessible Web Systems Talk',
        dateLabel: '2025',
        summary: 'Shared practical lessons on building resilient web tools.',
        mediaAssetIds: [],
        status: 'published',
        published: true,
        updatedAt: ts,
      },
    ],
    contactInformation: {
      id: 'contact-1',
      primaryEmail: 'hello@jeycyn.example',
      inquiryTopics: ['Engineering', 'Collaboration'],
      availabilityNote: 'Open to engineering collaborations and advisory work.',
      channels: [
        {
          id: 'ch-wa',
          label: 'WhatsApp',
          value: '+254 700 000 000',
          href: 'https://wa.me/254700000000',
        },
        {
          id: 'ch-unsafe',
          label: 'Bad Link',
          value: 'unsafe',
          href: 'javascript:alert(1)',
        },
      ],
      preferences: {
        acceptInquiries: true,
        responseWindowNote: 'Usually replies within 1–2 business days.',
      },
      updatedAt: ts,
    },
    desktopApps,
  };

  return new SnapshotContentRepository(snapshot);
}

test('search tokenization strips punctuation, possessives, and stop words cleanly', () => {
  assert.equal(
    normalizeQueryText("Hey—could you tell me about Jeffbyron's cloud work?!"),
    'hey could you tell me about jeffbyron cloud work'
  );
  assert.deepEqual(
    tokenizeMeaningfulQuery("Hey—could you tell me about Jeffbyron's cloud work?!"),
    ['hey', 'jeffbyron', 'cloud']
  );
});

test('Scenario 1 & 2: identity questions match Jeffbyron profile from live CMS data', () => {
  const repo = createPortfolioFixture();

  const who = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'Who is Jeffbyron?');
  assert.equal(who.intent, 'profile');
  assert.equal(who.title, 'Jeffbyron Onyango');
  assert.match(who.message, /software, cloud infrastructure/i);
  assert.ok(who.actions.some((a) => a.appId === 'profile' && a.intent?.profileSection === 'overview'));

  const jeff = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'Tell me about Jeff.');
  assert.equal(jeff.intent, 'profile');
  assert.equal(jeff.title, 'Jeffbyron Onyango');
});

test('Scenario 3: projects listing distinguishes navigation phrasing and excludes drafts', () => {
  const repo = createPortfolioFixture();
  const ans = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'Where can I see your projects?');

  assert.equal(ans.intent, 'projects');
  assert.match(ans.message, /Open the Projects app/i);
  assert.ok(ans.details?.includes('Campus Portal'));
  assert.ok(!ans.details?.some((line) => /Stealth Draft/i.test(line)));
  assert.ok(ans.actions.some((a) => a.appId === 'projects'));
});

test('Scenario 4 & 5: BlindRun and FloodGuard are summarized when published and never fabricated when absent', () => {
  const withoutProjects = createPortfolioFixture({ includeBlindRun: false, includeFloodGuard: false });

  const missingBlind = resolveAssistantQuery(withoutProjects, DEFAULT_ASSISTANT_CONFIG, 'What is BlindRun?');
  assert.equal(missingBlind.intent, 'unavailable');
  assert.match(missingBlind.message, /couldn't find published details/i);
  assert.ok(missingBlind.actions.some((a) => a.appId === 'projects'));

  const missingFlood = resolveAssistantQuery(withoutProjects, DEFAULT_ASSISTANT_CONFIG, 'Tell me about FloodGuard.');
  assert.equal(missingFlood.intent, 'unavailable');
  assert.match(missingFlood.message, /couldn't find published details/i);

  const withProjects = createPortfolioFixture({ includeBlindRun: true, includeFloodGuard: true });

  const foundBlind = resolveAssistantQuery(withProjects, DEFAULT_ASSISTANT_CONFIG, 'blind run.');
  assert.equal(foundBlind.intent, 'project-detail');
  assert.equal(foundBlind.title, 'BlindRun');
  assert.match(foundBlind.message, /visually impaired/i);
  assert.ok(foundBlind.actions.some((a) => a.intent?.projectId === 'proj-blindrun'));

  const foundFlood = resolveAssistantQuery(withProjects, DEFAULT_ASSISTANT_CONFIG, 'Tell me about FloodGuard.');
  assert.equal(foundFlood.intent, 'project-detail');
  assert.equal(foundFlood.title, 'FloodGuard');
  assert.match(foundFlood.message, /water levels/i);
});

test('Scenario 6: services overview and specialty-specific queries respect openable app availability', () => {
  const repo = createPortfolioFixture();

  const overview = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'What services do you offer?');
  assert.equal(overview.intent, 'services');
  assert.ok(overview.details && overview.details.length >= 2);

  const web = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'Can you build websites?');
  assert.equal(web.intent, 'services');
  assert.equal(web.title, 'Software Engineering');
  assert.ok(web.actions.some((a) => a.appId === 'software-lab'));

  const robotics = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'Do you work with robotics?');
  assert.equal(robotics.intent, 'services');
  assert.equal(robotics.title, 'Robotics & Hardware');
  // Robotics Lab is disabled in this fixture, so action must safely fall back to openable 'projects'
  assert.ok(!robotics.actions.some((a) => a.appId === 'robotics-lab'));
  assert.ok(robotics.actions.some((a) => a.appId === 'projects'));

  const hiddenCloudRepo = createPortfolioFixture({ hideCloudApp: true });
  const cloud = resolveAssistantQuery(
    hiddenCloudRepo,
    DEFAULT_ASSISTANT_CONFIG,
    "Hey—could you tell me about Jeffbyron's cloud work?!"
  );
  assert.equal(cloud.intent, 'services');
  assert.equal(cloud.title, 'Cloud & Infrastructure');
  assert.ok(!cloud.actions.some((a) => a.appId === 'cloud-studio'));
  assert.ok(cloud.actions.some((a) => a.appId === 'projects'));
});

test('Scenario 7: contact, email, and social link queries use sanitized safe links only', () => {
  const repo = createPortfolioFixture();

  const general = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'How can I contact you?');
  assert.equal(general.intent, 'contact');
  assert.ok(general.actions.some((a) => a.appId === 'contact'));
  assert.ok(general.actions.some((a) => a.kind === 'mailto' && a.href === 'mailto:hello@jeycyn.example'));
  assert.ok(!general.actions.some((a) => a.href?.startsWith('javascript:')));

  const email = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'Do you have an email address?');
  assert.equal(email.intent, 'contact');
  assert.match(email.message, /hello@jeycyn\.example/);

  const socials = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'Where can I find your social links?');
  assert.equal(socials.intent, 'contact');
  assert.ok(socials.actions.some((a) => a.href === 'https://github.com/jeffbyron'));
  assert.ok(socials.actions.some((a) => a.intent?.profileSection === 'links-media'));
});

test('Scenario 8: navigation requests route directly to verified OS destinations', () => {
  const repo = createPortfolioFixture();

  const profileNav = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'Take me to your profile.');
  assert.equal(profileNav.intent, 'profile');
  assert.ok(profileNav.actions.some((a) => a.appId === 'profile'));

  const expNav = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'Where can I find your experience?');
  assert.equal(expNav.intent, 'experience');
  assert.ok(
    expNav.actions.some((a) => a.appId === 'profile' && a.intent?.profileSection === 'experience')
  );

  const projectsNav = resolveAssistantQuery(repo, DEFAULT_ASSISTANT_CONFIG, 'Take me to the projects.');
  assert.equal(projectsNav.intent, 'projects');
  assert.ok(projectsNav.actions.some((a) => a.appId === 'projects'));
});

test('Scenario 9 & 10: unrelated questions return the friendly unsupported message without leaking noise', () => {
  const repo = createPortfolioFixture();

  const weather = resolveAssistantQuery(
    repo,
    DEFAULT_ASSISTANT_CONFIG,
    'What is the weather in Tokyo tomorrow?'
  );
  assert.equal(weather.intent, 'unknown');
  assert.equal(weather.message, UNSUPPORTED_QUERY_MESSAGE);
  assert.ok(weather.followUps && weather.followUps.length > 0);

  const unrelatedWho = resolveAssistantQuery(
    repo,
    DEFAULT_ASSISTANT_CONFIG,
    'Who won the World Cup?'
  );
  assert.equal(unrelatedWho.intent, 'unknown');
  assert.equal(unrelatedWho.message, UNSUPPORTED_QUERY_MESSAGE);

  const draftQuery = resolveAssistantQuery(
    repo,
    DEFAULT_ASSISTANT_CONFIG,
    'Tell me about Stealth Draft Project'
  );
  assert.equal(draftQuery.intent, 'unavailable');
  assert.ok(!draftQuery.message.includes('Unpublished draft content'));
});

test('starter questions, FAQ matching, quick actions, and search respect live published data', () => {
  const repo = createPortfolioFixture();

  const starters = buildStarterQuestions(repo);
  assert.ok(starters.length >= 4 && starters.length <= 5);
  assert.ok(starters.some((q) => q.includes('Campus Portal')));
  assert.ok(!starters.some((q) => q.includes('Stealth Draft')));

  const quick = buildQuickActions(repo.getProfile(), repo.getContactInformation());
  assert.ok(quick.some((q) => q.id === 'work'));
  assert.ok(quick.some((q) => q.id === 'contact'));
  assert.ok(quick.some((q) => q.id === 'cv'));
  assert.ok(quick.some((q) => q.id === 'whatsapp'));

  const faqs = matchFaqs(
    [
      {
        id: 'faq-1',
        question: 'Are you available for freelance cloud projects?',
        answer: 'Yes, feel free to send an inquiry via Contact.',
        actionAppId: 'contact',
        actionLabel: 'Open Contact',
      },
    ],
    'How about freelance cloud work?!'
  );
  assert.equal(faqs.length, 1);
  assert.equal(faqs[0].id, 'faq-1');

  const search = searchGlobalContent(repo, "Jeffbyron's React portal!");
  assert.ok(search.flatResults.some((r) => r.title === 'Campus Portal'));
  assert.ok(!search.flatResults.some((r) => r.title === 'Stealth Draft Project'));
});
