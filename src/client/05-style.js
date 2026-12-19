/** Stylesheet injected once per page; all colors come from DSH theme tokens with sane fallbacks. */
const STYLE = `
.dup-body { display: flex; flex-direction: column; height: 100%; min-height: 320px; color: var(--dsw-text-primary, inherit); font-size: 13px; }
.dup-metabar { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.2)); flex: 0 0 auto; overflow: hidden; }
.dup-metabar-name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dup-metabar-item { color: var(--dsw-text-secondary, #888); white-space: nowrap; font-variant-numeric: tabular-nums; }
.dup-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; }
.dup-pad { padding: 10px; }
.dup-notice { margin: 16px; padding: 16px; border: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.25)); border-radius: 10px; background: var(--dsw-surface-raised, rgba(128,128,128,.06)); }
.dup-notice-title { font-weight: 600; margin-bottom: 6px; }
.dup-notice-text { color: var(--dsw-text-secondary, #888); line-height: 1.6; }
.dup-button { display: inline-block; margin-top: 10px; padding: 5px 12px; border-radius: 7px; border: 1px solid var(--dsw-border-strong, rgba(128,128,128,.4)); background: var(--dsw-surface-base, transparent); color: inherit; text-decoration: none; font-size: 12px; cursor: pointer; }
.dup-button:hover { background: var(--dsw-surface-hover, rgba(128,128,128,.12)); }
.dup-chip { padding: 1px 6px; border-radius: 99px; border: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.3)); font-size: 11px; color: var(--dsw-text-secondary, #888); }
.dup-media-wrap { flex: 1 1 auto; min-height: 240px; max-height: 70vh; display: flex; align-items: center; justify-content: center; background: #000; }
.dup-media-wrap.is-audio { background: var(--dsw-surface-raised, rgba(128,128,128,.06)); padding: 16px; }
.dup-video { width: 100%; height: 100%; max-height: 100%; object-fit: contain; background: #000; }
.dup-audio { width: 100%; }
.dup-audio-card { width: 100%; max-width: 560px; display: flex; flex-direction: column; gap: 12px; padding: 16px; border-radius: 12px; border: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.25)); background: var(--dsw-surface-base, rgba(128,128,128,.04)); }
.dup-audio-title { display: flex; align-items: center; gap: 8px; font-weight: 600; overflow: hidden; }
.dup-audio-title span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dup-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.dup-table th, .dup-table td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.16)); vertical-align: top; }
.dup-table th { color: var(--dsw-text-secondary, #888); font-weight: 500; position: sticky; top: 0; background: var(--dsw-surface-base, transparent); }
.dup-row { cursor: pointer; }
.dup-row:hover { background: var(--dsw-surface-hover, rgba(128,128,128,.1)); }
.dup-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; white-space: pre-wrap; word-break: break-all; }
.dup-pre { margin: 0; padding: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; white-space: pre-wrap; word-break: break-word; }
.dup-pre-wrap { overflow: auto; }
.dup-breadcrumb { padding: 6px 10px; display: flex; gap: 8px; align-items: center; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.2)); }
.dup-link { color: var(--dsw-accent, #4d6bfe); cursor: pointer; background: none; border: 0; padding: 0; font-size: inherit; }
.dup-font-stage { padding: 16px; display: flex; flex-direction: column; gap: 18px; }
.dup-font-line { line-height: 1.35; word-break: break-word; }
.dup-font-meta { color: var(--dsw-text-secondary, #888); font-size: 12px; }
.dup-cues { display: flex; flex-direction: column; }
.dup-cue { display: grid; grid-template-columns: 92px 1fr; gap: 10px; padding: 6px 10px; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.14)); }
.dup-cue-time { color: var(--dsw-text-secondary, #888); font-variant-numeric: tabular-nums; font-size: 12px; }
.dup-toolbar { display: flex; gap: 8px; align-items: center; padding: 6px 10px; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.2)); flex-wrap: wrap; }
.dup-toggle { padding: 3px 10px; border-radius: 6px; border: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.3)); background: transparent; color: inherit; cursor: pointer; font-size: 12px; }
.dup-toggle.is-on { border-color: var(--dsw-accent, #4d6bfe); color: var(--dsw-accent, #4d6bfe); }
.dup-canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; background: var(--dsw-surface-sunken, #111); }
.dup-canvas:active { cursor: grabbing; }
.dup-model-wrap { flex: 1 1 auto; min-height: 220px; position: relative; }
.dup-kv { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; padding: 10px; font-size: 12px; }
.dup-kv-key { color: var(--dsw-text-secondary, #888); }
.dup-hexdump { padding: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; white-space: pre; overflow: auto; }
.dup-tabs { display: flex; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.2)); flex-wrap: wrap; }
.dup-tab { padding: 3px 8px; border-radius: 6px; border: 1px solid transparent; background: transparent; color: inherit; cursor: pointer; font-size: 12px; max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dup-tab.is-on { border-color: var(--dsw-border-strong, rgba(128,128,128,.4)); background: var(--dsw-surface-hover, rgba(128,128,128,.12)); }
.dup-epub-text { padding: 14px 18px; line-height: 1.75; font-size: 14px; max-width: 760px; margin: 0 auto; }
.dup-epub-text h1, .dup-epub-text h2, .dup-epub-text h3 { line-height: 1.35; }
.dup-center { display: flex; align-items: center; justify-content: center; height: 100%; color: var(--dsw-text-secondary, #888); }
`;
