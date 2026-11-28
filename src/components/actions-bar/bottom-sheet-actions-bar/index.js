import React, {
  useCallback, useEffect, useMemo, useRef
} from 'react';
import { View } from 'react-native';
import BottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { useOrientation } from '../../../hooks/use-orientation';
import ActionsBar from '../index';
import { setExpandActionsBar, setDetailedInfo } from '../../../store/redux/slices/wide-app/layout';
import DebugControl from '../debug-control';
import AudioButton from '../audio-button';
import Screenshare from '../screenshare-button';
import DeviceSelectorControl from '../audio-device-selector-control';
import Settings from '../../../../settings.json';
import LayoutConstants from '../../../constants/layout';
import Styled from './styles';

const BottomSheetActionsBar = ({ alwaysOpen }) => {
  // ref
  const bottomSheetRef = useRef(null);
  const route = useRoute();
  const orientation = useOrientation();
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
    if (orientation === 'PORTRAIT') {
      return [LayoutConstants.ACTIONS_BAR_COLLAPSED_HEIGHT, handleSizeOfActionsBar()];
    }
    return [LayoutConstants.ACTIONS_BAR_COLLAPSED_HEIGHT];
  }, [orientation]);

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
      // expand() opens the last snap point: the expanded one in portrait, the only one in
      // landscape, where snapToIndex(1) throws.
      bottomSheetRef.current?.expand?.();
      dispatch(setExpandActionsBar(false));
    }
  }, [expandedActionsBar]);

  useEffect(() => {
    if (isModalShow) {
      dispatch(setDetailedInfo(false));
      bottomSheetRef.current?.snapToIndex?.(-1);
    }
  }, [isModalShow]);

  const currentStyles = Styled[renderWithOpacity ? 'opacityStyles' : 'styles'];

  // renders
  return (
    <>
      {detailedInfo && bottomInset > 0 && (
        <View
          pointerEvents="none"
          style={[currentStyles.backgroundStyle, Styled.insetFiller(bottomInset)]}
        />
      )}
      <BottomSheet
        ref={bottomSheetRef}
        index={detailedInfo ? 0 : -1}
        enablePanDownToClose={!alwaysOpen}
        enableDynamicSizing={false}
        snapPoints={snapPoints}
        bottomInset={bottomInset}
        handleIndicatorStyle={currentStyles.indicatorStyle}
        style={currentStyles.style}
        handleStyle={currentStyles.handleStyle}
        backgroundStyle={currentStyles.backgroundStyle}
        onChange={handleSheetChanges}
      >
        <View style={currentStyles.contentContainer}>
          <ActionsBar />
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
