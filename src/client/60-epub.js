/** EPUB preview: unzip in the page, follow container.xml → OPF → spine, render chapters as text. */

function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–');
}

/** Turn one XHTML document into readable text, keeping block boundaries. */
function htmlToText(html) {
  const withoutHead = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<head[\s\S]*?<\/head>/gi, '');
  const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(withoutHead);
  const body = bodyMatch ? bodyMatch[1] : withoutHead;
  return decodeEntities(
    body
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|section)>/gi, '\n\n')
      .replace(/<h[1-6][^>]*>/gi, '\n\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function joinPath(base, relative) {
  if (!base) return relative;
  if (/^([a-z]+:)?\//i.test(relative)) return relative.replace(/^[a-z]+:\/+/i, '');
  const parts = `${base}/${relative}`.split('/');
  const stack = [];
  for (const part of parts) {
    if (part === '' || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

async function readEpub(bytes) {
  const entries = readZip(bytes);
  const byName = new Map(entries.filter((entry) => !entry.directory).map((entry) => [entry.name.toLowerCase(), entry]));
  const find = (name) => byName.get(name.toLowerCase());
  const container = find('META-INF/container.xml');
  if (!container) throw new Error('epub: META-INF/container.xml missing');
  const containerXml = new TextDecoder('utf-8').decode(await container.open());
  const rootMatch = /full-path="([^"]+)"/i.exec(containerXml);
  if (!rootMatch) throw new Error('epub: rootfile missing');
  const opfPath = rootMatch[1];
  const opfEntry = find(opfPath);
  if (!opfEntry) throw new Error(`epub: ${opfPath} missing`);
  const opfText = new TextDecoder('utf-8').decode(await opfEntry.open());
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';

  const manifest = new Map();
  const itemPattern = /<item\b([^>]*)\/?>/gi;
  let item;
  while ((item = itemPattern.exec(opfText)) !== null) {
    const attrs = item[1];
    const id = /id="([^"]*)"/i.exec(attrs)?.[1];
    const href = /href="([^"]*)"/i.exec(attrs)?.[1];
    const type = /media-type="([^"]*)"/i.exec(attrs)?.[1] ?? '';
    if (id && href) manifest.set(id, { href: joinPath(base, href), type });
  }

  const chapters = [];
  const spinePattern = /<itemref\b([^>]*)\/?>/gi;
  let spine;
  while ((spine = spinePattern.exec(opfText)) !== null) {
    const idref = /idref="([^"]*)"/i.exec(spine[1])?.[1];
    if (!idref) continue;
    const item = manifest.get(idref);
    if (!item) continue;
    if (!/x?html/i.test(item.type) && !/\.x?html?$/i.test(item.href)) continue;
    const entry = find(item.href);
    if (!entry) continue;
    chapters.push({ href: item.href, entry });
  }
  if (chapters.length === 0) {
    for (const [id, item] of manifest) {
      if (!/x?html/i.test(item.type)) continue;
      const entry = find(item.href);
      if (entry) chapters.push({ href: item.href, entry });
    }
  }

  const toc = find('toc.ncx') ?? find(joinPath(base, 'toc.ncx'));
  let titles = [];
  if (toc) {
    try {
      const ncx = new TextDecoder('utf-8').decode(await toc.open());
      const titlePattern = /<text>([\s\S]*?)<\/text>/gi;
      let match;
      while ((match = titlePattern.exec(ncx)) !== null) titles.push(decodeEntities(match[1].trim()));
    } catch {
      titles = [];
    }
  }

  const loaded = [];
  for (let index = 0; index < chapters.length; index += 1) {
    const chapter = chapters[index];
    let html = '';
    try {
      html = new TextDecoder('utf-8').decode(await chapter.entry.open());
    } catch {
      continue;
    }
    const text = htmlToText(html);
    if (!text) continue;
    const heading = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html);
    const title = titles[index] || (heading ? decodeEntities(heading[1].replace(/<[^>]+>/g, '')).trim() : '') || `${chapter.href.split('/').pop()}`;
    loaded.push({ title, text });
  }
  return loaded;
}

function EpubBody(props) {
  const t = makeT(props);
  const bytes = toBytes(props.content?.kind === 'bytes' ? props.content.data : undefined);
  const name = baseName(props.resourceAddress?.path ?? props.resourceAddress ?? '');
  const [state, setState] = React.useState({ phase: 'loading' });
  const [active, setActive] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    readEpub(bytes)
      .then((chapters) => {
        if (!cancelled) setState({ phase: 'ready', chapters });
      })
      .catch((error) => {
        if (!cancelled) setState({ phase: 'failed', message: String(error?.message ?? error) });
      });
    return () => {
      cancelled = true;
    };
  }, [bytes]);

  const header = h(MetaBar, { name, items: state.phase === 'ready' ? [`${state.chapters.length} ${t('epub.chapter')}`, fmtSize(bytes.length)] : [fmtSize(bytes.length)] });

  if (state.phase === 'loading') return h('div', { className: 'dup-body' }, header, h('div', { className: 'dup-center' }, t('common.loading')));
  if (state.phase === 'failed') {
    return h('div', { className: 'dup-body' }, header,
      h(Notice, { title: t('epub.failed'), text: state.message },
        h(BytesDownload, { data: bytes, name, label: t('common.download') })));
  }
  if (state.chapters.length === 0) return h('div', { className: 'dup-body' }, header, h(Notice, { title: t('archive.empty'), text: '' }));

  const chapter = state.chapters[Math.min(active, state.chapters.length - 1)];
  return h('div', { className: 'dup-body' },
    header,
    h('div', { className: 'dup-tabs' },
      state.chapters.map((entry, index) => h('button', {
        key: index,
        type: 'button',
        className: cx('dup-tab', index === active && 'is-on'),
        title: entry.title,
        onClick: () => setActive(index),
      }, `${index + 1}. ${entry.title}`))),
    h('div', { className: 'dup-scroll' },
      h('div', { className: 'dup-epub-text' }, chapter.text)));
}
