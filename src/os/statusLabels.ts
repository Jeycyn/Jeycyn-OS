import { CMSConnectionSource, CMSRepositoryStatus } from '../cms/schema';
import type { BackendHealthStatus } from './SystemContext';

export function formatNetworkStatus(isBrowserOnline: boolean): string {
  return isBrowserOnline ? 'Connected' : 'Offline';
}

export function formatServerStatus(
  status: BackendHealthStatus,
  healthOk?: boolean | null
): string {
  if (status === 'checking') return 'Checking…';
  if (status === 'connected') {
    return healthOk === false ? 'Unavailable' : 'Server online';
  }
  return 'Unavailable';
}

export function formatContentSourceStatus(
  connectionSource: CMSConnectionSource,
  contentStatus?: CMSRepositoryStatus
): string {
  if (contentStatus === 'loading') return 'Connecting…';
  switch (connectionSource) {
    case 'supabase-live':
      return 'Content service online';
    case 'supabase-error':
      return 'Unavailable';
    case 'unconnected-baseline':
    default:
      return 'Offline backup';
  }
}

export function formatContentSourceBadge(
  connectionSource: CMSConnectionSource,
  contentStatus?: CMSRepositoryStatus
): string {
  if (contentStatus === 'loading') return 'Checking…';
  switch (connectionSource) {
    case 'supabase-live':
      return 'Live';
    case 'supabase-error':
      return 'Unavailable';
    case 'unconnected-baseline':
    default:
      return 'Offline backup';
  }
}
