/** Video / audio preview that streams through the host route, so long files never load into memory. */

const AUDIO_EXTENSIONS = new Set([
  'mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'weba', 'wma', 'aiff', 'aif', 'amr', 'mka',
]);

/**
 * Last playback position per file. The sidebar can remount the preview body
 * (resource reload, tab switch), and a fresh <video> starts at 0 — which reads
 * as "my seek did not work". Restoring the position makes seeking sticky.
 */
const playbackPositions = new Map();
const POSITION_TTL_MS = 10 * 60 * 1000;

function rememberPosition(filePath, time) {
  if (!filePath || !Number.isFinite(time) || time <= 0) return;
  playbackPositions.set(filePath, { time, at: Date.now() });
}

function recallPosition(filePath) {
  const entry = playbackPositions.get(filePath);
  if (!entry) return undefined;
  if (Date.now() - entry.at > POSITION_TTL_MS) {
    playbackPositions.delete(filePath);
    return undefined;
  }
  return entry.time;
}

/**
 * Move the playhead. When the element reports no seekable range it silently
 * ignores `currentTime`, so restart it on a media fragment (`#t=`) instead: the
 * browser then requests that byte offset while loading.
 * @returns whether the fragment path was taken.
 */
function assignSeek(media, value, source) {
  let seekableCount = 0;
  try {
    seekableCount = media.seekable ? media.seekable.length : 0;
  } catch {
    seekableCount = 0;
  }
  if (seekableCount === 0 && media.readyState === 0 && typeof source === 'string' && source !== '') {
    media.addEventListener('loadedmetadata', () => {
      try { media.currentTime = value; } catch { /* the player's verify step reports it */ }
    }, { once: true });
    try {
      media.src = `${source.split('#')[0]}#t=${value.toFixed(3)}`;
      media.load();
    } catch {
      return false;
    }
    return true;
  }
  try {
    media.currentTime = value;
  } catch {
    return false;
  }
  return false;
}

function isAudioPath(p) {
  return AUDIO_EXTENSIONS.has(extOf(p));
}

/** Human-readable name for one of Chromium's four media error codes. */
function mediaErrorText(code, t) {
  switch (Number(code)) {
    case 1: return t('media.errorAborted');
    case 2: return t('media.errorNetwork');
    case 3: return t('media.errorDecode');
    case 4: return t('media.errorUnsupported');
    default: return t('media.errorUnknown');
  }
}

/** Describe a WAV header from the first bytes of the file: codec, channels, rate, bit depth. */
function describeWav(bytes) {
  if (bytes.length < 12) return '';
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const form = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (tag !== 'RIFF' || form !== 'WAVE') return '';
  const names = {
    1: 'PCM', 2: 'MS ADPCM', 3: 'IEEE float', 6: 'A-law', 7: 'µ-law',
    0x11: 'IMA ADPCM', 0x55: 'MP3-in-WAV', 0xfffe: 'Extensible',
  };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let info = '';
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const size = view.getUint32(offset + 4, true);
    if (id === 'fmt ' && offset + 24 <= bytes.length) {
      const formatTag = view.getUint16(offset + 8, true);
      const channels = view.getUint16(offset + 10, true);
      const sampleRate = view.getUint32(offset + 12, true);
      const bits = view.getUint16(offset + 22, true);
      const label = names[formatTag] ?? `tag 0x${formatTag.toString(16)}`;
      info = `${label} · ${channels}ch · ${sampleRate} Hz · ${bits} bit`;
    } else if (id === 'data') {
      if (info) info += ` · data ${fmtSize(size)}`;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  return info;
}

/** Ask the host route what it actually returned for this file, for the error card. */
async function probeRoute(src, ext) {
  try {
    const response = await fetch(src, {
      method: 'GET',
      headers: { Range: 'bytes=0-63' },
      credentials: 'same-origin',
      cache: 'no-store',
    });
    let bytes = new Uint8Array(0);
    try {
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch {
      bytes = new Uint8Array(0);
    }
    return {
      status: response.status,
      type: response.headers.get('content-type') ?? '',
      range: response.headers.get('content-range') ?? '',
      length: response.headers.get('content-length') ?? '',
      format: ext === 'wav' ? describeWav(bytes) : '',
    };
  } catch (error) {
    return { status: 0, type: '', length: '', format: '', failure: String(error?.message ?? error) };
  }
}

/** Inline control icons; the player never depends on the host icon set. */
function PlayerIcon(props) {
  const paths = {
    play: 'M8 5v14l11-7z',
    pause: 'M6 5h4v14H6zm8 0h4v14h-4z',
    volume: 'M3 9v6h4l5 5V4L7 9H3z',
    muted: 'M3 9v6h4l5 5V4L7 9H3zM16 9l5 6M21 9l-5 6',
    fullscreen: 'M4 4h6v2H6v4H4V4zm10 0h6v6h-2V6h-4V4zM4 14h2v4h4v2H4v-6zm14 0h2v6h-6v-2h4v-4z',
  };
  return h('svg', {
    viewBox: '0 0 24 24',
    width: 18,
    height: 18,
    'aria-hidden': true,
    style: { display: 'block', pointerEvents: 'none' },
  }, h('path', { d: paths[props.name], fill: 'currentColor', stroke: props.name === 'muted' ? 'currentColor' : 'none', strokeWidth: props.name === 'muted' ? 2 : 0 }));
}

/**
 * One player for video and audio: a plain DOM seek slider on purpose — it stays
 * draggable even where the native Chromium control bar cannot be.
 */
function MediaPlayer(props) {
  const { src, audio, subtitle, t, onError, onMeta, onSeekable, path: mediaPath } = props;
  const ref = React.useRef(null);
  const wrapRef = React.useRef(null);
  const draggingRef = React.useRef(false);
  const pendingRef = React.useRef(undefined);
  const lastRecordRef = React.useRef(0);
  const [state, setState] = React.useState({
    playing: false,
    time: 0,
    duration: 0,
    buffered: 0,
    volume: 1,
    muted: false,
    seekable: '',
    seekFailed: false,
    seekFailedReason: '',
    waiting: false,
  });
  const [cc, setCc] = React.useState(Boolean(subtitle));
  const stateRef = React.useRef(state);
  stateRef.current = state;

  const patch = React.useCallback((partial) => setState((current) => ({ ...current, ...partial })), []);

  React.useEffect(() => {
    const media = ref.current;
    if (!media) return undefined;
    const seekableText = () => {
      const seekable = media.seekable;
      if (!seekable || seekable.length === 0) return '';
      const parts = [];
      for (let index = 0; index < seekable.length && index < 3; index += 1) {
        parts.push(`${fmtTime(seekable.start(index))}–${fmtTime(seekable.end(index))}`);
      }
      return parts.join(', ');
    };
    const onLoaded = () => {
      patch({ duration: Number.isFinite(media.duration) ? media.duration : 0 });
      patch({ seekable: seekableText() });
      // Restore where the user was: a remounted body otherwise starts at 0 and
      // looks like the seek was ignored.
      const saved = recallPosition(mediaPath);
      if (saved !== undefined && Number.isFinite(media.duration) && saved < media.duration - 1.5
          && Math.abs((media.currentTime || 0) - saved) > 1.5) {
        try { media.currentTime = saved; } catch { /* the fragment path below will retry */ }
      }
      if (typeof onMeta === 'function') onMeta(media.duration || 0);
      if (typeof onSeekable === 'function') onSeekable(seekableText());
    };
    const onDurationChange = () => patch({ duration: Number.isFinite(media.duration) ? media.duration : 0 });
    const onTime = () => {
      const now = Date.now();
      if (!draggingRef.current) patch({ time: media.currentTime || 0 });
      if (now - lastRecordRef.current > 1000) {
        lastRecordRef.current = now;
        rememberPosition(mediaPath, media.currentTime || 0);
      }
    };
    const onProgress = () => {
      let end = 0;
      try {
        if (media.buffered.length > 0) end = media.buffered.end(media.buffered.length - 1);
      } catch {
        end = 0;
      }
      patch({ buffered: end });
    };
    const onPlay = () => patch({ playing: true });
    const onPause = () => patch({ playing: false });
    const onWaiting = () => patch({ waiting: true });
    const onPlaying = () => patch({ waiting: false });
    const onVolume = () => patch({ volume: media.volume, muted: media.muted });
    const onSeeking = () => patch({ seekFailed: false });
    const onSeeked = () => {
      pendingRef.current = undefined;
      rememberPosition(mediaPath, media.currentTime || 0);
      patch({ seekFailed: false });
      patch({ seekable: seekableText() });
      patch({ time: media.currentTime || 0 });
    };
    const onEnded = () => patch({ playing: false });
    const onMediaError = () => {
      const error = media.error;
      if (typeof onError === 'function') {
        onError({
          code: error ? error.code : 0,
          message: error ? error.message : '',
          networkState: media.networkState,
          readyState: media.readyState,
        });
      }
    };
    media.addEventListener('loadedmetadata', onLoaded);
    media.addEventListener('durationchange', onDurationChange);
    media.addEventListener('timeupdate', onTime);
    media.addEventListener('progress', onProgress);
    media.addEventListener('play', onPlay);
    media.addEventListener('pause', onPause);
    media.addEventListener('waiting', onWaiting);
    media.addEventListener('playing', onPlaying);
    media.addEventListener('volumechange', onVolume);
    media.addEventListener('seeking', onSeeking);
    media.addEventListener('seeked', onSeeked);
    media.addEventListener('ended', onEnded);
    media.addEventListener('error', onMediaError);
    if (subtitle) {
      const track = media.textTracks && media.textTracks[0];
      if (track) track.mode = cc ? 'showing' : 'disabled';
    }
    return () => {
      media.removeEventListener('loadedmetadata', onLoaded);
      media.removeEventListener('durationchange', onDurationChange);
      media.removeEventListener('timeupdate', onTime);
      media.removeEventListener('progress', onProgress);
      media.removeEventListener('play', onPlay);
      media.removeEventListener('pause', onPause);
      media.removeEventListener('waiting', onWaiting);
      media.removeEventListener('playing', onPlaying);
      media.removeEventListener('volumechange', onVolume);
      media.removeEventListener('seeking', onSeeking);
      media.removeEventListener('seeked', onSeeked);
      media.removeEventListener('ended', onEnded);
      media.removeEventListener('error', onMediaError);
    };
  }, [patch, onError, onMeta, onSeekable, subtitle, cc, mediaPath]);

  // A drag can end outside the slider; without this the position label freezes.
  React.useEffect(() => {
    const clear = () => { draggingRef.current = false; };
    window.addEventListener('pointerup', clear);
    window.addEventListener('pointercancel', clear);
    return () => {
      window.removeEventListener('pointerup', clear);
      window.removeEventListener('pointercancel', clear);
    };
  }, []);

  const duration = state.duration;
  const progress = duration > 0 ? Math.min(100, (state.time / duration) * 100) : 0;
  const buffered = duration > 0 ? Math.min(100, (state.buffered / duration) * 100) : 0;

  const toggle = () => {
    const media = ref.current;
    if (!media) return;
    if (media.paused) media.play().catch(() => {});
    else media.pause();
  };

  const seekTo = (value) => {
    const media = ref.current;
    if (!media || !Number.isFinite(value)) return;
    const token = { value, fastSeek: false };
    pendingRef.current = token;
    patch({ time: value, seekFailed: false });
    rememberPosition(mediaPath, value);
    assignSeek(media, value, src);

    // Verify after a real wait: a pending seek on a still-loading element needs
    // more than a second, and a false alarm is worse than a late one. A keyframe
    // seek (fastSeek) gets one retry before the UI admits defeat.
    const verify = (delay) => window.setTimeout(() => {
      if (pendingRef.current !== token) return; // a 'seeked' arrived meanwhile
      const current = ref.current;
      const target = token.value;
      if (current && Math.abs((current.currentTime || 0) - target) <= 2) return;
      if (!token.fastSeek && current && typeof current.fastSeek === 'function') {
        token.fastSeek = true;
        try { current.fastSeek(target); } catch { /* fall through to the hint */ }
        verify(2500);
        return;
      }
      const reason = stateRef.current.seekable ? 'media.seekRefused' : 'media.seekUnavailable';
      patch({ seekFailed: true, seekFailedReason: reason });
    }, delay);
    verify(4000);
  };

  const onFullscreen = () => {
    const node = wrapRef.current;
    if (!node) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (typeof node.requestFullscreen === 'function') node.requestFullscreen().catch(() => {});
  };

  const toggleCc = () => {
    const node = ref.current;
    const track = node && node.textTracks && node.textTracks[0];
    const next = !cc;
    setCc(next);
    if (track) track.mode = next ? 'showing' : 'disabled';
  };

  const onKeyDown = (event) => {
    const media = ref.current;
    if (!media) return;
    if (event.key === ' ' || event.key === 'k') {
      event.preventDefault();
      toggle();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      seekTo(Math.min(duration || media.duration || 0, media.currentTime + 5));
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      seekTo(Math.max(0, media.currentTime - 5));
    }
  };

  const media = audio
    ? h('audio', { ref, src, preload: 'metadata' },
        subtitle ? h('track', { kind: 'subtitles', src: subtitle, default: true }) : null)
    : h('video', {
        ref,
        className: 'dup-video',
        src,
        preload: 'metadata',
        playsInline: true,
        onClick: toggle,
        onDoubleClick: onFullscreen,
      },
      subtitle ? h('track', { kind: 'subtitles', src: subtitle, default: true }) : null);

  return h('div', {
    className: cx('dup-player', audio && 'is-audio'),
    ref: wrapRef,
    tabIndex: 0,
    onKeyDown,
  },
  media,
  audio ? h('div', { className: 'dup-audio-head' },
    h('span', { className: 'dup-audio-name', title: props.name }, props.name),
    duration ? h('span', { className: 'dup-chip' }, fmtTime(duration)) : null) : null,
  h('div', { className: 'dup-controls' },
    h('button', {
      type: 'button',
      className: 'dup-ctl',
      'aria-label': state.playing ? t('media.pause') : t('media.play'),
      title: state.playing ? t('media.pause') : t('media.play'),
      onClick: toggle,
    }, h(PlayerIcon, { name: state.playing ? 'pause' : 'play' })),
    h('span', { className: 'dup-time' }, `${fmtTime(state.time)} / ${duration ? fmtTime(duration) : '--:--'}`),
    h('div', { className: 'dup-seek' },
      h('div', { className: 'dup-seek-rail' },
        h('div', { className: 'dup-seek-buffer', style: { width: `${buffered}%` } }),
        h('div', { className: 'dup-seek-fill', style: { width: `${progress}%` } })),
      h('input', {
        className: 'dup-seek-input',
        type: 'range',
        min: 0,
        max: duration > 0 ? duration : 0,
        step: 'any',
        value: state.time,
        disabled: !(duration > 0),
        'aria-label': t('media.seek'),
        onPointerDown: (event) => {
          draggingRef.current = true;
          try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* capture is optional */ }
        },
        onPointerUp: (event) => {
          draggingRef.current = false;
          seekTo(Number(event.currentTarget.value));
        },
        onPointerCancel: () => { draggingRef.current = false; },
        onChange: (event) => seekTo(Number(event.currentTarget.value)),
        onInput: (event) => seekTo(Number(event.currentTarget.value)),
      })),
    h('button', {
      type: 'button',
      className: 'dup-ctl dup-ctl-mute',
      'aria-label': state.muted ? t('media.unmute') : t('media.mute'),
      title: state.muted ? t('media.unmute') : t('media.mute'),
      onClick: () => {
        const node = ref.current;
        if (!node) return;
        node.muted = !node.muted;
      },
    }, h(PlayerIcon, { name: state.muted ? 'muted' : 'volume' })),
    h('input', {
      className: 'dup-volume',
      type: 'range',
      min: 0,
      max: 1,
      step: 0.01,
      value: state.muted ? 0 : state.volume,
      'aria-label': t('media.volume'),
      onChange: (event) => {
        const node = ref.current;
        if (!node) return;
        const value = Number(event.currentTarget.value);
        node.volume = value;
        node.muted = value === 0;
      },
    }),
    h('button', {
      type: 'button',
      className: 'dup-ctl',
      'aria-label': t('media.fullscreen'),
      title: t('media.fullscreen'),
      onClick: onFullscreen,
    }, h(PlayerIcon, { name: 'fullscreen' })),
    subtitle ? h('button', {
      type: 'button',
      className: cx('dup-ctl', 'dup-ctl-cc', cc && 'is-on'),
      'aria-label': t('media.subtitle'),
      title: t('media.subtitle'),
      onClick: toggleCc,
    }, h('span', { className: 'dup-cc-label' }, 'CC')) : null),
  duration === 0 && !state.waiting ? h('div', { className: 'dup-player-hint' }, t('media.noDuration')) : null,
  state.seekFailed ? h('div', { className: 'dup-player-hint is-warn' }, t(state.seekFailedReason || 'media.seekFailed')) : null);
}

function MediaBody(props) {
  const t = makeT(props);
  const { path: filePath, resource } = useHostPath(props);
  const resourceStatus = resource?.status;
  const [error, setError] = React.useState(undefined);
  const [duration, setDuration] = React.useState(0);
  const [size, setSize] = React.useState(0);
  const [subtitle, setSubtitle] = React.useState('');
  const [seekable, setSeekable] = React.useState('');
  const [attempt, setAttempt] = React.useState(0);
  const [openState, setOpenState] = React.useState('');

  // `r` busts the browser's media cache on retry; without it a failed element
  // keeps answering from the same buffered response.
  const src = filePath
    ? routeUrl('/media', attempt === 0 ? { p: filePath } : { p: filePath, r: String(attempt) })
    : '';
  const audio = isAudioPath(filePath);

  React.useEffect(() => {
    setError(undefined);
    setOpenState('');
    setDuration(0);
    setSeekable('');
  }, [filePath, attempt]);

  /** Collect what the media element and our own route say, so the card can be specific. */
  const reportError = React.useCallback((detail) => {
    setError({ ...detail, route: undefined });
    if (!filePath) return;
    probeRoute(src, extOf(filePath)).then((route) => {
      setError((current) => (current === undefined ? current : { ...current, route }));
    });
  }, [src, filePath]);

  const openInSystem = React.useCallback(async () => {
    setOpenState(t('media.opening'));
    try {
      const response = await fetch(routeUrl('/open', {}), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: filePath }),
      });
      const body = await response.json().catch(() => undefined);
      setOpenState(response.ok ? t('media.opened') : `${t('media.openFailed')}: ${body?.error ?? response.status}`);
    } catch (failure) {
      setOpenState(`${t('media.openFailed')}: ${String(failure?.message ?? failure)}`);
    }
  }, [filePath, t]);

  React.useEffect(() => {
    if (!filePath) return undefined;
    let cancelled = false;
    fetch(routeUrl('/subtitle', { p: filePath }), { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.text() : ''))
      .then((text) => {
        if (cancelled || !text) return;
        try {
          setSubtitle(URL.createObjectURL(new Blob([text], { type: 'text/vtt' })));
        } catch {
          setSubtitle('');
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [filePath]);

  React.useEffect(() => () => {
    if (subtitle) URL.revokeObjectURL(subtitle);
  }, [subtitle]);

  React.useEffect(() => {
    if (!filePath) return undefined;
    let cancelled = false;
    fetch(routeUrl('/media', { p: filePath }), { method: 'HEAD', credentials: 'same-origin' })
      .then((response) => {
        const length = Number(response.headers.get('content-length'));
        if (!cancelled && Number.isFinite(length)) setSize(length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [filePath]);

  if (!filePath) {
    const preparing = resourceStatus === 'loading';
    return h(Notice, {
      title: preparing ? t('media.preparing') : t('media.noPath'),
      text: preparing ? '' : String(props.resourceAddress ?? ''),
    });
  }

  const name = baseName(filePath);
  const meta = [audio ? t('media.audio') : t('media.video'), size ? fmtSize(size) : '', duration ? fmtTime(duration) : ''];

  if (error) {
    const route = error.route;
    const rows = [
      [t('media.errCode'), `${mediaErrorText(error.code, t)}${error.message ? ` — ${error.message}` : ''}`],
      route === undefined
        ? [t('media.errHttp'), t('common.loading')]
        : [t('media.errHttp'), route.failure
            ? `${t('media.errProbeFailed')}: ${route.failure}`
            : `HTTP ${route.status} · ${route.type || '-'}${route.length ? ` · ${fmtSize(Number(route.length))}` : ''}`],
      route?.format ? [t('media.errAudioFormat'), route.format] : null,
      error.networkState !== undefined ? [t('media.errNetworkState'), String(error.networkState)] : null,
    ].filter(Boolean);
    return h('div', { className: 'dup-body' },
      h(MetaBar, { name, items: meta }),
      h('div', { className: 'dup-scroll' },
        h('div', { className: 'dup-notice' },
          h('div', { className: 'dup-notice-title' }, t('media.errorTitle')),
          h('div', { className: 'dup-notice-text' }, t('media.errorHint')),
          h('div', { className: 'dup-kv' }, rows.map(([label, value], index) => [
            h('span', { key: `k${index}`, className: 'dup-kv-key' }, label),
            h('span', { key: `v${index}`, className: 'dup-mono' }, value),
          ]).flat()),
          h('div', { className: 'dup-actions' },
            h('button', {
              type: 'button',
              className: 'dup-button',
              onClick: () => { setOpenState(''); setAttempt((value) => value + 1); },
            }, t('media.retry')),
            h('button', {
              type: 'button',
              className: 'dup-button',
              onClick: openInSystem,
            }, t('media.openSystem')),
            h('a', { className: 'dup-button', href: `${src}&dl=1` }, t('media.download'))),
          openState ? h('div', { className: 'dup-notice-text' }, openState) : null)));
  }

  return h('div', { className: 'dup-body' },
    h(MetaBar, {
      name,
      items: meta,
      children: [
        seekable ? h('span', { key: 'seek', className: 'dup-chip', title: t('media.seekableHint') }, `${t('media.seekable')} ${seekable}`) : null,
        subtitle ? h('span', { key: 'cc', className: 'dup-chip' }, t('media.subtitle')) : null,
      ],
    }),
    h(MediaPlayer, {
      src,
      audio,
      subtitle,
      name,
      path: filePath,
      t,
      onError: reportError,
      onMeta: (value) => setDuration(value),
      onSeekable: (value) => setSeekable(value),
    }));
}
