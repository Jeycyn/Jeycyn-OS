import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  Compass,
  FileText,
  FolderKanban,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  LogOut,
  Bot,
  Mail,
  Menu,
  MessageSquareQuote,
  MonitorCog,
  User,
  Users,
  X,
} from 'lucide-react';
import { AdminAuthProvider, useAdminAuth } from '../../cms/admin/AdminAuthContext';
import {
  AdminWorkspaceData,
  fetchAdminWorkspaceData,
} from '../../cms/admin/adminService';
import { useContent } from '../../cms/ContentContext';
import { JeycynOSMark } from '../os/AppIconGlyph';
import { AdminLoginScreen } from './AdminLoginScreen';
import { AdminCommunityPanel, AdminExperienceAchievementsPanel } from './panels/AdminExperienceCommunityPanel';
import { AdminAssistantPanel } from './panels/AdminAssistantPanel';
import { AdminContactPanel, AdminDesktopConfigPanel } from './panels/AdminContactDesktopPanel';
import { AdminDashboardPanel } from './panels/AdminDashboardPanel';
import { AdminDocumentationPanel } from './panels/AdminDocumentationPanel';
import { AdminEnquiriesPanel } from './panels/AdminEnquiriesPanel';
import { AdminMediaPanel } from './panels/AdminMediaPanel';
import { AdminProfilePanel, AdminSpecialtiesPanel } from './panels/AdminProfileSpecialtiesPanel';
import { AdminProjectsPanel } from './panels/AdminProjectsPanel';
import { AdminReviewsPanel } from './panels/AdminReviewsPanel';

export type AdminSectionId =
  | 'dashboard'
  | 'enquiries'
  | 'profile'
  | 'specialties'
  | 'projects'
  | 'documentation'
  | 'media'
  | 'experience'
  | 'community'
  | 'reviews'
  | 'contact'
  | 'assistant'
  | 'desktop';

const NAV_ITEMS: Array<{
  id: AdminSectionId;
  label: string;
  icon: React.FC<{ size?: number; className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'enquiries', label: 'Enquiries Inbox', icon: Inbox },
  { id: 'projects', label: 'Projects & Experiments', icon: FolderKanban },
  { id: 'documentation', label: 'Documentation', icon: FileText },
  { id: 'media', label: 'Media Library', icon: ImageIcon },
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'specialties', label: 'Specialties', icon: Compass },
  { id: 'experience', label: 'Experience & Honours', icon: Briefcase },
  { id: 'community', label: 'Community', icon: Users },
  { id: 'reviews', label: 'Client Reviews', icon: MessageSquareQuote },
  { id: 'contact', label: 'Contact', icon: Mail },
  { id: 'assistant', label: 'Assistant Bot', icon: Bot },
  { id: 'desktop', label: 'Desktop Config', icon: MonitorCog },
];

interface AdminPortalProps {
  onExitToOS: () => void;
}

const AdminWorkspaceInner: React.FC<AdminPortalProps> = ({ onExitToOS }) => {
  const { status, session, sessionAal, adminProfile, signOut } = useAdminAuth();
  const { refresh: refreshPublicContent } = useContent();

  const [section, setSection] = useState<AdminSectionId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedDocProjectId, setSelectedDocProjectId] = useState<string | null>(null);
  const [workspaceData, setWorkspaceData] = useState<AdminWorkspaceData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchAdminWorkspaceData();
      setWorkspaceData(data);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to query CMS tables from Supabase.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleReloadAndSyncPublic = useCallback(async () => {
    await loadWorkspace();
    await refreshPublicContent();
  }, [loadWorkspace, refreshPublicContent]);

  useEffect(() => {
    if (status === 'authenticated') {
      void loadWorkspace();
    }
  }, [status, loadWorkspace]);

  if (status !== 'authenticated' || !adminProfile) {
    return <AdminLoginScreen onExitToOS={onExitToOS} />;
  }

  return (
    <div className="min-h-screen bg-[#F6F8FB] text-[#0F172A] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200/85 bg-white">
        <div className="px-5 h-16 border-b border-slate-200/80 flex items-center gap-2.5">
          <JeycynOSMark size={19} className="text-[#2563EB]" />
          <div className="min-w-0">
            <div className="font-display text-xs font-semibold tracking-[0.14em] text-[#0F172A]">
              JEYCYN OS
            </div>
            <div className="text-[11px] text-slate-500">Private CMS</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto os-scroll" aria-label="CMS Sections">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors text-left ${
                  active
                    ? 'bg-[#2563EB]/10 text-[#2563EB]'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-[#0F172A]'
                }`}
              >
                <Icon size={15} className="shrink-0" />
                <span className="flex-1 truncate">{item.label}</span>
                {item.id === 'enquiries' &&
                  workspaceData &&
                  workspaceData.stats.newEnquiriesCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono-tabular rounded bg-[#2563EB] text-white">
                      {workspaceData.stats.newEnquiriesCount}
                    </span>
                  )}
                {item.id === 'reviews' &&
                  workspaceData &&
                  workspaceData.stats.pendingReviewsCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono-tabular rounded bg-amber-600 text-white">
                      {workspaceData.stats.pendingReviewsCount}
                    </span>
                  )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200/80 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-[#0F172A] truncate">{adminProfile.email}</div>
            <div className="text-[11px] text-slate-500">Single-Owner Access</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExitToOS}
              className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 hover:border-[#2563EB]/40"
            >
              <ArrowLeft size={13} />
              <span>Public OS</span>
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-rose-600 hover:border-rose-200"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Mobile + Status) */}
        <header className="h-16 px-5 sm:px-8 border-b border-slate-200/80 bg-white/90 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open CMS navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu size={18} />
            </button>
            <span className="text-xs font-medium text-slate-500">
              {NAV_ITEMS.find((i) => i.id === section)?.label}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onExitToOS}
              className="lg:hidden inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white"
            >
              <ArrowLeft size={13} />
              <span>OS</span>
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="lg:hidden px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-rose-600"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/40"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative w-72 bg-white h-full border-r border-slate-200 flex flex-col p-4 z-10">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                <span className="font-display text-sm font-semibold">JEYCYN OS CMS</span>
                <button type="button" onClick={() => setMobileMenuOpen(false)}>
                  <X size={18} />
                </button>
              </div>
              <nav className="flex-1 py-3 space-y-1 overflow-y-auto">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium ${
                        section === item.id
                          ? 'bg-[#2563EB]/10 text-[#2563EB]'
                          : 'text-slate-600'
                      }`}
                    >
                      <Icon size={15} />
                      <span className="flex-1 text-left truncate">{item.label}</span>
                      {item.id === 'enquiries' &&
                        workspaceData &&
                        workspaceData.stats.newEnquiriesCount > 0 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono-tabular rounded bg-[#2563EB] text-white">
                            {workspaceData.stats.newEnquiriesCount}
                          </span>
                        )}
                      {item.id === 'reviews' &&
                        workspaceData &&
                        workspaceData.stats.pendingReviewsCount > 0 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono-tabular rounded bg-amber-600 text-white">
                            {workspaceData.stats.pendingReviewsCount}
                          </span>
                        )}
                    </button>
                  );
                })}
              </nav>
            </aside>
          </div>
        )}

        {/* Workspace Scroll Canvas */}
        <main className="flex-1 overflow-y-auto p-5 sm:p-8 select-text">
          <div className="max-w-6xl mx-auto">
            {loading && !workspaceData && (
              <div className="p-10 rounded-2xl border border-slate-200 bg-white text-center text-sm text-slate-600">
                Loading CMS collections from Supabase…
              </div>
            )}

            {loadError && (
              <div className="p-6 rounded-2xl border border-rose-200 bg-rose-50/60 space-y-3 mb-6">
                <div className="flex items-center gap-2 text-sm font-semibold text-rose-800">
                  <AlertCircle size={16} />
                  <span>Database Query Failed</span>
                </div>
                <p className="text-xs text-rose-700">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadWorkspace()}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-white border border-rose-200 text-rose-700"
                >
                  Retry
                </button>
              </div>
            )}

            {workspaceData && (
              <>
                {section === 'dashboard' && (
                  <AdminDashboardPanel
                    data={workspaceData}
                    adminEmail={adminProfile.email}
                    accessToken={session?.access_token}
                    sessionAal={sessionAal}
                    onNavigate={setSection}
                    onRefresh={() => void loadWorkspace()}
                  />
                )}
                {section === 'enquiries' && (
                  <AdminEnquiriesPanel
                    enquiries={workspaceData.enquiries}
                    schemaReady={workspaceData.enquiriesSchemaReady}
                    onReload={loadWorkspace}
                  />
                )}
                {section === 'projects' && (
                  <AdminProjectsPanel
                    snapshot={workspaceData.snapshot}
                    onReload={handleReloadAndSyncPublic}
                    onOpenDocumentation={(projectId) => {
                      setSelectedDocProjectId(projectId);
                      setSection('documentation');
                    }}
                  />
                )}
                {section === 'documentation' && (
                  <AdminDocumentationPanel
                    snapshot={workspaceData.snapshot}
                    selectedProjectId={selectedDocProjectId}
                    onSelectProjectId={setSelectedDocProjectId}
                    onReload={handleReloadAndSyncPublic}
                  />
                )}
                {section === 'media' && (
                  <AdminMediaPanel
                    snapshot={workspaceData.snapshot}
                    onReload={handleReloadAndSyncPublic}
                  />
                )}
                {section === 'profile' && (
                  <AdminProfilePanel
                    snapshot={workspaceData.snapshot}
                    onReload={handleReloadAndSyncPublic}
                  />
                )}
                {section === 'specialties' && (
                  <AdminSpecialtiesPanel
                    snapshot={workspaceData.snapshot}
                    onReload={handleReloadAndSyncPublic}
                  />
                )}
                {section === 'experience' && (
                  <AdminExperienceAchievementsPanel
                    snapshot={workspaceData.snapshot}
                    onReload={handleReloadAndSyncPublic}
                  />
                )}
                {section === 'community' && (
                  <AdminCommunityPanel
                    snapshot={workspaceData.snapshot}
                    onReload={handleReloadAndSyncPublic}
                  />
                )}
                {section === 'reviews' && (
                  <AdminReviewsPanel
                    reviews={workspaceData.reviews}
                    schemaReady={workspaceData.reviewsSchemaReady}
                    onReload={handleReloadAndSyncPublic}
                  />
                )}
                {section === 'contact' && (
                  <AdminContactPanel
                    snapshot={workspaceData.snapshot}
                    onReload={handleReloadAndSyncPublic}
                  />
                )}
                {section === 'assistant' && (
                  <AdminAssistantPanel
                    assistant={workspaceData.assistant}
                    schemaReady={workspaceData.assistantSchemaReady}
                    onReload={handleReloadAndSyncPublic}
                  />
                )}
                {section === 'desktop' && (
                  <AdminDesktopConfigPanel
                    snapshot={workspaceData.snapshot}
                    onReload={handleReloadAndSyncPublic}
                  />
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export const AdminPortal: React.FC<AdminPortalProps> = ({ onExitToOS }) => (
  <AdminAuthProvider>
    <AdminWorkspaceInner onExitToOS={onExitToOS} />
  </AdminAuthProvider>
);

export default AdminPortal;
