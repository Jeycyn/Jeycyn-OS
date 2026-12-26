import React from 'react';
import {
  Bot,
  Cloud,
  Code2,
  Compass,
  Cpu,
  FlaskConical,
  FolderKanban,
  Mail,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
} from 'lucide-react';
import { OSAppId } from '../../os/types';

interface AppIconGlyphProps {
  appId: OSAppId;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  active?: boolean;
}

const SIZE_MAP = {
  sm: { box: 'w-8 h-8 rounded-[10px]', icon: 16 },
  md: { box: 'w-10 h-10 rounded-[12px]', icon: 19 },
  lg: { box: 'w-12 h-12 rounded-[15px]', icon: 22 },
  xl: { box: 'w-14 h-14 rounded-[18px]', icon: 25 },
} as const;

export const AppIconGlyph: React.FC<AppIconGlyphProps> = ({
  appId,
  size = 'lg',
  active = false,
}) => {
  const { box, icon } = SIZE_MAP[size];

  const getVisualTreatment = (id: OSAppId) => {
    switch (id) {
      case 'profile':
        return {
          plate:
            'from-white via-[#F4F7FB] to-[#E5ECF6] border-[#CBD5E1]/90 text-[#0F172A]',
          accent: 'text-[#2563EB]',
          Icon: UserCheck,
          badgeAccent: 'bg-[#2563EB]/10',
        };
      case 'software-lab':
        return {
          plate:
            'from-[#FFFFFF] via-[#F5F8FD] to-[#E8EFFA] border-[#CBD5E1]/90 text-[#0F172A]',
          accent: 'text-[#2563EB]',
          Icon: Code2,
          badgeAccent: 'bg-[#2563EB]/12',
        };
      case 'cloud-studio':
        return {
          plate:
            'from-[#FFFFFF] via-[#F3F7FC] to-[#E4ECF8] border-[#CBD5E1]/90 text-[#0F172A]',
          accent: 'text-[#2563EB]',
          Icon: Cloud,
          badgeAccent: 'bg-[#2563EB]/10',
        };
      case 'ai-lab':
        return {
          plate:
            'from-[#0F172A] via-[#1E293B] to-[#0F172A] border-[#334155] text-white',
          accent: 'text-[#60A5FA]',
          Icon: Bot,
          badgeAccent: 'bg-[#2563EB]/25',
        };
      case 'robotics-lab':
        return {
          plate:
            'from-[#F8FAFC] via-[#EEF2F7] to-[#DCE4F0] border-[#CBD5E1] text-[#0F172A]',
          accent: 'text-[#2563EB]',
          Icon: Cpu,
          badgeAccent: 'bg-[#2563EB]/12',
        };
      case 'security-centre':
        return {
          plate:
            'from-[#1E293B] via-[#0F172A] to-[#0B1324] border-[#334155] text-white',
          accent: 'text-[#60A5FA]',
          Icon: ShieldCheck,
          badgeAccent: 'bg-[#2563EB]/25',
        };
      case 'projects':
        return {
          plate:
            'from-[#FFFFFF] via-[#F2F6FC] to-[#E1EAF8] border-[#CBD5E1] text-[#0F172A]',
          accent: 'text-[#2563EB]',
          Icon: FolderKanban,
          badgeAccent: 'bg-[#2563EB]/12',
        };
      case 'experiments':
        return {
          plate:
            'from-[#FFFFFF] via-[#F6F8FC] to-[#E6EEF9] border-[#CBD5E1] text-[#0F172A]',
          accent: 'text-[#2563EB]',
          Icon: FlaskConical,
          badgeAccent: 'bg-[#2563EB]/12',
        };
      case 'community':
        return {
          plate:
            'from-[#FFFFFF] via-[#F5F7FA] to-[#E5EBF3] border-[#CBD5E1] text-[#0F172A]',
          accent: 'text-[#2563EB]',
          Icon: Users,
          badgeAccent: 'bg-[#2563EB]/10',
        };
      case 'contact':
        return {
          plate:
            'from-[#2563EB] via-[#1D4ED8] to-[#1E40AF] border-[#1D4ED8] text-white',
          accent: 'text-white',
          Icon: Mail,
          badgeAccent: 'bg-white/15',
        };
      case 'settings':
      default:
        return {
          plate:
            'from-[#F8FAFC] via-[#EDF2F7] to-[#E2E8F0] border-[#CBD5E1] text-[#0F172A]',
          accent: 'text-[#2563EB]',
          Icon: SlidersHorizontal,
          badgeAccent: 'bg-[#2563EB]/10',
        };
    }
  };

  const { plate, accent, Icon, badgeAccent } = getVisualTreatment(appId);

  return (
    <div
      className={`relative flex items-center justify-center bg-gradient-to-br border shadow-[0_8px_20px_-6px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.75)] transition-transform duration-200 ${box} ${plate} ${
        active ? 'ring-2 ring-[#2563EB]/45 ring-offset-2 ring-offset-white/60' : ''
      }`}
    >
      {/* Subtle architectural corner highlight */}
      <div
        className={`absolute inset-1.5 rounded-[inherit] pointer-events-none opacity-60 ${badgeAccent}`}
        style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 58%)' }}
      />
      <Icon
        size={icon}
        strokeWidth={1.75}
        className={`relative z-10 ${
          appId === 'contact' || appId === 'ai-lab' || appId === 'security-centre'
            ? accent
            : 'text-[#0F172A]'
        }`}
      />
      {/* Restrained electric blue micro-prism accent on light plates */}
      {appId !== 'contact' && appId !== 'ai-lab' && appId !== 'security-centre' && (
        <span
          aria-hidden="true"
          className="absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#2563EB]/85"
        />
      )}
    </div>
  );
};

export const JeycynOSMark: React.FC<{ size?: number; className?: string }> = ({
  size = 20,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="2.5"
      y="2.5"
      width="27"
      height="27"
      rx="8"
      stroke="currentColor"
      strokeWidth="1.75"
      className="opacity-25"
    />
    <path
      d="M16 6.5L24.5 16L16 25.5L7.5 16L16 6.5Z"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <path
      d="M16 11.25L20.75 16L16 20.75L11.25 16L16 11.25Z"
      fill="#2563EB"
    />
  </svg>
);

export const FolderIconGlyph: React.FC<{
  size?: 'sm' | 'md' | 'lg' | 'xl';
  active?: boolean;
  itemCount?: number;
}> = ({ size = 'lg', active = false, itemCount = 0 }) => {
  const { box, icon } = SIZE_MAP[size];

  return (
    <div
      className={`relative flex items-center justify-center bg-gradient-to-br from-[#F8FAFC] via-[#EEF3FB] to-[#DDE7F6] border border-[#CBD5E1] text-[#0F172A] shadow-[0_8px_20px_-6px_rgba(15,23,42,0.14),inset_0_1px_0_rgba(255,255,255,0.85)] transition-transform duration-200 ${box} ${
        active ? 'ring-2 ring-[#2563EB]/45 ring-offset-2 ring-offset-white/60' : ''
      }`}
    >
      <div
        className="absolute inset-1.5 rounded-[inherit] pointer-events-none opacity-65 bg-[#2563EB]/10"
        style={{ clipPath: 'polygon(0 0, 100% 0, 100% 24%, 0 58%)' }}
      />
      <svg
        width={icon}
        height={icon}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="relative z-10 text-[#0F172A]"
        aria-hidden="true"
      >
        <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.9a2 2 0 0 1 1.6.8l1 1.2H18.5A2.5 2.5 0 0 1 21 8.5v9A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-11Z" />
      </svg>
      {itemCount > 0 ? (
        <span className="absolute bottom-1 right-1.5 font-mono-tabular text-[9px] font-semibold text-[#2563EB]">
          {itemCount}
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#2563EB]/80"
        />
      )}
    </div>
  );
};

export { Compass };
