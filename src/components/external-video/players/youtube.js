import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState,
} from 'react';
import {
  Dimensions, Platform, StyleSheet, View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import Slider from '@react-native-community/slider';
import { MaterialIcons } from '@expo/vector-icons';
import Colors from '../../../constants/colors';
import logger from '../../../services/logger';
import {
  calculateCurrentTime, extractYouTubeVideoId, getEmbedOrigin,
} from '../utils';
import Styled from './styles';

const { width } = Dimensions.get('window');

// Same host the web client (mconf-live) uses for its YouTube embeds.
const YOUTUBE_EMBED_HOST = 'https://www.youtube-nocookie.com';
const MAX_PROCESS_RETRIES = 2;

// TODO: make the overlay into a component
// that controls volume/restart/fullscreen independent of player type
const YoutubePlayer = forwardRef(({
  url, playing, playerCurrentTime, playerPlaybackRate, updatedAt, isPresenter,
}, ref) => {
  const webViewRef = useRef();
  const { t } = useTranslation();
  const videoId = extractYouTubeVideoId(url);
  const [showVolume, setShowVolume] = useState(false);
  const [volume, setVolume] = useState(0);
  const [muted, setMuted] = useState(true);
  const volumeInitialized = useRef(false);
  const volumeInitTimeoutRef = useRef(null);
  const processRetriesRef = useRef(0);
  const host = useSelector((state) => state.client.meetingData.host);
  const embedOrigin = getEmbedOrigin(host);

  const [webViewKey, setWebViewKey] = useState(0);
  const instanceKey = `${videoId}-${embedOrigin}-${isPresenter ? 'p' : 'v'}-${webViewKey}`;
  const [readyKey, setReadyKey] = useState(null);
  const ready = readyKey === instanceKey;

  const clearVolumeInitTimeout = useCallback(() => {
    if (volumeInitTimeoutRef.current) {
      clearTimeout(volumeInitTimeoutRef.current);
      volumeInitTimeoutRef.current = null;
    }
  }, []);

  const handleRefreshPlayer = () => {
    clearVolumeInitTimeout();
    processRetriesRef.current = 0;
    setWebViewKey((prev) => prev + 1);
    setReadyKey(null);
    setMuted(true);
    setVolume(0);
    volumeInitialized.current = false;
  };

  useEffect(() => {
    clearVolumeInitTimeout();
    processRetriesRef.current = 0;
    setMuted(true);
    setVolume(0);
    volumeInitialized.current = false;

    return () => clearVolumeInitTimeout();
  }, [videoId, embedOrigin, isPresenter, clearVolumeInitTimeout]);

  const handleProcessTerminated = useCallback(() => {
    clearVolumeInitTimeout();
    setReadyKey(null);
    if (processRetriesRef.current < MAX_PROCESS_RETRIES) {
      processRetriesRef.current += 1;
      setMuted(true);
      setVolume(0);
      volumeInitialized.current = false;
      setWebViewKey((prev) => prev + 1);
    }
  }, [clearVolumeInitTimeout]);

  useEffect(() => {
    if (!ready || !webViewRef.current || playing === undefined) return;

    const numericRate = (
      playerPlaybackRate != null
      && playerPlaybackRate !== ''
      && typeof playerPlaybackRate !== 'boolean'
    ) ? Number(playerPlaybackRate) : NaN;

    const effectiveTime = calculateCurrentTime({
      playerCurrentTime,
      playerPlaying: playing,
      playerPlaybackRate,
      updatedAt,
    });

    const commands = [];

    if (Number.isFinite(numericRate) && numericRate > 0) {
      commands.push(`player.setPlaybackRate(${numericRate});`);
    }

    if (effectiveTime != null) {
      const threshold = playing ? 2 : 0.5;
      commands.push(
        'var curr = typeof player.getCurrentTime === \'function\' '
        + '? player.getCurrentTime() : null; '
        + `if (curr == null || !isFinite(curr) || Math.abs(curr - ${effectiveTime}) > ${threshold}) { `
        + `player.seekTo(${effectiveTime}, true); }`,
      );
    }

    if (playing) {
      commands.push('player.playVideo();');
    } else {
      commands.push('player.pauseVideo();');
    }

    const script = commands
      .map((cmd) => `try { ${cmd} } catch(e) {}`)
      .join('\n');

    webViewRef.current.injectJavaScript(`
      if (window.__bbbSyncTimer) clearTimeout(window.__bbbSyncTimer);
      window.__bbbSyncTimer = setTimeout(function() {
        window.__bbbSyncTimer = null;
        ${script}
      }, 100);
      true;
    `);
  }, [ready, playing, playerCurrentTime, playerPlaybackRate, updatedAt]);

  useEffect(() => {
    if (Platform.OS === 'ios' || !ready || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(`
      document.dispatchEvent(new MessageEvent('message', {
        data: JSON.stringify({ type: 'volume', volume: ${volume} })
      }));
      true;
    `);
  }, [volume, ready]);

  useEffect(() => {
    if (
      Platform.OS === 'ios'
      || isPresenter
      || !ready
      || volumeInitialized.current
    ) {
      return undefined;
    }

    volumeInitTimeoutRef.current = setTimeout(() => {
      volumeInitTimeoutRef.current = null;
      if (volumeInitialized.current) return;
      setVolume(50);
      setMuted(false);
      volumeInitialized.current = true;
    }, 2000);

    return () => clearVolumeInitTimeout();
  }, [ready, isPresenter, clearVolumeInitTimeout]);

  useImperativeHandle(ref, () => ({
    seekTo: (sec) => {
      if (sec == null || sec === '' || typeof sec === 'boolean') return;
      const numericSec = Number(sec);
      if (!Number.isFinite(numericSec)) return;
      const clampedSec = Math.max(0, numericSec);
      webViewRef.current?.injectJavaScript(
        'if (window.__bbbSyncTimer) { clearTimeout(window.__bbbSyncTimer); '
        + 'window.__bbbSyncTimer = null; } '
        + `try { player.seekTo(${clampedSec}, true); } catch (e) {} true;`,
      );
    },
    play: () => webViewRef.current?.injectJavaScript(
      'if (window.__bbbSyncTimer) { clearTimeout(window.__bbbSyncTimer); '
      + 'window.__bbbSyncTimer = null; } '
      + 'try { player.playVideo(); } catch (e) {} true;',
    ),
    pause: () => webViewRef.current?.injectJavaScript(
      'if (window.__bbbSyncTimer) { clearTimeout(window.__bbbSyncTimer); '
      + 'window.__bbbSyncTimer = null; } '
      + 'try { player.pauseVideo(); } catch (e) {} true;',
    ),
  }));

  const toggleMuteIOS = () => {
    if (!ready || !webViewRef.current) return;
    const newMuted = !muted;
    setMuted(newMuted);
    webViewRef.current.injectJavaScript(`
      document.dispatchEvent(new MessageEvent('message', {
        data: JSON.stringify({ type: '${newMuted ? 'mute' : 'unmute'}' })
      }));
      true;
    `);
  };

  const handleMessage = (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') {
        processRetriesRef.current = 0;
        setReadyKey(instanceKey);
      }
      if (msg.type === 'error') {
        logger.warn({
          logCode: 'external_video_youtube_player_error',
          extraInfo: { errorCode: msg.code, videoId, embedOrigin },
        }, `YouTube player error ${msg.code}`);
      }
    } catch {
      // ignore non-JSON messages from the page
    }
  };

  const handleShouldStartLoad = useCallback((request) => {
    if (request?.isTopFrame === false) return true;
    if (request?.navigationType === 'click') return false;

    const reqUrl = request?.url || '';
    if (
      reqUrl === 'about:blank'
      || reqUrl === embedOrigin
      || reqUrl.startsWith(`${embedOrigin}/`)
      || reqUrl.startsWith(`${YOUTUBE_EMBED_HOST}/embed/`)
      || reqUrl.startsWith('https://www.youtube.com/embed/')
    ) {
      return true;
    }

    return false;
  }, [embedOrigin]);

  const html = useMemo(() => {
    if (!videoId) return '';

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta name="referrer" content="strict-origin-when-cross-origin">
          <meta name="viewport" content="width=device-width, initial-scale=1">
        </head>
        <body style="margin:0;margin-top:102px;padding:0;background-color:black;">
          <div id="player"></div>
          <script>
            var tag = document.createElement('script');
            tag.src = "https://www.youtube.com/iframe_api";
            tag.onerror = function() {
              window.ReactNativeWebView.postMessage(JSON.stringify({
                type: 'error',
                code: 'iframe_api_load_failed'
              }));
            };
            var firstScriptTag = document.getElementsByTagName('script')[0];
            firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);

            var player;
            function onYouTubeIframeAPIReady() {
              player = new YT.Player('player', {
                host: '${YOUTUBE_EMBED_HOST}',
                height: '${width}',
                width: '100%',
                videoId: ${JSON.stringify(videoId)},
                playerVars: {
                  'autoplay': 0,
                  'controls': ${isPresenter ? 1 : 0},
                  'playsinline': 1,
                  'modestbranding': 1,
                  'rel': 0,
                  'mute': 1,
                  'origin': ${JSON.stringify(embedOrigin)},
                },
                events: {
                  'onReady': onPlayerReady,
                  'onError': onPlayerError
                }
              });
            }

            function onPlayerReady(event) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ready' }));
            }

            function onPlayerError(event) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', code: event.data }));
            }

            document.addEventListener('message', function(e) {
              try {
                var data = JSON.parse(e.data);
                if (!data || typeof data !== 'object' || !player) return;
                if (data.type === 'play' && typeof player.playVideo === 'function') player.playVideo();
                if (data.type === 'pause' && typeof player.pauseVideo === 'function') player.pauseVideo();
                if (data.type === 'seek' && typeof player.seekTo === 'function') player.seekTo(data.time, true);
                if (data.type === 'volume') {
                  if (typeof player.setVolume === 'function') player.setVolume(data.volume);
                  if (data.volume > 0 && typeof player.unMute === 'function') player.unMute();
                  else if (data.volume <= 0 && typeof player.mute === 'function') player.mute();
                }
                if (data.type === 'unmute' && typeof player.unMute === 'function') {
                  player.unMute();
                }
                if (data.type === 'mute' && typeof player.mute === 'function') {
                  player.mute();
                }
              } catch (err) {}
            });
          </script>
        </body>
      </html>
    `;
  }, [videoId, embedOrigin, isPresenter]);

  const source = useMemo(() => ({
    html,
    baseUrl: `${embedOrigin}/`,
  }), [html, embedOrigin]);

  if (!videoId) {
    return null;
  }

  return (
    <Styled.Container>
      <View style={styles.safe}>
        <WebView
          key={instanceKey}
          ref={webViewRef}
          style={styles.webview}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          thirdPartyCookiesEnabled
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          source={source}
          onMessage={handleMessage}
          onOpenWindow={() => {}}
          onShouldStartLoadWithRequest={handleShouldStartLoad}
          onError={({ nativeEvent }) => {
            logger.warn({
              logCode: 'external_video_youtube_webview_error',
              extraInfo: {
                code: nativeEvent?.code,
                description: nativeEvent?.description,
                url: nativeEvent?.url,
              },
            }, `YouTube WebView error: ${nativeEvent?.description}`);
          }}
          onHttpError={({ nativeEvent }) => {
            logger.warn({
              logCode: 'external_video_youtube_webview_http_error',
              extraInfo: {
                statusCode: nativeEvent?.statusCode,
                url: nativeEvent?.url,
              },
            }, `YouTube WebView HTTP error ${nativeEvent?.statusCode}`);
          }}
          onLoadSubResourceError={({ nativeEvent }) => {
            logger.warn({
              logCode: 'external_video_youtube_webview_subresource_error',
              extraInfo: {
                code: nativeEvent?.code,
                description: nativeEvent?.description,
                url: nativeEvent?.url,
              },
            }, `YouTube WebView subresource error: ${nativeEvent?.description}`);
          }}
          onRenderProcessGone={({ nativeEvent }) => {
            logger.error({
              logCode: 'external_video_youtube_webview_render_process_gone',
              extraInfo: { didCrash: nativeEvent?.didCrash },
            }, 'The YouTube external video WebView render process was killed');
            handleProcessTerminated();
          }}
          onContentProcessDidTerminate={() => {
            logger.error({
              logCode: 'external_video_youtube_webview_content_process_terminated',
            }, 'The YouTube external video WebView content process terminated');
            handleProcessTerminated();
          }}
        />
        {!isPresenter && (
          <>
            <Styled.Overlay
              pointerEvents="auto"
              onTouchStart={Platform.OS === 'ios' ? undefined : () => setShowVolume((v) => !v)}
            />

            <Styled.RestartIcon
              onPress={handleRefreshPlayer}
            />

            {Platform.OS === 'ios' ? (
              <Styled.MuteButton
                disabled={!ready}
                style={!ready ? styles.disabledButton : undefined}
                accessibilityRole="button"
                accessibilityLabel={t(muted
                  ? 'app.actionsBar.unmuteLabel'
                  : 'app.actionsBar.muteLabel')}
                onPress={toggleMuteIOS}
              >
                <MaterialIcons
                  name={muted ? 'volume-off' : 'volume-up'}
                  size={24}
                  color={Colors.white}
                />
              </Styled.MuteButton>
            ) : (
              showVolume && (
                <Styled.VolumeContainer>
                  <Slider
                    style={{ width: 150, height: 40 }}
                    minimumValue={0}
                    maximumValue={100}
                    value={volume}
                    step={10}
                    thumbTintColor={Colors.lightBlue}
                    minimumTrackTintColor={Colors.lightBlue}
                    maximumTrackTintColor={Colors.lightGray100}
                    accessibilityRole="adjustable"
                    accessibilityLabel={t('app.settings.audioTab.label')}
                    onValueChange={(value) => {
                      clearVolumeInitTimeout();
                      volumeInitialized.current = true;
                      setVolume(value);
                    }}
                  />
                </Styled.VolumeContainer>
              )
            )}

          </>
        )}
      </View>
    </Styled.Container>
  );
});

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
  disabledButton: {
    opacity: 0.5,
  },
});

export default YoutubePlayer;
