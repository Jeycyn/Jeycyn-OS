import type { ServiceDeliveryMode } from './structuredData.ts';

export type CommercialRoutePath =
  | '/about'
  | '/contact'
  | '/services/web-development'
  | '/services/computer-repair'
  | '/services/cctv-installation'
  | '/services/access-control'
  | '/services/graphic-design';

export interface ContentSection {
  id: string;
  heading: string;
  paragraphs?: string[];
  bullets?: Array<{ title: string; detail: string }>;
  steps?: Array<{ label: string; detail: string }>;
  layout?: 'stack' | 'grid' | 'steps';
}

export interface RelatedLink {
  href: string;
  label: string;
  description: string;
}

export interface ServiceAreaInfo {
  deliveryMode: ServiceDeliveryMode;
  heading: string;
  summary: string;
  detail: string;
}

export interface ServicePageDefinition {
  path:
    | '/services/web-development'
    | '/services/computer-repair'
    | '/services/cctv-installation'
    | '/services/access-control'
    | '/services/graphic-design';
  shortLabel: string;
  title: string;
  metaDescription: string;
  h1: string;
  serviceType: string;
  eyebrow: string;
  intro: string;
  ctaHeading: string;
  ctaBody: string;
  enquiryTopic: string;
  serviceArea: ServiceAreaInfo;
  sections: ContentSection[];
  relatedServices: RelatedLink[];
}

export const SERVICE_PAGES: ServicePageDefinition[] = [
  {
    path: '/services/web-development',
    shortLabel: 'Web Development',
    title: 'Website & Web Application Development — Jeycyn Solutions',
    metaDescription:
      'Business websites and custom web applications built by Jeycyn Solutions for clients across Kenya and remote international teams.',
    h1: 'Website & Web Application Development',
    serviceType: 'Website and Web Application Development',
    eyebrow: 'Digital Engineering Service',
    intro:
      'Jeycyn Solutions builds business websites and custom web applications designed to communicate clearly, load reliably and support everyday work across desktop, tablet and mobile screens.',
    ctaHeading: 'Planning a website or web application?',
    ctaBody:
      'Share what you want the site or tool to achieve, who will use it and any existing pages or workflows that should be taken into account.',
    enquiryTopic: 'Website & Web Application Development',
    serviceArea: {
      deliveryMode: 'kenya-and-remote',
      heading: 'Service Area & Delivery',
      summary: 'Available across Kenya and remotely for international clients.',
      detail:
        'Website and web application development projects are delivered entirely online, so scoping, builds, reviews and handover work smoothly whether you are based in Kenya or elsewhere.',
    },
    sections: [
      {
        id: 'what-we-build',
        heading: 'What Can Be Built',
        layout: 'grid',
        bullets: [
          {
            title: 'Business & company websites',
            detail:
              'Clear, well-structured sites that explain your organisation, services and contact details cleanly on every screen size.',
          },
          {
            title: 'Custom web applications',
            detail:
              'Browser-based tools, client portals, booking flows and internal dashboards built around your specific workflow rather than forced into a rigid template.',
          },
          {
            title: 'Responsive interfaces',
            detail:
              'Layouts tested for phones, tablets and desktop monitors with readable typography, sensible spacing and straightforward navigation.',
          },
          {
            title: 'Backend functionality & integrations',
            detail:
              'Structured forms, data storage, email notifications and practical API connections that support enquiry handling and day-to-day operations.',
          },
        ],
      },
      {
        id: 'use-cases',
        heading: 'Suitable Client Use Cases',
        paragraphs: [
          'A website or web application does not need unnecessary complexity to be useful. The right build depends on what visitors or staff actually need to complete.',
        ],
        bullets: [
          {
            title: 'Replacing an outdated brochure site',
            detail:
              'Modernising structure, mobile readability and enquiry pathways so prospective customers can quickly understand what you offer.',
          },
          {
            title: 'Launching a new service or project',
            detail:
              'Establishing a dependable online home with clear service explanations, search-friendly page structure and working contact forms.',
          },
          {
            title: 'Simplifying repetitive manual work',
            detail:
              'Turning spreadsheets, message threads or paper records into a focused web workflow with validation and organised records.',
          },
        ],
      },
      {
        id: 'how-builds-are-approached',
        heading: 'How Projects Are Approached',
        layout: 'steps',
        steps: [
          {
            label: 'Clarify scope and audience',
            detail:
              'Outline the core pages, user actions and practical outcomes before writing code.',
          },
          {
            label: 'Design structure and layout',
            detail:
              'Arrange navigation, content hierarchy and forms so visitors can find answers and get in touch without friction.',
          },
          {
            label: 'Build and test across devices',
            detail:
              'Develop clean front-end and backend components, verifying responsiveness, form handling and accessibility fundamentals.',
          },
          {
            label: 'Handover and next steps',
            detail:
              'Walk through how the site operates and document any updates or maintenance considerations clearly.',
          },
        ],
      },
    ],
    relatedServices: [
      {
        href: '/services/graphic-design',
        label: 'Graphic Design',
        description: 'Visual identity, digital graphics and supporting brand assets for your website.',
      },
      {
        href: '/services/computer-repair',
        label: 'Computer Repair & IT Support',
        description: 'Workstation setup, software troubleshooting and everyday device reliability.',
      },
    ],
  },
  {
    path: '/services/computer-repair',
    shortLabel: 'Computer Repair & IT Support',
    title: 'Computer Repair & IT Support — Jeycyn Solutions',
    metaDescription:
      'PC troubleshooting, software fixes and hardware diagnostics from Jeycyn Solutions across Kenya, plus remote software support where practical.',
    h1: 'Computer Repair & IT Support',
    serviceType: 'Computer Repair and IT Support',
    eyebrow: 'Hardware & Workstation Support',
    intro:
      'When a laptop or desktop slows down, refuses to start or runs into software errors, structured troubleshooting helps identify the real cause before replacing parts unnecessarily.',
    ctaHeading: 'Need help with a computer or office workstation?',
    ctaBody:
      'Send a brief description of the device, the symptoms you are seeing and when the problem began so the right diagnostic steps can be discussed.',
    enquiryTopic: 'Computer Repair & IT Support',
    serviceArea: {
      deliveryMode: 'kenya-primary-remote-where-practical',
      heading: 'Service Area & Delivery',
      summary:
        'Available across Kenya, with remote software troubleshooting offered internationally where practical.',
      detail:
        'Hardware diagnostics, component work and in-person visits are arranged in Kenya where practical and subject to location and job requirements. Software-only issues may be resolved remotely when a working connection allows. Jeycyn Solutions does not operate branch offices or nationwide support teams.',
    },
    sections: [
      {
        id: 'common-issues',
        heading: 'Issues Covered',
        layout: 'grid',
        bullets: [
          {
            title: 'PC and laptop troubleshooting',
            detail:
              'Investigating sluggish performance, unexpected restarts, overheating symptoms, startup failures and connectivity drops.',
          },
          {
            title: 'Software and operating system issues',
            detail:
              'Resolving driver conflicts, broken updates, application crashes, malware clean-up assistance and fresh system installations.',
          },
          {
            title: 'Hardware diagnostics',
            detail:
              'Checking storage drives, memory, power components, keyboards and peripherals to establish whether repair or upgrade makes sense.',
          },
          {
            title: 'Preventive maintenance & setup',
            detail:
              'Routine system checks, software updates, basic backup guidance and preparing new workstations for everyday work.',
          },
        ],
      },
      {
        id: 'diagnostic-workflow',
        heading: 'Diagnostic Process',
        layout: 'steps',
        steps: [
          {
            label: 'Describe the symptom',
            detail:
              'Note error messages, recent changes, unusual noises or whether the fault happens consistently or intermittently.',
          },
          {
            label: 'Isolate hardware versus software',
            detail:
              'Run targeted checks to separate operating-system or application faults from failing physical components.',
          },
          {
            label: 'Agree practical options',
            detail:
              'Explain what was found in plain language so you can decide between software repair, component replacement or system upgrade.',
          },
        ],
      },
      {
        id: 'before-enquiring',
        heading: 'Helpful Details to Prepare',
        paragraphs: [
          'Including a few practical details helps narrow down the issue quickly:',
        ],
        bullets: [
          {
            title: 'Device type and operating system',
            detail: 'Whether it is a laptop or desktop, its approximate model and whether it runs Windows, Linux or another system.',
          },
          {
            title: 'What changed recently',
            detail: 'A recent update, power outage, physical knock or newly installed programme often points straight to the cause.',
          },
          {
            title: 'Important files',
            detail: 'Mention if the machine holds work files you need protected so backup considerations come first.',
          },
        ],
      },
    ],
    relatedServices: [
      {
        href: '/services/cctv-installation',
        label: 'CCTV Installation',
        description: 'Camera setup, recording configuration and site monitoring support.',
      },
      {
        href: '/services/web-development',
        label: 'Website & Web Application Development',
        description: 'Custom browser-based tools and company websites for smooth operations.',
      },
    ],
  },
  {
    path: '/services/cctv-installation',
    shortLabel: 'CCTV Installation',
    title: 'CCTV Installation & Setup — Jeycyn Solutions',
    metaDescription:
      'Practical CCTV installation, camera positioning and recorder setup for homes, offices and commercial sites across Kenya by Jeycyn Solutions.',
    h1: 'CCTV Installation',
    serviceType: 'CCTV Installation and Setup',
    eyebrow: 'Physical Security Systems',
    intro:
      'An effective camera system depends as much on thoughtful positioning and reliable setup as on the hardware itself. Jeycyn Solutions assists with planning, mounting and configuring CCTV systems suited to the layout of your premises.',
    ctaHeading: 'Considering CCTV for your premises?',
    ctaBody:
      'Outline the type of property, key entry points or areas you want covered and whether you need local viewing, remote access or both.',
    enquiryTopic: 'CCTV Installation',
    serviceArea: {
      deliveryMode: 'kenya-onsite',
      heading: 'Service Area & Delivery',
      summary: 'Physical CCTV installation is offered in Kenya only.',
      detail:
        'On-site camera mounting, cabling and recorder setup are arranged where practical, subject to location and project requirements. Jeycyn Solutions does not operate branch offices or nationwide installation teams, and does not provide physical CCTV installation outside Kenya.',
    },
    sections: [
      {
        id: 'planning-coverage',
        heading: 'Planning Camera Coverage',
        paragraphs: [
          'Before installing cameras, it helps to walk through the layout and identify which areas genuinely require visibility — avoiding blind spots, harsh backlighting and unnecessary overlap.',
        ],
        bullets: [
          {
            title: 'Entrances, gates and reception points',
            detail:
              'Positioning cameras at angles that clearly capture movement into and out of key access areas.',
          },
          {
            title: 'Lighting and weather considerations',
            detail:
              'Taking indoor lighting, night-time visibility and outdoor exposure into account when selecting mounting positions.',
          },
          {
            title: 'Tidy, protected cabling',
            detail:
              'Routing cables neatly and sensibly to reduce wear, accidental disconnection and visual clutter.',
          },
        ],
      },
      {
        id: 'setup-monitoring',
        heading: 'System Setup & Monitoring',
        layout: 'grid',
        bullets: [
          {
            title: 'Recorder and storage configuration',
            detail:
              'Setting up DVR or NVR recording schedules, motion zones and retention behaviour based on available storage.',
          },
          {
            title: 'Live viewing and playback',
            detail:
              'Ensuring operators can check live feeds and review recorded footage straightforwardly on local displays or authorised devices.',
          },
          {
            title: 'Basic account hygiene',
            detail:
              'Replacing default device passwords and keeping access restricted to the people who need to view the system.',
          },
          {
            title: 'Routine system checks',
            detail:
              'Helping diagnose offline cameras, recording interruptions or display issues on existing installations.',
          },
        ],
      },
      {
        id: 'suitable-environments',
        heading: 'Suitable Applications',
        paragraphs: [
          'CCTV setups can be scoped for small residential properties, retail shops, offices, workshops, storage rooms and multi-entrance commercial spaces.',
        ],
      },
    ],
    relatedServices: [
      {
        href: '/services/access-control',
        label: 'Access Control Installation',
        description: 'Manage who can enter specific doors, offices or restricted areas.',
      },
      {
        href: '/services/computer-repair',
        label: 'Computer Repair & IT Support',
        description: 'Diagnostics and support for monitoring workstations and local equipment.',
      },
    ],
  },
  {
    path: '/services/access-control',
    shortLabel: 'Access Control',
    title: 'Access Control Installation — Jeycyn Solutions',
    metaDescription:
      'Entry management and access control installation for offices, shops and restricted areas across Kenya from Jeycyn Solutions.',
    h1: 'Access Control Installation',
    serviceType: 'Access Control System Installation',
    eyebrow: 'Entry Management Systems',
    intro:
      'Access control systems help organisations manage who can enter specific doors, offices or restricted spaces without relying solely on easily copied physical keys.',
    ctaHeading: 'Looking to manage entry to your space?',
    ctaBody:
      'Tell us how many doors or entry points you are planning to manage, who requires access and how the space operates during a typical day.',
    enquiryTopic: 'Access Control Installation',
    serviceArea: {
      deliveryMode: 'kenya-onsite',
      heading: 'Service Area & Delivery',
      summary: 'Physical access control installation is offered in Kenya only.',
      detail:
        'Door assessments, reader mounting and controller configuration are carried out on site where practical, subject to location and project requirements. Jeycyn Solutions does not operate branch offices or nationwide installation teams, and does not provide physical access control installation outside Kenya.',
    },
    sections: [
      {
        id: 'entry-management',
        heading: 'How Entry Management Helps',
        layout: 'grid',
        bullets: [
          {
            title: 'Controlled doorway access',
            detail:
              'Restricting entry to designated areas so only authorised staff, residents or visitors can pass through.',
          },
          {
            title: 'Credential options',
            detail:
              'Planning practical verification methods such as keycards, key fobs, PIN pads or compatible reader units suited to the environment.',
          },
          {
            title: 'Simpler staff changes',
            detail:
              'Revoking or updating an individual credential is far more practical than re-keying locks every time someone joins or leaves.',
          },
          {
            title: 'Clear entry records where supported',
            detail:
              'Configuring supported controllers to keep straightforward event logs when visibility over entry times is required.',
          },
        ],
      },
      {
        id: 'environments',
        heading: 'Environments Commonly Served',
        bullets: [
          {
            title: 'Offices and shared workspaces',
            detail: 'Separating public reception areas from staff-only rooms, server cupboards or private offices.',
          },
          {
            title: 'Stockrooms and workshops',
            detail: 'Limiting access to storage, inventory or equipment spaces to authorised personnel.',
          },
          {
            title: 'Clinics, schools and multi-tenant buildings',
            detail: 'Coordinating practical day-to-day entry across staff doors and controlled interior corridors.',
          },
        ],
      },
      {
        id: 'scoping-considerations',
        heading: 'What to Consider Before Installation',
        paragraphs: [
          'Every doorway behaves slightly differently. Before specifying hardware or scheduling work, an enquiry typically reviews door construction (wood, metal or glass), power availability, safe exit requirements and whether entry control needs to operate alongside existing CCTV cameras.',
        ],
      },
    ],
    relatedServices: [
      {
        href: '/services/cctv-installation',
        label: 'CCTV Installation',
        description: 'Pair entry management with clear visual coverage at doors and reception points.',
      },
      {
        href: '/services/computer-repair',
        label: 'Computer Repair & IT Support',
        description: 'Support for reception workstations and local management computers.',
      },
    ],
  },
  {
    path: '/services/graphic-design',
    shortLabel: 'Graphic Design',
    title: 'Graphic Design & Branding — Jeycyn Solutions',
    metaDescription:
      'Branding, visual identity, digital graphics and print-ready design by Jeycyn Solutions for clients across Kenya and remotely worldwide.',
    h1: 'Graphic Design',
    serviceType: 'Graphic Design and Visual Communication',
    eyebrow: 'Visual Identity & Design',
    intro:
      'Clear visual design helps people recognise your business, understand your message quickly and trust the materials you share online and in print. Jeycyn Solutions produces practical design work tailored to everyday business use.',
    ctaHeading: 'Need branding or business design materials?',
    ctaBody:
      'Share what you are promoting, where the artwork will be used (online, print or both) and any colours, logos or text you already have.',
    enquiryTopic: 'Graphic Design',
    serviceArea: {
      deliveryMode: 'kenya-and-remote',
      heading: 'Service Area & Delivery',
      summary: 'Available across Kenya and remotely for international clients.',
      detail:
        'Briefing, concept reviews and delivery of final web or print-ready artwork are handled digitally, supporting businesses in Kenya and international clients alike.',
    },
    sections: [
      {
        id: 'design-offerings',
        heading: 'What You Can Enquire About',
        layout: 'grid',
        bullets: [
          {
            title: 'Branding & visual identity',
            detail:
              'Logo design, colour palettes, typography pairings and consistent visual guidelines that help a business present itself coherently.',
          },
          {
            title: 'Digital graphics',
            detail:
              'Social media visuals, website banners, announcement graphics and presentation layouts sized accurately for each platform.',
          },
          {
            title: 'Business & print materials',
            detail:
              'Business cards, flyers, posters, brochures, company profiles and event handouts laid out cleanly for print readiness.',
          },
          {
            title: 'Visual communication refresh',
            detail:
              'Tidying up existing layouts and documents so information is easier to scan and visually consistent across channels.',
          },
        ],
      },
      {
        id: 'design-process',
        heading: 'Practical Design Process',
        layout: 'steps',
        steps: [
          {
            label: 'Gather the brief',
            detail:
              'Confirm the purpose, target audience, required formats, wording and any existing brand elements.',
          },
          {
            label: 'Develop initial concepts',
            detail:
              'Explore clear typographic and layout directions focused on legibility and real-world use rather than visual clutter.',
          },
          {
            label: 'Refine and deliver usable files',
            detail:
              'Apply agreed revisions and export suitable formats for web display, social sharing or commercial printing.',
          },
        ],
      },
      {
        id: 'brief-tips',
        heading: 'Preparing a Useful Design Brief',
        paragraphs: [
          'Even a short message helps avoid unnecessary back-and-forth. Including the final wording you want displayed, intended dimensions (if known), deadline expectations and examples of styles you like gives every project a clear starting point.',
        ],
      },
    ],
    relatedServices: [
      {
        href: '/services/web-development',
        label: 'Website & Web Application Development',
        description: 'Bring your visual identity directly into a responsive, fast website.',
      },
    ],
  },
];

export const ABOUT_PAGE = {
  path: '/about' as const,
  title: 'About Jeycyn Solutions — Jeffbyron Onyango | JEYCYN OS',
  metaDescription:
    'Learn how Jeycyn Solutions, operator Jeffbyron Onyango and JEYCYN OS serve Kenya and remote international clients across five core services.',
  h1: 'About Jeycyn Solutions',
  eyebrow: 'Brand & Operator Overview',
  intro:
    'Jeycyn Solutions is the commercial technology services brand operated by Jeffbyron Onyango (publicly known as Jeycyn Jeff). It brings practical digital, IT, physical security and visual design work together under one straightforward point of contact.',
};

export const CONTACT_PAGE = {
  path: '/contact' as const,
  title: 'Contact Jeycyn Solutions — Direct Enquiries',
  metaDescription:
    'Contact Jeycyn Solutions via the enquiry form or email for services across Kenya and remote web, software or design projects internationally.',
  h1: 'Contact Jeycyn Solutions',
  eyebrow: 'Enquiries & Confirmed Channels',
  intro:
    'Use the enquiry form below or write directly using the confirmed email address to discuss a website, computer support issue, CCTV setup, access control installation or graphic design project.',
};
