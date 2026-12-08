import { useWindowDimensions } from 'react-native';

// Smallest screen side (dp) treated as a tablet.
export const TABLET_MIN_SIZE = 600;

// Read on every render (not on a later Dimensions 'change'), so a screen
// opened already rotated gets the right layout on its first render.
export default function useDeviceLayout() {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const isTablet = Math.min(width, height) >= TABLET_MIN_SIZE;

  return {
    width,
    height,
    isLandscape,
    isTablet,
    isPhoneLandscape: isLandscape && !isTablet,
  };
}
