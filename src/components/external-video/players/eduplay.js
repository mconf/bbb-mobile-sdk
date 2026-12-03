import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState,
} from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import logger from '../../../services/logger';
import {
  getEduplayEmbedUrl,
  parseEduplayUrl,
  calculateCurrentTime,
} from '../utils';
import Styled from './styles';

const MAX_PROCESS_RETRIES = 2;

// Mirrors the Eduplay custom player from mconf-live
// (bigbluebutton-html5/.../external-video-player/custom-players/eduplay.jsx).
// The embed page is loaded inside an iframe of a small wrapper page, exactly
// like the web client does, and the wrapper relays play/pause/seek commands
// between React Native and the iframe.

// Viewers get the `/remote-control` embed so play/pause/seek can be driven
// from the meeting state; the presenter gets the regular embed with its own
// controls (same as `eduplay.remoteControl: !showControls` on the web).
const EduplayPlayer = forwardRef(({
  url, playing, playerCurrentTime, playerPlaybackRate, updatedAt, isPresenter,
}, ref) => {
  const webViewRef = useRef();
  const [webViewKey, setWebViewKey] = useState(0);
  const processRetriesRef = useRef(0);
  const remoteControl = !isPresenter;
  const parsed = parseEduplayUrl(url);
  const parsedHost = parsed?.host;
  const embedUrl = getEduplayEmbedUrl(url, { remoteControl });
  const instanceKey = `${embedUrl}-${webViewKey}`;
  const [readyKey, setReadyKey] = useState(null);
  const ready = readyKey === instanceKey;

  const handleRefreshPlayer = () => {
    processRetriesRef.current = 0;
    setWebViewKey((prev) => prev + 1);
    setReadyKey(null);
  };

  useEffect(() => {
    processRetriesRef.current = 0;
  }, [embedUrl]);

  const handleProcessTerminated = useCallback(() => {
    setReadyKey(null);
    if (processRetriesRef.current < MAX_PROCESS_RETRIES) {
      processRetriesRef.current += 1;
      setWebViewKey((prev) => prev + 1);
    }
  }, []);

  const sendToPlayer = useCallback((obj) => {
    if (!remoteControl || !webViewRef.current) return;
    webViewRef.current.injectJavaScript(
      `try { sendToPlayer(${JSON.stringify(obj)}); } catch (e) {} true;`,
    );
  }, [remoteControl]);

  useImperativeHandle(ref, () => ({
    seekTo: (sec) => {
      if (sec == null || sec === '' || typeof sec === 'boolean') return;
      const numericSec = Number(sec);
      if (!Number.isFinite(numericSec)) return;
      sendToPlayer({ event: 'seek', playerPosition: Math.max(0, numericSec) });
    },
    play: () => sendToPlayer({ event: 'play' }),
    pause: () => sendToPlayer({ event: 'pause' }),
  }), [sendToPlayer]);

  useEffect(() => {
    if (!ready || playing === undefined) return;

    const effectiveTime = calculateCurrentTime({
      playerCurrentTime,
      playerPlaying: playing,
      playerPlaybackRate,
      updatedAt,
    });

    if (effectiveTime != null) {
      sendToPlayer({ event: 'seek', playerPosition: effectiveTime });
    }
    sendToPlayer({ event: playing ? 'play' : 'pause' });
  }, [ready, playing, playerCurrentTime, playerPlaybackRate, updatedAt, sendToPlayer]);

  const handleMessage = (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') {
        processRetriesRef.current = 0;
        setReadyKey(instanceKey);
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
      || reqUrl === parsedHost
      || reqUrl === `${parsedHost}/`
      || reqUrl.startsWith(embedUrl)
    ) {
      return true;
    }

    return false;
  }, [parsedHost, embedUrl]);

  const html = useMemo(() => {
    if (!parsedHost || !embedUrl) return '';

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta name="referrer" content="strict-origin-when-cross-origin">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <style>
            html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: black; overflow: hidden; }
            iframe { width: 100%; height: 100%; border: 0; }
          </style>
        </head>
        <body>
          <iframe
            id="player"
            src="${embedUrl}"
            allow="autoplay; fullscreen; encrypted-media"
            allowfullscreen
            scrolling="no"
          ></iframe>
          <script>
            var PLAYER_ORIGIN = ${JSON.stringify(parsedHost)};
            var pendingSeek = null;
            var pendingSeekAt = 0;
            var pendingPlayState = null;
            var playerBooted = false;

            function postCommand(obj) {
              var frame = document.getElementById('player');
              if (frame && frame.contentWindow) {
                frame.contentWindow.postMessage(JSON.stringify(obj), PLAYER_ORIGIN);
              }
            }

            function sendToPlayer(obj) {
              if (!obj || typeof obj !== 'object') return;
              if (obj.event === 'seek') {
                pendingSeek = obj;
                pendingSeekAt = Date.now();
              }
              if (obj.event === 'play' || obj.event === 'pause') {
                pendingPlayState = obj;
              }
              postCommand(obj);
            }

            // Eduplay emits messages once its internal player initializes.
            // Replay pending commands on the first iframe message in case
            // iframe load fired before its listener attached, without
            // forwarding unconsumed ticks across the RN bridge.
            window.addEventListener('message', function (e) {
              var frame = document.getElementById('player');
              if (e.origin !== PLAYER_ORIGIN) return;
              if (!frame || e.source !== frame.contentWindow) return;
              if (!playerBooted) {
                playerBooted = true;
                if (pendingSeek) {
                  var seekCmd = pendingSeek;
                  if (
                    pendingPlayState
                    && pendingPlayState.event === 'play'
                    && typeof pendingSeek.playerPosition === 'number'
                  ) {
                    var elapsed = Math.max(0, (Date.now() - pendingSeekAt) / 1000);
                    if (elapsed > 0.25) {
                      seekCmd = { event: 'seek', playerPosition: pendingSeek.playerPosition + elapsed };
                    }
                  }
                  postCommand(seekCmd);
                }
                if (pendingPlayState) postCommand(pendingPlayState);
              }
            }, false);

            document.getElementById('player').addEventListener('load', function () {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ready' }));
            });
          </script>
        </body>
      </html>
    `;
  }, [embedUrl, parsedHost]);

  const source = useMemo(() => ({
    html,
    baseUrl: parsedHost ? `${parsedHost}/` : undefined,
  }), [html, parsedHost]);

  if (!parsedHost || !embedUrl) return null;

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
              logCode: 'external_video_eduplay_webview_error',
              extraInfo: {
                code: nativeEvent?.code,
                description: nativeEvent?.description,
                url: nativeEvent?.url,
              },
            }, `Eduplay WebView error: ${nativeEvent?.description}`);
          }}
          onHttpError={({ nativeEvent }) => {
            logger.warn({
              logCode: 'external_video_eduplay_webview_http_error',
              extraInfo: {
                statusCode: nativeEvent?.statusCode,
                url: nativeEvent?.url,
              },
            }, `Eduplay WebView HTTP error ${nativeEvent?.statusCode}`);
          }}
          onLoadSubResourceError={({ nativeEvent }) => {
            logger.warn({
              logCode: 'external_video_eduplay_webview_subresource_error',
              extraInfo: {
                code: nativeEvent?.code,
                description: nativeEvent?.description,
                url: nativeEvent?.url,
              },
            }, `Eduplay WebView subresource error: ${nativeEvent?.description}`);
          }}
          onRenderProcessGone={({ nativeEvent }) => {
            logger.error({
              logCode: 'external_video_eduplay_webview_render_process_gone',
              extraInfo: { didCrash: nativeEvent?.didCrash },
            }, 'The Eduplay external video WebView render process was killed');
            handleProcessTerminated();
          }}
          onContentProcessDidTerminate={() => {
            logger.error({
              logCode: 'external_video_eduplay_webview_content_process_terminated',
            }, 'The Eduplay external video WebView content process terminated');
            handleProcessTerminated();
          }}
        />
        {!isPresenter && (
          <Styled.RestartIcon
            onPress={handleRefreshPlayer}
          />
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
});

export default EduplayPlayer;
