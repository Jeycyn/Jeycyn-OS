import desktopWallpaper from '../assets/images/jeycyn_wallpaper_desktop_1794686255708.webp';
import horizonWallpaper from '../assets/images/jeycyn_wallpaper_horizon_1794733964303.webp';
import mobileWallpaper from '../assets/images/jeycyn_wallpaper_mobile_1794686257089.webp';
import prismWallpaper from '../assets/images/jeycyn_wallpaper_prism_1794733963869.webp';

export const OS_ASSETS = {
  desktopWallpaper,
  prismWallpaper,
  horizonWallpaper,
  mobileWallpaper,
} as const;

export interface BundledWallpaperOption {
  id: 'silver-waves' | 'architectural-prism' | 'cobalt-horizon';
  label: string;
  description: string;
  assetId: string;
  src: string;
}

export const BUNDLED_WALLPAPERS: BundledWallpaperOption[] = [
  {
    id: 'silver-waves',
    label: 'Sculpted Silver',
    description: 'Flowing brushed silver ribbons on ice-white',
    assetId: 'asset-wallpaper-desktop',
    src: desktopWallpaper,
  },
  {
    id: 'architectural-prism',
    label: 'Architectural Prism',
    description: 'Interlocking frosted glass planes & cobalt edge light',
    assetId: 'asset-wallpaper-prism',
    src: prismWallpaper,
  },
  {
    id: 'cobalt-horizon',
    label: 'Cobalt Horizon',
    description: 'Topographic silver contours with soft electric horizon',
    assetId: 'asset-wallpaper-horizon',
    src: horizonWallpaper,
  },
];
