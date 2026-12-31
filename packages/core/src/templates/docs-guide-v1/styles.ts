/**
 * Editorial Documentation Design System for docs-guide@v1.
 * Inherited from Agent-Ready Test Cases v9:
 * warm-paper (#fdfcfb) / warm-charcoal (#171612), 0px architectural 1px hairlines,
 * 6 calibrated accents, 3-column aligned grid, .fm animated flow, .ba-grid, .tabs,
 * .kpi-grid, .calm sticky DoD gate, and weighted ⌘K command palette.
 */
export const DOCS_GUIDE_V1_STYLES = `:root {
  color-scheme: light;
  --bg: #fdfcfb;
  --paper: #ffffff;
  --wash: #f6f4f1;
  --wash-strong: #eeece9;
  --selected-bg: #eeece9;
  --ink: #111111;
  --ink-rgb: 17, 17, 17;
  --on-ink: #ffffff;
  --muted: #66635d;
  --muted-2: #706c64;
  --line: #e9e7e4;
  --line-strong: #ccc9c5;
  --line-control: #898681;
  --shadow-rgb: 17, 17, 17;

  --action: #111111;
  --action-hover: #323232;
  --action-on: #ffffff;
  --action-tint: #f0eeea;
  --action-line: #ccc9c5;

  --success: #15803d;
  --success-bg: #f5fbf6;
  --success-tint: #eaf6ec;
  --success-line: #c7e6cc;
  --success-strong: #15803d;

  --warning: #b45309;
  --warning-bg: #fef8f4;
  --warning-tint: #fff0e9;
  --warning-line: #fad3bf;

  --danger: #b42318;
  --danger-bg: #fef7f6;
  --danger-tint: #feeeec;
  --danger-line: #fed0c8;

  --info: #1d4ed8;
  --info-bg: #f5f8ff;
  --info-tint: #eaf0ff;
  --info-line: #c7d7fe;

  --font-body: "Avenir Next", "Inter", "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif;
  --font-title: var(--font-body);
  --font-mono: "JetBrains Mono", ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Liberation Mono", "PingFang SC", monospace;

  --text-2xs: 11px;
  --text-xs: 12px;
  --text-sm: 13px;
  --text-base: 14px;
  --text-md: 15px;
  --text-lg: 17px;
  --text-xl: 20px;
  --text-xxl: 26px;
  --text-display: 30px;

  --weight-regular: 400;
  --weight-medium: 500;
  --weight-strong: 600;

  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;

  --site-nav-w: 236px;
  --site-toc-w: 224px;
  --topbar-h: 56px;

  --r-xs: 0px;
  --r-sm: 4px;

  --calm-ease: cubic-bezier(.45, 0, .25, 1);
  --ease-out: cubic-bezier(.25, 1, .5, 1);
  --z-sticky: 10;
  --z-dock: 30;
  --z-dialog: 60;
  --z-popover: 80;
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #171612;
  --paper: #201f1a;
  --wash: #2a2822;
  --wash-strong: #312f28;
  --selected-bg: #38362e;
  --ink: #f3f0ea;
  --ink-rgb: 243, 240, 234;
  --on-ink: #171612;
  --muted: #b5afa2;
  --muted-2: #948d80;
  --line: #34322b;
  --line-strong: #4c483f;
  --line-control: #807a6e;
  --shadow-rgb: 0, 0, 0;

  --action: #e4dfd5;
  --action-hover: #f3f0ea;
  --action-on: #171612;
  --action-tint: #2d2b24;
  --action-line: #545047;

  --success: #7cc48a;
  --success-bg: #161e18;
  --success-tint: #1c2a1f;
  --success-line: #28452f;
  --success-strong: #46a35e;

  --warning: #e8a95a;
  --warning-bg: #221a14;
  --warning-tint: #312317;
  --warning-line: #52361f;

  --danger: #ec7a6d;
  --danger-bg: #271715;
  --danger-tint: #3a1c18;
  --danger-line: #622922;

  --info: #8bb4ff;
  --info-bg: #151b26;
  --info-tint: #1c2536;
  --info-line: #2d3e5e;
}

:root[data-accent="cobalt"] { --action: #1d4ed8; --action-hover: #1e40af; --action-on: #fff; --action-tint: #eef3ff; --action-line: #b9cdfc; }
:root[data-theme="dark"][data-accent="cobalt"] { --action: #60a5fa; --action-hover: #93c5fd; --action-on: #0f172a; --action-tint: #1a2438; --action-line: #2d436b; }
:root[data-accent="emerald"] { --action: #15803d; --action-hover: #166534; --action-on: #fff; --action-tint: #eaf6ec; --action-line: #b7dfc0; }
:root[data-theme="dark"][data-accent="emerald"] { --action: #5dc276; --action-hover: #86d99a; --action-on: #0c1f12; --action-tint: #182a1d; --action-line: #294d33; }
:root[data-accent="amber"] { --action: #b45309; --action-hover: #92400e; --action-on: #fff; --action-tint: #fff1e6; --action-line: #f3c8a6; }
:root[data-theme="dark"][data-accent="amber"] { --action: #f0ab58; --action-hover: #f7c583; --action-on: #211509; --action-tint: #2e2216; --action-line: #573e24; }
:root[data-accent="rose"] { --action: #be123c; --action-hover: #9f1239; --action-on: #fff; --action-tint: #fff0f3; --action-line: #f6beca; }
:root[data-theme="dark"][data-accent="rose"] { --action: #fb7185; --action-hover: #fda4af; --action-on: #240c13; --action-tint: #331920; --action-line: #612938; }
:root[data-accent="violet"] { --action: #6d28d9; --action-hover: #5b21b6; --action-on: #fff; --action-tint: #f4f0ff; --action-line: #d4c4fc; }
:root[data-theme="dark"][data-accent="violet"] { --action: #a78bfa; --action-hover: #c4b5fd; --action-on: #1a102e; --action-tint: #251d38; --action-line: #443469; }

*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
html { scroll-padding-top: 76px; overflow-x: clip; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }
@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }

body {
  margin: 0; min-height: 100vh; overflow-x: clip;
  background: var(--bg); color: var(--ink);
  font: var(--weight-regular) var(--text-base) / 1.7 var(--font-body);
}

a { color: var(--ink); text-decoration-color: var(--line-strong); text-underline-offset: 3px; }
a:hover { text-decoration-color: var(--ink); }
a:focus-visible, button:focus-visible, input:focus-visible, summary:focus-visible, [tabindex="0"]:focus-visible {
  outline: 2px solid var(--action); outline-offset: 2px;
}
code, pre, kbd { font-family: var(--font-mono); }
button { font: inherit; color: inherit; }
img { max-width: 100%; height: auto; }

.skip-link {
  position: fixed; top: -60px; left: 16px; z-index: 100;
  padding: 8px 14px; background: var(--ink); color: var(--on-ink);
  text-decoration: none; font-size: var(--text-sm);
}
.skip-link:focus { top: 12px; }

/* Buttons & Badges */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  height: 36px; padding: 0 14px;
  border: 1px solid var(--line-strong); background: var(--paper); color: var(--ink);
  font: var(--weight-medium) var(--text-sm) / 1 var(--font-body);
  text-decoration: none; cursor: pointer;
  transition: background-color .15s, border-color .15s, color .15s;
}
.btn:hover { background: var(--wash); border-color: var(--ink); }
.btn--primary { background: var(--action); border-color: var(--action); color: var(--action-on); }
.btn--primary:hover { background: var(--action-hover); border-color: var(--action-hover); color: var(--action-on); }
.btn--ghost { border-color: transparent; background: transparent; color: var(--muted); }
.btn--ghost:hover { background: var(--wash); border-color: transparent; color: var(--ink); }
.btn--sm { height: 30px; padding: 0 10px; font-size: var(--text-xs); }
.btn--icon { width: 34px; height: 34px; padding: 0; }

.badge {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 8px; border: 1px solid var(--line); background: var(--wash); color: var(--muted);
  font: var(--weight-medium) var(--text-2xs) / 18px var(--font-mono);
}
.badge--accent { background: var(--action-tint); border-color: var(--action-line); color: var(--action); }
.badge--success { background: var(--success-tint); border-color: var(--success-line); color: var(--success); }
.badge--warning { background: var(--warning-tint); border-color: var(--warning-line); color: var(--warning); }
.badge--danger { background: var(--danger-tint); border-color: var(--danger-line); color: var(--danger); }
.badge--info { background: var(--info-tint); border-color: var(--info-line); color: var(--info); }

/* 3-Column Aligned Topbar */
.site-top {
  position: sticky; top: 0; z-index: var(--z-dock);
  height: var(--topbar-h);
  display: grid; grid-template-columns: var(--site-nav-w) minmax(0, 1fr) var(--site-toc-w);
  align-items: center; padding-inline: 0 var(--space-4);
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--bg) 92%, transparent);
  backdrop-filter: blur(10px);
}
.site-menu { display: none; }
.site-brand {
  display: inline-flex; align-items: center; gap: 10px; min-width: 0;
  justify-self: start; margin-left: 16px;
  text-decoration: none; color: var(--ink);
  font: var(--weight-strong) var(--text-base) / 1 var(--font-title);
  letter-spacing: -.01em;
}
.site-brand > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.site-brand__mark {
  display: grid; place-items: center; width: 22px; height: 22px; flex: none;
  background: var(--action); color: var(--action-on);
  font: 700 11px / 1 var(--font-mono);
}
.site-top__search { min-width: 0; padding-inline: clamp(20px, 3vw, 44px); }
.site-search {
  display: inline-flex; width: 100%; align-items: center; gap: 10px;
  height: 34px; padding: 0 12px;
  border: 1px solid transparent; border-radius: var(--r-sm);
  background: var(--wash); color: var(--muted);
  font: var(--text-sm) / 1 var(--font-body); cursor: pointer;
  transition: background-color .15s, border-color .15s;
}
.site-search:hover { background: var(--wash-strong); }
.site-search span { flex: 1; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.site-search kbd {
  padding: 2px 6px; border: 1px solid var(--line-strong); background: var(--paper);
  color: var(--muted-2); font-size: 11px; line-height: 1.2; letter-spacing: .04em;
}

.site-tools { display: flex; align-items: center; justify-content: flex-end; gap: var(--space-2); position: relative; min-width: 0; }
.site-tools > .badge { max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.site-look { position: relative; flex: none; }
.site-look__dot {
  position: absolute; right: 5px; bottom: 5px; width: 7px; height: 7px; border-radius: 50%;
  border: 1.5px solid var(--bg); background: var(--action);
}

/* Appearance Popover */
.look-pop {
  position: absolute; top: calc(100% + 8px); right: 0; z-index: var(--z-popover);
  width: min(264px, calc(100vw - 24px)); padding: var(--space-4);
  border: 1px solid var(--line-strong); background: var(--paper);
  box-shadow: 0 10px 30px rgba(var(--shadow-rgb), .12);
}
.look-pop__title { margin: 0; color: var(--muted); font: var(--weight-medium) var(--text-xs) / 1.4 var(--font-body); }
.look-pop__title--gap { margin-top: var(--space-4); }
.seg { display: flex; margin-top: var(--space-2); border: 1px solid var(--line); background: var(--wash); padding: 2px; }
.seg button { flex: 1; display: inline-flex; align-items: center; justify-content: center; height: 28px; border: 0; background: transparent; color: var(--muted); font-size: var(--text-xs); cursor: pointer; }
.seg button[aria-checked="true"] { background: var(--paper); color: var(--ink); font-weight: var(--weight-strong); box-shadow: 0 1px 2px rgba(var(--shadow-rgb), .08); }
.swatches { display: grid; grid-template-columns: repeat(6, 24px); justify-content: space-between; margin-top: var(--space-2); }
.swatch { width: 24px; height: 24px; padding: 0; border-radius: 50%; border: 2px solid transparent; background: var(--sw); cursor: pointer; }
.swatch[aria-checked="true"] { outline: 2px solid var(--ink); outline-offset: 2px; }

/* 3-Column Body Shell */
.site-body { display: grid; grid-template-columns: var(--site-nav-w) minmax(0, 1fr) var(--site-toc-w); align-items: start; width: 100%; }
.site-body.is-wide { grid-template-columns: var(--site-nav-w) minmax(0, 1fr); }

.site-nav {
  position: sticky; top: var(--topbar-h); height: calc(100vh - var(--topbar-h));
  overflow-y: auto; border-right: 1px solid var(--line);
  padding: var(--space-5) var(--space-3) var(--space-8);
}
.nav-group + .nav-group { margin-top: var(--space-5); }
.nav-group__label {
  margin: 0 0 6px; padding: 0 10px; color: var(--muted-2);
  font: var(--weight-medium) var(--text-xs) / 1.4 var(--font-mono);
  letter-spacing: .03em; text-transform: uppercase;
}
.nav-item {
  position: relative; display: flex; align-items: baseline; gap: 8px;
  padding: 8px 10px; color: var(--muted); text-decoration: none;
  font-size: var(--text-sm); line-height: 1.45;
  transition: background-color .12s, color .12s;
}
.nav-item:hover { background: var(--wash); color: var(--ink); }
.nav-item[aria-current="page"] { background: var(--wash); color: var(--ink); font-weight: var(--weight-strong); }
.nav-item[aria-current="page"]::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 2px; background: var(--action); }
.nav-item__num { flex: none; width: 1.6em; color: var(--muted-2); font: var(--text-xs) / 1 var(--font-mono); }
.nav-item[aria-current="page"] .nav-item__num { color: var(--action); }
.nav-item--highlight { color: var(--ink); font-weight: var(--weight-medium); }
.nav-ping { flex: none; margin-left: auto; width: 5px; height: 5px; border-radius: 50%; background: var(--warning); align-self: center; }

.site-main { min-width: 0; padding: var(--space-8) clamp(20px, 3vw, 44px) 112px; }
.site-body.is-wide .site-main { grid-column: 2 / -1; }
.prose-wrap, .home-wrap { width: 100%; min-width: 0; }

.site-toc {
  position: sticky; top: var(--topbar-h); max-height: calc(100vh - var(--topbar-h));
  overflow-y: auto; padding: var(--space-8) var(--space-4) var(--space-8) var(--space-2);
}
.toc__title {
  margin: 0 0 10px; color: var(--muted-2);
  font: var(--weight-medium) var(--text-xs) / 1.4 var(--font-mono);
  text-transform: uppercase; letter-spacing: .04em;
}
.toc__list { margin: 0; padding: 0; list-style: none; border-left: 1px solid var(--line); }
.toc__list a {
  display: block; padding: 5px 0 5px 12px; margin-left: -1px;
  border-left: 2px solid transparent; color: var(--muted); text-decoration: none;
  font-size: var(--text-sm); line-height: 1.48; transition: color .12s, border-color .12s;
}
.toc__list a:hover { color: var(--ink); }
.toc__list a.is-active { color: var(--ink); font-weight: var(--weight-strong); border-left-color: var(--action); }
.toc__list a.toc--h3 { padding-left: 22px; font-size: var(--text-xs); }

/* Chapter Header & Progress */
.step-head { width: 100%; margin-bottom: var(--space-6); }
.step-head__eyebrow { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); color: var(--muted); font: var(--text-xs) / 1.4 var(--font-mono); flex-wrap: wrap; }
.step-progress { width: 100%; height: 2px; margin-top: 8px; background: var(--line); overflow: hidden; }
.step-progress__fill { height: 100%; background: var(--action); transition: width .3s var(--ease-out); }
.step-head h1 { margin: var(--space-4) 0 0; font: var(--weight-strong) var(--text-xxl) / 1.3 var(--font-title); letter-spacing: -.015em; }
.step-head__lead { margin: var(--space-2) 0 0; color: var(--muted); font-size: var(--text-md); line-height: 1.65; }
.step-head__meta { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-3); }

/* Editorial Prose */
.prose { width: 100%; min-width: 0; font-size: var(--text-md); line-height: 1.78; overflow-wrap: break-word; }
.prose h1 { margin: 0 0 14px; font: var(--weight-strong) var(--text-display) / 1.3 var(--font-title); letter-spacing: -.02em; }
.prose h2 { margin: 40px 0 14px; padding-top: 20px; font: var(--weight-strong) var(--text-xl) / 1.35 var(--font-title); letter-spacing: -.01em; border-top: 1px solid var(--line); }
.prose h2:first-child { margin-top: 0; border-top: 0; padding-top: 0; }
.prose h3 { margin: 26px 0 8px; font: var(--weight-strong) var(--text-lg) / 1.4 var(--font-title); }
.prose h4 { margin: 20px 0 6px; font: var(--weight-strong) var(--text-md) / 1.4 var(--font-title); }
.prose p { margin: 0 0 14px; }
.prose ul, .prose ol { margin: 0 0 16px; padding-left: 1.4em; }
.prose li { margin: 6px 0; }
.prose li > strong { color: var(--ink); }
.prose blockquote { margin: 16px 0; padding: 10px 16px; border-left: 3px solid var(--line-strong); background: var(--wash); color: var(--muted); }
.prose blockquote p:last-child { margin-bottom: 0; }
.prose hr { border: 0; border-top: 1px solid var(--line); margin: 28px 0; }
.prose code:not(pre code) { padding: 1px 5px; background: var(--wash); font-size: 0.87em; color: var(--ink); overflow-wrap: anywhere; }

/* Tables */
.table-wrap { width: 100%; max-width: 100%; overflow-x: auto; margin: 16px 0 22px; border: 1px solid var(--line); }
.prose table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); line-height: 1.6; background: var(--paper); }
.prose th, .prose td { padding: 10px 12px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--line); }
.prose tbody tr:hover td { background: var(--wash); }
.prose tr:last-child td { border-bottom: 0; }
.prose thead th { background: var(--wash); color: var(--ink); font-weight: var(--weight-strong); font-size: var(--text-xs); }
.prose td:first-child { font-weight: var(--weight-medium); }

/* Shortcode 1: Callout Banners (:::info / warning / danger / success) */
.banner { margin: 18px 0; padding: 14px 16px; border: 1px solid var(--line-strong); border-left-width: 3px; background: var(--wash); font-size: var(--text-sm); line-height: 1.65; }
.banner__title { margin: 0 0 4px; font-weight: var(--weight-strong); color: var(--ink); }
.banner p:last-child { margin-bottom: 0; }
.banner--info { background: var(--info-bg); border-color: var(--info-line); border-left-color: var(--info); }
.banner--info .banner__title { color: var(--info); }
.banner--warning { background: var(--warning-bg); border-color: var(--warning-line); border-left-color: var(--warning); }
.banner--warning .banner__title { color: var(--warning); }
.banner--danger { background: var(--danger-bg); border-color: var(--danger-line); border-left-color: var(--danger); }
.banner--danger .banner__title { color: var(--danger); }
.banner--success { background: var(--success-bg); border-color: var(--success-line); border-left-color: var(--success); }
.banner--success .banner__title { color: var(--success); }

/* Shortcode 2: Compare Before/After (:::compare) */
.ba-grid { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4); margin: 18px 0 22px; align-items: stretch; }
.ba-card { border: 1px solid var(--line-strong); background: var(--paper); display: flex; flex-direction: column; min-width: 0; }
.ba-card__head { padding: 11px 16px; border-bottom: 1px solid var(--line); font: var(--weight-strong) var(--text-xs) / 1.4 var(--font-mono); }
.ba-card--before .ba-card__head { background: var(--wash); color: var(--ink); border-bottom-color: var(--line-strong); }
.ba-card--after .ba-card__head { background: var(--success-bg); color: var(--success); border-bottom-color: var(--success-line); }
.ba-card__body { padding: 14px 16px; font-size: var(--text-sm); line-height: 1.65; min-width: 0; }
.ba-card__body > :first-child { margin-top: 0; }
.ba-card__body > :last-child { margin-bottom: 0; }

/* Shortcode 3: Interactive Tabs (:::tabs) */
.tabs { margin: 18px 0 22px; border: 1px solid var(--line-strong); background: var(--paper); }
.tabs__bar { display: flex; flex-wrap: wrap; border-bottom: 1px solid var(--line); background: var(--wash); }
.tabs__btn { padding: 9px 14px; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; background: transparent; color: var(--muted); font-size: var(--text-xs); font-weight: var(--weight-medium); cursor: pointer; transition: color .12s, border-color .12s; }
.tabs__btn:hover { color: var(--ink); }
.tabs__btn[aria-selected="true"] { color: var(--ink); font-weight: var(--weight-strong); border-bottom-color: var(--action); background: var(--paper); }
.tabs__panel { padding: 16px; font-size: var(--text-sm); line-height: 1.65; }
.tabs__panel > :first-child { margin-top: 0; }
.tabs__panel > :last-child { margin-bottom: 0; }

/* Shortcode 4: Equal-Height Responsive Flow Diagram (:::flow) */
.fm { display: flex; flex-direction: column; gap: var(--space-3); margin: 18px 0 22px; }
.fm__main { display: grid; gap: var(--space-2); grid-template-columns: repeat(var(--fm-cols, 4), minmax(0, 1fr)); align-items: stretch; }
.fm__main.fm__main--conn { display: flex; align-items: stretch; gap: var(--space-2); }
.fm__box { flex: 1 1 0; min-width: 0; padding: var(--space-4); border: 1px solid var(--line-strong); background: var(--paper); display: flex; flex-direction: column; }
.fm__box[data-accent] { background: var(--wash); border-color: var(--ink); }
.fm__kicker { display: inline-block; margin-bottom: 6px; color: var(--muted-2); font: var(--weight-medium) var(--text-2xs) / 1.2 var(--font-mono); letter-spacing: .03em; }
.fm__title { margin: 0; font: var(--weight-strong) var(--text-base) / 1.4 var(--font-body); }
.fm__desc { margin: 6px 0 0; color: var(--muted); font-size: var(--text-xs); line-height: 1.6; overflow-wrap: anywhere; }
.fm__conn { flex: 0 0 48px; display: flex; flex-direction: column; justify-content: center; align-items: stretch; gap: 6px; min-width: 0; color: var(--muted-2); font-size: 11px; line-height: 1.35; text-align: center; }
.fm__track { position: relative; display: block; height: 14px; container-type: inline-size; }
.fm__track::before { content: ""; position: absolute; left: 0; right: 7px; top: 50%; border-top: 1px solid var(--line-strong); }
.fm__head { position: absolute; right: -2px; top: 0; color: var(--muted-2); font-size: 11px; line-height: 14px; }
.fm__dot { position: absolute; left: 0; top: 4px; width: 6px; height: 6px; border-radius: 50%; background: var(--action); opacity: 0; animation: fm-x 1.4s var(--ease-out) 1 both; }
.fm__conn:nth-of-type(2) .fm__dot { animation-delay: 0.25s; }
.fm__conn:nth-of-type(4) .fm__dot { animation-delay: 0.75s; }
.fm__conn:nth-of-type(6) .fm__dot { animation-delay: 1.25s; }
@keyframes fm-x {
  0% { transform: translateX(0); opacity: 0; }
  12% { opacity: 1; }
  85% { opacity: 1; }
  100% { transform: translateX(calc(100cqw - 10px)); opacity: 0; }
}

/* Shortcode 5: KPI Metric Strip (:::kpi) */
.kpi-grid { display: grid; grid-template-columns: repeat(var(--kpi-cols, 3), minmax(0, 1fr)); gap: var(--space-3); margin: 18px 0 22px; }
.kpi-card { min-width: 0; padding: var(--space-4); border: 1px solid var(--line-strong); background: var(--paper); display: flex; flex-direction: column; gap: 4px; }
.kpi-card__val { font: var(--weight-strong) var(--text-xxl) / 1.2 var(--font-mono); color: var(--action); overflow-wrap: anywhere; }
.kpi-card__label { font-size: var(--text-xs); color: var(--muted); line-height: 1.5; }
.kpi-card__sub { font-size: var(--text-2xs); color: var(--muted-2); }

/* Code Blocks & Collapsible Disclosures */
.code-block { margin: 16px 0 20px; border: 1px solid var(--line-strong); background: var(--wash); }
.code-block__head { display: flex; align-items: center; justify-content: space-between; padding: 6px 12px; border-bottom: 1px solid var(--line); background: var(--paper); color: var(--muted); font: var(--text-xs) / 1 var(--font-mono); }
.code-block pre { margin: 0; padding: 14px 16px; overflow-x: auto; font-size: 13px; line-height: 1.68; color: var(--ink); white-space: pre-wrap; word-break: break-word; }

.prose details { margin: 14px 0; border: 1px solid var(--line); background: var(--paper); }
.prose details summary { padding: 11px 14px; cursor: pointer; font-weight: var(--weight-strong); font-size: var(--text-sm); list-style: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.prose details summary::-webkit-details-marker { display: none; }
.prose details summary::after { content: "+"; font-family: var(--font-mono); color: var(--muted); font-size: 15px; flex: none; }
.prose details[open] summary::after { content: "−"; }
.prose details[open] summary { border-bottom: 1px solid var(--line); background: var(--wash); }
.prose details > :not(summary) { padding: 12px 14px; font-size: var(--text-sm); line-height: 1.65; margin: 0; }

/* Cards, Checkpoint, Prev/Next, Footer */
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); }
.grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-3); }
.card { min-width: 0; padding: var(--space-4); border: 1px solid var(--line); background: var(--paper); display: flex; flex-direction: column; }
.card--wash { background: var(--wash); }
.checkpoint { margin-top: 32px; padding: var(--space-4); border: 1px solid var(--line-strong); background: var(--paper); }
.checkpoint__title { display: flex; align-items: center; justify-content: space-between; margin: 0 0 10px; font-weight: var(--weight-strong); font-size: var(--text-sm); }
.checkpoint ul { margin: 0; padding: 0; list-style: none; }
.checkpoint li + li { margin-top: 8px; }
.checkpoint label { display: flex; align-items: flex-start; gap: 10px; cursor: pointer; font-size: var(--text-sm); line-height: 1.55; }
.checkpoint input[type="checkbox"] { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--action); flex: none; cursor: pointer; }
.checkpoint__done { margin: 12px 0 0; padding-top: 10px; border-top: 1px solid var(--line); color: var(--success); font-size: var(--text-xs); font-weight: var(--weight-medium); }

.prevnext { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); width: 100%; margin-top: var(--space-8); }
.prevnext a { display: block; padding: var(--space-3) var(--space-4); border: 1px solid var(--line); background: var(--paper); color: var(--ink); text-decoration: none; transition: border-color .15s, background-color .15s; }
.prevnext a:hover { border-color: var(--ink); background: var(--wash); }
.prevnext small { display: block; color: var(--muted); font-size: var(--text-2xs); margin-bottom: 2px; }
.prevnext strong { font-size: var(--text-sm); }
.prevnext [data-dir="next"] { text-align: right; grid-column: 2; }
.site-foot { width: 100%; margin-top: 40px; padding-top: var(--space-4); border-top: 1px solid var(--line); color: var(--muted); font-size: var(--text-xs); line-height: 1.6; }

/* Delivery Self-Check Gate (.calm) */
.calm { position: sticky; top: var(--topbar-h); z-index: var(--z-sticky); margin: var(--space-5) 0 var(--space-4); padding: var(--space-4) 0 var(--space-3); border-bottom: 1px solid var(--line); background: var(--bg); }
.calm__top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.calm__label { margin: 0; color: var(--muted); font-size: var(--text-sm); font-weight: var(--weight-medium); }
.calm__actions { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; }
.calm__count-wrap { display: inline-flex; align-items: baseline; gap: 4px; margin-left: 6px; }
.calm__score { min-width: 2ch; margin: 0; font: 600 40px / 1 var(--font-title); font-variant-numeric: tabular-nums; letter-spacing: -.02em; text-align: right; color: var(--ink); transition: color 450ms var(--calm-ease); }
.calm__unit { color: var(--muted-2); font: var(--text-sm) / 1 var(--font-mono); white-space: nowrap; }
.calm__bar { position: relative; display: flex; height: 9px; margin-top: var(--space-3); overflow: hidden; }
.calm__cell { position: relative; flex: 1; min-width: 0; margin-left: 4px; padding: 0; border: 0; background: var(--wash-strong); cursor: pointer; transition: margin-left 500ms var(--calm-ease), background-color 250ms var(--calm-ease); }
.calm__cell:first-child { margin-left: 0; }
.calm__cell.is-gstart { margin-left: 10px; }
.calm__cell::after { content: ""; position: absolute; inset: 0; background: var(--action); transform: scaleX(0); transform-origin: left; transition: transform 420ms var(--calm-ease), background-color 500ms var(--calm-ease); }
.calm__cell.is-on::after { transform: scaleX(1); }
.calm__cell.is-gdone:not(.is-gstart):not(:first-child), .calm.is-full .calm__cell { margin-left: 0; transition-delay: 250ms; }
.calm.is-full .calm__cell::after { background: var(--success-strong); transition-delay: 0ms, 550ms; }
.calm.is-full .calm__score { color: var(--success); transition-delay: 450ms; }
.calm__bar::after { content: ""; position: absolute; inset: 0; width: 40%; background: linear-gradient(90deg, transparent, rgba(255, 255, 255, .45), transparent); transform: translateX(-100%); pointer-events: none; }
.calm.is-full .calm__bar::after { animation: calm-sweep 1200ms 700ms var(--calm-ease) both; }
@keyframes calm-sweep { from { transform: translateX(-100%); } to { transform: translateX(260%); } }
.calm__foot { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 10px; }
.calm__verdict { margin: 0; font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--muted); }
.calm[data-band="mid"] .calm__verdict { color: var(--warning); }
.calm[data-band="full"] .calm__verdict { color: var(--success); }
.calm__caveat { margin: 6px 0 0; font-size: var(--text-xs); color: var(--muted-2); line-height: 1.55; }

.calm-group-h { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 28px 0 8px !important; border-top: 0 !important; padding-top: 0 !important; }
.calm-done-tag { color: var(--success); font-size: var(--text-xs); font-weight: var(--weight-medium); opacity: 0; transition: opacity .3s; white-space: nowrap; }
.calm-done-tag.is-on { opacity: 1; }
.calm-list { margin: 0 !important; padding: 0 !important; list-style: none; }
.calm-item { position: relative; isolation: isolate; display: grid; grid-template-columns: 2.5em minmax(0, 1fr) 22px; align-items: center; column-gap: 12px; padding: 13px 10px; border-top: 1px solid var(--line); cursor: pointer; transition: background-color .14s; }
.calm-item:hover:not(.is-on) { background: var(--wash); }
.calm-item:last-child { border-bottom: 1px solid var(--line); }
.calm-item::before { content: ""; position: absolute; inset: 0; z-index: -1; background: var(--wash); transform: scaleX(0); transform-origin: left; transition: transform 420ms var(--calm-ease); }
.calm-item.is-on::before { transform: scaleX(1); }
.calm-item__no { color: var(--muted-2); font: var(--text-xs) / 1 var(--font-mono); }
.calm-item.is-on .calm-item__no { color: var(--ink); }
.calm-item__text { display: block; font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--ink); line-height: 1.5; }
.calm-item__hint { display: block; font-size: var(--text-xs); color: var(--muted); line-height: 1.5; margin-top: 2px; }
.calm-item__box { display: grid; place-items: center; width: 20px; height: 20px; border: 1.5px solid var(--line-strong); transition: background-color .2s, border-color .2s; }
.calm-item__box svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.4; opacity: 0; transition: opacity .2s; }
.calm-item.is-on .calm-item__box { background: var(--action); border-color: var(--action); color: var(--action-on); }
.calm-item.is-on .calm-item__box svg { opacity: 1; }

/* Command Palette Search Modal (⌘K) */
.search-backdrop { position: fixed; inset: 0; z-index: var(--z-dialog); display: grid; place-items: start center; padding: 12vh 16px 16px; background: rgba(var(--shadow-rgb), .32); backdrop-filter: blur(2px); }
.search-dialog { width: min(580px, 100%); max-height: 70vh; display: flex; flex-direction: column; border: 1px solid var(--line-strong); background: var(--paper); box-shadow: 0 20px 50px rgba(var(--shadow-rgb), .24); }
.search-dialog__top { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid var(--line); }
.search-dialog__input { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--ink); font: var(--text-md) / 1.4 var(--font-body); outline: none; }
.search-dialog__results { overflow-y: auto; padding: 6px; }
.search-item { display: flex; flex-direction: column; gap: 3px; padding: 10px 12px; text-decoration: none; color: var(--ink); cursor: pointer; }
.search-item:hover, .search-item.is-selected { background: var(--wash); }
.search-item__top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.search-item__title { font-size: var(--text-sm); font-weight: var(--weight-strong); min-width: 0; }
.search-item__kind { flex: none; padding: 1px 6px; border: 1px solid var(--line); background: var(--wash); color: var(--muted-2); font: 10.5px / 1.3 var(--font-mono); }
.search-item__meta { font-size: var(--text-xs); color: var(--muted); }
.search-hl { background: var(--warning-tint); color: var(--ink); padding: 0 2px; }
.search-empty { padding: 24px 12px; text-align: center; color: var(--muted); font-size: var(--text-sm); }

.site-nav-scrim { display: none; }

/* Responsive (320px to 1440px zero overflow) */
@media (max-width: 1199px) {
  .fm__main, .fm__main.fm__main--conn { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
  .fm__conn { display: none; }
}
@media (max-width: 1120px) {
  :root { --site-nav-w: 220px; }
  .site-body { grid-template-columns: var(--site-nav-w) minmax(0, 1fr); }
  .site-top { grid-template-columns: var(--site-nav-w) minmax(0, 1fr) auto; }
  .site-toc { display: none !important; }
}
@media (max-width: 1040px) {
  .ba-grid { grid-template-columns: 1fr; }
}
@media (max-width: 860px) {
  .site-menu { display: inline-flex; flex: none; }
  .site-top { display: flex; align-items: center; gap: var(--space-2); padding-inline: var(--space-3); }
  .site-brand { margin-left: 0; white-space: nowrap; font-size: var(--text-sm); min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .site-top__search { margin-left: auto; padding: 0; flex: none; }
  .site-tools { flex: none; gap: 4px; }
  .site-tools > .badge { display: none; }
  .site-search { width: 34px; padding: 0; justify-content: center; background: transparent; }
  .site-search span, .site-search kbd { display: none; }
  .site-body, .site-body.is-wide { display: block; }
  .site-nav { position: fixed; top: var(--topbar-h); left: 0; z-index: var(--z-dialog); width: min(290px, 84vw); background: var(--bg); transform: translateX(-100%); transition: transform .22s var(--ease-out); }
  .site-nav.is-open { transform: none; }
  .site-nav-scrim { display: block; position: fixed; inset: var(--topbar-h) 0 0; z-index: calc(var(--z-dialog) - 1); background: rgba(var(--shadow-rgb), .24); opacity: 0; pointer-events: none; transition: opacity .2s; }
  .site-nav-scrim.is-open { opacity: 1; pointer-events: auto; }
  .site-main { padding: var(--space-6) var(--space-4) 88px; }
  .fm__main, .fm__main.fm__main--conn { display: flex; flex-direction: column; gap: var(--space-2); }
  .fm__conn { flex: none; display: flex; flex-direction: row; justify-content: flex-start; align-items: center; gap: 8px; padding-left: 14px; text-align: left; }
  .fm__track { order: -1; flex: none; width: 14px; height: 24px; }
  .fm__track::before { left: 50%; right: auto; top: 0; bottom: 6px; border-top: 0; border-left: 1px solid var(--line-strong); }
  .fm__head { right: auto; left: 2px; top: auto; bottom: -2px; transform: rotate(90deg); }
  .fm__dot { display: none; }
  .kpi-grid, .grid-2, .grid-3, .ba-grid, .prevnext { grid-template-columns: 1fr; }
  .prevnext [data-dir="next"] { grid-column: auto; }
}
@media (prefers-reduced-motion: reduce) {
  .fm__dot, .calm__bar::after { animation: none !important; opacity: 0; }
  * { transition-duration: 0.01ms !important; }
}
`
