/** Preview definitions and the client plugin entry point. */

const PREVIEWS = [
  {
    id: 'dsh-universal-preview/media',
    titleKey: 'media.video',
    loading: 'renderer',
    extensions: [
      'mp4', 'm4v', 'mov', 'webm', 'ogv', 'mkv', '3gp', 'avi', 'wmv', 'flv',
      'mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'weba', 'wma', 'aiff', 'aif', 'amr', 'mka',
    ],
    binary: true,
    body: MediaBody,
  },
  {
    id: 'dsh-universal-preview/archive',
    titleKey: 'archive.title',
    loading: 'bytes-complete',
    extensions: ['zip', 'jar', 'war', 'apk', 'tar', 'tgz', 'gz', 'tar.gz', '7z', 'rar', 'xz', 'bz2', 'zst', 'lz4'],
    binary: true,
    body: ArchiveBody,
  },
  {
    id: 'dsh-universal-preview/font',
    titleKey: 'font.title',
    loading: 'bytes-complete',
    extensions: ['ttf', 'otf', 'ttc', 'woff', 'woff2'],
    binary: true,
    body: FontBody,
  },
  {
    id: 'dsh-universal-preview/subtitle',
    titleKey: 'subtitle.title',
    loading: 'bytes-complete',
    extensions: ['srt', 'vtt', 'ass', 'ssa'],
    binary: false,
    body: SubtitleBody,
  },
  {
    id: 'dsh-universal-preview/model',
    titleKey: 'model.title',
    loading: 'bytes-complete',
    extensions: ['stl', 'obj', 'ply', 'glb', 'gltf'],
    binary: true,
    body: ModelBody,
  },
  {
    id: 'dsh-universal-preview/toml',
    titleKey: 'toml.title',
    loading: 'bytes-complete',
    extensions: ['toml'],
    binary: false,
    body: TomlBody,
  },
  {
    id: 'dsh-universal-preview/hex',
    titleKey: 'hex.title',
    loading: 'bytes-complete',
    extensions: ['hex'],
    binary: false,
    body: HexBody,
  },
  {
    id: 'dsh-universal-preview/image',
    titleKey: 'image.title',
    loading: 'renderer',
    extensions: ['avif', 'heic', 'heif', 'tif', 'tiff', 'jxl'],
    binary: true,
    body: ImageBody,
  },
  {
    id: 'dsh-universal-preview/epub',
    titleKey: 'epub.title',
    loading: 'bytes-complete',
    extensions: ['epub'],
    binary: true,
    body: EpubBody,
  },
];

/** Append the stylesheet once per page. */
function installStyle() {
  if (typeof document === 'undefined' || !document.head) return undefined;
  try {
    if (typeof document.querySelector === 'function' && document.querySelector('style[data-dsh-universal-preview]')) return undefined;
    const style = document.createElement('style');
    style.dataset.dshUniversalPreview = '';
    style.textContent = STYLE;
    document.head.appendChild(style);
    return () => style.remove();
  } catch {
    return undefined;
  }
}

/**
 * Register every definition plus its keyed body inside the child scope that owns
 * `documentPreviews` and `locale`.
 * @param scope - client context with both services present.
 */
function registerPreviews(scope) {
  const t = typeof scope.locale?.bind === 'function' ? scope.locale.bind(NS) : undefined;
  try {
    scope.effect(() => scope.locale.register(NS, { zh: ZH, en: EN }), 'dsh-universal-preview: dictionaries');
  } catch {
    // A dictionary registration failure only costs localized strings.
  }
  for (const preview of PREVIEWS) {
    const metadata = {
      id: preview.id,
      extensions: preview.extensions,
      priority: 'plugin',
      title: () => (t ? t(preview.titleKey) : ZH[preview.titleKey]),
      loading: preview.loading,
      wrap: false,
    };
    if (preview.binary) metadata.binaryExtensions = preview.extensions;
    scope.effect(() => scope.documentPreviews.register(metadata), `dsh-universal-preview: preview ${preview.id}`);
    scope.effect(
      () => scope.slots.inject('sidebar.right.tab.document', () => scope.slots.register(
        { name: 'sidebar.right.tab.document', key: preview.id, locale: NS },
        preview.body,
      )),
      `dsh-universal-preview: body ${preview.id}`,
    );
  }
}

/** @param ctx - client context; `slots` is required, the preview services are optional. */
function apply(ctx) {
  try {
    ctx.effect(() => installStyle(), 'dsh-universal-preview: styles');
  } catch {
    // never take the page boot down for a stylesheet
  }
  const run = (scope) => {
    try {
      registerPreviews(scope);
    } catch (error) {
      console.error('[dsh-universal-preview] registration failed:', error);
    }
  };
  try {
    if (typeof ctx.inject === 'function') ctx.inject(['documentPreviews', 'locale'], (child) => run(child));
    else run(ctx);
  } catch (error) {
    console.error('[dsh-universal-preview] service wait failed:', error);
  }
}

const inject = ['slots'];
