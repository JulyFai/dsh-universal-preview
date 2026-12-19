/** Video / audio preview that streams through the host route, so long files never load into memory. */

const AUDIO_EXTENSIONS = new Set([
  'mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'weba', 'wma', 'aiff', 'aif', 'amr', 'mka',
]);

function isAudioPath(p) {
  return AUDIO_EXTENSIONS.has(extOf(p));
}

function MediaBody(props) {
  const t = makeT(props);
  const { path: filePath, resource } = useHostPath(props);
  const resourceStatus = resource?.status;
  const [error, setError] = React.useState(false);
  const [duration, setDuration] = React.useState(0);
  const [size, setSize] = React.useState(0);
  const [subtitle, setSubtitle] = React.useState('');

  const src = filePath ? routeUrl('/media', { p: filePath }) : '';
  const audio = isAudioPath(filePath);

  React.useEffect(() => {
    setError(false);
    setDuration(0);
    setSubtitle('');
    if (!filePath || audio === false) return undefined;
    return undefined;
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
    fetch(src, { method: 'HEAD', credentials: 'same-origin' })
      .then((response) => {
        const length = Number(response.headers.get('content-length'));
        if (!cancelled && Number.isFinite(length)) setSize(length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [src, filePath]);

  if (!filePath) {
    const preparing = resourceStatus === 'loading';
    return h(Notice, {
      title: preparing ? t('media.preparing') : t('media.noPath'),
      text: preparing ? '' : String(props.resourceAddress ?? ''),
    });
  }

  const name = baseName(filePath);
  const meta = [audio ? t('media.audio') : t('media.video'), size ? fmtSize(size) : '', duration ? fmtTime(duration) : ''];
  const onMeta = (event) => {
    const value = Number(event?.currentTarget?.duration);
    if (Number.isFinite(value)) setDuration(value);
  };

  if (error) {
    return h('div', { className: 'dup-body' },
      h(MetaBar, { name, items: meta }),
      h(Notice, { title: t('media.error'), text: t('media.errorHint') },
        h('a', { className: 'dup-button', href: `${src}&dl=1` }, t('media.download'))));
  }

  if (audio) {
    return h('div', { className: 'dup-body' },
      h(MetaBar, { name, items: meta, children: subtitle ? h('span', { className: 'dup-chip' }, t('media.subtitle')) : null }),
      h('div', { className: 'dup-scroll' },
        h('div', { className: 'dup-media-wrap is-audio' },
          h('div', { className: 'dup-audio-card' },
            h('div', { className: 'dup-audio-title' },
              h('span', { title: name }, name),
              duration ? h('span', { className: 'dup-chip' }, fmtTime(duration)) : null),
            h('audio', {
              className: 'dup-audio',
              src,
              controls: true,
              preload: 'metadata',
              onLoadedMetadata: onMeta,
              onError: () => setError(true),
            },
            subtitle ? h('track', { kind: 'subtitles', src: subtitle, default: true }) : null)))));
  }

  return h('div', { className: 'dup-body' },
    h(MetaBar, { name, items: meta, children: subtitle ? h('span', { className: 'dup-chip' }, t('media.subtitle')) : null }),
    h('div', { className: 'dup-media-wrap' },
      h('video', {
        className: 'dup-video',
        src,
        controls: true,
        preload: 'metadata',
        playsInline: true,
        onLoadedMetadata: onMeta,
        onError: () => setError(true),
      },
      subtitle ? h('track', { kind: 'subtitles', src: subtitle, default: true }) : null)),
    h('div', { className: 'dup-toolbar' },
      h('span', { className: 'dup-metabar-item' }, pathOfAddress(props.resourceAddress) || ''),
      h('a', { className: 'dup-button', href: `${src}&dl=1` }, t('media.download'))));
}
