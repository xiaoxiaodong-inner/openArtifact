#!/usr/bin/env node
/**
 * 7-check headless Chromium regression smoke test for official template docs-guide@v1.
 * Zero external npm dependencies: uses Node built-in http, child_process, and WebSocket (CDP).
 */
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { DOCS_GUIDE_V1_APP_JS } from '../packages/core/src/templates/docs-guide-v1/app.ts'
import { DOCS_GUIDE_V1_CONTRACT, buildDocsGuidePreviewFiles } from '../packages/core/src/templates/docs-guide-v1/shell.ts'

const VIEWPORTS = [320, 375, 390, 412, 768, 1024, 1280, 1440]

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`)
}

function findChromeBinary() {
  const candidates = [
    process.env.OA_CHROME,
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean)

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }

  for (const cmd of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try {
      const resolved = execFileSync('which', [cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      if (resolved && existsSync(resolved)) return resolved
    } catch {
      // keep searching
    }
  }

  const playwrightRoots = [
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
    path.join(os.homedir(), '.cache', 'ms-playwright'),
  ]
  for (const root of playwrightRoots) {
    if (!existsSync(root)) continue
    const dirs = readdirSync(root).filter(name => name.startsWith('chromium-')).sort().reverse()
    for (const dir of dirs) {
      const bins = [
        path.join(root, dir, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
        path.join(root, dir, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        path.join(root, dir, 'chrome-linux', 'chrome'),
      ]
      for (const bin of bins) {
        if (existsSync(bin)) return bin
      }
    }
  }
  throw new Error('No Chrome/Chromium binary found. Set OA_CHROME or CHROME_PATH.')
}

function startTemplateServer(files) {
  const byPath = new Map(files.map(file => [file.path, file]))
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const origin = `http://${req.headers.host}`
      let pathname = decodeURIComponent(url.pathname).replace(/^\/+/, '')
      if (pathname === '' || pathname.endsWith('/')) pathname += 'index.html'
      const file = byPath.get(pathname)
      if (!file) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Not found')
        return
      }
      // Exact UsercontentFiles strict CSP (no allow-same-origin) + Access-Control-Allow-Origin: *.
      const csp = [
        "default-src 'none'",
        `script-src 'unsafe-inline' ${origin}`,
        `style-src 'unsafe-inline' ${origin} https://fonts.googleapis.com`,
        `font-src ${origin} https://fonts.gstatic.com data:`,
        `img-src ${origin} data: blob:`,
        `media-src ${origin} data: blob:`,
        `connect-src ${origin}`,
        "base-uri 'none'",
        "form-action 'none'",
        'sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads',
      ].join('; ')
      res.writeHead(200, {
        'Content-Type': file.contentType,
        'Content-Security-Policy': csp,
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      })
      res.end(Buffer.from(file.body))
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolve({ server, origin: `http://127.0.0.1:${addr.port}` })
    })
  })
}

async function launchChromium(chromeBin) {
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'oa-docs-guide-smoke-'))
  const proc = spawn(
    chromeBin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--disable-extensions',
      '--disable-background-networking',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = ''
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for Chrome DevTools URL.\n${stderr}`)), 15_000)
    proc.stderr.on('data', chunk => {
      stderr += chunk.toString('utf8')
      const match = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderr)
      if (match) {
        clearTimeout(timer)
        resolve(match[1])
      }
    })
    proc.once('exit', code => {
      clearTimeout(timer)
      reject(new Error(`Chrome exited early with code ${code}.\n${stderr}`))
    })
  })

  const debugOrigin = new URL(wsUrl).origin.replace(/^ws:/, 'http:')
  const targets = await (await fetch(`${debugOrigin}/json/list`)).json()
  const pageTarget = targets.find(target => target.type === 'page' && target.webSocketDebuggerUrl)
  if (!pageTarget) throw new Error('No CDP page target found')

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true })
    ws.addEventListener('error', reject, { once: true })
  })

  let nextId = 1
  const pending = new Map()
  const listeners = new Map()

  ws.addEventListener('message', event => {
    const msg = JSON.parse(String(event.data))
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(`CDP error ${msg.error.code}: ${msg.error.message}`))
      else resolve(msg.result)
    } else if (msg.method && listeners.has(msg.method)) {
      for (const fn of listeners.get(msg.method)) fn(msg.params)
    }
  })

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++
      pending.set(id, { resolve, reject })
      ws.send(JSON.stringify({ id, method, params }))
    })

  const on = (method, fn) => {
    if (!listeners.has(method)) listeners.set(method, [])
    listeners.get(method).push(fn)
  }

  const evalJs = async expression => {
    const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (res.exceptionDetails) {
      throw new Error(`Runtime exception: ${res.exceptionDetails.text ?? JSON.stringify(res.exceptionDetails)}`)
    }
    return res.result?.value
  }

  const waitFor = async (predicateExpr, timeoutMs = 8000, label = predicateExpr) => {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      if (await evalJs(`Boolean(${predicateExpr})`)) return
      await new Promise(r => setTimeout(r, 60))
    }
    throw new Error(`Timed out waiting for: ${label}`)
  }

  const close = () => {
    try { ws.close() } catch {}
    try { proc.kill('SIGKILL') } catch {}
    try { rmSync(userDataDir, { recursive: true, force: true }) } catch {}
  }

  return { send, on, evalJs, waitFor, close }
}

async function main() {
  // Check 7: Contract size <= 2,048 UTF-8 bytes & static shell constraints
  const contractBytes = Buffer.byteLength(JSON.stringify(DOCS_GUIDE_V1_CONTRACT), 'utf8')
  assert(contractBytes <= 2048, `Contract size ${contractBytes} exceeds 2,048 UTF-8 bytes`)
  const appJsBytes = Buffer.byteLength(DOCS_GUIDE_V1_APP_JS, 'utf8')
  assert(appJsBytes <= 18_432, `app.js size ${appJsBytes} exceeds 18,432 bytes`)
  assert(!/\blocalStorage\b|\bsessionStorage\b|document\.cookie/.test(DOCS_GUIDE_V1_APP_JS), 'app.js must not reference storage APIs')
  console.log(`✓ [7/7] Contract size = ${contractBytes} B (<= 2,048 B), app.js = ${appJsBytes} B (<= 18,432 B), 0 storage APIs`)

  const previewFiles = buildDocsGuidePreviewFiles()
  const fileText = p => new TextDecoder().decode(previewFiles.find(f => f.path === p).body)
  const { server, origin } = await startTemplateServer(previewFiles)
  const chromeBin = findChromeBinary()
  const cdp = await launchChromium(chromeBin)

  const consoleErrors = []
  const pageExceptions = []
  const failedRequests = []

  try {
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Network.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })

    cdp.on('Runtime.consoleAPICalled', params => {
      if (params.type === 'error') consoleErrors.push(params.args.map(a => a.value ?? a.description).join(' '))
    })
    cdp.on('Runtime.exceptionThrown', params => {
      pageExceptions.push(params.exceptionDetails?.exception?.description ?? params.exceptionDetails?.text ?? 'Unknown exception')
    })
    cdp.on('Network.loadingFailed', params => {
      failedRequests.push(`${params.errorText} (${params.type})`)
    })

    // Check 1: Sandbox safety (opaque origin 'null', loads guide.json + chapters/*.md, zero errors)
    await cdp.send('Page.navigate', { url: `${origin}/?theme=light` })
    await cdp.waitFor(`document.querySelector('#main .prose') && document.querySelectorAll('#site-nav .nav-item').length >= 3`, 8000, 'initial guide render')
    const sandboxInfo = await cdp.evalJs(`({
      origin: window.origin,
      navCount: document.querySelectorAll('#site-nav .nav-item').length,
      brandTitle: document.getElementById('brand-title')?.textContent?.trim(),
      sourceFile: document.querySelector('#main .prose')?.getAttribute('data-source-file'),
    })`)
    assert(sandboxInfo.origin === 'null', `Expected opaque sandbox origin "null", got "${sandboxInfo.origin}"`)
    assert(sandboxInfo.navCount >= 3, `Expected >= 3 nav items, got ${sandboxInfo.navCount}`)
    assert(sandboxInfo.sourceFile === 'chapters/home.md', `Expected data-source-file="chapters/home.md", got "${sandboxInfo.sourceFile}"`)
    console.log(`✓ [1/7] Sandbox safety verified (window.origin === "null", ${sandboxInfo.navCount} nav items loaded under strict CSP)`)

    // Check 2: Sun/moon mutual exclusion across Light, Dark, and external data-theme sync
    const iconState = async () => cdp.evalJs(`(() => {
      const vis = id => {
        const el = document.getElementById(id);
        if (!el) return false;
        const st = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return !el.hasAttribute('hidden') && st.display !== 'none' && r.width > 0 && r.height > 0;
      };
      return { theme: document.documentElement.getAttribute('data-theme'), sun: vis('icon-sun'), moon: vis('icon-moon') };
    })()`)

    const lightIcons = await iconState()
    assert(lightIcons.theme === 'light' && lightIcons.sun && !lightIcons.moon, `Light theme icon mismatch: ${JSON.stringify(lightIcons)}`)

    await cdp.evalJs(`document.getElementById('btn-look').click(); document.querySelector('#theme-seg button[data-theme-val="dark"]').click();`)
    const darkIcons = await iconState()
    assert(darkIcons.theme === 'dark' && !darkIcons.sun && darkIcons.moon, `Dark theme icon mismatch: ${JSON.stringify(darkIcons)}`)

    // External viewer MutationObserver sync + accent swatch click must preserve synced theme
    await cdp.evalJs(`document.documentElement.setAttribute('data-theme', 'light')`)
    await cdp.waitFor(`!document.getElementById('icon-sun').hasAttribute('hidden') && document.getElementById('icon-moon').hasAttribute('hidden')`, 2000, 'external theme sync to light')
    const syncedIcons = await iconState()
    assert(syncedIcons.sun && !syncedIcons.moon, `External data-theme sync failed: ${JSON.stringify(syncedIcons)}`)

    await cdp.evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`)
    await cdp.waitFor(`document.getElementById('icon-sun').hasAttribute('hidden') && !document.getElementById('icon-moon').hasAttribute('hidden')`, 2000, 'external theme sync to dark')
    await cdp.evalJs(`document.querySelector('#accent-swatches button[data-accent-val="cobalt"]').click()`)
    const afterAccent = await iconState()
    assert(afterAccent.theme === 'dark' && !afterAccent.sun && afterAccent.moon, `Accent click reverted externally synced dark theme: ${JSON.stringify(afterAccent)}`)
    await cdp.evalJs(`document.querySelector('#accent-swatches button[data-accent-val=""]').click(); document.documentElement.setAttribute('data-theme', 'light')`)
    console.log('✓ [2/7] Sun/moon mutual exclusion & external data-theme sync (+ accent persistence) verified')

    // Check 4: Checklist TOC cleanliness & gate state
    await cdp.evalJs(`location.hash = '#/checklist'`)
    await cdp.waitFor(`document.getElementById('calm-box') && document.querySelectorAll('[data-ci]').length > 0`, 5000, 'checklist render')
    const clInitial = await cdp.evalJs(`(() => ({
      tocTexts: [...document.querySelectorAll('#toc-list a')].map(a => a.textContent.trim()),
      score: document.getElementById('calm-score').textContent.trim(),
      gate: document.getElementById('calm-gate').textContent.trim(),
      resetHidden: document.getElementById('calm-reset').hidden,
      copyHidden: document.getElementById('calm-copy-todo').hidden,
      total: document.querySelectorAll('[data-ci]').length,
    }))()`)
    assert(clInitial.total > 0, 'Checklist must have items')
    assert(clInitial.score === '0', `Expected initial score 0, got ${clInitial.score}`)
    assert(clInitial.gate.includes('暂不可交付'), `Expected initial gate 暂不可交付, got ${clInitial.gate}`)
    assert(clInitial.resetHidden === true, 'Expected #calm-reset hidden at 0 / N')
    assert(clInitial.copyHidden === false, 'Expected #calm-copy-todo visible at 0 / N')
    assert(clInitial.tocTexts.length > 0 && clInitial.tocTexts.every(t => !t.includes('本组已完成') && !t.includes('✓')), `TOC polluted: ${JSON.stringify(clInitial.tocTexts)}`)

    await cdp.evalJs(`document.querySelectorAll('[data-ci]').forEach(el => el.click())`)
    const clFull = await cdp.evalJs(`(() => ({
      score: document.getElementById('calm-score').textContent.trim(),
      gate: document.getElementById('calm-gate').textContent.trim(),
      resetHidden: document.getElementById('calm-reset').hidden,
      copyHidden: document.getElementById('calm-copy-todo').hidden,
      doneTags: document.querySelectorAll('.calm-done-tag.is-on').length,
    }))()`)
    assert(clFull.score === String(clInitial.total), `Expected full score ${clInitial.total}, got ${clFull.score}`)
    assert(clFull.gate.includes('自检全部通过'), `Expected full gate 自检全部通过, got ${clFull.gate}`)
    assert(clFull.resetHidden === false, 'Expected #calm-reset visible when checked')
    assert(clFull.copyHidden === true, 'Expected #calm-copy-todo hidden when all passed')
    assert(clFull.doneTags > 0, 'Expected .calm-done-tag.is-on when groups complete')
    await cdp.evalJs(`document.getElementById('calm-reset').click()`)
    const scoreAfterReset = await cdp.evalJs(`document.getElementById('calm-score').textContent.trim()`)
    assert(scoreAfterReset === '0', `Expected score 0 after reset, got ${scoreAfterReset}`)
    console.log(`✓ [4/7] Checklist TOC cleanliness & gate state verified (0/${clInitial.total} -> ${clInitial.total}/${clInitial.total} -> reset)`)

    // Check 5: Weighted ⌘K search & <mark> highlight
    // Wait briefly for idle search index build
    await cdp.waitFor(`(document.getElementById('btn-search').click(), document.getElementById('search-input').value = 'Readiness', document.getElementById('search-input').dispatchEvent(new Event('input')), document.querySelectorAll('#search-results a').length > 0)`, 6000, 'search index ready')
    const termHit = await cdp.evalJs(`(() => {
      const first = document.querySelector('#search-results a');
      return {
        title: first?.querySelector('.search-item__title')?.textContent?.trim(),
        mark: first?.querySelector('mark.search-hl')?.textContent,
      };
    })()`)
    assert(termHit.title === 'Readiness', `Expected exact glossary hit "Readiness" ranked #1, got "${termHit.title}"`)
    assert(termHit.mark?.toLowerCase() === 'readiness', `Expected <mark class="search-hl"> highlight, got "${termHit.mark}"`)

    await cdp.evalJs(`(() => {
      const inp = document.getElementById('search-input');
      inp.value = '发布方式切换';
      inp.dispatchEvent(new Event('input'));
    })()`)
    const secHit = await cdp.evalJs(`(() => {
      const first = document.querySelector('#search-results a');
      return {
        title: first?.querySelector('.search-item__title')?.textContent?.trim(),
        mark: first?.querySelector('mark.search-hl')?.textContent,
      };
    })()`)
    assert(secHit.title === '发布方式切换', `Expected exact section hit "发布方式切换" ranked #1, got "${secHit.title}"`)
    assert(secHit.mark === '发布方式切换', `Expected section <mark> highlight, got "${secHit.mark}"`)
    await cdp.evalJs(`document.getElementById('search-close').click()`)
    console.log('✓ [5/7] Weighted ⌘K search & <mark class="search-hl"> highlight verified')

    // Check 6: Verbatim text fidelity + all 5 shortcodes + data-source-file + stable heading IDs
    await cdp.evalJs(`location.hash = '#/home'`)
    await cdp.waitFor(`document.querySelector('#main .prose')?.getAttribute('data-source-file') === 'chapters/home.md'`, 5000, 'home render')
    const homeMd = fileText('chapters/home.md')
    const homeCheck = await cdp.evalJs(`(() => {
      const prose = document.querySelector('#main .prose');
      return {
        sourceFile: prose.getAttribute('data-source-file'),
        headingIds: [...prose.querySelectorAll('h2[id], h3[id]')].map(h => h.id),
        paragraphs: [...prose.querySelectorAll('p')].map(p => p.textContent.trim()).filter(Boolean),
        hasFlow: !!prose.querySelector('.fm'),
        hasBanner: !!prose.querySelector('.banner'),
        hasKpi: !!prose.querySelector('.kpi-grid'),
      };
    })()`)
    assert(homeCheck.sourceFile === 'chapters/home.md', 'Missing data-source-file on home chapter')
    assert(homeCheck.headingIds.includes('flywheel'), `Expected explicit heading id "flywheel", got ${JSON.stringify(homeCheck.headingIds)}`)
    assert(homeCheck.hasFlow && homeCheck.hasBanner && homeCheck.hasKpi, `Missing home shortcodes: ${JSON.stringify(homeCheck)}`)
    const sampleHomeParagraph = homeCheck.paragraphs.find(p => p.includes('所有壳文件在创建 v1 时完整拷贝进页面'))
    assert(sampleHomeParagraph && homeMd.includes(sampleHomeParagraph), `Home paragraph not verbatim in chapters/home.md: "${sampleHomeParagraph}"`)

    await cdp.evalJs(`location.hash = '#/00-quick-start'`)
    await cdp.waitFor(`document.querySelector('#main .prose')?.getAttribute('data-source-file') === 'chapters/00-quick-start.md'`, 5000, 'quick-start render')
    const quickStartMd = fileText('chapters/00-quick-start.md')
    const fidelity = await cdp.evalJs(`(() => {
      const prose = document.querySelector('#main .prose');
      const tabBtns = [...prose.querySelectorAll('[data-tabs] [role="tab"]')];
      if (tabBtns[1]) tabBtns[1].click();
      return {
        sourceFile: prose.getAttribute('data-source-file'),
        headingIds: [...prose.querySelectorAll('h2[id], h3[id]')].map(h => h.id),
        listItems: [...prose.querySelectorAll('li')].map(li => li.textContent.trim()).filter(Boolean),
        hasCompare: !!prose.querySelector('.ba-grid'),
        hasTabs: !!prose.querySelector('.tabs'),
        secondTabSelected: tabBtns[1]?.getAttribute('aria-selected') === 'true',
        hasCode: !!prose.querySelector('.code-block'),
        hasTable: !!prose.querySelector('.table-wrap table'),
        hasDetails: !!prose.querySelector('details summary'),
      };
    })()`)
    assert(fidelity.sourceFile === 'chapters/00-quick-start.md', 'Missing data-source-file on quick-start chapter')
    assert(fidelity.headingIds.includes('before-after') && fidelity.headingIds.includes('publish-modes'), `Expected explicit heading ids, got ${JSON.stringify(fidelity.headingIds)}`)
    assert(fidelity.hasCompare && fidelity.hasTabs && fidelity.secondTabSelected && fidelity.hasCode && fidelity.hasTable && fidelity.hasDetails, `Missing quick-start DOM: ${JSON.stringify(fidelity)}`)
    const sampleListItem = fidelity.listItems.find(li => li.includes('重复消耗上下文'))
    assert(sampleListItem && quickStartMd.includes(sampleListItem), `Rendered list item not found verbatim in source Markdown: "${sampleListItem}"`)
    console.log('✓ [6/7] Verbatim fidelity, data-source-file, stable IDs, and all 5 shortcodes verified')

    // Check 3: Zero horizontal overflow across all 8 viewports on home, 00-quick-start, and checklist
    const routes = ['home', '00-quick-start', 'checklist']
    for (const width of VIEWPORTS) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height: 900,
        deviceScaleFactor: 1,
        mobile: width <= 640,
      })
      for (const route of routes) {
        await cdp.evalJs(`location.hash = '#/${route}'`)
        const expected = route === 'checklist'
          ? `document.getElementById('calm-box')`
          : `document.querySelector('#main .prose')?.getAttribute('data-source-file') === 'chapters/${route}.md'`
        await cdp.waitFor(expected, 5000, `route ${route} at ${width}px`)
        const metrics = await cdp.evalJs(`({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })`)
        assert(
          metrics.scrollWidth <= metrics.innerWidth,
          `Horizontal overflow on #/${route} at ${width}px: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
        )
      }
    }
    console.log(`✓ [3/7] Zero horizontal overflow verified across ${VIEWPORTS.length} viewports × ${routes.length} routes (${VIEWPORTS.length * routes.length} checks)`)

    assert(consoleErrors.length === 0, `Console errors observed: ${consoleErrors.join(' | ')}`)
    assert(pageExceptions.length === 0, `Page exceptions observed: ${pageExceptions.join(' | ')}`)
    assert(failedRequests.length === 0, `Failed requests observed: ${failedRequests.join(' | ')}`)

    // Regression probes: pre-boot viewer data-theme preservation, & query-param URLs, and entity-safe search highlight
    const probeGuide = {
      schemaVersion: 1,
      lang: 'en',
      title: 'Camp & Co Probe',
      glossary: { 'Camp & Co': 'Entity-safe search term' },
      nav: [{ group: 'Probe', items: [{ id: 'p1', title: 'Camp & Co', file: 'chapters/p1.md' }] }],
    }
    const probeIndex = new TextDecoder().decode(previewFiles.find(f => f.path === 'index.html').body).replace(
      '<head>',
      `<head><script>document.documentElement.setAttribute('data-theme', 'dark');</script>`,
    )
    const probeFiles = [
      ...previewFiles.filter(f => f.path !== 'index.html' && f.path !== 'guide.json' && !f.path.startsWith('chapters/')),
      { path: 'index.html', contentType: 'text/html; charset=utf-8', body: new TextEncoder().encode(probeIndex) },
      { path: 'guide.json', contentType: 'application/json', body: new TextEncoder().encode(JSON.stringify(probeGuide)) },
      { path: 'chapters/p1.md', contentType: 'text/markdown; charset=utf-8', body: new TextEncoder().encode('Visit [Query Link](https://example.com/a?x=1&y=2) now.') },
    ]
    const probeSrv = await startTemplateServer(probeFiles)
    try {
      await cdp.send('Page.navigate', { url: `${probeSrv.origin}/` })
      await cdp.waitFor(`document.querySelector('#main .prose a')`, 5000, 'probe chapter render')
      const probeRes = await cdp.evalJs(`(() => {
        const a = document.querySelector('#main .prose a');
        return {
          theme: document.documentElement.getAttribute('data-theme'),
          moonVisible: !document.getElementById('icon-moon').hasAttribute('hidden'),
          href: a?.getAttribute('href'),
        };
      })()`)
      assert(probeRes.theme === 'dark' && probeRes.moonVisible, `Pre-boot data-theme="dark" was overwritten: ${JSON.stringify(probeRes)}`)
      assert(probeRes.href === 'https://example.com/a?x=1&y=2', `Double-escaped query-param URL: ${probeRes.href}`)

      await cdp.waitFor(`(document.getElementById('btn-search').click(), document.getElementById('search-input').value = 'amp', document.getElementById('search-input').dispatchEvent(new Event('input')), document.querySelectorAll('#search-results a').length > 0)`, 5000, 'probe search')
      const entityCheck = await cdp.evalJs(`document.querySelector('#search-results .search-item__title')?.innerHTML`)
      assert(entityCheck === 'C<mark class="search-hl">amp</mark> &amp; Co', `Corrupted HTML entity in search highlight: ${entityCheck}`)
    } finally {
      probeSrv.server.close()
    }
    console.log('✓ [regression] Pre-boot theme sync, & query-param links, and entity-safe search highlight verified')
    console.log('All 7 docs-guide@v1 Chromium regression checks passed!')
  } finally {
    cdp.close()
    server.close()
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
