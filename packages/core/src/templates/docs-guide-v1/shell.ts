import type { ArtifactFile } from '../../artifact-repository.ts'
import { DOCS_GUIDE_V1_ID, type GuideConfig, type TemplateContract, type TemplateMetadata } from '../types.ts'
import { DOCS_GUIDE_V1_APP_JS } from './app.ts'
import { DOCS_GUIDE_V1_STYLES } from './styles.ts'

export const DOCS_GUIDE_V1_MANAGED_PATHS = ['index.html', 'styles.css', 'app.js', 'favicon.svg'] as const

export const DOCS_GUIDE_V1_METADATA: TemplateMetadata = {
  id: DOCS_GUIDE_V1_ID,
  slug: 'docs-guide-v1',
  name: 'Docs Guide',
  version: '1.0.0',
  summary:
    'Three-column responsive handbook template with warm light/dark themes, 6 accents, weighted ⌘K search, 5 Markdown shortcodes, delivery checklist gate, and mobile drawer.',
  requiredFiles: ['guide.json'],
  contentPattern: 'chapters/*.md',
  managedPaths: DOCS_GUIDE_V1_MANAGED_PATHS,
}

export const DOCS_GUIDE_V1_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <rect x="2" y="2" width="28" height="28" fill="#111111"/>
  <rect x="7" y="8" width="18" height="2.4" fill="#fdfcfb"/>
  <rect x="7" y="14.8" width="12" height="2.4" fill="#fdfcfb"/>
  <path d="M16.5 22.5L19.5 25.2L25.2 19.2" stroke="#7cc48a" stroke-width="2.6" stroke-linecap="square" stroke-linejoin="miter"/>
</svg>
`

/**
 * Compact agent contract strictly <= 2,048 UTF-8 bytes when JSON-serialized.
 * Gives the agent everything needed to write guide.json + chapters/*.md without shell CSS/JS.
 */
export const DOCS_GUIDE_V1_CONTRACT: TemplateContract = {
  id: DOCS_GUIDE_V1_ID,
  version: '1.0.0',
  requiredFiles: ['guide.json'],
  managedPaths: DOCS_GUIDE_V1_MANAGED_PATHS,
  guideSchema: {
    schemaVersion: 1,
    lang: 'zh-CN|en',
    brand: { mark: 'DG', name: 'Name', badge: 'v1.0' },
    title: 'Guide Title',
    description: 'Meta summary',
    glossary: { Term: 'Shown in ⌘K search' },
    nav: [
      {
        group: 'Start',
        items: [
          { id: 'home', num: '⌂', title: 'Overview', file: 'chapters/home.md', wide: true },
          { id: '00-start', num: '00', title: 'Quick Start', file: 'chapters/00-start.md', eyebrow: 'Ch 00', lead: 'Lead', badges: ['10m'], checkpoint: ['Done'] },
        ],
      },
      {
        group: 'Gate',
        items: [
          { id: 'checklist', num: '✓', title: 'Checklist', type: 'checklist', highlight: true, groups: [{ title: 'Group 1', items: [{ no: '01', text: 'Gate', hint: 'Hint' }] }] },
        ],
      },
    ],
  },
  shortcodes: {
    callout: ':::info|warning|danger|success [Title]\\n...\\n:::',
    compare: ':::compare\\n### Before\\n...\\n---\\n### After\\n...\\n:::',
    tabs: ':::tabs\\n=== Tab A\\n...\\n=== Tab B\\n...\\n:::',
    flow: ':::flow\\n01 | Step | Desc\\n02 | Next | Desc | accent\\n:::',
    kpi: ':::kpi\\n<= 2 KB | Contract\\n5 | Shortcodes\\n:::',
  },
  rules: [
    'Submit guide.json + chapters/*.md (optional assets/*); omit managedPaths.',
    'Headings support {#id}; native <details> & compliant HTML pass through.',
    'Text stays verbatim for comment quotes & direct Markdown patch.',
  ],
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function detectLang(guide: GuideConfig): 'zh-CN' | 'en' {
  if (guide.lang === 'zh-CN' || guide.lang === 'en') return guide.lang
  return /[\u4e00-\u9fff]/.test(guide.title) ? 'zh-CN' : 'en'
}

export function renderDocsGuideIndexHtml(guide: GuideConfig): string {
  const lang = detectLang(guide)
  const isEn = lang === 'en'
  const title = escapeHtml(guide.title)
  const description = escapeHtml(guide.description ?? guide.title)
  const mark = escapeHtml(guide.brand?.mark ?? 'DG')
  const brandName = escapeHtml(guide.brand?.name ?? guide.title)
  const badge = guide.brand?.badge ? escapeHtml(guide.brand.badge) : ''
  const firstId = escapeHtml(guide.nav[0]?.items[0]?.id ?? 'home')

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <a class="skip-link" href="#main">${isEn ? 'Skip to content' : '跳到正文'}</a>

  <header class="site-top">
    <button class="btn btn--ghost btn--icon site-menu" id="btn-menu" type="button" aria-label="${isEn ? 'Toggle navigation' : '打开导航菜单'}" aria-expanded="false">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
    </button>

    <a class="site-brand" id="brand-link" href="#/${firstId}">
      <span class="site-brand__mark" id="brand-mark" aria-hidden="true">${mark}</span>
      <span id="brand-name">${brandName}</span>
    </a>

    <div class="site-top__search">
      <button class="site-search" id="btn-search" type="button" aria-label="${isEn ? 'Search guide' : '搜索指南'}">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <span id="search-btn-label">${isEn ? 'Search chapters, sections, glossary…' : '搜索章节、小节、术语…'}</span>
        <kbd>⌘K</kbd>
      </button>
    </div>

    <div class="site-tools">
      <span class="badge" id="brand-badge"${badge ? '' : ' hidden'}>${badge}</span>
      <button class="btn btn--ghost btn--icon site-look" id="btn-look" type="button" aria-label="${isEn ? 'Appearance' : '外观设置'}" aria-expanded="false">
        <svg id="icon-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
        <svg id="icon-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" hidden><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        <span class="site-look__dot" id="look-dot" hidden></span>
      </button>

      <div class="look-pop" id="look-pop" hidden>
        <p class="look-pop__title">${isEn ? 'Theme' : '主题模式'}</p>
        <div class="seg" role="radiogroup" aria-label="${isEn ? 'Theme' : '主题模式'}" id="theme-seg">
          <button type="button" role="radio" data-theme-val="light" aria-checked="false">${isEn ? 'Light' : '亮色'}</button>
          <button type="button" role="radio" data-theme-val="dark" aria-checked="false">${isEn ? 'Dark' : '暗色'}</button>
          <button type="button" role="radio" data-theme-val="system" aria-checked="true">${isEn ? 'System' : '跟随系统'}</button>
        </div>
        <p class="look-pop__title look-pop__title--gap">${isEn ? 'Accent · ' : '主题强调色 · '}<span id="accent-name">${isEn ? 'Ink' : '墨黑'}</span></p>
        <div class="swatches" role="radiogroup" aria-label="${isEn ? 'Accent color' : '主题强调色'}" id="accent-swatches"></div>
      </div>
    </div>
  </header>

  <div class="site-nav-scrim" id="nav-scrim"></div>

  <div class="site-body" id="site-body">
    <nav class="site-nav" id="site-nav" aria-label="${isEn ? 'Guide navigation' : '指南导航'}"></nav>
    <main class="site-main" id="main" tabindex="-1"></main>
    <aside class="site-toc" id="site-toc" aria-label="${isEn ? 'On this page' : '本页目录'}">
      <p class="toc__title" id="toc-title">${isEn ? 'On this page' : '本页目录'}</p>
      <ul class="toc__list" id="toc-list"></ul>
    </aside>
  </div>

  <div class="search-backdrop" id="search-backdrop" hidden>
    <div class="search-dialog" role="dialog" aria-modal="true" aria-label="${isEn ? 'Search' : '全文搜索'}">
      <div class="search-dialog__top">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input class="search-dialog__input" id="search-input" type="text" placeholder="${isEn ? 'Search chapters, sections, glossary…' : '搜索章节、小节、术语…'}" autocomplete="off">
        <button class="btn btn--ghost btn--sm" id="search-close" type="button">ESC</button>
      </div>
      <div class="search-dialog__results" id="search-results"></div>
    </div>
  </div>

  <script src="app.js"></script>
</body>
</html>
`
}

const encoder = new TextEncoder()

export function buildDocsGuideShellFiles(guide: GuideConfig): ArtifactFile[] {
  return [
    { path: 'index.html', contentType: 'text/html; charset=utf-8', body: encoder.encode(renderDocsGuideIndexHtml(guide)) },
    { path: 'styles.css', contentType: 'text/css; charset=utf-8', body: encoder.encode(DOCS_GUIDE_V1_STYLES) },
    { path: 'app.js', contentType: 'text/javascript; charset=utf-8', body: encoder.encode(DOCS_GUIDE_V1_APP_JS) },
    { path: 'favicon.svg', contentType: 'image/svg+xml', body: encoder.encode(DOCS_GUIDE_V1_FAVICON_SVG) },
  ]
}

export const DOCS_GUIDE_V1_SAMPLE_GUIDE: GuideConfig = {
  schemaVersion: 1,
  lang: 'zh-CN',
  brand: { mark: 'DG', name: 'Docs Guide', badge: 'v1.0 · 官方模板' },
  title: 'Docs Guide · 多章节工程实践指南示例',
  description: 'Open Artifact 官方 docs-guide@v1 模板实时预览：Copy-on-Create 注入、5 种 Markdown 短码、交付自检清单与加权 ⌘K 搜索。',
  glossary: {
    Readiness: '分片的执行就绪状态，按 6 级优先级判定。',
    'Copy-on-Create': '服务端在建 v1 时注入壳文件，创建后 100% 归属该页面、零平台锁定。',
  },
  nav: [
    {
      group: '概览',
      items: [{ id: 'home', num: '⌂', title: '指南总览', file: 'chapters/home.md', wide: true }],
    },
    {
      group: '快速起步',
      items: [
        {
          id: '00-quick-start',
          num: '00',
          title: 'Quick Start · 5 种短码',
          file: 'chapters/00-quick-start.md',
          eyebrow: 'Chapter 00 · Quick Start',
          lead: '用 guide.json 与纯 Markdown 产出 v9 级工程实践指南，划词评论后直接 patch。',
          badges: ['阅读 5 分钟', '5 种短码', '零锁定'],
          keywords: 'Quick Start Before After shortcodes MCP patch',
          checkpoint: ['确认 5 种短码与亮/暗色主题均清晰可读', '确认划词评论后可直接 patch 纯 Markdown 章节'],
        },
      ],
    },
    {
      group: '验收与速查',
      items: [
        {
          id: 'checklist',
          num: '✓',
          title: '交付自检清单',
          type: 'checklist',
          highlight: true,
          eyebrow: 'Checklist · Delivery Gate',
          lead: '交付前逐项核对核心门禁；全部通过后自动转为绿色放行状态。',
          badges: ['会话内自检', '一键复制待办'],
          caveat: '说明：人工自检仅用于当前会话核对（零 localStorage 调用），不可替代真实 CI 自动化门禁。',
          groups: [
            {
              title: '第一组 · 内容契约与原文保真',
              items: [
                { no: '01', text: '使用完整 guide.json 与章节 Markdown 文件', hint: '服务端建 v1 时自动校验路径完整性' },
                { no: '02', text: '正文不做隐式改写，保障划词评论精准 patch', hint: '章节容器附带 data-source-file 属性' },
              ],
            },
            {
              title: '第二组 · 沙箱与响应式门禁',
              items: [
                { no: '03', text: '严格 CSP 沙箱下零 Console Error', hint: '零 localStorage / sessionStorage / cookie 调用' },
                { no: '04', text: '320px ~ 1440px 全视口零横向溢出', hint: '合并前自动运行 7 项 Chromium 烟测' },
              ],
            },
          ],
        },
      ],
    },
  ],
}

const SAMPLE_HOME_MD = `# Docs Guide · 面向团队的工程实践指南

Agent 只需编写 \`guide.json\` 与 \`chapters/*.md\`，服务端在建 v1 时静默注入经实战打磨的官方壳代码；创建后全部文件归属该页面，100% 零锁定。

:::kpi
<= 2 KB | get_template 契约上下文 | 不含 40 KB 壳代码
5 种 | 精选 Markdown 短码 | 优雅降级
0 锁定 | 直接 patch 纯 Markdown | 也可自由修改 styles.css
:::

## Copy-on-Create 端到端飞轮 {#flywheel}

:::flow
01 · 发现契约 | get_template | 默认 mode=contract 严格 <= 2 KB
02 · 建 v1 注入 | publish(template) | 校验 guide.json 并静默合入官方壳 | accent
03 · 划词评论 | quote.exact | 原文逐字保真，data-source-file 定位源文件 | accent
04 · 精准迭代 | patch *.md | 直接修改纯 Markdown，零 HTML 转义风险
:::

:::info 为什么坚持 Copy-on-Create？
所有壳文件在创建 v1 时完整拷贝进页面，不托管外部脚本、不放宽沙箱 CSP。即使未来模板升级或下线，已发布页面依然永久独立运行。
:::
`

const SAMPLE_QUICK_START_MD = `## Before / After 对比 {#before-after}

:::compare
### Before · 每次手写 40 KB 壳代码
- 重复消耗上下文，反复踩中沙箱 localStorage 抛错
- 容易漏掉 \`[hidden]\` 导致日月双图标同时出现
- 划词评论后需在 JS 模板字符串里转义 HTML

---

### After · docs-guide@v1 官方模板
- 仅提交 \`guide.json\` 与 \`chapters/*.md\`，正文原文逐字保真
- 内置 7 项 Chromium 回归烟测，覆盖 320px ~ 1440px 全分辨率
- 评论后直接对纯 Markdown 章节执行 \`patch\`，也可随时魔改 \`styles.css\`
:::

## 发布方式切换 {#publish-modes}

:::tabs
=== MCP inline publish
\`\`\`json
{
  "title": "团队实践指南",
  "slug": "team-engineering-handbook",
  "template": "docs-guide@v1",
  "files": [
    { "path": "guide.json", "content": "{...}" },
    { "path": "chapters/home.md", "content": "# ..." }
  ]
}
\`\`\`

=== 目录直传 (prepare_upload)
\`\`\`sh
# 1. prepare_upload(format="directory")
# 2. 运行返回的 curl 上传仅含 guide.json + chapters/*.md 的目录
# 3. finish_upload(uploadId, title="团队实践指南", template="docs-guide@v1")
\`\`\`
:::

## 常见边界表 {#boundaries}

| 场景 | HTTP | 错误码 | 说明 |
| --- | --- | --- | --- |
| 未知模板 ID | 404 | \`template_not_found\` | 仅内置 \`docs-guide@v1\` |
| 缺少或非法 \`guide.json\` / 缺章节 | 400 | \`template_validation_failed\` | 建 v1 前拦截，不产生脏版本 |
| 提交路径与受管壳冲突 | 400 | \`template_shell_conflict\` | 建 v1 时禁止覆盖 \`index.html\` 等壳文件 |

## 常见问题 {#faq}

<details>
<summary>如果单页需要定制专属样式或复杂图表怎么办？</summary>
<p>创建后所有文件都属于该页面，直接 <code>read(paths=["styles.css"])</code> 后 <code>patch</code>，或在 Markdown 中直接内嵌合规原生 HTML 块即可。</p>
</details>
`

export function buildDocsGuideSampleContentFiles(): ArtifactFile[] {
  return [
    { path: 'guide.json', contentType: 'application/json', body: encoder.encode(JSON.stringify(DOCS_GUIDE_V1_SAMPLE_GUIDE, null, 2)) },
    { path: 'chapters/home.md', contentType: 'text/markdown; charset=utf-8', body: encoder.encode(SAMPLE_HOME_MD) },
    { path: 'chapters/00-quick-start.md', contentType: 'text/markdown; charset=utf-8', body: encoder.encode(SAMPLE_QUICK_START_MD) },
  ]
}

export function buildDocsGuidePreviewFiles(): ArtifactFile[] {
  return [...buildDocsGuideShellFiles(DOCS_GUIDE_V1_SAMPLE_GUIDE), ...buildDocsGuideSampleContentFiles()]
}
