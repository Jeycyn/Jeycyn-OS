import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { isSupabaseConfigured } from '../lib/supabase/client';
import { defaultContentRepository } from './defaultStore';
import { ContentRepository } from './repository';
import {
  clearPublicContentCache,
  CMS_SYNC_CHANNEL_NAME,
  CMS_SYNC_STORAGE_KEY,
  fetchPublicSupabaseRepository,
  getPublicCacheTimestamp,
} from './SupabaseContentRepository';
import {
  CMSConnectionSource,
  CMSRepositoryStatus,
  PortfolioContentSnapshot,
} from './schema';

const STALE_FOCUS_REVALIDATE_MS = 60_000;

interface ContentContextValue {
  repository: ContentRepository;
  snapshot: PortfolioContentSnapshot;
  status: CMSRepositoryStatus;
  connectionSource: CMSConnectionSource;
  lastSyncedAt: string | null;
  error: string | null;
  retry: () => void;
  refresh: () => Promise<void>;
}

const ContentContext = createContext<ContentContextValue | null>(null);

interface ContentProviderProps {
  repository?: ContentRepository;
  initialStatus?: CMSRepositoryStatus;
  initialError?: string | null;
  onRetry?: () => void;
  children: React.ReactNode;
}

export const ContentProvider: React.FC<ContentProviderProps> = ({
  repository: injectedRepository,
  initialStatus,
  initialError = null,
  onRetry,
  children,
}) => {
  const [activeRepository, setActiveRepository] = useState<ContentRepository>(
    () => injectedRepository ?? defaultContentRepository
  );
  const [status, setStatus] = useState<CMSRepositoryStatus>(() => {
    if (initialStatus) return initialStatus;
    if (!injectedRepository && isSupabaseConfigured) return 'loading';
    return 'ready';
  });
  const [connectionSource, setConnectionSource] = useState<CMSConnectionSource>(() =>
    !injectedRepository && isSupabaseConfigured ? 'supabase-live' : 'unconnected-baseline'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError);

  const loadFromSupabase = useCallback(
    async (forceRefresh = false) => {
      if (injectedRepository || !isSupabaseConfigured) {
        setActiveRepository(injectedRepository ?? defaultContentRepository);
        setConnectionSource('unconnected-baseline');
        setStatus('ready');
        setError(null);
        return;
      }

      // Only flash loading skeleton on initial boot, not background revalidation
      setStatus((prev) => (prev === 'ready' && lastSyncedAt ? 'ready' : 'loading'));
      setError(null);
      try {
        if (forceRefresh) {
          clearPublicContentCache(false);
        }
        const result = await fetchPublicSupabaseRepository({ forceRefresh });
        setActiveRepository(result.repository);
        setConnectionSource('supabase-live');
        setLastSyncedAt(result.fetchedAt);
        setStatus('ready');
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to retrieve portfolio data from Supabase.';
        setConnectionSource('supabase-error');
        setError(message);
        setStatus('error');
      }
    },
    [injectedRepository, lastSyncedAt]
  );

  useEffect(() => {
    if (!injectedRepository && isSupabaseConfigured) {
      void loadFromSupabase(false);
    }
  }, [injectedRepository, loadFromSupabase]);

  // Cross-tab & focus cache invalidation (revalidates on publish/unpublish/delete without polling)
  useEffect(() => {
    if (injectedRepository || !isSupabaseConfigured || typeof window === 'undefined') {
      return;
    }

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(CMS_SYNC_CHANNEL_NAME);
        channel.onmessage = () => {
          clearPublicContentCache(false);
          void loadFromSupabase(true);
        };
      } catch {
        channel = null;
      }
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === CMS_SYNC_STORAGE_KEY) {
        clearPublicContentCache(false);
        void loadFromSupabase(true);
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const lastTs = getPublicCacheTimestamp();
      if (!lastTs || Date.now() - lastTs >= STALE_FOCUS_REVALIDATE_MS) {
        void loadFromSupabase(true);
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      channel?.close();
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [injectedRepository, loadFromSupabase]);

  const retry = useCallback(() => {
    if (onRetry) {
      onRetry();
      return;
    }
    void loadFromSupabase(true);
  }, [onRetry, loadFromSupabase]);

  const refresh = useCallback(async () => {
    await loadFromSupabase(true);
  }, [loadFromSupabase]);

  const value = useMemo<ContentContextValue>(
    () => ({
      repository: activeRepository,
      snapshot: activeRepository.getSnapshot(),
      status,
      connectionSource,
      lastSyncedAt,
      error,
      retry,
      refresh,
    }),
    [activeRepository, status, connectionSource, lastSyncedAt, error, retry, refresh]
  );

  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>;
};

export function useContent(): ContentContextValue {
  const ctx = useContext(ContentContext);
  if (!ctx) {
    throw new Error('useContent must be used within a ContentProvider');
  }
  return ctx;
}
