import { useRef } from 'react';
import {
  Platform, Pressable, ScrollView, StyleSheet,
} from 'react-native';
import useDeviceLayout from '../../../hooks/use-device-layout';

// The card never grows past this share of the window height; taller content
// scrolls inside it. Modals are drawn below the header, so landscape (short
// screen) leaves room for it plus a margin.
const MAX_HEIGHT_RATIO_LANDSCAPE = 0.65;
const MAX_HEIGHT_RATIO_PORTRAIT = 0.85;
// Landscape: a centered card instead of one stretching edge to edge
const LANDSCAPE_MAX_WIDTH = 520;

// Style keys that lay out the card's children: they go on the scroll content,
// so the scrollbar runs along the card's edge instead of inside its padding
const CONTENT_STYLE_KEYS = [
  'padding', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight',
  'paddingHorizontal', 'paddingVertical', 'paddingStart', 'paddingEnd',
  'gap', 'rowGap', 'columnGap',
  'alignItems', 'justifyContent', 'alignContent', 'flexDirection', 'flexWrap',
];

const splitStyle = (style) => {
  const flat = StyleSheet.flatten(style) || {};
  const card = {};
  const content = {};
  Object.entries(flat).forEach(([key, value]) => {
    if (CONTENT_STYLE_KEYS.includes(key)) content[key] = value;
    else card[key] = value;
  });
  return { card, content };
};

// Modal card that fits the screen: height capped with a vertical scroll (the
// scrollbar stays visible on Android / flashes on open on iOS, so it's clear
// when there's more below) and, in landscape, narrower and centered. Use it
// as the modal's white card, e.g. `styled(ModalScrollCard)`.
const ModalScrollCard = ({ style, children }) => {
  const { height, isLandscape } = useDeviceLayout();
  const scrollViewRef = useRef(null);
  const { card, content } = splitStyle(style);

  return (
    // Pressable: taps on the card don't reach a parent "tap outside to close"
    <Pressable
      style={[
        card,
        {
          overflow: 'hidden',
          maxHeight: height * (isLandscape
            ? MAX_HEIGHT_RATIO_LANDSCAPE
            : MAX_HEIGHT_RATIO_PORTRAIT),
        },
        isLandscape && {
          width: '100%',
          maxWidth: LANDSCAPE_MAX_WIDTH,
          alignSelf: 'center',
          marginHorizontal: 0,
        },
      ]}
    >
      <ScrollView
        ref={scrollViewRef}
        keyboardShouldPersistTaps="handled"
        persistentScrollbar
        contentContainerStyle={content}
        onContentSizeChange={() => {
          if (Platform.OS === 'ios') scrollViewRef.current?.flashScrollIndicators();
        }}
      >
        {children}
      </ScrollView>
    </Pressable>
  );
};

// Paper's Modal adds the safe-area insets as top/bottom margins, which pushes
// the card down inside the (already short) landscape content area
export const useModalLandscapeStyle = () => {
  const { isLandscape } = useDeviceLayout();
  return isLandscape ? { marginTop: 0, marginBottom: 0 } : undefined;
};

export default ModalScrollCard;
