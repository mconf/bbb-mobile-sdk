import React, {
  useCallback, useEffect, useMemo, useRef, useState
} from 'react';
import { View } from 'react-native';
import BottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import useDeviceLayout from '../../../hooks/use-device-layout';
import ActionsBar from '../index';
import { setExpandActionsBar, setDetailedInfo } from '../../../store/redux/slices/wide-app/layout';
import DebugControl from '../debug-control';
import AudioButton from '../audio-button';
import Screenshare from '../screenshare-button';
import DeviceSelectorControl from '../audio-device-selector-control';
import Settings from '../../../../settings.json';
import LayoutConstants from '../../../constants/layout';
import Styled from './styles';

// Landscape: the expanded sheet never takes more than this share of the height
const LANDSCAPE_MAX_EXPANDED_RATIO = 0.8;

const currentStylesFor = (renderWithOpacity) => Styled[renderWithOpacity ? 'opacityStyles' : 'styles'];

const BottomSheetActionsBar = ({ alwaysOpen }) => {
  // ref
  const bottomSheetRef = useRef(null);
  const route = useRoute();
  const { width: windowWidth, height: windowHeight, isLandscape } = useDeviceLayout();
  // Natural width of the row of buttons, so the sheet can be cut to it in
  // landscape (only spans horizontally where the buttons are)
  const [actionsBarWidth, setActionsBarWidth] = useState(0);
  const dispatch = useDispatch();
  // Android nav bar (3-button mode) / iOS home indicator: the app is drawn
  // edge-to-edge, so the sheet is lifted above the bar (bottomInset) and the
  // strip behind the bar is painted with the sheet's color while it is open.
  const { bottom: bottomInset } = useSafeAreaInsets();

  const detailedInfo = useSelector((state) => state.layout.detailedInfo);
  const expandedActionsBar = useSelector((state) => state.layout.expandActionsBar);
  const isModalShow = useSelector((state) => state.modal.isShow);

  const renderWithOpacity = route.name === 'FullscreenWrapperScreen'
    || route.name === 'UserNotesScreen';
  const { showDebugToggle, showNotImplementedFeatures } = Settings;

  // variables
  const handleSizeOfActionsBar = () => {
    const variables = [showDebugToggle, showNotImplementedFeatures, true, true];
    return variables.reduce(
      (base, item) => base + (item ? 50 : 0),
      LayoutConstants.ACTIONS_BAR_COLLAPSED_HEIGHT
    );
  };

  const snapPoints = useMemo(() => {
    if (isLandscape) {
      // Compact row of buttons, plus an expanded point with the same extra
      // controls as portrait (audio output, …). Capped to the short screen;
      // the controls are in a scroll view.
      const extraControlsHeight = handleSizeOfActionsBar()
        - LayoutConstants.ACTIONS_BAR_COLLAPSED_HEIGHT;
      const expanded = Math.min(
        LayoutConstants.ACTIONS_BAR_LANDSCAPE_HEIGHT + extraControlsHeight,
        windowHeight * LANDSCAPE_MAX_EXPANDED_RATIO,
      );
      return [LayoutConstants.ACTIONS_BAR_LANDSCAPE_HEIGHT, expanded];
    }
    return [LayoutConstants.ACTIONS_BAR_COLLAPSED_HEIGHT, handleSizeOfActionsBar()];
  }, [isLandscape, windowHeight]);

  // Landscape: cut the sides without buttons off the sheet
  const sideMargin = isLandscape && actionsBarWidth > 0
    ? Math.max((windowWidth - actionsBarWidth) / 2 - Styled.LANDSCAPE_SIDE_PADDING, 0)
    : 0;
  const sheetStyle = [currentStylesFor(renderWithOpacity).style, { marginHorizontal: sideMargin }];

  const onActionsBarLayout = ({ nativeEvent: { layout } }) => {
    const width = Math.round(layout.width);
    if (width !== actionsBarWidth) setActionsBarWidth(width);
  };

  // callbacks
  const handleSheetChanges = useCallback((index) => {
    if (index === -1) {
      dispatch(setDetailedInfo(false));
    }
  }, []);

  useEffect(() => {
    if (detailedInfo) {
      bottomSheetRef.current?.snapToIndex?.(0);
    } else {
      bottomSheetRef.current?.close?.();
    }
  }, [detailedInfo]);

  useEffect(() => {
    if (expandedActionsBar) {
      // Never ask for a snap point the sheet doesn't have: that throws a
      // render error and takes the whole conference down
      bottomSheetRef.current?.snapToIndex?.(Math.min(1, snapPoints.length - 1));
      dispatch(setExpandActionsBar(false));
    }
  }, [expandedActionsBar]);

  useEffect(() => {
    if (isModalShow) {
      dispatch(setDetailedInfo(false));
      bottomSheetRef.current?.snapToIndex?.(-1);
    }
  }, [isModalShow]);

  const currentStyles = currentStylesFor(renderWithOpacity);

  // renders
  return (
    <>
      {detailedInfo && bottomInset > 0 && (
        <View
          pointerEvents="none"
          style={[
            currentStyles.backgroundStyle,
            Styled.insetFiller(bottomInset),
            { marginHorizontal: sideMargin },
          ]}
        />
      )}
      <BottomSheet
        // Remount on rotation: a closed sheet keeps its old closed position
        // (the previous screen height), so after landscape -> portrait it would
        // float mid-screen until the next touch. Open/closed comes from
        // detailedInfo, so nothing is lost.
        key={isLandscape ? 'landscape' : 'portrait'}
        ref={bottomSheetRef}
        index={detailedInfo ? 0 : -1}
        enablePanDownToClose={!alwaysOpen}
        enableDynamicSizing={false}
        snapPoints={snapPoints}
        bottomInset={bottomInset}
        handleIndicatorStyle={currentStyles.indicatorStyle}
        style={sheetStyle}
        handleStyle={[
          currentStyles.handleStyle,
          isLandscape && Styled.landscapeStyles.handleStyle,
        ]}
        backgroundStyle={currentStyles.backgroundStyle}
        onChange={handleSheetChanges}
      >
        <View
          style={[
            currentStyles.contentContainer,
            isLandscape && Styled.landscapeStyles.contentContainer,
          ]}
        >
          <View onLayout={onActionsBarLayout}>
            <ActionsBar style={isLandscape ? Styled.landscapeStyles.actionsBar : undefined} />
          </View>
          <BottomSheetScrollView>
            <Styled.ControlsContainer>
              <DeviceSelectorControl />
              <AudioButton />
              <DebugControl />
              <Screenshare />
            </Styled.ControlsContainer>
          </BottomSheetScrollView>
        </View>
      </BottomSheet>
    </>
  );
};

export default BottomSheetActionsBar;
