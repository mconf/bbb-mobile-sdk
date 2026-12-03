import { useSubscription } from '@apollo/client';
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import useCurrentUser from '../../graphql/hooks/useCurrentUser';
import logger from '../../services/logger';
import YouTubePlayer from './players/youtube';
import EduplayPlayer from './players/eduplay';
import { EXTERNAL_VIDEO_SUBSCRIPTION } from './queries';
import Styled from './styles';
import { canPlayEduplay, canPlayYouTube } from './utils';

const getPlayerType = (url) => {
  if (!url) return 'unknown';
  if (canPlayYouTube(url)) return 'youtube';
  if (canPlayEduplay(url)) return 'eduplay';
  // if (/vimeo\.com/.test(url)) return 'vimeo';
  // if (/twitch\.tv/.test(url)) return 'twitch';
  // if (/dailymotion\.com/.test(url)) return 'dailymotion';
  // if (url.endsWith('.mp4') || url.endsWith('.m3u8')) return 'mp4';
  return 'unknown';
};

const ExternalVideo = forwardRef(({ url }, ref) => {
  const playerRef = useRef();
  const { t } = useTranslation();
  const { data: currentUserData, loading: currentUserLoading } = useCurrentUser();

  const { data: externalVideoData } = useSubscription(EXTERNAL_VIDEO_SUBSCRIPTION, {
    onError: (error) => {
      logger.error({
        logCode: 'external_video_subscription_error',
        extraInfo: { errorMessage: error?.message },
      }, 'External video subscription failed');
    },
  });

  const externalVideo = externalVideoData?.meeting?.[0]?.externalVideo;
  const playing = externalVideo?.playerPlaying;
  const playerCurrentTime = externalVideo?.playerCurrentTime;
  const playerPlaybackRate = externalVideo?.playerPlaybackRate;
  const updatedAt = externalVideo?.updatedAt;
  const isPresenter = Boolean(currentUserData?.user_current?.[0]?.presenter);
  const type = getPlayerType(url);

  useImperativeHandle(ref, () => ({
    seekTo: (sec) => playerRef.current?.seekTo?.(sec),
    play: () => playerRef.current?.play?.(),
    pause: () => playerRef.current?.pause?.(),
  }));

  if (currentUserLoading && !currentUserData) {
    return null;
  }

  if (type === 'youtube') {
    return (
      <YouTubePlayer
        ref={playerRef}
        url={url}
        playing={playing}
        playerCurrentTime={playerCurrentTime}
        playerPlaybackRate={playerPlaybackRate}
        updatedAt={updatedAt}
        isPresenter={isPresenter}
      />
    );
  }

  if (type === 'eduplay') {
    return (
      <EduplayPlayer
        ref={playerRef}
        url={url}
        playing={playing}
        playerCurrentTime={playerCurrentTime}
        playerPlaybackRate={playerPlaybackRate}
        updatedAt={updatedAt}
        isPresenter={isPresenter}
      />
    );
  }

  return (
    <Styled.Container>
      <Styled.Card>
        <Styled.Text>{t('app.externalVideo.unsupported')}</Styled.Text>
      </Styled.Card>
    </Styled.Container>
  );
});

export default ExternalVideo;
