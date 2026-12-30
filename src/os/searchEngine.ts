import { ContentRepository } from '../cms/repository';
import { AppLaunchIntent, OSAppId } from './types';

export type SearchResultCategory =
  | 'application'
  | 'project'
  | 'documentation'
  | 'experiment'
  | 'profile'
  | 'specialty'
  | 'experience'
  | 'achievement'
  | 'community';

export interface GlobalSearchResult {
  id: string;
  category: SearchResultCategory;
  categoryLabel: string;
  title: string;
  subtitle: string;
  snippet: string;
  score: number;
  matchedTerms: string[];
  targetAppId: OSAppId;
  intent: Omit<AppLaunchIntent, 'id'>;
  badge?: string;
}

export interface GlobalSearchGroup {
  category: SearchResultCategory;
  label: string;
  results: GlobalSearchResult[];
}

export interface GlobalSearchResponse {
  query: string;
  totalCount: number;
  groups: GlobalSearchGroup[];
  flatResults: GlobalSearchResult[];
}

export const SEARCH_HISTORY_STORAGE_KEY = 'jeycyn_os_search_history_v1';
const MAX_SEARCH_HISTORY = 8;

const CATEGORY_ORDER: Array<{ category: SearchResultCategory; label: string }> = [
  { category: 'application', label: 'Applications' },
  { category: 'project', label: 'Projects' },
  { category: 'documentation', label: 'Project Documentation' },
  { category: 'experiment', label: 'Experiments' },
  { category: 'specialty', label: 'Specialties' },
  { category: 'profile', label: 'Profile & Bio' },
  { category: 'experience', label: 'Experience' },
  { category: 'achievement', label: 'Achievements' },
  { category: 'community', label: 'Community' },
];

function isPublicPublished(record: unknown): boolean {
  if (!record || typeof record !== 'object') return false;
  const candidate = record as { status?: string; isPublic?: boolean };
  if (candidate.status && candidate.status !== 'published') return false;
  if (typeof candidate.isPublic === 'boolean' && !candidate.isPublic) return false;
  return true;
}

export const SEARCH_STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'to', 'of', 'in', 'on', 'at', 'for', 'with', 'and', 'or', 'but', 'by',
  'from', 'as', 'it', 'its', 'this', 'that', 'these', 'those',
  'who', 'what', 'where', 'when', 'why', 'how', 'which',
  'can', 'could', 'would', 'should', 'do', 'does', 'did',
  'has', 'have', 'had', 'will', 'am',
  'i', 'me', 'my', 'mine', 'you', 'your', 'yours', 'we', 'our',
  'he', 'his', 'him', 'she', 'her', 'they', 'their',
  'tell', 'show', 'give', 'find', 'get', 'see', 'look', 'looking',
  'please', 'about', 'any', 'some', 'there', 'here', 'take', 'go',
  'open', 'let', 'know', 'more', 'much', 'really', 'just', 'up', 'out',
  'into', 'like', 'also', 'ever', 'done', 'worked', 'work',
]);

export function normalizeQueryText(query: string): string {
  return query
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeQuery(query: string): string[] {
  const normalized = normalizeQueryText(query);
  if (!normalized) return [];
  return normalized.split(' ').filter((token) => token.length > 0);
}

/**
 * Extracts meaningful search tokens by stripping punctuation, possessives, and
 * conversational filler words. Falls back to raw normalized tokens if all
 * tokens were stop words.
 */
export function tokenizeMeaningfulQuery(query: string, extraKeep?: Set<string>): string[] {
  const raw = tokenizeQuery(query);
  if (raw.length === 0) return [];
  const filtered = raw.filter(
    (token) =>
      (token.length > 1 || extraKeep?.has(token)) &&
      (!SEARCH_STOP_WORDS.has(token) || extraKeep?.has(token))
  );
  return filtered.length > 0 ? filtered : raw;
}

interface ScoreField {
  text: string;
  weight: number;
}

function scoreFields(
  fields: ScoreField[],
  normalizedQuery: string,
  tokens: string[]
): { score: number; matchedTerms: string[]; firstMatchedField: string } {
  if (tokens.length === 0) {
    return { score: 0, matchedTerms: [], firstMatchedField: '' };
  }

  let totalScore = 0;
  const matchedSet = new Set<string>();
  let firstMatchedField = '';
  let exactPhraseMatched = false;

  const combinedText = fields
    .map((f) => normalizeQueryText(f.text))
    .filter(Boolean)
    .join(' ');

  if (!combinedText) {
    return { score: 0, matchedTerms: [], firstMatchedField: '' };
  }

  const normalizedPhrase = tokens.join(' ');
  const matchedTokenCount = tokens.filter((token) => combinedText.includes(token)).length;
  const minRequired = tokens.length <= 2 ? 1 : Math.ceil(tokens.length * 0.5);

  if (matchedTokenCount === 0) {
    return { score: 0, matchedTerms: [], firstMatchedField: '' };
  }

  // Require at least half of meaningful tokens for longer multi-word queries unless the exact phrase hits
  const hasFullPhrase =
    normalizedPhrase.length > 0 && combinedText.includes(normalizedPhrase);
  if (tokens.length > 2 && matchedTokenCount < minRequired && !hasFullPhrase) {
    return { score: 0, matchedTerms: [], firstMatchedField: '' };
  }

  for (const field of fields) {
    if (!field.text) continue;
    const lower = normalizeQueryText(field.text);
    if (!lower) continue;

    if (normalizedQuery && lower === normalizedQuery) {
      totalScore += field.weight * 4;
      exactPhraseMatched = true;
      if (!firstMatchedField) firstMatchedField = field.text;
    } else if (normalizedPhrase && lower.startsWith(normalizedPhrase)) {
      totalScore += field.weight * 2.8;
      exactPhraseMatched = true;
      if (!firstMatchedField) firstMatchedField = field.text;
    } else if (normalizedPhrase && lower.includes(normalizedPhrase)) {
      totalScore += field.weight * 2.1;
      exactPhraseMatched = true;
      if (!firstMatchedField) firstMatchedField = field.text;
    }

    for (const token of tokens) {
      if (lower.includes(token)) {
        matchedSet.add(token);
        // Word-boundary match ranks slightly higher than substring match
        const wordMatch = lower.split(' ').includes(token);
        totalScore += wordMatch ? field.weight : field.weight * 0.7;
        if (!firstMatchedField) firstMatchedField = field.text;
      }
    }
  }

  // Reward completeness so queries matching every meaningful word outrank partial hits
  const coverageRatio = matchedSet.size / tokens.length;
  if (coverageRatio === 1) {
    totalScore *= 1.3;
  } else if (!exactPhraseMatched) {
    totalScore *= 0.65 + 0.35 * coverageRatio;
  }

  return {
    score: Math.round(totalScore),
    matchedTerms: Array.from(matchedSet),
    firstMatchedField,
  };
}

function buildContextSnippet(text: string, tokens: string[], maxLen = 138): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;

  const lower = cleaned.toLowerCase();
  let matchIndex = -1;
  for (const token of tokens) {
    const idx = lower.indexOf(token);
    if (idx !== -1 && (matchIndex === -1 || idx < matchIndex)) {
      matchIndex = idx;
    }
  }

  if (matchIndex === -1 || matchIndex < 36) {
    return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
  }

  const start = Math.max(0, matchIndex - 32);
  const slice = cleaned.slice(start, start + maxLen - 2).trim();
  return `${start > 0 ? '…' : ''}${slice}${start + maxLen - 2 < cleaned.length ? '…' : ''}`;
}

/**
 * Pure XSS-safe highlighter segmenter for rendering matched search terms cleanly in React.
 */
export function splitHighlightSegments(
  text: string,
  query: string
): Array<{ text: string; highlight: boolean }> {
  if (!text) return [];
  const tokens = Array.from(new Set(tokenizeQuery(query))).sort((a, b) => b.length - a.length);
  if (tokens.length === 0) return [{ text, highlight: false }];

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  const tokenLowerSet = new Set(tokens);

  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      highlight: tokenLowerSet.has(part.toLowerCase()),
    }));
}

/**
 * Unified OS Global Search Engine across applications and published CMS collections only.
 */
export function searchGlobalContent(
  repository: ContentRepository,
  rawQuery: string,
  options?: { maxPerGroup?: number }
): GlobalSearchResponse {
  const normalizedQuery = normalizeQueryText(rawQuery);
  const tokens = tokenizeMeaningfulQuery(rawQuery);
  const maxPerGroup = options?.maxPerGroup ?? 5;

  if (tokens.length === 0) {
    return {
      query: rawQuery,
      totalCount: 0,
      groups: [],
      flatResults: [],
    };
  }

  const allResults: GlobalSearchResult[] = [];

  // 1. OS Applications
  for (const app of repository.getDesktopApps()) {
    const { score, matchedTerms, firstMatchedField } = scoreFields(
      [
        { text: app.title, weight: 28 },
        { text: app.shortLabel, weight: 24 },
        { text: app.subtitle, weight: 14 },
        { text: app.category, weight: 10 },
      ],
      normalizedQuery,
      tokens
    );
    if (score > 0) {
      allResults.push({
        id: `app:${app.appId}`,
        category: 'application',
        categoryLabel: 'Application',
        title: app.title,
        subtitle: app.subtitle,
        snippet: buildContextSnippet(firstMatchedField || app.subtitle, tokens),
        score: score + 10, // Slight boost for direct OS app navigation
        matchedTerms,
        targetAppId: app.appId,
        intent: { appId: app.appId },
        badge: app.category,
      });
    }
  }

  // 2. Published Projects & Case Studies (strictly exclude experiments here so they live in their own group)
  const publishedProjects = repository.getProjects().filter(isPublicPublished);
  const specialties = repository.getSpecialties().filter(isPublicPublished);
  const specialtyTitleMap = new Map(specialties.map((s) => [s.id, s.title]));

  for (const project of publishedProjects) {
    const isExp = project.kind === 'experiment';
    const specTitle = specialtyTitleMap.get(project.specialtyId) ?? project.appId;
    const { score, matchedTerms, firstMatchedField } = scoreFields(
      [
        { text: project.title, weight: 30 },
        { text: project.technologies.join(' '), weight: 20 },
        { text: project.category ?? '', weight: 16 },
        { text: project.summary, weight: 14 },
        { text: project.technicalNotes ?? '', weight: 10 },
      ],
      normalizedQuery,
      tokens
    );

    if (score > 0) {
      allResults.push({
        id: `${isExp ? 'exp' : 'proj'}:${project.id}`,
        category: isExp ? 'experiment' : 'project',
        categoryLabel: isExp ? 'Experiment' : 'Project',
        title: project.title,
        subtitle: `${specTitle}${project.category ? ` · ${project.category}` : ''}`,
        snippet: buildContextSnippet(
          firstMatchedField && firstMatchedField !== project.title
            ? firstMatchedField
            : project.summary,
          tokens
        ),
        score: project.featured ? score + 6 : score,
        matchedTerms,
        targetAppId: isExp ? 'experiments' : 'projects',
        intent: {
          appId: isExp ? 'experiments' : project.appId === 'experiments' ? 'experiments' : 'projects',
          projectId: project.id,
          projectSlug: project.slug,
        },
        badge: isExp ? project.experimentStatus ?? 'experiment' : project.kind,
      });
    }

    // 3. Project Documentation Monographs (published projects only)
    const doc = repository.getProjectDocumentation(project.id);
    if (doc && isPublicPublished(doc)) {
      const {
        score: docScore,
        matchedTerms: docTerms,
        firstMatchedField: docMatch,
      } = scoreFields(
        [
          { text: project.title, weight: 18 },
          { text: doc.overview, weight: 16 },
          { text: doc.problem ?? '', weight: 14 },
          { text: doc.architecture ?? doc.architectureNotes ?? '', weight: 14 },
          { text: doc.implementation ?? '', weight: 14 },
          { text: doc.challenges ?? '', weight: 12 },
          { text: doc.results ?? '', weight: 12 },
          { text: doc.lessons ?? '', weight: 10 },
          { text: (doc.objectives ?? []).join(' '), weight: 12 },
          {
            text: (doc.codeHighlights ?? []).map((c) => `${c.title} ${c.language} ${c.snippet}`).join(' '),
            weight: 12,
          },
          {
            text: (doc.hardwareComponents ?? []).map((h) => `${h.name} ${h.specification}`).join(' '),
            weight: 12,
          },
          {
            text: (doc.sections ?? []).map((s) => `${s.heading} ${s.bodyMarkdown}`).join(' '),
            weight: 12,
          },
        ],
        normalizedQuery,
        tokens
      );

      if (docScore > 0) {
        allResults.push({
          id: `doc:${project.id}`,
          category: 'documentation',
          categoryLabel: 'Documentation',
          title: `${project.title} — Case Study`,
          subtitle: `${specTitle} · Engineering Documentation`,
          snippet: buildContextSnippet(docMatch || doc.overview, tokens),
          score: docScore,
          matchedTerms: docTerms,
          targetAppId: project.appId,
          intent: {
            appId: project.appId,
            projectId: project.id,
            projectSlug: project.slug,
            docSection: 'overview',
          },
          badge: 'Case Study',
        });
      }
    }
  }

  // Also search experiments explicitly from getExperiments() in case any wasn't in getProjects()
  for (const exp of repository.getExperiments().filter(isPublicPublished)) {
    if (allResults.some((r) => r.id === `exp:${exp.id}`)) continue;
    const { score, matchedTerms, firstMatchedField } = scoreFields(
      [
        { text: exp.title, weight: 28 },
        { text: exp.technologies.join(' '), weight: 18 },
        { text: exp.summary, weight: 14 },
        { text: exp.technicalNotes ?? '', weight: 12 },
      ],
      normalizedQuery,
      tokens
    );
    if (score > 0) {
      allResults.push({
        id: `exp:${exp.id}`,
        category: 'experiment',
        categoryLabel: 'Experiment',
        title: exp.title,
        subtitle: `Experiments · ${exp.experimentStatus ?? 'prototype'}`,
        snippet: buildContextSnippet(firstMatchedField || exp.summary, tokens),
        score,
        matchedTerms,
        targetAppId: 'experiments',
        intent: { appId: 'experiments', projectId: exp.id },
        badge: exp.experimentStatus ?? 'experiment',
      });
    }
  }

  // 4. Specialties
  for (const spec of specialties) {
    const { score, matchedTerms, firstMatchedField } = scoreFields(
      [
        { text: spec.title, weight: 24 },
        { text: spec.focusAreas.join(' '), weight: 18 },
        { text: (spec.categories ?? []).join(' '), weight: 16 },
        { text: spec.summary, weight: 14 },
      ],
      normalizedQuery,
      tokens
    );
    if (score > 0) {
      allResults.push({
        id: `spec:${spec.id}`,
        category: 'specialty',
        categoryLabel: 'Specialty',
        title: spec.title,
        subtitle: spec.focusAreas.slice(0, 3).join(' · '),
        snippet: buildContextSnippet(firstMatchedField || spec.summary, tokens),
        score,
        matchedTerms,
        targetAppId: spec.appId,
        intent: { appId: spec.appId },
      });
    }
  }

  // 5. Profile & Biography
  const profile = repository.getProfile();
  if (isPublicPublished(profile)) {
    const { score, matchedTerms, firstMatchedField } = scoreFields(
      [
        { text: `${profile.fullName} ${profile.alias}`, weight: 26 },
        { text: profile.headline, weight: 20 },
        { text: profile.philosophy, weight: 16 },
        { text: profile.summary, weight: 14 },
        { text: profile.biography ?? '', weight: 12 },
        { text: profile.locationLabel ?? '', weight: 10 },
      ],
      normalizedQuery,
      tokens
    );
    if (score > 0) {
      const isBioMatch =
        Boolean(profile.biography) &&
        tokens.some((t) => (profile.biography ?? '').toLowerCase().includes(t));
      allResults.push({
        id: `profile:${profile.id}`,
        category: 'profile',
        categoryLabel: 'Profile & Bio',
        title: `${profile.fullName} (${profile.alias})`,
        subtitle: profile.headline,
        snippet: buildContextSnippet(firstMatchedField || profile.summary, tokens),
        score,
        matchedTerms,
        targetAppId: 'profile',
        intent: {
          appId: 'profile',
          profileSection: isBioMatch ? 'biography' : 'overview',
        },
      });
    }
  }

  // 6. Experience Timeline
  for (const exp of repository.getExperience().filter(isPublicPublished)) {
    const { score, matchedTerms, firstMatchedField } = scoreFields(
      [
        { text: exp.role, weight: 24 },
        { text: exp.organization, weight: 20 },
        { text: exp.summary, weight: 14 },
        { text: exp.highlights.join(' '), weight: 12 },
        { text: exp.periodLabel, weight: 8 },
      ],
      normalizedQuery,
      tokens
    );
    if (score > 0) {
      allResults.push({
        id: `experience:${exp.id}`,
        category: 'experience',
        categoryLabel: 'Experience',
        title: `${exp.role} — ${exp.organization}`,
        subtitle: exp.periodLabel,
        snippet: buildContextSnippet(firstMatchedField || exp.summary, tokens),
        score,
        matchedTerms,
        targetAppId: 'profile',
        intent: { appId: 'profile', profileSection: 'experience' },
      });
    }
  }

  // 7. Achievements
  for (const ach of repository.getAchievements().filter(isPublicPublished)) {
    const { score, matchedTerms, firstMatchedField } = scoreFields(
      [
        { text: ach.title, weight: 24 },
        { text: ach.issuerOrContext ?? '', weight: 16 },
        { text: ach.summary, weight: 14 },
        { text: ach.dateLabel ?? '', weight: 8 },
      ],
      normalizedQuery,
      tokens
    );
    if (score > 0) {
      allResults.push({
        id: `ach:${ach.id}`,
        category: 'achievement',
        categoryLabel: 'Achievement',
        title: ach.title,
        subtitle: [ach.issuerOrContext, ach.dateLabel].filter(Boolean).join(' · ') || 'Achievement',
        snippet: buildContextSnippet(firstMatchedField || ach.summary, tokens),
        score,
        matchedTerms,
        targetAppId: 'profile',
        intent: { appId: 'profile', profileSection: 'achievements' },
      });
    }
  }

  // 8. Community Activities
  for (const act of repository.getCommunityActivities().filter(isPublicPublished)) {
    const { score, matchedTerms, firstMatchedField } = scoreFields(
      [
        { text: act.title, weight: 24 },
        { text: act.organizationOrVenue ?? '', weight: 16 },
        { text: act.activityType, weight: 12 },
        { text: act.summary, weight: 14 },
        { text: act.impactNotes ?? '', weight: 12 },
      ],
      normalizedQuery,
      tokens
    );
    if (score > 0) {
      allResults.push({
        id: `community:${act.id}`,
        category: 'community',
        categoryLabel: 'Community',
        title: act.title,
        subtitle: `${act.organizationOrVenue ?? act.activityType} · ${act.dateLabel}`,
        snippet: buildContextSnippet(firstMatchedField || act.summary, tokens),
        score,
        matchedTerms,
        targetAppId: 'community',
        intent: { appId: 'community', activityId: act.id },
        badge: act.activityType,
      });
    }
  }

  const groups: GlobalSearchGroup[] = [];
  const flatResults: GlobalSearchResult[] = [];

  for (const def of CATEGORY_ORDER) {
    const matches = allResults
      .filter((item) => item.category === def.category)
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
      .slice(0, maxPerGroup);

    if (matches.length > 0) {
      groups.push({
        category: def.category,
        label: def.label,
        results: matches,
      });
      flatResults.push(...matches);
    }
  }

  return {
    query: rawQuery,
    totalCount: flatResults.length,
    groups,
    flatResults,
  };
}

export function loadSearchHistory(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, MAX_SEARCH_HISTORY)
      : [];
  } catch {
    return [];
  }
}

export function saveSearchHistory(entries: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SEARCH_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_SEARCH_HISTORY))
    );
  } catch {
    // Ignore storage failures
  }
}

export function appendSearchHistory(current: string[], rawQuery: string): string[] {
  const cleaned = rawQuery.trim();
  if (cleaned.length < 2) return current;
  return [
    cleaned,
    ...current.filter((item) => item.toLowerCase() !== cleaned.toLowerCase()),
  ].slice(0, MAX_SEARCH_HISTORY);
}

export function clearSearchHistoryStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SEARCH_HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}
