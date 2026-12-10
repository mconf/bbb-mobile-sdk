import { ScrollView, View } from 'react-native';
import useDeviceLayout from '../../hooks/use-device-layout';
import splitContentStyle from '../../utils/split-content-style';

// Landscape: content in a centered column instead of stretching edge to edge
const LANDSCAPE_MAX_WIDTH = 520;

// Full-screen container for simple centered screens (exit / feedback flow):
// content stays vertically centered when it fits and scrolls when it doesn't
// (phones in landscape); in landscape it sits in a narrower centered column.
// Use it as the screen's root, e.g. `styled(ScrollScreen)` — padding, gap and
// child alignment from that style are applied to the content column.
// Other props (e.g. the touch handlers a parent TouchableWithoutFeedback uses
// to dismiss the keyboard) go to the content column, like on a plain View.
const ScrollScreen = ({ style, children, ...rest }) => {
  const { isLandscape } = useDeviceLayout();
  const { outer, content } = splitContentStyle(style);

  return (
    <ScrollView
      style={outer}
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
      keyboardShouldPersistTaps="handled"
      persistentScrollbar
    >
      <View
        {...rest}
        style={[
          { width: '100%' },
          content,
          isLandscape && { maxWidth: LANDSCAPE_MAX_WIDTH, alignSelf: 'center' },
        ]}
      >
        {children}
      </View>
    </ScrollView>
  );
};

export default ScrollScreen;
