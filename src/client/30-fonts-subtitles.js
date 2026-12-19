/** Font specimen and subtitle timeline previews. */

function FontBody(props) {
  const t = makeT(props);
  const bytes = toBytes(props.content?.kind === 'bytes' ? props.content.data : undefined);
  const name = baseName(props.resourceAddress?.path ?? props.resourceAddress ?? '');
  const [family, setFamily] = React.useState('');
  const [failed, setFailed] = React.useState(false);
  const url = useBlobUrl(bytes, 'font/woff2');

  React.useEffect(() => {
    if (!url) return undefined;
    let cancelled = false;
    const label = `DSHPreviewFont-${Math.random().toString(36).slice(2, 9)}`;
    let face;
    try {
      face = new FontFace(label, `url(${url})`);
    } catch {
      setFailed(true);
      return undefined;
    }
    face.load().then(() => {
      if (cancelled) return;
      document.fonts.add(face);
      setFamily(label);
    }).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      try {
        document.fonts.delete(face);
      } catch {
        // ignore
      }
    };
  }, [url]);

  if (failed) {
    return h('div', { className: 'dup-body' },
      h(MetaBar, { name, items: [fmtSize(bytes.length)] }),
      h(Notice, { title: t('font.failed'), text: name },
        h(BytesDownload, { data: bytes, name, label: t('common.download') })));
  }

  const sampleSizes = [12, 14, 16, 20, 28, 40];
  return h('div', { className: 'dup-body' },
    h(MetaBar, { name, items: [fmtSize(bytes.length), family ? t('font.family') : ''] }),
    h('div', { className: 'dup-scroll' },
      h('div', { className: 'dup-font-stage', style: family ? { fontFamily: `"${family}"` } : undefined },
        h('div', { className: 'dup-font-line', style: { fontSize: 24 } }, 'The quick brown fox jumps over the lazy dog'),
        h('div', { className: 'dup-font-line', style: { fontSize: 20 } }, '深海探索者：天地玄黄，宇宙洪荒。日月盈昃，辰宿列张。'),
        h('div', { className: 'dup-font-line', style: { fontSize: 18 } }, '0123456789 · ABCDEFGHIJKLMNOPQRSTUVWXYZ · abcdefghijklmnopqrstuvwxyz'),
        h('div', { className: 'dup-font-line', style: { fontSize: 18 } }, '!@#$%^&*()_+-=[]{};:\'",.<>/?\\|`~'),
        sampleSizes.map((size) => h('div', { key: size, className: 'dup-font-line', style: { fontSize: size } },
          `${size}px — 字体样张 Aa Bb Cc 中文测试 123`)))));
}

/** Parse `.srt` and `.vtt` into cues. */
function parseSrtVtt(text) {
  const cues = [];
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const timePattern = /^\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const match = timePattern.exec(line);
    if (!match) {
      index += 1;
      continue;
    }
    const toSeconds = (h2, m, s, ms) => Number(h2) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, '0')) / 1000;
    const start = toSeconds(match[1], match[2], match[3], match[4]);
    const end = toSeconds(match[5], match[6], match[7], match[8]);
    index += 1;
    const body = [];
    while (index < lines.length && lines[index].trim() !== '' && !timePattern.test(lines[index])) {
      body.push(lines[index].replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, ''));
      index += 1;
    }
    cues.push({ start, end, text: body.join('\n').trim() });
  }
  return cues;
}

/** Parse `.ass` / `.ssa` Dialogue lines. */
function parseAss(text) {
  const cues = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let format = ['Layer', 'Start', 'End', 'Style', 'Name', 'MarginL', 'MarginR', 'MarginV', 'Effect', 'Text'];
  const toSeconds = (value) => {
    const parts = String(value).trim().split(':');
    if (parts.length !== 3) return 0;
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2].replace(',', '.'));
  };
  for (const line of lines) {
    if (/^Format\s*:/i.test(line) && /Start/i.test(line)) {
      format = line.replace(/^Format\s*:/i, '').split(',').map((part) => part.trim());
      continue;
    }
    if (!/^Dialogue\s*:/i.test(line)) continue;
    const body = line.replace(/^Dialogue\s*:/i, '');
    const parts = body.split(',');
    const at = (key) => {
      const position = format.indexOf(key);
      return position === -1 ? '' : parts[position];
    };
    const textIndex = format.indexOf('Text');
    const text = textIndex === -1 ? parts.slice(9).join(',') : parts.slice(textIndex).join(',');
    cues.push({
      start: toSeconds(at('Start')),
      end: toSeconds(at('End')),
      text: text.replace(/\{[^}]*\}/g, '').replace(/\\N/g, '\n').trim(),
    });
  }
  return cues;
}

function SubtitleBody(props) {
  const t = makeT(props);
  const text = props.content?.kind === 'text' ? String(props.content.text ?? '') : decodeText(props.content?.data);
  const name = baseName(props.resourceAddress?.path ?? props.resourceAddress ?? '');
  const [view, setView] = React.useState('timeline');
  const format = extOf(name);
  const cues = React.useMemo(() => (format === 'ass' || format === 'ssa' ? parseAss(text) : parseSrtVtt(text)), [text, format]);

  return h('div', { className: 'dup-body' },
    h(MetaBar, { name, items: [`${cues.length} ${t('subtitle.cues')}`, format.toUpperCase()] }),
    h('div', { className: 'dup-toolbar' },
      h('button', {
        type: 'button',
        className: cx('dup-toggle', view === 'timeline' && 'is-on'),
        onClick: () => setView('timeline'),
      }, t('subtitle.parsed')),
      h('button', {
        type: 'button',
        className: cx('dup-toggle', view === 'raw' && 'is-on'),
        onClick: () => setView('raw'),
      }, t('subtitle.raw'))),
    h('div', { className: 'dup-scroll' },
      view === 'raw'
        ? h('pre', { className: 'dup-pre' }, text)
        : cues.length === 0
          ? h(Notice, { title: t('subtitle.empty'), text: '' })
          : h('div', { className: 'dup-cues' },
              cues.map((cue, index) => h('div', { key: index, className: 'dup-cue' },
                h('span', { className: 'dup-cue-time' }, `${fmtTime(cue.start)} → ${fmtTime(cue.end)}`),
                h('span', { className: 'dup-mono', style: { whiteSpace: 'pre-wrap' } }, cue.text))))));
}
