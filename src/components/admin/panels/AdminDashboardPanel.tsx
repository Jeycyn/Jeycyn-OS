import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  FlaskConical,
  FolderKanban,
  Image as ImageIcon,
  Inbox,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  AdminWorkspaceData,
  buildCmsBackupExport,
} from '../../../cms/admin/adminService';
import { AdminSectionId } from '../AdminPortal';

interface AdminDashboardPanelProps {
  data: AdminWorkspaceData;
  adminEmail: string;
  accessToken?: string;
  sessionAal?: 'aal1' | 'aal2' | null;
  onNavigate: (section: AdminSectionId) => void;
  onRefresh: () => void;
}

interface AdminBackendStatusInfo {
  ok: boolean;
  ownerAuthorizationVerified?: boolean;
  adminUsersVerified?: boolean;
  appUrlConfigured: boolean;
  publicSupabaseConfigured?: boolean;
  serverDbPersistenceConfigured: boolean;
  emailRelayConfigured: boolean;
}

export const AdminDashboardPanel: React.FC<AdminDashboardPanelProps> = ({
  data,
  adminEmail,
  accessToken,
  sessionAal,
  onNavigate,
  onRefresh,
}) => {
  const { stats, auditLogs } = data;
  const [backendHealth, setBackendHealth] = useState<AdminBackendStatusInfo | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    setStatusError(null);
    fetch('/api/admin/status', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<AdminBackendStatusInfo>;
      })
      .then((json) => {
        if (active && json) setBackendHealth(json);
      })
      .catch(() => {
        if (active) setStatusError('Unavailable');
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  const handleDownloadBackup = () => {
    const payload = buildCmsBackupExport(data, adminEmail);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `jeycyn-os-cms-backup-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const statCards: Array<{
    label: string;
    value: number;
    detail: string;
    icon: React.FC<{ size?: number; className?: string }>;
    target: AdminSectionId;
  }> = [
    {
      label: 'Published Projects',
      value: stats.publishedProjects,
      detail: `${stats.draftProjects} drafts · ${stats.archivedProjects} archived`,
      icon: FolderKanban,
      target: 'projects',
    },
    {
      label: 'New Enquiries',
      value: stats.newEnquiriesCount,
      detail: data.enquiriesSchemaReady
        ? `${stats.totalEnquiriesCount} total in private inbox`
        : 'Apply migration 0003 for inbox',
      icon: Inbox,
      target: 'enquiries',
    },
    {
      label: 'Experiments',
      value: stats.experimentsCount,
      detail: 'Active, prototype & archived studies',
      icon: FlaskConical,
      target: 'projects',
    },
    {
      label: 'Community Records',
      value: stats.publishedCommunity,
      detail: `${stats.draftCommunity} drafts awaiting publication`,
      icon: Users,
      target: 'community',
    },
    {
      label: 'Media Assets',
      value: stats.mediaAssetsCount,
      detail: 'Public & private storage library',
      icon: ImageIcon,
      target: 'media',
    },
    {
      label: 'Experience & Honours',
      value: stats.experienceCount + stats.achievementsCount,
      detail: `${stats.experienceCount} roles · ${stats.achievementsCount} honours`,
      icon: stats.experienceCount >= stats.achievementsCount ? Briefcase : Award,
      target: 'experience',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#0F172A] tracking-tight">
            CMS Overview
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Live database metrics queried from your authenticated Supabase PostgreSQL instance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
          >
            <Download size={13} />
            <span>Export JSON Backup</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]/40 hover:text-[#2563EB] transition-colors"
          >
            Refresh Metrics
          </button>
        </div>
      </div>

      {/* Real DB-Backed Metric Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.target)}
              className="p-5 rounded-2xl border border-slate-200/90 bg-white hover:border-[#2563EB]/45 transition-colors text-left group"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">{card.label}</span>
                <Icon
                  size={16}
                  className="text-slate-400 group-hover:text-[#2563EB] transition-colors"
                />
              </div>
              <div className="font-display font-mono-tabular text-3xl font-semibold text-[#0F172A] mt-2">
                {card.value}
              </div>
              <div className="text-xs text-slate-500 mt-1">{card.detail}</div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Updates (Audit Log) */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock size={15} className="text-[#2563EB]" />
              <h2 className="text-sm font-semibold text-[#0F172A]">Recent CMS Updates</h2>
            </div>
            <span className="font-mono-tabular text-[11px] text-slate-500">cms_audit_log</span>
          </div>

          {auditLogs.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              No mutations logged yet. Creating, updating, or publishing records will record audit
              events here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {auditLogs.slice(0, 8).map((log) => (
                <div
                  key={log.id}
                  className="px-5 py-3 flex items-start justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#0F172A] truncate">{log.summary}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
                      {log.collection} · {log.action}
                    </div>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                    {new Date(log.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* System Status & Quick Actions */}
        <div className="lg:col-span-5 space-y-5">
          <section className="p-5 rounded-2xl border border-slate-200/90 bg-white space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
              <ShieldCheck size={16} className="text-[#2563EB]" />
              <span>Security &amp; Backend Status</span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Owner Auth &amp; Registry</span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    backendHealth?.ownerAuthorizationVerified && backendHealth?.adminUsersVerified
                      ? 'text-emerald-700'
                      : statusError
                        ? 'text-amber-700'
                        : 'text-slate-500'
                  }`}
                >
                  {backendHealth?.ownerAuthorizationVerified && backendHealth?.adminUsersVerified ? (
                    <>
                      <CheckCircle2 size={13} />
                      Owner Verified (admin_users)
                    </>
                  ) : (
                    statusError ?? 'Verifying…'
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Authorized Owner</span>
                <span className="font-mono-tabular text-[#0F172A] truncate max-w-[190px]">
                  {adminEmail}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Session MFA Indicator</span>
                <span
                  className={`font-medium ${
                    sessionAal === 'aal2' ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {sessionAal === 'aal2'
                    ? 'AAL2 (Advisory · Verify DB Policy)'
                    : 'AAL1 (Advisory · Enroll MFA)'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Contact API Persistence</span>
                <span className="font-medium text-[#0F172A]">
                  {backendHealth
                    ? backendHealth.serverDbPersistenceConfigured
                      ? 'Ready (/api/contact)'
                      : 'Server key unset'
                    : statusError ?? 'Checking owner status…'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Email Relay</span>
                <span className="font-medium text-[#0F172A]">
                  {backendHealth
                    ? backendHealth.emailRelayConfigured
                      ? 'Configured (Resend)'
                      : 'Not configured'
                    : statusError ?? 'Checking…'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Canonical APP_URL</span>
                <span
                  className={`font-medium ${
                    backendHealth?.appUrlConfigured ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {backendHealth
                    ? backendHealth.appUrlConfigured
                      ? 'Configured'
                      : 'Unset'
                    : statusError ?? 'Checking…'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-slate-600">Media Buckets</span>
                <span className="font-mono-tabular text-slate-700">
                  portfolio-media · portfolio-private
                </span>
              </div>
            </div>
          </section>

          <section className="p-5 rounded-2xl border border-slate-200/90 bg-white space-y-2.5">
            <h2 className="text-sm font-semibold text-[#0F172A]">Quick Actions</h2>
            <div className="space-y-2">
              {(
                [
                  {
                    label: 'Create or Publish Project',
                    section: 'projects' as AdminSectionId,
                    icon: FolderKanban,
                  },
                  {
                    label: 'Review Contact Enquiries',
                    section: 'enquiries' as AdminSectionId,
                    icon: Inbox,
                  },
                  {
                    label: 'Write Project Monograph',
                    section: 'documentation' as AdminSectionId,
                    icon: FileText,
                  },
                  {
                    label: 'Upload Verified Media Asset',
                    section: 'media' as AdminSectionId,
                    icon: ImageIcon,
                  },
                ] as const
              ).map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.label}
                    type="button"
                    onClick={() => onNavigate(act.section)}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200/80 hover:border-[#2563EB]/40 hover:bg-[#F8FAFF] text-xs font-medium text-[#0F172A] transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Icon size={14} className="text-[#2563EB]" />
                      {act.label}
                    </span>
                    <ArrowRight size={13} className="text-slate-400" />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
