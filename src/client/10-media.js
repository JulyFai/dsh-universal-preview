/** Video / audio preview that streams through the host route, so long files never load into memory. */

const AUDIO_EXTENSIONS = new Set([
  'mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'weba', 'wma', 'aiff', 'aif', 'amr', 'mka',
]);

function isAudioPath(p) {
  return AUDIO_EXTENSIONS.has(extOf(p));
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
  const { src, audio, subtitle, t, onError, onMeta, onSeekable } = props;
  const ref = React.useRef(null);
  const wrapRef = React.useRef(null);
  const draggingRef = React.useRef(false);
  const [state, setState] = React.useState({
    playing: false,
    time: 0,
    duration: 0,
    buffered: 0,
    volume: 1,
    muted: false,
    seekable: '',
    seekFailed: false,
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
      if (typeof onMeta === 'function') onMeta(media.duration || 0);
      if (typeof onSeekable === 'function') onSeekable(seekableText());
    };
    const onDurationChange = () => patch({ duration: Number.isFinite(media.duration) ? media.duration : 0 });
    const onTime = () => {
      if (draggingRef.current) return;
      patch({ time: media.currentTime || 0 });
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
      patch({ seekFailed: false });
      patch({ seekable: seekableText() });
    };
    const onEnded = () => patch({ playing: false });
    const onMediaError = () => {
      const code = media.error ? media.error.code : 0;
      if (typeof onError === 'function') onError(code);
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
  }, [patch, onError, onMeta, onSeekable, subtitle, cc]);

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
    patch({ time: value, seekFailed: false });
    media.currentTime = value;
    const expected = value;
    window.setTimeout(() => {
      const current = ref.current;
      if (current && Math.abs(current.currentTime - expected) > 1.5) {
        patch({ seekFailed: true });
      }
    }, 1200);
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
        onPointerDown: () => { draggingRef.current = true; },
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
  state.seekFailed ? h('div', { className: 'dup-player-hint is-warn' }, t('media.seekFailed')) : null);
}

function MediaBody(props) {
  const t = makeT(props);
  const { path: filePath, resource } = useHostPath(props);
  const resourceStatus = resource?.status;
  const [error, setError] = React.useState(false);
  const [duration, setDuration] = React.useState(0);
  const [size, setSize] = React.useState(0);
  const [subtitle, setSubtitle] = React.useState('');
  const [seekable, setSeekable] = React.useState('');

  const src = filePath ? routeUrl('/media', { p: filePath }) : '';
  const audio = isAudioPath(filePath);

  React.useEffect(() => {
    setError(false);
    setDuration(0);
    setSeekable('');
  }, [filePath]);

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
    return h('div', { className: 'dup-body' },
      h(MetaBar, { name, items: meta }),
      h(Notice, { title: t('media.error'), text: t('media.errorHint') },
        h('a', { className: 'dup-button', href: `${src}&dl=1` }, t('media.download'))));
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
      t,
      onError: () => setError(true),
      onMeta: (value) => setDuration(value),
      onSeekable: (value) => setSeekable(value),
    }));
}
