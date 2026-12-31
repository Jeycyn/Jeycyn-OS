export type OSAppId =
  | 'profile'
  | 'software-lab'
  | 'cloud-studio'
  | 'ai-lab'
  | 'robotics-lab'
  | 'security-centre'
  | 'projects'
  | 'experiments'
  | 'community'
  | 'contact'
  | 'settings';

export type OSAppCategory = 'identity' | 'specialty' | 'archive' | 'communication' | 'system';

export type DesktopIconSize = 'small' | 'medium' | 'large';
export type DesktopArrangementMode = 'snap-grid' | 'auto-arrange';
export type DesktopSortMode = 'default' | 'name' | 'category';
export type BundledWallpaperId = 'silver-waves' | 'architectural-prism' | 'cobalt-horizon';
export type SettingsTabId =
  | 'appearance'
  | 'desktop'
  | 'taskbar'
  | 'windows'
  | 'notifications'
  | 'search'
  | 'accessibility'
  | 'privacy'
  | 'about';

export type OSThemeMode = 'ice-light' | 'slate-contrast';
export type OSAccentColor = 'electric-blue' | 'indigo' | 'teal' | 'slate';
export type OSInterfaceDensity = 'comfortable' | 'compact';
export type OSTaskbarPosition = 'bottom' | 'top';
export type OSWindowLaunchBehavior = 'cascade' | 'centered' | 'maximized';
export type OSTextScale = 'standard' | 'large';

export interface DesktopShortcutItem {
  id: string;
  kind: 'shortcut';
  appId: OSAppId;
  label: string;
  col: number;
  row: number;
  folderId: string | null;
  order: number;
}

export interface DesktopFolderItem {
  id: string;
  kind: 'folder';
  label: string;
  col: number;
  row: number;
  order: number;
}

export type DesktopItem = DesktopShortcutItem | DesktopFolderItem;

export interface OSAppDefinition {
  id: OSAppId;
  title: string;
  shortLabel: string;
  subtitle: string;
  category: OSAppCategory;
  pinnedToTaskbar: boolean;
  pinnedToStart: boolean;
  showOnDesktop: boolean;
  defaultSize: {
    width: number;
    height: number;
  };
  defaultPositionOffset: {
    x: number;
    y: number;
  };
  cmsCollectionKey: string;
}

export interface OSWindowState {
  id: OSAppId;
  isOpen: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  zIndex: number;
  position: { x: number; y: number };
  size: { width: number; height: number };
}

export interface WidgetVisibilityPreferences {
  /** Controls the Client Reviews widget (kept under existing key for backwards compatibility). */
  clockDate: boolean;
  eventsAchievements: boolean;
  /** Controls the Contact & Social Links widget (kept under existing key for backwards compatibility). */
  quickLauncher: boolean;
}

export interface NotificationCategoryPreferences {
  system: boolean;
  content: boolean;
  contact: boolean;
}

export interface OSPreferences {
  // Appearance
  themeMode: OSThemeMode;
  accentColor: OSAccentColor;
  interfaceDensity: OSInterfaceDensity;
  ambientWallpaperMotion: boolean;
  elevatedGlassSurfaces: boolean;
  wallpaperId: BundledWallpaperId;
  // Desktop
  showDesktopIcons: boolean;
  showDesktopGridGuides: boolean;
  singleClickToOpen: boolean;
  iconSize: DesktopIconSize;
  iconArrangement: DesktopArrangementMode;
  widgets: WidgetVisibilityPreferences;
  // Taskbar & Start
  taskbarPosition: OSTaskbarPosition;
  taskbarShowSearch: boolean;
  taskbarShowClockSeconds: boolean;
  taskbarCompact: boolean;
  taskbarShowRunningLabels: boolean;
  startMenuShowRecent: boolean;
  pinnedToTaskbarIds: OSAppId[];
  pinnedToStartIds: OSAppId[];
  // Windows
  windowAnimations: boolean;
  rememberWindowPositions: boolean;
  defaultWindowBehavior: OSWindowLaunchBehavior;
  // Notifications
  notificationsEnabled: boolean;
  notifyCategories: NotificationCategoryPreferences;
  persistNotificationHistory: boolean;
  // Search
  saveSearchHistory: boolean;
  searchMaxResultsPerGroup: number;
  // Accessibility
  reducedMotion: boolean;
  highContrast: boolean;
  textScale: OSTextScale;
  keyboardFocusOutlines: boolean;
}

export type ProfileSectionIntent =
  | 'overview'
  | 'biography'
  | 'specialties'
  | 'experience'
  | 'achievements'
  | 'links-media';

export interface AppLaunchIntent {
  id: string;
  appId: OSAppId;
  projectId?: string;
  projectSlug?: string;
  activityId?: string;
  profileSection?: ProfileSectionIntent;
  labSection?: string;
  docSection?: string;
  searchQuery?: string;
  settingsTab?: SettingsTabId;
}

export interface RecentWorkspaceItem {
  appId: OSAppId;
  label: string;
  context: string;
  timestampLabel: string;
}
