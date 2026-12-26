import { AppLaunchIntent, OSPreferences } from './types';

export type NotificationCategory = 'system' | 'content' | 'contact';
export type NotificationSeverity = 'success' | 'error' | 'warning' | 'info' | 'background';

export interface OSNotificationAction {
  label: string;
  intent?: Omit<AppLaunchIntent, 'id'>;
  actionType?: 'retry-sync' | 'refresh-health' | 'open-settings';
}

export interface OSNotification {
  id: string;
  dedupeKey?: string;
  category: NotificationCategory;
  type: NotificationSeverity;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  action?: OSNotificationAction;
}

export interface CreateNotificationInput {
  id?: string;
  dedupeKey?: string;
  category: NotificationCategory;
  type: NotificationSeverity;
  title: string;
  message: string;
  timestamp?: string;
  action?: OSNotificationAction;
}

export const NOTIFICATIONS_STORAGE_KEY = 'jeycyn_os_notifications_v1';
const MAX_STORED_NOTIFICATIONS = 40;

export function shouldDeliverNotification(
  input: CreateNotificationInput,
  preferences: Pick<OSPreferences, 'notificationsEnabled' | 'notifyCategories'>
): boolean {
  if (!preferences.notificationsEnabled) return false;
  return Boolean(preferences.notifyCategories[input.category]);
}

export function addNotificationToList(
  current: OSNotification[],
  input: CreateNotificationInput
): { list: OSNotification[]; item: OSNotification } {
  const timestamp = input.timestamp ?? new Date().toISOString();

  // Deduplicate active notification with matching dedupeKey
  if (input.dedupeKey) {
    const existingIndex = current.findIndex((n) => n.dedupeKey === input.dedupeKey);
    if (existingIndex !== -1) {
      const updatedItem: OSNotification = {
        ...current[existingIndex],
        type: input.type,
        title: input.title,
        message: input.message,
        timestamp,
        read: false,
        action: input.action ?? current[existingIndex].action,
      };
      const remaining = current.filter((_, idx) => idx !== existingIndex);
      return {
        item: updatedItem,
        list: [updatedItem, ...remaining].slice(0, MAX_STORED_NOTIFICATIONS),
      };
    }
  }

  const item: OSNotification = {
    id: input.id ?? `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dedupeKey: input.dedupeKey,
    category: input.category,
    type: input.type,
    title: input.title,
    message: input.message,
    timestamp,
    read: false,
    action: input.action,
  };

  return {
    item,
    list: [item, ...current].slice(0, MAX_STORED_NOTIFICATIONS),
  };
}

export function markNotificationRead(current: OSNotification[], id: string): OSNotification[] {
  return current.map((item) => (item.id === id ? { ...item, read: true } : item));
}

export function markAllNotificationsRead(current: OSNotification[]): OSNotification[] {
  return current.map((item) => (item.read ? item : { ...item, read: true }));
}

export function dismissNotificationFromList(
  current: OSNotification[],
  id: string
): OSNotification[] {
  return current.filter((item) => item.id !== id);
}

export function countUnreadNotifications(current: OSNotification[]): number {
  return current.reduce((acc, item) => acc + (item.read ? 0 : 1), 0);
}

export function loadStoredNotifications(): OSNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (n): n is OSNotification =>
          Boolean(n && typeof n.id === 'string' && typeof n.title === 'string' && typeof n.message === 'string')
      )
      .slice(0, MAX_STORED_NOTIFICATIONS);
  } catch {
    return [];
  }
}

export function saveStoredNotifications(list: OSNotification[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      NOTIFICATIONS_STORAGE_KEY,
      JSON.stringify(list.slice(0, MAX_STORED_NOTIFICATIONS))
    );
  } catch {
    // Ignore storage failures
  }
}

export function clearStoredNotifications(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(NOTIFICATIONS_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}
