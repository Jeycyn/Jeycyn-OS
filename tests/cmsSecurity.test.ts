import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectMimeFromMagicBytes,
  generateSafeStoragePath,
  MAX_PRIVATE_DOC_BYTES,
  MAX_PUBLIC_MEDIA_BYTES,
  validateMediaBuffer,
} from '../src/cms/mediaSecurity.ts';
import type { PortfolioContentSnapshot } from '../src/cms/schema.ts';
import { SnapshotContentRepository } from '../src/cms/SnapshotContentRepository.ts';
import {
  experienceSchema,
  isSafeChannelHref,
  isSafeHttpUrl,
  isValidIsoCalendarDate,
  sanitizeChannelHref,
  sanitizeHttpUrl,
  sanitizeMailtoHref,
  sanitizeMediaSrc,
  specialtySchema,
} from '../src/cms/validation.ts';

const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const GIF89_HEADER = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00]);
const WEBP_HEADER = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
// ISO BMFF ftyp box with major brand 'avif'
const AVIF_HEADER = new Uint8Array([
  0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0x00, 0x00, 0x00, 0x00,
]);
// ISO BMFF ftyp box with major brand 'mif1' and compatible brand 'avis' at offset 16
const AVIS_COMPAT_HEADER = new Uint8Array([
  0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31, 0x00, 0x00, 0x00, 0x00,
  0x61, 0x76, 0x69, 0x73,
]);
const PDF_HEADER = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const SVG_HEADER = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const HTML_HEADER = new TextEncoder().encode('<!DOCTYPE html><html><script>alert(1)</script></html>');

function createBaseSnapshot(): PortfolioContentSnapshot {
  const ts = '2026-01-01T00:00:00.000Z';
  return {
    profile: {
      id: 'profile-1',
      fullName: 'Owner Name',
      alias: 'Jeycyn',
      headline: 'Engineer',
      philosophy: 'Build simply',
      summary: 'Portfolio summary text long enough.',
      avatarAssetId: 'pub-img',
      professionalLinks: [],
      mediaAssetIds: [],
      updatedAt: ts,
    },
    specialties: [
      {
        id: 'spec-pub',
        appId: 'software-lab',
        slug: 'software',
        title: 'Software',
        summary: 'Published specialty',
        focusAreas: [],
        categories: [],
        order: 1,
        published: true,
        updatedAt: ts,
      },
      {
        id: 'spec-draft',
        appId: 'ai-lab',
        slug: 'ai',
        title: 'AI Draft',
        summary: 'Unpublished specialty',
        focusAreas: [],
        categories: [],
        order: 2,
        published: false,
        updatedAt: ts,
      },
    ],
    projects: [
      {
        id: 'proj-pub',
        slug: 'pub-project',
        title: 'Public Project',
        summary: 'Visible to everyone.',
        specialtyId: 'spec-pub',
        appId: 'software-lab',
        kind: 'project',
        status: 'published',
        featured: true,
        galleryAssetIds: [],
        technologies: ['TypeScript'],
        updatedAt: ts,
      },
      {
        id: 'proj-draft',
        slug: 'draft-project',
        title: 'Draft Project',
        summary: 'Must never leak.',
        specialtyId: 'spec-pub',
        appId: 'software-lab',
        kind: 'project',
        status: 'draft',
        featured: false,
        galleryAssetIds: [],
        technologies: [],
        updatedAt: ts,
      },
    ],
    projectDocumentation: [
      {
        id: 'doc-pub',
        projectId: 'proj-pub',
        overview: 'Public overview',
        objectives: [],
        technologies: [],
        architectureNotes: '',
        mediaAssetIds: [],
        sections: [],
        updatedAt: ts,
      },
      {
        id: 'doc-draft',
        projectId: 'proj-draft',
        overview: 'Secret draft notes',
        objectives: [],
        technologies: [],
        architectureNotes: '',
        mediaAssetIds: [],
        sections: [],
        updatedAt: ts,
      },
    ],
    mediaAssets: {
      'pub-img': {
        id: 'pub-img',
        title: 'Public Image',
        alt: 'Public alt',
        url: 'https://cdn.example.com/public.webp',
        mimeType: 'image/webp',
        aspectRatio: '16:9',
        visibility: 'public',
        storageBucket: 'portfolio-media',
        storagePath: 'media/public.webp',
        updatedAt: ts,
      },
      'priv-pdf': {
        id: 'priv-pdf',
        title: 'Private Resume',
        alt: 'Private doc',
        url: 'private://portfolio-private/docs/secret.pdf',
        mimeType: 'application/pdf',
        aspectRatio: 'auto',
        visibility: 'private',
        storageBucket: 'portfolio-private',
        storagePath: 'docs/secret.pdf',
        updatedAt: ts,
      },
    },
    experience: [
      {
        id: 'exp-pub',
        role: 'Engineer',
        organization: 'Acme',
        periodLabel: '2024–Present',
        isCurrent: true,
        summary: 'Published role',
        highlights: [],
        order: 1,
        published: true,
        updatedAt: ts,
      },
      {
        id: 'exp-draft',
        role: 'Hidden',
        organization: 'Stealth',
        periodLabel: '2023',
        isCurrent: false,
        summary: 'Draft role',
        highlights: [],
        order: 2,
        published: false,
        updatedAt: ts,
      },
    ],
    achievements: [
      {
        id: 'ach-pub',
        title: 'Award',
        summary: 'Published award',
        order: 1,
        published: true,
        updatedAt: ts,
      },
      {
        id: 'ach-draft',
        title: 'Draft Award',
        summary: 'Hidden award',
        order: 2,
        published: false,
        updatedAt: ts,
      },
    ],
    communityActivities: [
      {
        id: 'com-pub',
        activityType: 'talk',
        title: 'Published Talk',
        dateLabel: '2025',
        summary: 'Publicly visible talk.',
        mediaAssetIds: [],
        status: 'published',
        published: true,
        updatedAt: ts,
      },
      {
        id: 'com-mismatch',
        activityType: 'event',
        title: 'Draft Status With Published True',
        dateLabel: '2025',
        summary: 'Should be filtered out.',
        mediaAssetIds: [],
        status: 'draft',
        published: true,
        updatedAt: ts,
      },
    ],
    contactInformation: {
      id: 'contact-1',
      primaryEmail: 'owner@example.com',
      inquiryTopics: ['Engineering'],
      availabilityNote: 'Available',
      channels: [],
      updatedAt: ts,
    },
    desktopApps: [],
  };
}

test('URL and mailto validators allow safe schemes and reject dangerous schemes', () => {
  assert.equal(isSafeHttpUrl('https://example.com/path'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('JAVASCRIPT:alert(1)'), false);
  assert.equal(isSafeHttpUrl('vbscript:msgbox(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('//evil.com/x.js'), false);

  assert.equal(sanitizeHttpUrl('  https://github.com/owner/repo  '), 'https://github.com/owner/repo');
  assert.equal(sanitizeHttpUrl('javascript:void(0)'), undefined);
  assert.equal(sanitizeHttpUrl('data:image/svg+xml,<svg/>'), undefined);

  assert.equal(isSafeChannelHref('mailto:owner@example.com'), true);
  assert.equal(isSafeChannelHref('mailto:not-an-email'), false);
  assert.equal(isSafeChannelHref('https://example.com'), true);
  assert.equal(isSafeChannelHref('javascript:alert(1)'), false);
  assert.equal(sanitizeChannelHref('mailto:owner@example.com'), 'mailto:owner@example.com');
  assert.equal(sanitizeChannelHref('javascript:alert(1)'), undefined);

  assert.equal(sanitizeMediaSrc('https://cdn.example.com/img.webp'), 'https://cdn.example.com/img.webp');
  assert.equal(sanitizeMediaSrc('/assets/cover.webp'), '/assets/cover.webp');
  assert.equal(sanitizeMediaSrc('//evil.example.com/tracker.png'), undefined);
  assert.equal(sanitizeMediaSrc('data:image/svg+xml;base64,PHN2Zz4='), undefined);
  assert.equal(sanitizeMediaSrc('javascript:alert(1)'), undefined);
  assert.equal(sanitizeMediaSrc('blob:http://localhost:3000/abc'), undefined);
  assert.equal(sanitizeMediaSrc('blob:http://localhost:3000/abc', { allowBlob: true }), 'blob:http://localhost:3000/abc');

  assert.equal(isSafeHttpUrl('https://user:pass@example.com/path'), false);
  assert.equal(isSafeHttpUrl('https://example.com/bad path'), false);
  assert.equal(sanitizeMediaSrc('/assets/../secret.env'), undefined);
  assert.equal(sanitizeMediaSrc('/assets/%2e%2e/secret.env'), undefined);
  assert.equal(sanitizeMediaSrc('/assets\\cover.webp'), undefined);
  assert.equal(sanitizeMailtoHref('owner@example.com'), 'mailto:owner@example.com');
  assert.equal(sanitizeMailtoHref('owner@example.com?bcc=evil@example.com'), undefined);
  assert.equal(sanitizeMailtoHref('javascript:alert(1)'), undefined);
  assert.equal(
    sanitizeMailtoHref('owner@example.com', { subject: 'Hello world' }),
    'mailto:owner@example.com?subject=Hello+world'
  );
});

test('date, date-order, and array-bound validation rejects malformed records and keeps valid ones', () => {
  assert.equal(isValidIsoCalendarDate('2026-02-28'), true);
  assert.equal(isValidIsoCalendarDate('2026-02-31'), false);
  assert.equal(isValidIsoCalendarDate('2026-13-01'), false);
  assert.equal(isValidIsoCalendarDate('not-a-date'), false);

  const validExp = experienceSchema.safeParse({
    id: 'exp-1',
    role: 'Systems Engineer',
    organization: 'Acme',
    periodLabel: '2024–2026',
    startDate: '2024-01-15',
    endDate: '2026-03-01',
    isCurrent: false,
    summary: 'Built backend services.',
    highlights: ['Reduced latency'],
    order: 0,
    published: true,
  });
  assert.equal(validExp.success, true);

  const badDateOrder = experienceSchema.safeParse({
    id: 'exp-2',
    role: 'Systems Engineer',
    organization: 'Acme',
    periodLabel: '2024–2026',
    startDate: '2026-05-01',
    endDate: '2025-01-01',
    isCurrent: false,
    summary: 'Built backend services.',
    highlights: [],
    order: 0,
    published: true,
  });
  assert.equal(badDateOrder.success, false);

  const badCalendarDate = experienceSchema.safeParse({
    id: 'exp-3',
    role: 'Systems Engineer',
    organization: 'Acme',
    periodLabel: '2026',
    startDate: '2026-02-31',
    isCurrent: true,
    summary: 'Built backend services.',
    highlights: [],
    order: 0,
    published: true,
  });
  assert.equal(badCalendarDate.success, false);

  const tooManyAreas = specialtySchema.safeParse({
    id: 'spec-1',
    appId: 'software-lab',
    slug: 'software-lab',
    title: 'Software',
    summary: 'Software systems engineering.',
    focusAreas: Array.from({ length: 31 }, (_, i) => `Area ${i}`),
    categories: [],
    order: 0,
    published: true,
  });
  assert.equal(tooManyAreas.success, false);
});

test('detectMimeFromMagicBytes recognizes allowed formats including AVIF and rejects scripts', () => {
  assert.deepEqual(detectMimeFromMagicBytes(JPEG_HEADER), { mime: 'image/jpeg', extension: 'jpg' });
  assert.deepEqual(detectMimeFromMagicBytes(PNG_HEADER), { mime: 'image/png', extension: 'png' });
  assert.deepEqual(detectMimeFromMagicBytes(GIF89_HEADER), { mime: 'image/gif', extension: 'gif' });
  assert.deepEqual(detectMimeFromMagicBytes(WEBP_HEADER), { mime: 'image/webp', extension: 'webp' });
  assert.deepEqual(detectMimeFromMagicBytes(AVIF_HEADER), { mime: 'image/avif', extension: 'avif' });
  assert.deepEqual(detectMimeFromMagicBytes(AVIS_COMPAT_HEADER), { mime: 'image/avif', extension: 'avif' });
  assert.deepEqual(detectMimeFromMagicBytes(PDF_HEADER), { mime: 'application/pdf', extension: 'pdf' });
  assert.equal(detectMimeFromMagicBytes(SVG_HEADER), null);
  assert.equal(detectMimeFromMagicBytes(HTML_HEADER), null);
  assert.equal(detectMimeFromMagicBytes(new Uint8Array([0x00, 0x01])), null);
});

test('validateMediaBuffer enforces bucket policies, MIME match, traversal, and size limits', () => {
  assert.equal(
    validateMediaBuffer({
      fileName: 'hero.avif',
      sizeBytes: 2048,
      headerBytes: AVIF_HEADER,
      visibility: 'public',
      claimedMime: 'image/avif',
    }).valid,
    true
  );

  // AVIF and GIF are rejected in private bucket to match SQL migration 0002/0005 constraints
  assert.equal(
    validateMediaBuffer({
      fileName: 'secret.avif',
      sizeBytes: 2048,
      headerBytes: AVIF_HEADER,
      visibility: 'private',
      claimedMime: 'image/avif',
    }).valid,
    false
  );
  assert.equal(
    validateMediaBuffer({
      fileName: 'secret.gif',
      sizeBytes: 2048,
      headerBytes: GIF89_HEADER,
      visibility: 'private',
      claimedMime: 'image/gif',
    }).valid,
    false
  );

  // PDF allowed only in private bucket
  assert.equal(
    validateMediaBuffer({
      fileName: 'resume.pdf',
      sizeBytes: 4096,
      headerBytes: PDF_HEADER,
      visibility: 'public',
      claimedMime: 'application/pdf',
    }).valid,
    false
  );
  assert.equal(
    validateMediaBuffer({
      fileName: 'resume.pdf',
      sizeBytes: 4096,
      headerBytes: PDF_HEADER,
      visibility: 'private',
      claimedMime: 'application/pdf',
    }).bucket,
    'portfolio-private'
  );

  // Block SVG, HTML, MIME spoofing, path traversal, and oversize files
  assert.equal(
    validateMediaBuffer({
      fileName: 'icon.svg',
      sizeBytes: SVG_HEADER.length,
      headerBytes: SVG_HEADER,
      visibility: 'public',
      claimedMime: 'image/svg+xml',
    }).valid,
    false
  );
  assert.equal(
    validateMediaBuffer({
      fileName: 'fake.png',
      sizeBytes: HTML_HEADER.length,
      headerBytes: HTML_HEADER,
      visibility: 'public',
      claimedMime: 'image/png',
    }).valid,
    false
  );
  assert.equal(
    validateMediaBuffer({
      fileName: 'spoof.png',
      sizeBytes: 1024,
      headerBytes: JPEG_HEADER,
      visibility: 'public',
      claimedMime: 'image/png',
    }).valid,
    false
  );
  assert.equal(
    validateMediaBuffer({
      fileName: '../evil.png',
      sizeBytes: 1024,
      headerBytes: PNG_HEADER,
      visibility: 'public',
    }).valid,
    false
  );
  assert.equal(
    validateMediaBuffer({
      fileName: 'huge.png',
      sizeBytes: MAX_PUBLIC_MEDIA_BYTES + 1,
      headerBytes: PNG_HEADER,
      visibility: 'public',
    }).valid,
    false
  );
  assert.equal(
    validateMediaBuffer({
      fileName: 'huge.pdf',
      sizeBytes: MAX_PRIVATE_DOC_BYTES + 1,
      headerBytes: PDF_HEADER,
      visibility: 'private',
    }).valid,
    false
  );
});

test('generateSafeStoragePath strips traversal and unsafe characters', () => {
  const path = generateSafeStoragePath({
    folder: '../Projects/!!',
    originalName: 'My Hero (Final) v2.PNG',
    extension: 'png',
    uuid: '11111111-2222-3333-4444-555555555555',
  });
  assert.match(path, /^projects\/\d{4}\/\d{2}\/11111111-2222-3333-4444-555555555555-my-hero-final-v2\.png$/);
  assert.equal(path.includes('..'), false);
});

test('SnapshotContentRepository strips draft records, mismatched community status, and private media', () => {
  const repo = new SnapshotContentRepository(createBaseSnapshot());

  assert.deepEqual(repo.getSpecialties().map((s) => s.id), ['spec-pub']);
  assert.deepEqual(repo.getProjects().map((p) => p.id), ['proj-pub']);
  assert.equal(repo.getProjectById('proj-draft'), undefined);
  assert.equal(repo.getProjectDocumentation('proj-draft'), undefined);
  assert.equal(repo.getProjectDocumentation('proj-pub')?.overview, 'Public overview');
  assert.equal(repo.getMediaAsset('priv-pdf'), undefined);
  assert.equal(repo.getMediaAsset('pub-img')?.id, 'pub-img');
  assert.deepEqual(repo.getExperience().map((e) => e.id), ['exp-pub']);
  assert.deepEqual(repo.getAchievements().map((a) => a.id), ['ach-pub']);
  assert.deepEqual(repo.getCommunityActivities().map((c) => c.id), ['com-pub']);
});
