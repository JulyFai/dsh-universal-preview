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
.dup-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 14px; }
.dup-actions .dup-button { margin-top: 0; }
.dup-chip { padding: 1px 6px; border-radius: 99px; border: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.3)); font-size: 11px; color: var(--dsw-text-secondary, #888); white-space: nowrap; }
.dup-center { display: flex; align-items: center; justify-content: center; height: 100%; color: var(--dsw-text-secondary, #888); }

/* ---- media player ---- */
.dup-player { position: relative; flex: 1 1 auto; min-height: 240px; display: flex; flex-direction: column; background: #000; outline: none; overflow: hidden; }
.dup-player.is-audio { background: var(--dsw-surface-raised, rgba(128,128,128,.06)); padding: 14px 16px; gap: 10px; justify-content: center; min-height: 150px; }
.dup-player:focus-visible { box-shadow: inset 0 0 0 2px var(--dsw-accent, #4d6bfe); }
.dup-video { flex: 1 1 auto; min-height: 0; width: 100%; height: 100%; object-fit: contain; background: #000; }
.dup-audio-head { display: flex; align-items: center; gap: 8px; font-weight: 600; min-width: 0; }
.dup-audio-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dup-controls { position: absolute; left: 8px; right: 8px; bottom: 8px; display: flex; align-items: center; gap: 6px; padding: 5px 7px; border-radius: 10px; background: rgba(8,10,16,.78); color: #fff; backdrop-filter: blur(6px); }
.dup-player.is-audio .dup-controls { position: static; left: auto; right: auto; bottom: auto; background: var(--dsw-surface-base, rgba(128,128,128,.08)); color: inherit; padding: 4px 0; backdrop-filter: none; }
.dup-ctl { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; flex: none; border: 0; border-radius: 6px; background: transparent; color: inherit; cursor: pointer; }
.dup-ctl:hover { background: rgba(128,128,128,.28); }
.dup-ctl.is-on { color: var(--dsw-accent, #4d6bfe); background: rgba(77,107,254,.18); }
.dup-cc-label { font-size: 10px; font-weight: 700; letter-spacing: .4px; line-height: 1; }
.dup-time { font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap; color: rgba(255,255,255,.86); }
.dup-player.is-audio .dup-time { color: var(--dsw-text-secondary, #888); }
.dup-seek { position: relative; flex: 1 1 auto; min-width: 48px; height: 20px; display: flex; align-items: center; }
.dup-seek-rail { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-50%); height: 4px; border-radius: 99px; background: rgba(255,255,255,.22); overflow: hidden; pointer-events: none; }
.dup-player.is-audio .dup-seek-rail { background: rgba(128,128,128,.28); }
.dup-seek-buffer { position: absolute; left: 0; top: 0; bottom: 0; background: rgba(255,255,255,.3); }
.dup-player.is-audio .dup-seek-buffer { background: rgba(128,128,128,.4); }
.dup-seek-fill { position: absolute; left: 0; top: 0; bottom: 0; background: var(--dsw-accent, #4d6bfe); }
.dup-seek-input { -webkit-appearance: none; appearance: none; position: relative; width: 100%; height: 20px; margin: 0; background: transparent; cursor: pointer; }
.dup-seek-input:disabled { cursor: default; }
.dup-seek-input::-webkit-slider-runnable-track { height: 20px; background: transparent; }
.dup-seek-input::-webkit-slider-thumb { -webkit-appearance: none; width: 12px; height: 12px; border-radius: 50%; background: #fff; border: 2px solid var(--dsw-accent, #4d6bfe); box-shadow: 0 1px 3px rgba(0,0,0,.45); }
.dup-seek-input:focus-visible { outline: none; }
.dup-seek-input:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 3px rgba(77,107,254,.45); }
.dup-volume { -webkit-appearance: none; appearance: none; width: 64px; flex: 0 1 64px; min-width: 0; height: 16px; margin: 0; background: transparent; cursor: pointer; }
.dup-volume::-webkit-slider-runnable-track { height: 3px; border-radius: 99px; background: rgba(255,255,255,.35); }
.dup-player.is-audio .dup-volume::-webkit-slider-runnable-track { background: rgba(128,128,128,.45); }
.dup-volume::-webkit-slider-thumb { -webkit-appearance: none; width: 10px; height: 10px; margin-top: -3.5px; border-radius: 50%; background: #fff; }
.dup-player-hint { position: absolute; left: 12px; bottom: 46px; max-width: calc(100% - 24px); font-size: 11px; line-height: 1.5; color: rgba(255,255,255,.85); background: rgba(0,0,0,.6); padding: 3px 8px; border-radius: 6px; }
.dup-player.is-audio .dup-player-hint { position: static; color: var(--dsw-text-secondary, #888); background: transparent; padding: 0; max-width: none; }
.dup-player-hint.is-warn { color: #ffcf70; }

/* ---- archives / text ---- */
.dup-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.dup-table th, .dup-table td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.16)); vertical-align: top; }
.dup-table th { color: var(--dsw-text-secondary, #888); font-weight: 500; position: sticky; top: 0; background: var(--dsw-surface-base, transparent); }
.dup-row { cursor: pointer; }
.dup-row:hover { background: var(--dsw-surface-hover, rgba(128,128,128,.1)); }
.dup-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; white-space: pre-wrap; word-break: break-all; }
.dup-pre { margin: 0; padding: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; white-space: pre-wrap; word-break: break-word; }
.dup-breadcrumb { padding: 6px 10px; display: flex; gap: 8px; align-items: center; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.2)); }
.dup-link { color: var(--dsw-accent, #4d6bfe); cursor: pointer; background: none; border: 0; padding: 0; font-size: inherit; }
.dup-toolbar { display: flex; gap: 8px; align-items: center; padding: 6px 10px; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.2)); flex-wrap: wrap; }
.dup-toggle { padding: 3px 10px; border-radius: 6px; border: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.3)); background: transparent; color: inherit; cursor: pointer; font-size: 12px; }
.dup-toggle.is-on { border-color: var(--dsw-accent, #4d6bfe); color: var(--dsw-accent, #4d6bfe); }

/* ---- fonts / subtitles ---- */
.dup-font-stage { padding: 16px; display: flex; flex-direction: column; gap: 18px; }
.dup-font-line { line-height: 1.35; word-break: break-word; }
.dup-cues { display: flex; flex-direction: column; }
.dup-cue { display: grid; grid-template-columns: 92px 1fr; gap: 10px; padding: 6px 10px; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.14)); }
.dup-cue-time { color: var(--dsw-text-secondary, #888); font-variant-numeric: tabular-nums; font-size: 12px; }

/* ---- 3D models ---- */
.dup-canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; background: var(--dsw-surface-sunken, #111); }
.dup-canvas:active { cursor: grabbing; }
.dup-model-wrap { flex: 1 1 auto; min-height: 220px; position: relative; }

/* ---- formats / epub ---- */
.dup-kv { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; padding: 10px; font-size: 12px; }
.dup-hexdump { padding: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; white-space: pre; overflow: auto; }
.dup-tabs { display: flex; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--dsw-border-subtle, rgba(128,128,128,.2)); flex-wrap: wrap; }
.dup-tab { padding: 3px 8px; border-radius: 6px; border: 1px solid transparent; background: transparent; color: inherit; cursor: pointer; font-size: 12px; max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dup-tab.is-on { border-color: var(--dsw-border-strong, rgba(128,128,128,.4)); background: var(--dsw-surface-hover, rgba(128,128,128,.12)); }
.dup-epub-text { padding: 14px 18px; line-height: 1.75; font-size: 14px; max-width: 760px; margin: 0 auto; }
.dup-epub-text h1, .dup-epub-text h2, .dup-epub-text h3 { line-height: 1.35; }
`;
