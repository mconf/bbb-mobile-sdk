import { StyleSheet } from 'react-native';

// Style keys that lay out a container's children
const CONTENT_STYLE_KEYS = [
  'padding', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight',
  'paddingHorizontal', 'paddingVertical', 'paddingStart', 'paddingEnd',
  'gap', 'rowGap', 'columnGap',
  'alignItems', 'justifyContent', 'alignContent', 'flexDirection', 'flexWrap',
];

// Splits a style into what belongs on a scroll container (`outer`: size,
// background, border, margin, transform…) and what belongs on its content
// (`content`: padding, gap, child alignment). Lets a plain styled container
// become a ScrollView without changing how its children are laid out.
const splitContentStyle = (style) => {
  const flat = StyleSheet.flatten(style) || {};
  const outer = {};
  const content = {};
  Object.entries(flat).forEach(([key, value]) => {
    if (CONTENT_STYLE_KEYS.includes(key)) content[key] = value;
    else outer[key] = value;
  });
  return { outer, content };
};

export default splitContentStyle;
