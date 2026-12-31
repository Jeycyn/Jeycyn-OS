import React, { Suspense, lazy } from 'react';
import { useContent } from '../../cms/ContentContext';
import { OSAppId, OSPreferences, SettingsTabId } from '../../os/types';
import { AppErrorBoundary } from '../os/AppErrorBoundary';
// All apps are code-split and fetched on first open.
const ProfileApp = lazy(() => import('./ProfileApp').then((m) => ({ default: m.ProfileApp })));
const AiLabApp = lazy(() => import('./AiLabApp').then((m) => ({ default: m.AiLabApp })));
const CloudStudioApp = lazy(() => import('./CloudStudioApp').then((m) => ({ default: m.CloudStudioApp })));
const CommunityApp = lazy(() => import('./CommunityApp').then((m) => ({ default: m.CommunityApp })));
const ContactApp = lazy(() => import('./ContactApp').then((m) => ({ default: m.ContactApp })));
const ExperimentsApp = lazy(() => import('./ExperimentsApp').then((m) => ({ default: m.ExperimentsApp })));
const ProjectsApp = lazy(() => import('./ProjectsApp').then((m) => ({ default: m.ProjectsApp })));
const RoboticsLabApp = lazy(() => import('./RoboticsLabApp').then((m) => ({ default: m.RoboticsLabApp })));
const SecurityCentreApp = lazy(() => import('./SecurityCentreApp').then((m) => ({ default: m.SecurityCentreApp })));
const SettingsApp = lazy(() => import('./SettingsApp').then((m) => ({ default: m.SettingsApp })));
const SoftwareLabApp = lazy(() => import('./SoftwareLabApp').then((m) => ({ default: m.SoftwareLabApp })));

const AppLoadingFallback: React.FC = () => (
  <div
    role="status"
    aria-busy="true"
    aria-live="polite"
    className="h-full w-full flex items-center justify-center text-xs font-medium text-slate-500"
  >
    Loading…
  </div>
);

interface AppWindowContentProps {
  appId: OSAppId;
  onOpenApp: (id: OSAppId) => void;
  preferences: OSPreferences;
  activeSettingsTab?: SettingsTabId;
  onChangeSettingsTab?: (tab: SettingsTabId) => void;
  onUpdatePreferences: (patch: Partial<OSPreferences>) => void;
  onResetDesktopLayout?: () => void;
  onResetAllPreferences?: () => void;
  onReplayBoot: () => void;
  isMobile?: boolean;
}

export const AppWindowContent: React.FC<AppWindowContentProps> = ({
  appId,
  onOpenApp,
  preferences,
  activeSettingsTab = 'appearance',
  onChangeSettingsTab,
  onUpdatePreferences,
  onResetDesktopLayout,
  onResetAllPreferences,
  onReplayBoot,
  isMobile = false,
}) => {
  const { repository } = useContent();
  const appTitle =
    repository.getAllDesktopApps().find((app) => app.appId === appId)?.title ?? appId;

  const renderApp = () => {
    switch (appId) {
      case 'profile':
        return <ProfileApp onOpenApp={onOpenApp} isMobile={isMobile} />;
      case 'software-lab':
        return <SoftwareLabApp onOpenApp={onOpenApp} />;
      case 'cloud-studio':
        return <CloudStudioApp />;
      case 'ai-lab':
        return <AiLabApp onOpenApp={onOpenApp} />;
      case 'robotics-lab':
        return <RoboticsLabApp />;
      case 'security-centre':
        return <SecurityCentreApp />;
      case 'projects':
        return <ProjectsApp />;
      case 'experiments':
        return <ExperimentsApp />;
      case 'community':
        return <CommunityApp />;
      case 'contact':
        return <ContactApp />;
      case 'settings':
        return (
          <SettingsApp
            preferences={preferences}
            activeSettingsTab={activeSettingsTab}
            onChangeSettingsTab={onChangeSettingsTab}
            onUpdatePreferences={onUpdatePreferences}
            onResetDesktopLayout={onResetDesktopLayout}
            onResetAllPreferences={onResetAllPreferences}
            onReplayBoot={onReplayBoot}
          />
        );
      default:
        return null;
    }
  };

  return (
    <AppErrorBoundary appName={appTitle}>
      <Suspense fallback={<AppLoadingFallback />}>{renderApp()}</Suspense>
    </AppErrorBoundary>
  );
};
