import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useContent } from '../cms/ContentContext';
import {
  addNotificationToList,
  clearStoredNotifications,
  countUnreadNotifications,
  CreateNotificationInput,
  dismissNotificationFromList,
  loadStoredNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  OSNotification,
  saveStoredNotifications,
  shouldDeliverNotification,
} from './notificationStore';
import {
  appendSearchHistory,
  clearSearchHistoryStorage,
  loadSearchHistory,
  saveSearchHistory,
} from './searchEngine';
import { AppLaunchIntent, OSAppId } from './types';
import { useWindowManager } from './WindowManagerContext';

export interface BackendHealthPayload {
  ok: boolean;
  service: string;
  publicSupabaseConfigured: boolean;
  serverDbPersistenceConfigured: boolean;
  emailRelayConfigured: boolean;
}

export type BackendHealthStatus = 'checking' | 'connected' | 'unreachable';

export interface SystemContextValue {
  // Global Search
  searchOpen: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  openSearch: (initialQuery?: string) => void;
  closeSearch: () => void;
  searchHistory: string[];
  recordSearchHistory: (query: string) => void;
  clearSearchHistory: () => void;

  // Cross-App Intents & Mobile Coordination
  mobileActiveAppId: OSAppId | null;
  setMobileActiveAppId: (id: OSAppId | null) => void;
  openWithIntent: (intent: Omit<AppLaunchIntent, 'id'>) => void;
  getIntentForApp: (appId: OSAppId) => AppLaunchIntent | null;
  clearIntentForApp: (appId: OSAppId) => void;

  // Notifications & Centre
  notifications: OSNotification[];
  toasts: OSNotification[];
  unreadCount: number;
  notificationCentreOpen: boolean;
  setNotificationCentreOpen: React.Dispatch<React.SetStateAction<boolean>>;
  notify: (input: CreateNotificationInput) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;
  dismissToast: (id: string) => void;

  // Quick Settings Panel
  quickSettingsOpen: boolean;
  setQuickSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;

  // System Status Service
  isBrowserOnline: boolean;
  backendHealthStatus: BackendHealthStatus;
  backendHealth: BackendHealthPayload | null;
  healthCheckedAt: string | null;
  pendingOperationsCount: number;
  refreshSystemStatus: (notifyOnResult?: boolean) => Promise<void>;
}

const SystemContext = createContext<SystemContextValue | null>(null);

export const SystemProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { connectionSource, status: cmsStatus, error: cmsError, retry: retryCms } = useContent();
  const { preferences, openApp, openSettingsTab } = useWindowManager();

  // Global Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    preferences.saveSearchHistory ? loadSearchHistory() : []
  );

  // Mobile vs Desktop active app tracking for unified deep-linking
  const [mobileActiveAppId, setMobileActiveAppId] = useState<OSAppId | null>(null);
  const [intentsByApp, setIntentsByApp] = useState<Partial<Record<OSAppId, AppLaunchIntent>>>({});

  // Notifications state
  const [notifications, setNotifications] = useState<OSNotification[]>(() =>
    preferences.persistNotificationHistory ? loadStoredNotifications() : []
  );
  const [toasts, setToasts] = useState<OSNotification[]>([]);
  const [notificationCentreOpen, setNotificationCentreOpen] = useState(false);
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  // System status state
  const [isBrowserOnline, setIsBrowserOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [backendHealthStatus, setBackendHealthStatus] =
    useState<BackendHealthStatus>('checking');
  const [backendHealth, setBackendHealth] = useState<BackendHealthPayload | null>(null);
  const [healthCheckedAt, setHealthCheckedAt] = useState<string | null>(null);
  const [pendingOperationsCount, setPendingOperationsCount] = useState(0);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (input: CreateNotificationInput) => {
      if (!shouldDeliverNotification(input, preferences)) {
        return;
      }

      const result = addNotificationToList(notifications, input);
      setNotifications(result.list);

      setToasts((prev) => {
        const filtered = prev.filter((t) => t.id !== result.item.id);
        return [result.item, ...filtered].slice(0, 3);
      });

      const existingTimer = toastTimersRef.current.get(result.item.id);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
      }
      if (result.item.type !== 'error') {
        const timeoutId = window.setTimeout(() => {
          dismissToast(result.item.id);
        }, 5200);
        toastTimersRef.current.set(result.item.id, timeoutId);
      }
    },
    [notifications, preferences, dismissToast]
  );

  // Sync notifications storage with preference
  useEffect(() => {
    if (preferences.persistNotificationHistory) {
      saveStoredNotifications(notifications);
    } else {
      clearStoredNotifications();
    }
  }, [notifications, preferences.persistNotificationHistory]);

  // Sync search history storage with preference
  useEffect(() => {
    if (!preferences.saveSearchHistory) {
      setSearchHistory([]);
      clearSearchHistoryStorage();
    }
  }, [preferences.saveSearchHistory]);

  // Cleanup toast timers on unmount
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  // Browser online/offline event listeners
  useEffect(() => {
    const handleOnline = () => {
      setIsBrowserOnline(true);
      notify({
        dedupeKey: 'network-connectivity',
        category: 'system',
        type: 'success',
        title: 'Network Connection Restored',
        message: 'Browser network connectivity is active.',
      });
    };

    const handleOffline = () => {
      setIsBrowserOnline(false);
      notify({
        dedupeKey: 'network-connectivity',
        category: 'system',
        type: 'warning',
        title: 'Browser Offline',
        message: 'Network access is unavailable. Cached portfolio views remain accessible.',
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [notify]);

  const checkBackendHealth = useCallback(async (): Promise<BackendHealthStatus> => {
    setPendingOperationsCount((c) => c + 1);
    setBackendHealthStatus('checking');
    try {
      const response = await fetch('/api/health', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as BackendHealthPayload;
      setBackendHealth(data);
      setBackendHealthStatus('connected');
      setHealthCheckedAt(new Date().toISOString());
      return 'connected';
    } catch {
      setBackendHealth(null);
      setBackendHealthStatus('unreachable');
      setHealthCheckedAt(new Date().toISOString());
      return 'unreachable';
    } finally {
      setPendingOperationsCount((c) => Math.max(0, c - 1));
    }
  }, []);

  // Probe backend health once on startup
  useEffect(() => {
    void checkBackendHealth();
  }, [checkBackendHealth]);

  // Notify on genuine CMS sync failure transition
  const prevCmsSourceRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevCmsSourceRef.current !== 'supabase-error' && connectionSource === 'supabase-error') {
      notify({
        dedupeKey: 'cms-sync-error',
        category: 'content',
        type: 'error',
        title: 'CMS Sync Failed',
        message: cmsError ?? 'Unable to synchronize published records from Supabase.',
        action: {
          label: 'Retry Sync',
          actionType: 'retry-sync',
        },
      });
    }
    prevCmsSourceRef.current = connectionSource;
  }, [connectionSource, cmsError, notify]);

  const refreshSystemStatus = useCallback(
    async (notifyOnResult = true) => {
      setPendingOperationsCount((c) => c + 1);
      try {
        const [healthState] = await Promise.all([
          checkBackendHealth(),
          Promise.resolve(retryCms()),
        ]);

        if (notifyOnResult) {
          if (healthState === 'connected') {
            notify({
              dedupeKey: 'system-status-refresh',
              category: 'system',
              type: 'info',
              title: 'System Status Verified',
              message:
                cmsStatus === 'error'
                  ? 'API health verified; CMS sync reported an issue.'
                  : 'API health check passed and portfolio repository refreshed.',
            });
          } else {
            notify({
              dedupeKey: 'system-status-refresh',
              category: 'system',
              type: 'warning',
              title: 'Backend API Unreachable',
              message: 'Could not reach /api/health endpoint.',
            });
          }
        }
      } finally {
        setPendingOperationsCount((c) => Math.max(0, c - 1));
      }
    },
    [checkBackendHealth, retryCms, notify, cmsStatus]
  );

  const openSearch = useCallback((initialQuery?: string) => {
    setNotificationCentreOpen(false);
    setQuickSettingsOpen(false);
    if (typeof initialQuery === 'string') {
      setSearchQuery(initialQuery);
    }
    setSearchOpen(true);
  }, []);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
  }, []);

  const recordSearchHistory = useCallback(
    (query: string) => {
      if (!preferences.saveSearchHistory) return;
      setSearchHistory((prev) => {
        const next = appendSearchHistory(prev, query);
        saveSearchHistory(next);
        return next;
      });
    },
    [preferences.saveSearchHistory]
  );

  const clearSearchHistory = useCallback(() => {
    setSearchHistory([]);
    clearSearchHistoryStorage();
    notify({
      dedupeKey: 'clear-search-history',
      category: 'system',
      type: 'info',
      title: 'Search History Cleared',
      message: 'Local OS search query history has been removed.',
    });
  }, [notify]);

  const openWithIntent = useCallback(
    (intent: Omit<AppLaunchIntent, 'id'>) => {
      setSearchOpen(false);
      setNotificationCentreOpen(false);
      setQuickSettingsOpen(false);

      const fullIntent: AppLaunchIntent = {
        ...intent,
        id: `intent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };

      setIntentsByApp((prev) => ({
        ...prev,
        [intent.appId]: fullIntent,
      }));

      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
      if (intent.appId === 'settings' && intent.settingsTab) {
        if (isMobile) {
          setMobileActiveAppId('settings');
        } else {
          openSettingsTab(intent.settingsTab);
        }
        return;
      }

      if (isMobile) {
        setMobileActiveAppId(intent.appId);
      } else {
        openApp(intent.appId);
      }
    },
    [openApp, openSettingsTab]
  );

  const getIntentForApp = useCallback(
    (appId: OSAppId) => intentsByApp[appId] ?? null,
    [intentsByApp]
  );

  const clearIntentForApp = useCallback((appId: OSAppId) => {
    setIntentsByApp((prev) => {
      if (!prev[appId]) return prev;
      const next = { ...prev };
      delete next[appId];
      return next;
    });
  }, []);

  const markRead = useCallback((id: string) => {
    setNotifications((prev) => markNotificationRead(prev, id));
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications((prev) => markAllNotificationsRead(prev));
  }, []);

  const dismissNotification = useCallback(
    (id: string) => {
      setNotifications((prev) => dismissNotificationFromList(prev, id));
      dismissToast(id);
    },
    [dismissToast]
  );

  const clearNotifications = useCallback(() => {
    setNotifications([]);
    setToasts([]);
    clearStoredNotifications();
  }, []);

  const unreadCount = useMemo(
    () => countUnreadNotifications(notifications),
    [notifications]
  );

  const value: SystemContextValue = {
    searchOpen,
    searchQuery,
    setSearchQuery,
    openSearch,
    closeSearch,
    searchHistory,
    recordSearchHistory,
    clearSearchHistory,
    mobileActiveAppId,
    setMobileActiveAppId,
    openWithIntent,
    getIntentForApp,
    clearIntentForApp,
    notifications,
    toasts,
    unreadCount,
    notificationCentreOpen,
    setNotificationCentreOpen,
    notify,
    markRead,
    markAllRead,
    dismissNotification,
    clearNotifications,
    dismissToast,
    quickSettingsOpen,
    setQuickSettingsOpen,
    isBrowserOnline,
    backendHealthStatus,
    backendHealth,
    healthCheckedAt,
    pendingOperationsCount,
    refreshSystemStatus,
  };

  return <SystemContext.Provider value={value}>{children}</SystemContext.Provider>;
};

export function useSystem(): SystemContextValue {
  const ctx = useContext(SystemContext);
  if (!ctx) {
    throw new Error('useSystem must be used within a SystemProvider');
  }
  return ctx;
}
