import { useState, useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import { Platform, Dimensions } from 'react-native';
import { setIsPiPEnabled } from '../../store/redux/slices/wide-app/layout';
import ScreenWrapper from '../../components/screen-wrapper';
import VideoGrid from '../../components/video/video-grid';
import MiniAudioPlayerIcon from '../../components/audio-player/mini-audio-player-icon';
import TalkingIndicator from '../../components/talking-indicator';
import TimerIndicator from '../../components/timer/timerIndicator';
import useAppState from '../../hooks/use-app-state';
import useDeviceLayout from '../../hooks/use-device-layout';
import { useIsBreakoutInstance } from '../../app-instance/context';
import PiPView from './pip-view';
import Styled from './styles';
import Settings from '../../../settings.json';

const DEVICE_HEIGHT = parseInt(Dimensions.get('window').height, 10);
const DEVICE_WIDTH = parseInt(Dimensions.get('window').width, 10);

const MainConferenceScreen = () => {
  // Breakout rooms have no timer, so do not even open its subscription there
  const isBreakoutInstance = useIsBreakoutInstance();
  const [isLoading, setIsLoading] = useState(false);
  // const initialChatMsgsFetched = useSelector((state) => state.client.initialChatMsgsFetched);
  const isPiPEnabled = useSelector((state) => state.layout.isPiPEnabled);
  const navigation = useNavigation();
  const dispatch = useDispatch();
  const appState = useAppState();
  const isAndroid = Platform.OS === 'android';
  const { isPhoneLandscape } = useDeviceLayout();

  const isBackgrounded = appState === 'background';

  // this effect controls the PiP view
  useEffect(() => {
    if (appState === 'background') {
      navigation.closeDrawer();
    }
    if (appState === 'active') {
      dispatch(setIsPiPEnabled(false));
    }
  }, [appState]);

  /* view components */
  const renderGridLayout = () => {
    return (
      <ScreenWrapper>
        <Styled.ContainerView isPhoneLandscape={isPhoneLandscape}>
          <Styled.TopIndicatorBar
            isPhoneLandscape={isPhoneLandscape}
            pointerEvents={isPhoneLandscape ? 'box-none' : 'auto'}
          >
            <TalkingIndicator />
            {!isBreakoutInstance && Settings.features.timer && (
              <TimerIndicator />
            )}
          </Styled.TopIndicatorBar>
          <VideoGrid />
          <MiniAudioPlayerIcon />
        </Styled.ContainerView>
      </ScreenWrapper>
    );
  };

  const renderPiP = () => {
    return (
      <PiPView />
    );
  };

  if (isLoading) {
    return (
      <Styled.GridItemSkeletonLoading
        DEVICE_HEIGHT={DEVICE_HEIGHT - 60}
        DEVICE_WIDTH={DEVICE_WIDTH}
      />
    );
  }

  return isBackgrounded && isAndroid && isPiPEnabled ? renderPiP() : renderGridLayout();
};

export default MainConferenceScreen;
