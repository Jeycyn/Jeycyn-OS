import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Download,
  Award,
  BookOpen,
  Briefcase,
  Compass,
  ExternalLink,
  FolderKanban,
  Image as ImageIcon,
  Mail,
  MapPin,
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
          message={error ?? 'Profile records could not be retrieved.'}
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
      <div className="flex-1 min-w-0 overflow-y-auto os-scroll p-6 sm:p-8 select-text">
        {activeSection === 'overview' && (
          <div className="max-w-2xl space-y-7">
            <div className="flex flex-col sm:flex-row sm:items-center gap-6">
              <AvatarImage
                src={sanitizeMediaSrc(avatarAsset?.url)}
                alt={avatarAsset?.alt}
                name={displayName}
                className="w-24 h-24 rounded-2xl border border-slate-200 shadow-sm text-3xl"
              />
              <div className="min-w-0">
                {profile.philosophy && (
                  <p className="text-[11px] font-medium tracking-[0.18em] text-[#2563EB] mb-1.5">
                    {profile.philosophy}
                  </p>
                )}
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A]">
                  {profile.fullName}
                </h2>
                <p className="mt-1 text-sm text-slate-600">{profile.headline}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  {profile.alias && profile.alias !== profile.fullName && (
                    <span>
                      Known as <span className="font-medium text-[#0F172A]">{profile.alias}</span>
                    </span>
                  )}
                  {profile.locationLabel && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={12} aria-hidden="true" />
                      {profile.locationLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="h-px bg-slate-200/80" />

            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-[#0F172A]">About me</h3>
              <p className="text-[15px] leading-relaxed text-slate-600 max-w-[65ch] whitespace-pre-line">
                {profile.summary}
              </p>
              {sectionHasContent.biography && (
                <button
                  type="button"
                  onClick={() => setSection('biography')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
                >
                  <span>Read my full story</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenApp('contact')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-semibold shadow-sm hover:bg-[#1D4ED8] transition-colors"
              >
                <Mail size={15} aria-hidden="true" />
                <span>Get in touch</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenApp('projects')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-[#0F172A] hover:border-[#2563EB]/40 hover:bg-[#F8FAFF] transition-colors"
              >
                <span>View my work</span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </button>
              {cvLink && (
                <a
                  href={cvLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-[#0F172A] hover:border-[#2563EB]/40 hover:bg-[#F8FAFF] transition-colors"
                >
                  <Download size={15} aria-hidden="true" />
                  <span>Download CV</span>
                </a>
              )}
              {(() => {
                const safePrimaryMailto = sanitizeMailtoHref(contactInfo.primaryEmail);
                if (!safePrimaryMailto) return null;
                return (
                  <a
                    href={safePrimaryMailto}
                    className="text-xs text-slate-500 hover:text-[#2563EB] hover:underline"
                  >
                    {contactInfo.primaryEmail}
                  </a>
                );
              })()}
            </div>

            {specialties.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#0F172A]">What I do</h3>
                <div className="flex flex-wrap gap-2">
                  {specialties.map((spec) =>
                    openableAppIds.has(spec.appId) ? (
                      <button
                        key={spec.id}
                        type="button"
                        title={spec.summary}
                        onClick={() => onOpenApp(spec.appId)}
                        className="px-3 py-1.5 rounded-full border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
                      >
                        {spec.title}
                      </button>
                    ) : (
                      <span
                        key={spec.id}
                        title={spec.summary}
                        className="px-3 py-1.5 rounded-full border border-slate-200 bg-white/70 text-xs font-medium text-slate-600"
                      >
                        {spec.title}
                      </span>
                    )
                  )}
                </div>
              </div>
            )}

            {featuredProjects.length > 0 && (
              <div className="space-y-2.5">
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
        )}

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
                title="Extended Biography — Awaiting CMS Narrative"
                description="Core identity and philosophy are verified above. Extended biographical chapters will appear here once authored in the private profile collection without requiring source updates."
                collectionKey="profile"
                schemaFields={['biography', 'locationLabel', 'summary']}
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
                title="Experience Collection — Awaiting CMS Records"
                description="No career or role entries are populated yet. Verified roles, organizations, timelines, and engineering highlights will appear here automatically once published."
                collectionKey="experience"
                schemaFields={['role', 'organization', 'periodLabel', 'summary', 'highlights']}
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
                title="Achievements Collection — Awaiting CMS Records"
                description="No achievements or certifications are stored yet. Only verified records published through the private CMS will appear here."
                collectionKey="achievements"
                schemaFields={[
                  'title',
                  'issuerOrContext',
                  'dateLabel',
                  'summary',
                  'verificationUrl',
                ]}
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
                  Additional social and repository URLs will appear above once populated in{' '}
                  <span className="font-mono-tabular">profile.professionalLinks</span>.
                </p>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[#0F172A]">
                  Verified Media Assets
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bound to <span className="font-mono-tabular">media_assets</span>
                </p>
              </div>
              <MediaGallery assets={mediaAssets} columns={2} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
