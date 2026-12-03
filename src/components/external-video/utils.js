const FALLBACK_EMBED_ORIGIN = 'https://www.youtube.com';
const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const EDUPLAY_MATCH_URL = /^https?:\/\/(hmg\.|tst\.)?(eduplay\.rnp\.br)\/(app|portal)\/(videolive|video|tv|channel|radio|podcast)\/([^?#]+)/i;
const EDUPLAY_ID_REGEX = /^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/;

const getEmbedOrigin = (host) => {
  if (typeof host !== 'string' || !host.trim()) {
    return FALLBACK_EMBED_ORIGIN;
  }

  const trimmed = host.trim();
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' || !parsed.host) {
      return FALLBACK_EMBED_ORIGIN;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return FALLBACK_EMBED_ORIGIN;
  }
};

const isYouTubeHostname = (hostname) => (
  hostname === 'youtu.be'
  || hostname === 'youtube.com'
  || hostname.endsWith('.youtube.com')
  || hostname === 'youtube-nocookie.com'
  || hostname.endsWith('.youtube-nocookie.com')
);

const extractYouTubeVideoId = (url) => {
  if (typeof url !== 'string' || !url.trim()) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!isYouTubeHostname(hostname)) {
    return null;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  const firstSegment = (segments[0] || '').toLowerCase();
  const vParam = parsed.searchParams
    ? parsed.searchParams.get('v')
    : new URLSearchParams(parsed.search).get('v');
  let candidate = null;

  if (firstSegment === 'watch') {
    candidate = vParam;
  } else if (['embed', 'shorts', 'live', 'v'].includes(firstSegment)) {
    [, candidate] = segments;
  } else if (hostname === 'youtu.be') {
    [candidate] = segments;
  } else if (vParam) {
    candidate = vParam;
  }

  if (!candidate || !YOUTUBE_ID_REGEX.test(candidate)) {
    return null;
  }

  return candidate;
};

const canPlayYouTube = (url) => Boolean(extractYouTubeVideoId(url));

const parseEduplayUrl = (url) => {
  if (typeof url !== 'string') {
    return null;
  }

  const m = url.trim().match(EDUPLAY_MATCH_URL);
  if (!m) {
    return null;
  }

  const rawId = m[5]
    .replace(/\/+$/, '')
    .replace(/^embed(?:\/|$)/i, '')
    .replace(/(?:^|\/)remote-control$/i, '')
    .replace(/\/+$/, '');

  if (
    !rawId
    || !EDUPLAY_ID_REGEX.test(rawId)
    || rawId.split('/').some((seg) => seg === '.' || seg === '..')
  ) {
    return null;
  }

  return {
    host: `https://${(m[1] || '').toLowerCase()}${m[2].toLowerCase()}`,
    videoType: m[4].toLowerCase(),
    videoId: rawId,
  };
};

const canPlayEduplay = (url) => Boolean(parseEduplayUrl(url));

const getEduplayEmbedUrl = (url, { remoteControl = false } = {}) => {
  const parsed = parseEduplayUrl(url);
  if (!parsed) {
    return null;
  }

  const { host, videoType, videoId } = parsed;
  return `${host}/portal/${videoType}/embed/${videoId}${remoteControl ? '/remote-control' : ''}`;
};

// Same formula as mconf-live's `calculateCurrentTime`: while paused the
// position is exactly what the presenter last reported; while playing it is
// that position plus the elapsed wall-clock time scaled by playback rate.
const calculateCurrentTime = (externalVideo, now = Date.now()) => {
  if (
    !externalVideo
    || externalVideo.playerCurrentTime == null
    || externalVideo.playerCurrentTime === ''
  ) {
    return null;
  }

  const baseTime = Number(externalVideo.playerCurrentTime);
  if (!Number.isFinite(baseTime)) {
    return null;
  }

  if (!externalVideo.playerPlaying) {
    return Math.max(0, baseTime);
  }

  const updatedAtMs = externalVideo.updatedAt
    ? new Date(externalVideo.updatedAt).getTime()
    : NaN;
  if (!Number.isFinite(updatedAtMs)) {
    return Math.max(0, baseTime);
  }

  const rate = Number(externalVideo.playerPlaybackRate);
  const playbackRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const elapsedSec = Math.max(0, (now - updatedAtMs) / 1000);

  return Math.max(0, baseTime + elapsedSec * playbackRate);
};

export {
  getEmbedOrigin,
  extractYouTubeVideoId,
  canPlayYouTube,
  parseEduplayUrl,
  canPlayEduplay,
  getEduplayEmbedUrl,
  calculateCurrentTime,
};
