import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Bot,
  Briefcase,
  Cloud,
  Code2,
  Compass,
  Cpu,
  Download,
  ExternalLink,
  FolderKanban,
  Image as ImageIcon,
  Mail,
  MapPin,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { MediaAssetRecord } from '../../cms/schema';
import { useSystem } from '../../os/SystemContext';
import { OSAppId } from '../../os/types';
import { AppIconGlyph } from '../os/AppIconGlyph';
import {
  isSafeHttpUrl,
  sanitizeChannelHref,
  sanitizeHttpUrl,
  sanitizeMailtoHref,
  sanitizeMediaSrc,
} from '../../cms/validation';
import { AvatarImage } from '../shared/AvatarImage';
import {
  ContentEmptyState,
  ContentErrorState,
  ContentLoadingState,
} from './shared/ContentStateView';
import { MediaGallery } from './shared/MediaGallery';

type ProfileSectionId =
  | 'overview'
  | 'biography'
  | 'specialties'
  | 'experience'
  | 'achievements'
  | 'links-media';

interface ProfileAppProps {
  onOpenApp: (id: OSAppId) => void;
}

const PROFILE_SECTIONS: Array<{
  id: ProfileSectionId;
  label: string;
  icon: React.FC<{ size?: number; className?: string }>;
}> = [
  { id: 'overview', label: 'About me', icon: User },
  { id: 'biography', label: 'My story', icon: BookOpen },
  { id: 'specialties', label: 'What I do', icon: Compass },
  { id: 'experience', label: 'Experience', icon: Briefcase },
  { id: 'achievements', label: 'Achievements', icon: Award },
  { id: 'links-media', label: 'Links & Media', icon: ImageIcon },
];

function splitDisplayName(name: string): { first: string; rest: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return { first: parts[0] ?? '', rest: '' };
  }
  const rest = parts.pop() ?? '';
  return { first: parts.join(' '), rest };
}

function formatLocationLabel(raw?: string): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/,\s*/g, ', ')
    .replace(/\s{2,}/g, ' ');
}

function deriveDomainSummary(titles: string[]): string {
  const shortLabels = titles
    .map((title) =>
      title
        .trim()
        .replace(/\s+(Lab|Studio|Centre|Center)$/i, '')
        .trim()
    )
    .filter(Boolean);
  return shortLabels.join(' · ');
}

function getSpecialtyIcon(appId: OSAppId): React.FC<{ size?: number; className?: string }> {
  switch (appId) {
    case 'software-lab':
      return Code2;
    case 'cloud-studio':
      return Cloud;
    case 'ai-lab':
      return Cpu;
    case 'robotics-lab':
      return Bot;
    case 'security-centre':
      return ShieldCheck;
    default:
      return Compass;
  }
}

export const ProfileApp: React.FC<ProfileAppProps> = ({ onOpenApp }) => {
  const { repository, status, error, retry } = useContent();
  const { getIntentForApp, clearIntentForApp, openWithIntent } = useSystem();
  const [section, setSection] = useState<ProfileSectionId>('overview');

  const pendingIntent = getIntentForApp('profile');
  useEffect(() => {
    if (!pendingIntent) return;
    if (pendingIntent.profileSection) {
      setSection(pendingIntent.profileSection);
    }
    clearIntentForApp('profile');
  }, [pendingIntent, clearIntentForApp]);

  if (status === 'loading') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentLoadingState label="Loading profile…" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="p-6 sm:p-8 h-full overflow-y-auto os-scroll bg-white/75">
        <ContentErrorState
          message={error ?? 'Profile details could not be loaded right now.'}
          onRetry={retry}
        />
      </div>
    );
  }

  const profile = repository.getProfile();
  const avatarAsset = repository.getMediaAsset(profile.avatarAssetId);
  const specialties = repository.getSpecialties();
  const experience = repository.getExperience();
  const achievements = repository.getAchievements();
  const contactInfo = repository.getContactInformation();
  const featuredProjects = repository
    .getProjects({ featuredOnly: true })
    .slice(0, 2);

  const mediaAssets = (profile.mediaAssetIds ?? [profile.avatarAssetId])
    .map((id) => repository.getMediaAsset(id))
    .filter((item): item is MediaAssetRecord => Boolean(item));

  const professionalLinks = profile.professionalLinks ?? [];
  const displayName = profile.alias || profile.fullName;
  const cvLink = professionalLinks.find((l) => l.category === 'cv' && isSafeHttpUrl(l.url));
  // Labs with no published work are hidden from the desktop; their chips stay as plain tags.
  const openableAppIds = new Set(repository.getDesktopApps().map((a) => a.appId));

  // Only offer sections that actually have content, so visitors never hit an empty tab.
  const sectionHasContent: Record<ProfileSectionId, boolean> = {
    overview: true,
    biography: Boolean(profile.biography?.trim()),
    specialties: specialties.length > 0,
    experience: experience.length > 0,
    achievements: achievements.length > 0,
    'links-media': professionalLinks.length > 0 || mediaAssets.length > 0,
  };
  const visibleSections = PROFILE_SECTIONS.filter((item) => sectionHasContent[item.id]);
  const activeSection: ProfileSectionId = sectionHasContent[section] ? section : 'overview';

  return (
    <div className="flex flex-col md:flex-row h-full bg-white/75">
      {/* Section navigation */}
      <nav
        aria-label="Profile sections"
        className="md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-slate-200/80 bg-white/60 px-3 py-2.5 md:p-4 flex md:flex-col gap-1 overflow-x-auto os-scroll"
      >
        <div className="hidden md:block px-2.5 pb-2 mb-1 border-b border-slate-200/75">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Profile
          </div>
          <div className="text-xs font-medium text-[#0F172A] truncate mt-0.5">
            {profile.alias}
          </div>
        </div>

        {visibleSections.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 text-left ${
                active
                  ? 'bg-[#2563EB]/10 text-[#2563EB]'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-[#0F172A]'
              }`}
            >
              <Icon size={14} className="shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active section */}
      <div className="flex-1 min-w-0 overflow-y-auto os-scroll p-6 sm:p-8 select-text @container">
        {activeSection === 'overview' && (() => {
          const nameParts = splitDisplayName(profile.fullName);
          const formattedLocation = formatLocationLabel(profile.locationLabel);
          const showAliasChip = Boolean(
            profile.alias?.trim() && profile.alias.trim() !== profile.fullName.trim()
          );
          const domainSummary = deriveDomainSummary(specialties.map((s) => s.title));
          const safePrimaryMailto = sanitizeMailtoHref(contactInfo.primaryEmail);

          return (
            <div className="max-w-5xl mx-auto w-full @2xl:px-1 @3xl:px-3 @3xl:py-2">
              {/* Split-screen editorial hero */}
              <div className="grid grid-cols-1 @2xl:grid-cols-12 gap-7 @2xl:gap-8 @3xl:gap-10 items-center">
                {/* Left Column: Editorial Copy & Actions */}
                <div className="order-2 @2xl:order-1 @2xl:col-span-7 min-w-0 space-y-5">
                  <div className="space-y-3">
                    {profile.philosophy?.trim() && (
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
                        {profile.philosophy}
                      </p>
                    )}

                    <h2 className="font-display text-3xl @md:text-4xl @3xl:text-5xl font-bold tracking-tight leading-[1.06] text-[#0F172A]">
                      <span>{nameParts.first}</span>
                      {nameParts.rest && (
                        <>
                          {' '}
                          <span className="text-[#2563EB]">{nameParts.rest}</span>
                        </>
                      )}
                    </h2>

                    {profile.headline?.trim() && (
                      <p className="text-base @3xl:text-lg font-medium text-slate-600 leading-snug">
                        {profile.headline}
                      </p>
                    )}

                    {formattedLocation && (
                      <div className="pt-0.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200/80 px-3 py-1 text-xs font-medium text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                          <MapPin
                            size={12}
                            className="text-[#2563EB] shrink-0"
                            aria-hidden="true"
                          />
                          <span>{formattedLocation}</span>
                        </span>
                      </div>
                    )}
                  </div>

                  {profile.summary?.trim() && (
                    <div className="space-y-2.5">
                      <p className="text-[15px] leading-relaxed text-slate-600 max-w-[52ch] whitespace-pre-line">
                        {profile.summary}
                      </p>
                      {sectionHasContent.biography && (
                        <button
                          type="button"
                          onClick={() => setSection('biography')}
                          className="inline-flex items-center gap-1 text-sm font-medium text-[#2563EB] hover:text-[#1D4ED8] hover:underline underline-offset-4 transition-colors"
                        >
                          <span>Read my full story</span>
                          <ArrowUpRight size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}

                  {!profile.summary?.trim() && sectionHasContent.biography && (
                    <button
                      type="button"
                      onClick={() => setSection('biography')}
                      className="inline-flex items-center gap-1 text-sm font-medium text-[#2563EB] hover:text-[#1D4ED8] hover:underline underline-offset-4 transition-colors"
                    >
                      <span>Read my full story</span>
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </button>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenApp('contact')}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors"
                    >
                      <Mail size={15} aria-hidden="true" />
                      <span>Get in touch</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenApp('projects')}
                      className="inline-flex items-center gap-2 rounded-xl bg-white border border-slate-200 hover:border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-900 transition-colors"
                    >
                      <span>View my work</span>
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </button>

                    {cvLink && (
                      <a
                        href={cvLink.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-white border border-slate-200 hover:border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-900 transition-colors"
                      >
                        <Download size={15} aria-hidden="true" />
                        <span>Download CV</span>
                      </a>
                    )}

                    {safePrimaryMailto && (
                      <a
                        href={safePrimaryMailto}
                        className="text-sm text-slate-500 hover:text-[#2563EB] hover:underline underline-offset-4 transition-colors"
                      >
                        {contactInfo.primaryEmail}
                      </a>
                    )}
                  </div>
                </div>

                {/* Right Column: Tall Framed Portrait Card */}
                <div className="order-1 @2xl:order-2 @2xl:col-span-5 flex justify-center @2xl:justify-end">
                  <div className="relative rounded-3xl overflow-hidden border-2 border-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.22)] bg-slate-100 aspect-[4/5] max-h-[300px] @2xl:max-h-[430px] w-full max-w-[260px] @2xl:max-w-[360px]">
                    <AvatarImage
                      src={sanitizeMediaSrc(avatarAsset?.url)}
                      alt={avatarAsset?.alt}
                      name={displayName}
                      className="w-full h-full text-5xl @2xl:text-6xl [&_img]:object-top"
                    />

                    {(showAliasChip || domainSummary) && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-900/20 via-slate-900/5 to-transparent"
                      />
                    )}

                    {(showAliasChip || domainSummary) && (
                      <div className="pointer-events-none absolute inset-x-3.5 bottom-3.5 flex flex-col items-start gap-1.5">
                        {showAliasChip && (
                          <div className="inline-flex items-center gap-1.5 bg-white/85 backdrop-blur-md border border-white/80 text-slate-800 text-xs font-medium rounded-lg px-3 py-1.5 shadow-sm max-w-full">
                            <span className="text-slate-500 font-normal shrink-0">Known as</span>
                            <span className="font-semibold text-[#0F172A] truncate">
                              {profile.alias}
                            </span>
                          </div>
                        )}
                        {domainSummary && (
                          <div className="inline-flex items-center gap-2 bg-white/85 backdrop-blur-md border border-white/80 text-slate-800 text-[11px] font-medium rounded-lg px-3 py-1.5 shadow-sm max-w-full">
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full bg-[#2563EB] shrink-0"
                            />
                            <span className="truncate">{domainSummary}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Row: What I do */}
              {specialties.length > 0 && (
                <div className="border-t border-slate-200/80 pt-5 mt-8">
                  <h3 className="text-sm font-semibold text-slate-900 mb-3">What I do</h3>
                  <div className="flex flex-wrap gap-2.5">
                    {specialties.map((spec) => {
                      const SpecIcon = getSpecialtyIcon(spec.appId);
                      return openableAppIds.has(spec.appId) ? (
                        <button
                          key={spec.id}
                          type="button"
                          title={spec.summary}
                          onClick={() => onOpenApp(spec.appId)}
                          className="group inline-flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-[#2563EB]/45 hover:bg-[#F8FAFF] hover:text-[#2563EB] transition-colors"
                        >
                          <SpecIcon
                            size={14}
                            className="text-slate-500 group-hover:text-[#2563EB] shrink-0 transition-colors"
                            aria-hidden="true"
                          />
                          <span>{spec.title}</span>
                        </button>
                      ) : (
                        <span
                          key={spec.id}
                          title={spec.summary}
                          className="inline-flex items-center gap-2 rounded-xl border border-slate-200/75 bg-white/70 px-3.5 py-2 text-xs font-medium text-slate-600"
                        >
                          <SpecIcon
                            size={14}
                            className="text-slate-400 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{spec.title}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Featured Work (preserved when published featured projects exist) */}
              {featuredProjects.length > 0 && (
                <div className="border-t border-slate-200/80 pt-6 mt-8 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#0F172A]">Featured Work</h3>
                    <button
                      type="button"
                      onClick={() => onOpenApp('projects')}
                      className="text-xs font-medium text-[#2563EB] hover:underline"
                    >
                      View all builds
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {featuredProjects.map((project) => (
                      <button
                        key={project.id}
                        type="button"
                        onClick={() =>
                          openWithIntent({ appId: 'projects', projectId: project.id })
                        }
                        className="flex items-start justify-between gap-3 p-4 rounded-xl border border-slate-200/90 bg-white hover:border-[#2563EB]/40 hover:bg-[#F8FAFF] transition-colors text-left group"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#2563EB]">
                            <FolderKanban size={12} />
                            <span>{project.category ?? 'Featured'}</span>
                          </div>
                          <div className="text-sm font-semibold text-[#0F172A] mt-1 truncate">
                            {project.title}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                            {project.summary}
                          </div>
                        </div>
                        <ArrowUpRight
                          size={15}
                          className="text-slate-400 group-hover:text-[#2563EB] shrink-0 mt-0.5"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {activeSection === 'biography' && (
          <div className="max-w-2xl space-y-6">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                My story
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Identity narrative and guiding principles
              </p>
            </div>

            <blockquote className="p-5 rounded-xl border border-[#2563EB]/20 bg-[#F8FAFF] space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#2563EB]">
                Guiding Principle
              </div>
              <p className="font-display text-lg font-semibold text-[#0F172A] tracking-tight">
                {profile.philosophy}
              </p>
            </blockquote>

            {profile.biography?.trim() ? (
              <div className="space-y-3 text-[15px] leading-relaxed text-slate-700 whitespace-pre-line max-w-[65ch]">
                {profile.biography}
              </div>
            ) : (
              <ContentEmptyState
                title="Full biography coming soon"
                description="A summary and guiding principle are shown above. Extended background details will appear here once ready to share."
              />
            )}
          </div>
        )}

        {activeSection === 'specialties' && (
          <div className="max-w-2xl space-y-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                What I do
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Each specialty operates as an independent portfolio application inside JEYCYN OS.
              </p>
            </div>

            <div className="divide-y divide-slate-200/80 border border-slate-200/90 rounded-xl bg-white overflow-hidden">
              {specialties.map((spec) => (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => onOpenApp(spec.appId)}
                  className="w-full flex items-start justify-between gap-4 px-4 py-4 hover:bg-slate-50/90 transition-colors text-left group"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <AppIconGlyph appId={spec.appId} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A] group-hover:text-[#2563EB] transition-colors">
                        {spec.title}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">{spec.summary}</div>
                      {spec.focusAreas.length > 0 && (
                        <div className="text-[11px] text-slate-500 mt-1.5">
                          {spec.focusAreas.join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                  <ArrowUpRight
                    size={15}
                    className="text-slate-400 group-hover:text-[#2563EB] shrink-0 mt-1 transition-colors"
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {activeSection === 'experience' && (
          <div className="max-w-2xl space-y-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                Experience Timeline
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Chronological roles, architecture mandates, and engineering tenures
              </p>
            </div>

            {experience.length === 0 ? (
              <ContentEmptyState
                title="No experience entries yet"
                description="Past roles, organisations, timelines and engineering highlights will appear here once added."
              />
            ) : (
              <div className="space-y-3.5">
                {experience.map((exp) => (
                  <article
                    key={exp.id}
                    className="p-5 rounded-xl border border-slate-200/90 bg-white space-y-2.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#0F172A]">{exp.role}</h3>
                      <span className="font-mono-tabular text-xs text-slate-500">
                        {exp.periodLabel}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-[#2563EB]">{exp.organization}</div>
                    <p className="text-sm text-slate-600 leading-relaxed">{exp.summary}</p>
                    {exp.highlights.length > 0 && (
                      <ul className="pt-1 space-y-1 text-xs text-slate-600 list-disc pl-4">
                        {exp.highlights.map((h, i) => (
                          <li key={i}>{h}</li>
                        ))}
                      </ul>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {activeSection === 'achievements' && (
          <div className="max-w-2xl space-y-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                Achievements &amp; Recognition
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Verified milestones, certifications, and technical distinctions
              </p>
            </div>

            {achievements.length === 0 ? (
              <ContentEmptyState
                title="No achievements added yet"
                description="Awards, certifications and milestones will appear here once added."
              />
            ) : (
              <div className="space-y-3">
                {achievements.map((item) => (
                  <article
                    key={item.id}
                    className="p-5 rounded-xl border border-slate-200/90 bg-white space-y-2"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#0F172A]">{item.title}</h3>
                      {item.dateLabel && (
                        <span className="font-mono-tabular text-xs text-slate-500">
                          {item.dateLabel}
                        </span>
                      )}
                    </div>
                    {item.issuerOrContext && (
                      <div className="text-xs font-medium text-[#2563EB]">
                        {item.issuerOrContext}
                      </div>
                    )}
                    <p className="text-sm text-slate-600 leading-relaxed">{item.summary}</p>
                    {(() => {
                      const safeVerifyUrl = sanitizeHttpUrl(item.verificationUrl);
                      if (!safeVerifyUrl) return null;
                      return (
                        <a
                          href={safeVerifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline pt-1"
                        >
                          <span>Verify Record</span>
                          <ExternalLink size={12} />
                        </a>
                      );
                    })()}
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {activeSection === 'links-media' && (
          <div className="max-w-2xl space-y-7">
            <div className="space-y-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                  Professional Links &amp; Channels
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Verified correspondence and external engineering profiles
                </p>
              </div>

              <div className="divide-y divide-slate-200/80 border border-slate-200/90 rounded-xl bg-white overflow-hidden">
                {contactInfo.channels.map((ch) => (
                  <div
                    key={ch.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#0F172A]">{ch.label}</div>
                      <div className="text-xs text-slate-500">{ch.value}</div>
                    </div>
                    {(() => {
                      const safeHref = sanitizeChannelHref(ch.href);
                      if (!safeHref) return null;
                      return (
                        <a
                          href={safeHref}
                          target={safeHref.startsWith('mailto:') ? undefined : '_blank'}
                          rel={safeHref.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline shrink-0"
                        >
                          <span>Open</span>
                          <ExternalLink size={12} />
                        </a>
                      );
                    })()}
                  </div>
                ))}

                {professionalLinks.map((link) => {
                  const safeUrl = sanitizeHttpUrl(link.url);
                  if (!safeUrl) return null;
                  return (
                    <div
                      key={link.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#0F172A]">{link.label}</div>
                        <div className="text-xs text-slate-500">{link.handleOrDomain}</div>
                      </div>
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline shrink-0"
                      >
                        <span>Visit</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  );
                })}
              </div>

              {professionalLinks.length === 0 && (
                <p className="text-xs text-slate-500">
                  More social and project links will appear here as they are added.
                </p>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[#0F172A]">
                  Media Gallery
                </h3>
              </div>
              <MediaGallery assets={mediaAssets} columns={2} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
