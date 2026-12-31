import { beforeAll, describe, expect, it } from 'vitest'
import { APP_ORIGIN, TestApp } from './test-app.ts'
import { messagesFor } from '../src/i18n/messages.ts'
import { ICON_NAMES, renderIconSvg } from '../src/pages/icons.ts'
import { LoginPage } from '../src/pages/login-page.ts'

const app = new TestApp()
let authorCookie = ''
let reviewerCookie = ''
let agentToken = ''

beforeAll(async () => {
  authorCookie = await app.signIn('lin@example.com')
  reviewerCookie = await app.signIn('zhou@example.com')
  agentToken = await app.createToken(authorCookie)
})

async function pageText(path: string, cookie?: string): Promise<string> {
  const response = await app.request(path, cookie ? { cookie } : {})
  expect(response.status).toBe(200)
  return response.text()
}

describe('login page', () => {
  it('offers email sign-in and only the providers the deployment configured', async () => {
    const loginMarkup = await pageText('/login?next=/settings/agents')

    expect(loginMarkup).toContain('发送验证码')
    expect(loginMarkup).toContain('autocomplete="one-time-code"')
    expect(loginMarkup).toContain('data-next-path="/settings/agents"')
    expect(loginMarkup).not.toContain('data-provider-id')
  })

  it('outlines every provider button with its mark, so the only filled button sends the code', async () => {
    const providers = [
      { providerId: 'github', label: 'GitHub', kind: 'social' as const },
      { providerId: 'google', label: 'Google', kind: 'social' as const },
    ]

    const markup = await LoginPage.render(messagesFor('zh-CN'), providers, '/').text()
    const providerButtons = markup.match(/<button[^>]*data-provider-id[^>]*>.*?<\/button>/gs) ?? []

    expect(providerButtons).toHaveLength(2)
    expect(providerButtons.every(button => button.includes('login-provider__mark') && !button.includes('data-variant'))).toBe(true)
    expect(markup.match(/data-variant="primary"/g)).toHaveLength(1)
    expect(markup).toContain('用 GitHub 登录')
  })

  it('explains first use beside SSO but prioritizes the return path for gated links', async () => {
    const providers = [{ providerId: 'github', label: 'GitHub', kind: 'social' as const }]
    const render = (path: string) => LoginPage.render(messagesFor('zh-CN'), providers, path, null, false).text()
    const home = await render('/')
    const shared = await render('/a/demo')
    expect(home).toContain('登录 Open Artifact')
    expect(home).toMatch(/class="xxd-stack login-providers".*首次登录会为你创建个人工作区/)
    expect(shared).toContain('登录后继续查看')
    expect(shared).not.toContain('首次登录会为你创建个人工作区')
    expect(shared).toContain('data-next-path="/a/demo"')
  })

  it('says sign-in will lead back to the page the person came from, only when there is one', async () => {
    const fromSharedLink = await pageText('/login?next=/a/some-artifact')
    const plain = await pageText('/login')

    expect(fromSharedLink).toContain('你要打开的页面需要登录后才能看。登录后会直接打开它。')
    expect(plain).not.toContain('你要打开的页面需要登录后才能看。登录后会直接打开它。')
    expect(plain).toContain('输入邮箱，我们发一个 6 位验证码。新邮箱会自动注册。')
  })

  it.each(['//evil.example/steal', '/\t/evil.example', '/\\evil.example', 'https://evil.example/'])('never redirects off the site after sign-in (next=%s)', async nextPath => {
    const loginMarkup = await pageText(`/login?next=${encodeURIComponent(nextPath)}`)
    const signedInRedirect = await app.request(`/login?next=${encodeURIComponent(nextPath)}`, { cookie: authorCookie })

    expect(loginMarkup).toContain('data-next-path="/"')
    expect(signedInRedirect.headers.get('Location')).toBe(`${APP_ORIGIN}/`)
  })

  it('sends a signed-in person straight on', async () => {
    const response = await app.request('/login?next=/settings/profile', { cookie: authorCookie })

    expect(response.headers.get('Location')).toBe(`${APP_ORIGIN}/settings/profile`)
  })
})

function cardTitlesOf(markup: string): string[] {
  return [...markup.matchAll(/artifact-card__title" title="([^"]*)"/g)].map(match => match[1] ?? '')
}

describe('home page', () => {
  it('lists artifacts with author and agent, filters them, and escapes titles', async () => {
    const hostileTitle = '<img src=x onerror=alert(1)>'
    const designDoc = await app.publish({ token: agentToken, agentClient: 'Claude Code' }, 'Design doc')
    await app.publish({ token: agentToken, agentClient: 'Codex' }, hostileTitle)
    await app.request(`/api/artifacts/${designDoc.artifactId}/comments`, { method: 'POST', cookie: reviewerCookie, body: { body: 'fix the diagram', forAgent: true } })

    const homeMarkup = await pageText('/', authorCookie)
    const waitingMarkup = await pageText('/?filter=waiting_for_my_agent', authorCookie)
    const codexMarkup = await pageText('/?agent=Codex', authorCookie)
    const searchMarkup = await pageText('/?q=design', authorCookie)

    expect(homeMarkup).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(homeMarkup).not.toContain(hostileTitle)
    expect(homeMarkup).toContain('1 条未解决评论')
    expect(homeMarkup).toContain('Claude Code')
    expect(waitingMarkup).toContain('Design doc')
    expect(waitingMarkup).not.toContain('onerror')
    expect(codexMarkup).not.toContain('Design doc')
    expect(searchMarkup).toContain('Design doc')
    expect(searchMarkup).not.toContain('onerror')
  })

  it('shows who waits for me and for my agent, on my artifacts and in threads I joined', async () => {
    const reviewerToken = await app.createToken(reviewerCookie)
    const askedAgent = await app.publish({ token: agentToken }, 'Asked agent')
    const askedMe = await app.publish({ token: agentToken }, 'Asked me')
    const answeredMe = await app.publish({ token: reviewerToken }, 'Answered me')
    const settled = await app.publish({ token: agentToken }, 'Settled')
    const comment = async (cookie: string, artifactId: string, body: Record<string, unknown>) =>
      (await app.json<{ comment: { commentId: string } }>(`/api/artifacts/${artifactId}/comments`, { method: 'POST', cookie, body })).body.comment.commentId
    await comment(reviewerCookie, askedAgent.artifactId, { body: '加一张图', forAgent: true })
    await comment(reviewerCookie, askedMe.artifactId, { body: '谁来定价？' })
    await comment(reviewerCookie, askedMe.artifactId, { body: '还有一个问题' })
    const myQuestion = await comment(authorCookie, answeredMe.artifactId, { body: '数据从哪来？' })
    await comment(reviewerCookie, answeredMe.artifactId, { body: '财务系统', parentId: myQuestion })
    const settledQuestion = await comment(reviewerCookie, settled.artifactId, { body: '错别字' })
    await app.request(`/api/comments/${settledQuestion}`, { method: 'PATCH', cookie: authorCookie, body: { resolved: true } })

    const homeMarkup = await pageText('/', authorCookie)
    const forMeMarkup = await pageText('/?filter=waiting_for_me', authorCookie)
    const forMyAgentMarkup = await pageText('/?filter=waiting_for_my_agent', authorCookie)
    const reviewerForMeMarkup = await pageText('/?filter=waiting_for_me', reviewerCookie)

    expect(homeMarkup).toContain('2 条未解决评论</span>')
    expect(homeMarkup).toContain('1 条未解决评论 · 其中 1 条修改建议')
    expect(homeMarkup).toContain('等我处理')
    expect(homeMarkup).toContain('等我的 Agent 处理')
    expect(homeMarkup).not.toContain('待 Agent 处理')
    expect(homeMarkup).toContain('data-xxd-popover="notification-panel"')
    expect(forMeMarkup).toContain('Asked me')
    expect(forMeMarkup).toContain('Answered me')
    expect(forMeMarkup).not.toContain('Asked agent')
    expect(forMeMarkup).not.toContain('Settled')
    expect(forMyAgentMarkup).toContain('Asked agent')
    expect(forMyAgentMarkup).not.toContain('Asked me')
    expect(reviewerForMeMarkup).not.toContain('Answered me')
  })

  it('finds artifacts by title, author name or agent, keeps search across sort/source changes, and retains supported filters when switching sidebar views', async () => {
    await app.request('/api/me', { method: 'PATCH', cookie: reviewerCookie, body: { name: '周晓' } })
    const reviewerToken = await app.createToken(reviewerCookie)
    await app.publish({ token: reviewerToken, agentClient: 'Gemini CLI' }, 'Quarterly numbers')

    const byAuthor = await pageText(`/?q=${encodeURIComponent('周晓')}`, authorCookie)
    const byAgent = await pageText('/?q=gemini', authorCookie)
    const withinSource = await pageText('/?agent=Gemini%20CLI&q=quarterly', authorCookie)

    expect(byAuthor).toContain('Quarterly numbers')
    expect(byAuthor).toMatch(/搜索「周晓」· \d+ 个/)
    expect(byAgent).toContain('Quarterly numbers')
    expect(withinSource).toMatch(/<button [^>]*data-open-search/)
    expect(withinSource).toMatch(/搜索「quarterly」· 1 个/)
    expect(withinSource).toContain('<option value="/?agent=Gemini+CLI&amp;sort=title&amp;q=quarterly"')
    expect(withinSource).toMatch(/class="home-pill__clear" href="\/\?q=quarterly" aria-label="清除筛选：Gemini CLI"/)
    expect(withinSource).toMatch(/class="xxd-sidebar__item"\s+href="\/\?filter=mine&amp;agent=Gemini\+CLI&amp;q=quarterly"/)
  })

  it('scopes facet counts to the current sidebar view, supports author filtering, and switches cleanly between grid and list views', async () => {
    const reviewerToken = await app.createToken(reviewerCookie)
    await app.publish({ token: reviewerToken, agentClient: 'Cursor' }, 'Reviewer Cursor Doc')
    await app.publish({ token: agentToken, agentClient: 'Claude Code' }, 'Author Claude Doc')
    const { body: reviewerMe } = await app.json<{ user: { userId: string } }>('/api/me', { cookie: reviewerCookie })

    const allHome = await pageText('/', authorCookie)
    const mineHome = await pageText('/?filter=mine', authorCookie)
    const byAuthor = await pageText(`/?author=${encodeURIComponent(reviewerMe.user.userId)}`, authorCookie)
    const listView = await pageText('/?view=list', authorCookie)

    // Author pill is available on All, hidden on Published by me.
    expect(allHome).toContain('data-filter-pill="author"')
    expect(mineHome).not.toContain('data-filter-pill="author"')
    // Facet counts in Published by me exclude Cursor (only published by reviewer).
    expect(mineHome).not.toContain('href="/?filter=mine&amp;agent=Cursor"')
    // Author filter narrows strictly to that author's artifacts.
    expect(byAuthor).toContain('Reviewer Cursor Doc')
    expect(byAuthor).not.toContain('Author Claude Doc')
    expect(byAuthor).toMatch(/href="\/\?filter=mine" title="[^"]+" data-resets-scope/)
    expect(byAuthor).toContain(`href="/?filter=starred&amp;author=${reviewerMe.user.userId}"`)
    expect(byAuthor).toContain('data-xxd-menu="home-filters"')
    // List view renders a compact table with zero preview iframes or data-preview-src attributes.
    expect(listView).toContain('artifact-list-table')
    expect(listView).toContain('Reviewer Cursor Doc')
    expect(listView).not.toContain('data-preview-src=')
  })

  it('says why a list is empty and offers the step that fills it, clearing only the search when the search found nothing', async () => {
    const noMatch = await pageText('/?filter=mine&q=zzzz-nothing', authorCookie)
    const nothingShared = await pageText('/?filter=shared', authorCookie)

    expect(noMatch).toContain('href="/?q=zzzz-nothing">在当前工作区搜索')
    expect(noMatch).toContain('没有找到「zzzz-nothing」')
    expect(noMatch).toContain('href="/?filter=mine">清除搜索')
    expect(nothingShared).toContain('还没有人把页面分享给你')
    expect(nothingShared).toContain('<h1 class="xxd-page-header__title">分享给我的<span class="home-scope">跨工作区 · <span class="home-count" data-total="0">0 个页面</span></span></h1>')
  })

  it('keeps long titles to two lines with the full title on hover, and says who published through what', async () => {
    const longTitle = '产品 A 发布计划：从需求评审、设计稿确认、灰度发布到全量上线的完整时间线与每一步的负责人和验收标准'
    await app.publish({ token: agentToken, agentClient: 'Claude Code' }, longTitle)
    await app.publish({ cookie: authorCookie }, 'Written on the web')

    const homeMarkup = await pageText('/', authorCookie)

    expect(homeMarkup).toContain(`<p class="xxd-card__title artifact-card__title" title="${longTitle}">`)
    expect(homeMarkup).toContain('lin 用 Claude Code 发布')
    expect(homeMarkup).toContain('lin 在网页上发布')
  })

  it('offers a skip link to the main content as the first thing on the page', async () => {
    const homeMarkup = await pageText('/', authorCookie)

    expect(homeMarkup).toMatch(/<body class="xxd-page"><a class="xxd-sr-only-focusable" href="#main">跳到内容<\/a>/)
    expect(homeMarkup).toContain('<main class="app-main" id="main"')
  })

  it('says when each artifact changed as a relative time with the full time on hover', async () => {
    await app.publish({ token: agentToken }, 'Timed page')

    const homeMarkup = await pageText('/', authorCookie)

    expect(homeMarkup).toMatch(/<time datetime="\d{4}-\d{2}-\d{2}T[^"]+" title="\d{4}-\d{2}-\d{2} \d{2}:\d{2}" data-relative>刚刚<\/time>/)
  })

  it('queues live previews from the usercontent origin via data-preview-src, isolated from the app', async () => {
    const homeResponse = await app.request('/', { cookie: authorCookie })
    const homeMarkup = await homeResponse.text()

    expect(homeMarkup).toMatch(/class="xxd-card__media artifact-cover" data-preview-src="http:\/\/usercontent\.test\/s\/[^"]+index\.html\?preview"/)
    expect(homeMarkup).not.toContain('<iframe class="artifact-cover__preview"')
    expect(homeResponse.headers.get('Content-Security-Policy')).toContain('frame-src http://usercontent.test')
  })

  it('separates what I published from what was shared with me', async () => {
    const reviewerToken = await app.createToken(reviewerCookie)
    const reviewerDoc = await app.publish({ token: reviewerToken }, 'Reviewer only', '<h1>x</h1>', 'specified')
    await app.grant(reviewerCookie, reviewerDoc.artifactId, 'lin@example.com', 'commenter')

    const mineMarkup = await pageText('/?filter=mine', authorCookie)
    const sharedMarkup = await pageText('/?filter=shared', authorCookie)

    expect(mineMarkup).not.toContain('Reviewer only')
    expect(sharedMarkup).toContain('Reviewer only')
  })

  it('names a reach only when it differs from the workspace default, shows the version only after a revision, and leaves a count of zero blank', async () => {
    await app.publish({ token: agentToken }, 'Team roadmap', '<h1>x</h1>', 'workspace')
    await app.publish({ token: agentToken }, 'Private notes', '<h1>x</h1>', 'private')
    const revised = await app.publish({ token: agentToken }, 'Revised brief', '<h1>v1</h1>')
    await app.request(`/api/artifacts/${revised.artifactId}`, { method: 'PUT', token: agentToken, body: { baseVersion: 1, files: [{ path: 'index.html', content: '<h1>v2</h1>' }] } })
    const newcomerCookie = await app.signIn('newcomer@example.com')

    const authorHome = await pageText('/', authorCookie)
    const newcomerHome = await pageText('/', newcomerCookie)
    const cardOf = (title: string) => {
      const titleAt = authorHome.indexOf(`title="${title}"`)
      return authorHome.slice(authorHome.lastIndexOf('<article class="xxd-card artifact-card"', titleAt), authorHome.indexOf('</article>', titleAt))
    }

    expect(cardOf('Team roadmap')).not.toContain('class="artifact-chip" data-visibility="workspace"')
    expect(cardOf('Team roadmap')).toContain('data-audience="工作区内可见"')
    expect(cardOf('Private notes')).toContain('data-audience="私有"')
    expect(cardOf('Private notes')).toMatch(/<span class="artifact-chip" data-visibility="private"[^>]*>.*私有<\/span>/)
    expect(cardOf('Team roadmap')).not.toContain('>v1</span>')
    expect(cardOf('Revised brief')).toContain('<span class="xxd-mono">v2</span>')
    expect(newcomerHome).toMatch(/href="\/\?filter=mine"[^>]*>.*?我发布的<\/span><span class="xxd-badge"\s+title="0 个页面"><\/span>/)
  })

  it('lists only private pages under ?visibility=private, with a tag that clears it', async () => {
    const ownerCookie = await app.signIn('visibility-owner@example.com')
    await app.publish({ cookie: ownerCookie }, 'Open plan', '<h1>x</h1>', 'workspace')
    await app.publish({ cookie: ownerCookie }, 'Secret plan', '<h1>x</h1>', 'private')

    const everything = await pageText('/?filter=mine', ownerCookie)
    const privateOnly = await pageText('/?filter=mine&visibility=private', ownerCookie)

    expect(cardTitlesOf(everything).sort()).toEqual(['Open plan', 'Secret plan'])
    expect(cardTitlesOf(privateOnly)).toEqual(['Secret plan'])
    expect(privateOnly).toMatch(/class="home-pill__clear" href="\/\?filter=mine" aria-label="清除筛选：私有"/)
    expect(everything).not.toContain('home-pill__clear')
  })

  it('orders the cards by title under ?sort=title', async () => {
    const ownerCookie = await app.signIn('sort-owner@example.com')
    for (const title of ['Cherry', 'Apple', 'Banana']) await app.publish({ cookie: ownerCookie }, title)

    const byTitle = await pageText('/?filter=mine&sort=title', ownerCookie)

    expect(cardTitlesOf(byTitle)).toEqual(['Apple', 'Banana', 'Cherry'])
  })

  it('shows 24 cards a page with the total beside the heading, a link to the rest, and a way back to the start', async () => {
    const ownerCookie = await app.signIn('paging-owner@example.com')
    const titles = Array.from({ length: 25 }, (_, index) => `Paged ${String(index + 1).padStart(2, '0')}`)
    for (const title of titles) await app.publish({ cookie: ownerCookie }, title)

    const firstPage = await pageText('/?filter=mine', ownerCookie)
    const secondPage = await pageText('/?filter=mine&from=24', ownerCookie)

    expect(cardTitlesOf(firstPage)).toHaveLength(24)
    expect(firstPage).toContain('<span class="home-count" data-total="25">25 个页面</span>')
    expect(firstPage).toMatch(/<a [^>]*href="\/\?filter=mine&amp;from=24"[^>]*data-load-more/)
    expect(cardTitlesOf(secondPage)).toHaveLength(1)
    expect([...cardTitlesOf(firstPage), ...cardTitlesOf(secondPage)].sort()).toEqual(titles)
    expect(secondPage).not.toContain('data-load-more')
    expect(secondPage).toMatch(/<a [^>]*href="\/\?filter=mine"[^>]*>.*?回到开头<\/a>/)
  })
})

describe('viewer page', () => {
  const configOf = (markup: string) => JSON.parse(markup.match(/<script type="application\/json" id="viewer-config">(.*?)<\/script>/s)?.[1] ?? '{}')

  it('puts the artifact first with a slim bar, comments on the page, and the page data out of reach of markup injection', async () => {
    const published = await app.publish({ token: agentToken }, '</script><script>alert(1)</script>', '<h1>v1</h1>')

    const authorMarkup = await pageText(published.path, authorCookie)

    expect(authorMarkup).toMatch(/<button [^>]*aria-pressed="false" aria-keyshortcuts="C"[^>]*data-comment-mode/)
    expect(authorMarkup).toContain('aria-controls="viewer-drawer"')
    expect(authorMarkup).toContain('data-write-comment')
    expect(authorMarkup).toContain('标为修改建议')
    expect(authorMarkup).toMatch(/<form class="viewer-composer" role="dialog" aria-label="写评论"/)
    expect(authorMarkup).toContain('placeholder="写评论…"')
    expect(authorMarkup).toContain('这个页面在隔离环境里运行，读不到你的登录信息')
    expect(authorMarkup).toContain('<link rel="stylesheet" href="/static/viewer.css">')
    expect(configOf(authorMarkup)).toMatchObject({ shownVersion: 1, currentVersion: 1, title: '</script><script>alert(1)</script>', permissions: { canComment: true, canEdit: true } })
    expect(authorMarkup).not.toContain('<script>alert(1)</script>')
  })

  it('shows a public audience without exposing write controls to an anonymous visitor', async () => {
    const published = await app.publish({ token: agentToken }, 'Public preview', '<p>For review</p>', 'public_link')
    const response = await app.request(published.path)
    const markup = await response.text()
    expect(response.status).toBe(200)
    expect(configOf(markup).permissions.canComment).toBe(false)
    expect(markup).not.toContain('data-write-comment')
    expect(configOf(markup).audience).toContain('公开链接')
  })

  it('tells an older version from the latest and offers overwriting the latest only to people who can edit', async () => {
    const published = await app.publish({ token: agentToken }, 'Two versions to choose from', '<h1>v1</h1>')
    await app.request(`/api/artifacts/${published.artifactId}`, { method: 'PUT', token: agentToken, body: { baseVersion: 1, files: [{ path: 'index.html', content: '<h1>v2</h1>' }] } })

    const authorMarkup = await pageText(`${published.path}?v=1`, authorCookie)
    const reviewerMarkup = await pageText(`${published.path}?v=1`, reviewerCookie)

    expect(authorMarkup).toContain('aria-label="版本 1，选择版本"')
    expect(configOf(authorMarkup)).toMatchObject({ shownVersion: 1, currentVersion: 2, olderVersion: { version: 1, authorName: 'lin' }, permissions: { canEdit: true } })
    expect(configOf(reviewerMarkup)).toMatchObject({ shownVersion: 1, permissions: { canEdit: false } })
  })

  it('shows the latest version when the address asks for one that does not exist, and says so', async () => {
    const published = await app.publish({ token: agentToken }, 'Missing version', '<h1>v1</h1>')

    const markup = await pageText(`${published.path}?v=99`, authorCookie)

    expect(configOf(markup)).toMatchObject({ shownVersion: 1, missingVersion: 99 })
    expect(markup).toMatch(new RegExp(`<iframe [^>]*src="http://usercontent\\.test/s/[^"]+/${published.artifactId}/v1/index\\.html"`))
  })
})

describe('full-screen view', () => {
  it('opens in a new tab through an app address that checks access on every visit', async () => {
    const published = await app.publish({ token: agentToken }, 'Private draft', '<h1>draft</h1>', 'private')
    const fullViewPath = `${published.path}/full`

    const viewerMarkup = await pageText(published.path, authorCookie)
    const authorResponse = await app.request(fullViewPath, { cookie: authorCookie })
    const authorMarkup = await authorResponse.text()
    const reviewerResponse = await app.request(fullViewPath, { cookie: reviewerCookie })
    const anonymousResponse = await app.request(fullViewPath)

    expect(viewerMarkup).toContain(`href="${fullViewPath}"`)
    expect(viewerMarkup).not.toMatch(/<a [^>]*href="http:\/\/usercontent\.test/)
    expect(authorResponse.status).toBe(200)
    expect(authorMarkup).toMatch(new RegExp(`<iframe [^>]*src="http://usercontent\\.test/s/[^"]+/${published.artifactId}/v1/index\\.html"`))
    expect(authorResponse.headers.get('Content-Security-Policy')).toContain('frame-src http://usercontent.test')
    expect(reviewerResponse.status).toBe(403)
    expect(anonymousResponse.status).toBe(302)
    expect(anonymousResponse.headers.get('Location')).toBe(`${APP_ORIGIN}/login?next=${encodeURIComponent(fullViewPath)}`)
  })

  it('keeps the version the person was looking at', async () => {
    const published = await app.publish({ token: agentToken }, 'Two versions', '<h1>v1</h1>')
    await app.request(`/api/artifacts/${published.artifactId}`, { method: 'PUT', token: agentToken, body: { baseVersion: 1, files: [{ path: 'index.html', content: '<h1>v2</h1>' }] } })

    const oldVersionViewer = await pageText(`${published.path}?v=1`, authorCookie)
    const oldVersionFullView = await pageText(`${published.path}/full?v=1`, authorCookie)

    expect(oldVersionViewer).toContain(`href="${published.path}/full?v=1"`)
    expect(oldVersionFullView).toContain(`/${published.artifactId}/v1/index.html`)
    expect(oldVersionFullView).toContain(`href="${published.path}?v=1">`)
    expect(oldVersionFullView).toContain('返回查看页')
  })
})

describe('addresses no page answers', () => {
  it('shows a page with the way home for an unknown address and for a method pages do not take', async () => {
    const unknown = await app.request('/no/such/page', { cookie: authorCookie })
    const wrongMethod = await app.request('/settings/agents', { method: 'DELETE', cookie: authorCookie })

    expect(unknown.status).toBe(404)
    expect(unknown.headers.get('Content-Type')).toContain('text/html')
    expect(await unknown.text()).toMatch(/这个地址不存在[\s\S]*href="\/">回到首页/)
    expect(wrongMethod.status).toBe(405)
    expect(wrongMethod.headers.get('Allow')).toBe('GET, HEAD')
    expect(await wrongMethod.text()).toContain('这个地址不存在')
  })
})

describe('content security policy', () => {
  it('runs only our own scripts and lets only pages that show artifacts frame the usercontent origin', async () => {
    const published = await app.publish({ token: agentToken }, 'Policy check')

    const viewerPolicy = (await app.request(published.path, { cookie: authorCookie })).headers.get('Content-Security-Policy') ?? ''
    const settingsPolicy = (await app.request('/settings/agents', { cookie: authorCookie })).headers.get('Content-Security-Policy') ?? ''

    expect(viewerPolicy).toContain("script-src 'self'")
    expect(viewerPolicy).toContain('frame-src http://usercontent.test')
    expect(settingsPolicy).toContain("frame-src 'none'")
    expect(settingsPolicy).toContain("frame-ancestors 'none'")
  })
})

describe('settings', () => {
  it('shows MCP setup with this instance address, tokens and the guide pack', async () => {
    const settingsMarkup = await pageText('/settings/agents', authorCookie)

    expect(settingsMarkup).toContain('claude mcp add --transport http open-artifact http://mcp.test/mcp')
    expect(settingsMarkup).toContain('Claude Code · laptop')
    expect(settingsMarkup).toContain('AGENTS.md 片段')
  })

  it('offers a new token publish-only access by default, with full access as a deliberate choice', async () => {
    const settingsMarkup = await pageText('/settings/agents', authorCookie)
    const settingsConfig = settingsMarkup.match(/<script type="application\/json" id="settings-config">(.*?)<\/script>/s)?.[1] ?? ''

    expect(settingsMarkup).toMatch(/<input type="radio" class="xxd-radio" name="scope" id="token-scope-publish" value="publish" checked>/)
    expect(settingsMarkup).toMatch(/name="scope" id="token-scope-full" value="full">/)
    expect(settingsMarkup).toContain('页面与协作')
    expect(settingsMarkup).toContain('不能修改谁能看到它')
    expect(JSON.parse(settingsConfig).accessTokens[0]).toHaveProperty('scope', 'publish')
  })

  it('walks through naming a token, then ready-to-run setup with the token filled in, then a check', async () => {
    const settingsMarkup = await pageText('/settings/agents', authorCookie)
    const tokenSlots = settingsMarkup.match(/data-token-slot/g) ?? []

    expect(settingsMarkup).toContain('1 · 给这个 Agent 起个名字')
    expect(settingsMarkup).toContain('<label class="xxd-label" for="token-name">名字</label>')
    expect(settingsMarkup).toContain('<label class="xxd-label" for="token-expiry">有效期</label>')
    expect(settingsMarkup).toContain('这个 token 只显示这一次。离开这个页面后就看不到了。')
    expect(settingsMarkup).toContain('让 Agent 发布一个测试页')
    expect(settingsMarkup).not.toContain('oa_pat_…')
    expect(tokenSlots.length).toBeGreaterThanOrEqual(6)
    expect(settingsMarkup).toContain('http_headers = { Authorization = &quot;Bearer <span data-token-slot></span>&quot; }')
    expect(settingsMarkup).not.toContain('bearer_token_env_var')
    expect(settingsMarkup).toContain('其他（HTTP）')
    expect(settingsMarkup).toContain('oa publish report.html')
    expect(settingsMarkup).toContain('OA_TOKEN')
    expect(settingsMarkup).toContain(`${APP_ORIGIN}/llms.txt`)
    expect(settingsMarkup).toContain(`curl -X POST ${APP_ORIGIN}/api/artifacts`)
    expect(settingsMarkup).toContain('-H &quot;X-Open-Artifact-Client: 我的脚本&quot;')
    expect(settingsMarkup).toContain('已有的 token')
  })

  it('lists members and lets only an admin change workspace settings', async () => {
    const membersMarkup = await pageText('/settings/members', reviewerCookie)
    const reviewerWorkspaceMarkup = await pageText('/settings/workspace', reviewerCookie)

    expect(membersMarkup).toContain('lin@example.com')
    expect(membersMarkup).toContain('管理员')
    expect(reviewerWorkspaceMarkup).toContain('只有管理员可以修改')
  })

  it('lists admins first, marks the reader with （你）, and shows every role the same way', async () => {
    const membersMarkup = await pageText('/settings/members', reviewerCookie)
    const rowOrder = [...membersMarkup.matchAll(/data-member-row="[^"]+">\s*<td>.*?<span>([^<（]+)/gs)].map(match => match[1])

    expect(rowOrder[0]).toBe('lin')
    expect(membersMarkup).toMatch(/周晓<span class="xxd-text" data-variant="secondary">（你）<\/span>/)
    expect(membersMarkup).not.toContain('<span class="xxd-badge">管理员</span>')
    expect(membersMarkup).toContain('<th>名字</th>')
  })

  it('nudges a person who has not set a name, until they do', async () => {
    const newcomerCookie = await app.signIn('newcomer@example.com')
    const emptyHome = await pageText('/', newcomerCookie)
    await app.publish({ cookie: newcomerCookie }, 'First page')

    const before = await pageText('/', newcomerCookie)
    await app.request('/api/me', { method: 'PATCH', cookie: newcomerCookie, body: { name: '新同事' } })
    const after = await pageText('/', newcomerCookie)
    const profile = await pageText('/settings/profile', newcomerCookie)

    expect(emptyHome).toContain('data-needs-name')
    expect(before).toContain('设置你的名字')
    expect(before).toContain('看到的是「newcomer」')
    expect(after).not.toContain('设置你的名字')
    expect(after).not.toContain('data-needs-name')
    expect(profile).toContain('value="新同事"')
    expect(profile).toContain('邮箱用来登录，不能修改。')
  })

  it('shows the initial of the name others see on the account button, and follows a new name', async () => {
    const accountAvatar = (markup: string) => markup.match(/<span class="xxd-avatar"[^>]*data-account-initial[^>]*>(.*?)<\/span>/)?.[1]
    const unnamedCookie = await app.signIn('xavier.unnamed@example.com')

    const before = accountAvatar(await pageText('/', unnamedCookie))
    await app.request('/api/me', { method: 'PATCH', cookie: unnamedCookie, body: { name: '徐同学' } })
    const after = accountAvatar(await pageText('/', unnamedCookie))

    expect(before).toBe('X')
    expect(after).toBe('徐')
  })

  it('offers the three colour schemes on the profile page, following the system until the browser says otherwise', async () => {
    const profile = await pageText('/settings/profile', authorCookie)
    const themeChoices = [...profile.matchAll(/<input type="radio" class="xxd-radio" name="theme" id="theme-\w+" value="(\w+)" ?(checked)?>.*?<\/span><span>([^<]+)<\/span>/g)].map(match => ({ value: match[1], checked: Boolean(match[2]), label: match[3] }))

    expect(profile).toContain('<legend class="xxd-label">外观</legend>')
    expect(themeChoices).toEqual([
      { value: 'system', checked: true, label: '跟随系统' },
      { value: 'light', checked: false, label: '浅色' },
      { value: 'dark', checked: false, label: '深色' },
    ])
    expect(profile).toContain('只对这台设备上的这个浏览器生效。')
  })

  it('lists the settings sections in the same order in the account menu and the side navigation', async () => {
    const adminMarkup = await pageText('/settings/profile', authorCookie)
    const adminMenuOrder = [...adminMarkup.matchAll(/class="xxd-menu__item" role="menuitem" href="\/settings\/(\w+)"/g)].map(match => match[1])
    const adminSidebarOrder = [...adminMarkup.matchAll(/class="xxd-sidebar__item" href="\/settings\/(\w+)"/g)].map(match => match[1])

    expect(adminMenuOrder).toEqual(['profile', 'agents', 'members', 'workspace', 'content', 'audit', 'deployment'])
    expect(adminSidebarOrder).toEqual(adminMenuOrder)

    const memberMarkup = await pageText('/settings/profile', reviewerCookie)
    const memberMenuOrder = [...memberMarkup.matchAll(/class="xxd-menu__item" role="menuitem" href="\/settings\/(\w+)"/g)].map(match => match[1])
    const memberSidebarOrder = [...memberMarkup.matchAll(/class="xxd-sidebar__item" href="\/settings\/(\w+)"/g)].map(match => match[1])

    expect(memberMenuOrder).toEqual(['profile', 'agents', 'members', 'workspace'])
    expect(memberSidebarOrder).toEqual(memberMenuOrder)
  })

  it('renders inline SVG icons on the server so navigation never flashes unhydrated placeholders', async () => {
    const settingsMarkup = await pageText('/settings/workspace', authorCookie)

    expect(settingsMarkup).toContain('<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24"')
    expect(settingsMarkup).not.toContain('data-xxd-icon=')
    for (const iconName of ICON_NAMES) {
      const svg = renderIconSvg(iconName, 16)
      expect(svg).toMatch(/^<svg class="ui-icon" width="16" height="16" viewBox="0 0 24 24"[^>]+><(?:path|rect|circle)\b.+\/><\/svg>$/)
    }
  })

  it('serves the agent guide as llms.txt, with this instance in it', async () => {
    const llmsTxt = await pageText('/llms.txt')

    expect(llmsTxt).toContain(`${APP_ORIGIN}/api/artifacts`)
    expect(llmsTxt).toContain('window.openArtifact.db')
    expect(llmsTxt).toContain('`publish` (the default)')
    expect(llmsTxt).toContain('expires in 7 days')
    expect(llmsTxt).toContain('{ baseVersion, note, files, title?, slug?, summary?, shareText? }')
    expect(llmsTxt).toContain('Always pass a `slug`')
    expect(llmsTxt).toContain(`DELETE ${APP_ORIGIN}/api/artifacts/{id}`)
    expect(llmsTxt).toContain(`POST ${APP_ORIGIN}/api/artifacts/{id}/restore`)
    expect(llmsTxt).toContain('list_my_comments')
    expect(llmsTxt).toContain(`PATCH ${APP_ORIGIN}/api/artifacts/{id}/version`)
    expect(llmsTxt).toContain('prepare_upload')
    expect(llmsTxt).toContain('finish_upload')
    expect(llmsTxt).not.toContain('npm install -g')
    expect(llmsTxt).toContain(`GET ${APP_ORIGIN}/api/comments?for=me&status=open`)
    expect(llmsTxt).toContain('resolve: true')
    expect(llmsTxt).toContain(`GET ${APP_ORIGIN}/api/artifacts/{id}/data/{collection}`)
  })

  it('backs ⌘K and API search with SQL pagination, cross-workspace shared results, static covers, quick actions, trash workbench, and content size sorting', async () => {
    const ownerCookie = await app.signIn('phase2-owner@example.com')
    const peerCookie = await app.signIn('phase2-peer@example.com')
    const outsiderCookie = await app.signInAlone('phase2-outsider@example.com')

    // Publish an artifact with an optional static `_cover.png` and a larger payload.
    const withCover = await app.json<{ artifactId: string }>('/api/artifacts', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        title: 'Phase2 Static Cover Report',
        files: [
          { path: 'index.html', content: `<h1>Big report</h1><p>${'x'.repeat(8000)}</p>` },
          { path: '_cover.png', content: btoa('fake-png-bytes-123456'), encoding: 'base64', contentType: 'image/png' },
        ],
      },
    })
    expect(withCover.status).toBe(201)
    const small = await app.publish({ cookie: ownerCookie }, 'Phase2 Tiny Note', '<h1>small</h1>')
    await app.publish({ cookie: ownerCookie }, 'Phase2 Private Secret', '<h1>secret</h1>', 'private')

    // Outsider publishes in their own personal workspace and shares it with owner (cross-workspace).
    const crossWorkspace = await app.publish({ cookie: outsiderCookie }, 'Phase2 Cross-Workspace Spec', '<h1>shared</h1>', 'specified')
    await app.grant(outsiderCookie, crossWorkspace.artifactId, 'phase2-owner@example.com', 'viewer')

    // 1. SQL-backed /api/artifacts search with includeShared=true returns matching local + cross-workspace items and hides private ones from peers.
    const ownerSearch = await app.json<{ artifacts: { title: string; workspaceName: string | null }[]; total: number; hasMore: boolean }>(
      '/api/artifacts?q=Phase2&includeShared=true&limit=10',
      { cookie: ownerCookie },
    )
    expect(ownerSearch.status).toBe(200)
    expect(ownerSearch.body.artifacts.map(item => item.title)).toContain('Phase2 Cross-Workspace Spec')
    expect(ownerSearch.body.artifacts.find(item => item.title === 'Phase2 Cross-Workspace Spec')?.workspaceName).toBeTruthy()
    expect(ownerSearch.body.total).toBeGreaterThanOrEqual(4)

    const peerSearch = await app.json<{ artifacts: { title: string }[]; total: number }>('/api/artifacts?q=Phase2&limit=10', { cookie: peerCookie })
    expect(peerSearch.body.artifacts.map(item => item.title)).not.toContain('Phase2 Private Secret')

    // Regression: a private artifact that previously had an individual grant must NOT leak via `total` in SQL search.
    const formerlyShared = await app.publish({ cookie: ownerCookie }, 'Phase2 Formerly Shared Oracle', '<h1>secret</h1>', 'specified')
    await app.grant(ownerCookie, formerlyShared.artifactId, 'phase2-peer@example.com', 'viewer')
    await app.request(`/api/artifacts/${formerlyShared.artifactId}/sharing`, { method: 'PUT', cookie: ownerCookie, body: { visibility: 'private' } })
    const oracleCheck = await app.json<{ artifacts: { title: string }[]; total: number }>('/api/artifacts?q=Formerly%20Shared%20Oracle&limit=10', { cookie: peerCookie })
    expect(oracleCheck.body.artifacts).toEqual([])
    expect(oracleCheck.body.total).toBe(0)

    // Regression: non-admin `?removed=true&q=...` must NOT count or return another member's removed artifacts.
    const otherRemoved = await app.publish({ cookie: ownerCookie }, 'Phase2 Owner Removed Only', '<h1>bye</h1>')
    await app.request(`/api/artifacts/${otherRemoved.artifactId}`, { method: 'DELETE', cookie: ownerCookie })
    const peerRemovedSearch = await app.json<{ artifacts: { title: string }[]; total: number }>('/api/artifacts?removed=true&q=Owner%20Removed%20Only&limit=10', { cookie: peerCookie })
    expect(peerRemovedSearch.body.artifacts).toEqual([])
    expect(peerRemovedSearch.body.total).toBe(0)

    // 2. Home grid renders `<img class="artifact-cover__preview artifact-cover__image">` (0 iframe) for `_cover.png`, CSP allows usercontent img-src, and renders quick actions.
    const homeResponse = await app.request('/?q=Phase2', { cookie: ownerCookie })
    expect(homeResponse.headers.get('Content-Security-Policy')).toContain('img-src \'self\' data: http://usercontent.test')
    const homeHtml = await homeResponse.text()
    expect(homeHtml).toContain('class="artifact-cover__preview artifact-cover__image"')
    expect(homeHtml).toContain('_cover.png')
    expect(homeHtml).toContain(`data-rename-artifact="${withCover.body.artifactId}"`)
    expect(homeHtml).toContain(`data-remove-artifact="${withCover.body.artifactId}"`)
    expect(homeHtml).toContain('id="rename-artifact-dialog"')

    // Peer (non-author, non-admin) sees copy-link action but NOT rename/remove on owner's card.
    const peerHomeHtml = await pageText('/?q=Phase2%20Tiny', peerCookie)
    expect(peerHomeHtml).toContain('data-copy-artifact-url=')
    expect(peerHomeHtml).not.toContain(`data-rename-artifact="${small.artifactId}"`)
    expect(peerHomeHtml).not.toContain(`data-remove-artifact="${small.artifactId}"`)

    // 3. /settings/content?sort=size shows Size column and places the larger artifact before the tiny one.
    const contentBySize = await pageText('/settings/content?q=Phase2&sort=size', authorCookie)
    expect(contentBySize).toContain('占用空间')
    expect(contentBySize.indexOf('Phase2 Static Cover Report')).toBeLessThan(contentBySize.indexOf('Phase2 Tiny Note'))

    // 4. Trash workbench (`/?filter=removed`) supports search, size display, checkboxes, and batch restore/purge bar.
    await app.request(`/api/artifacts/${small.artifactId}`, { method: 'DELETE', cookie: ownerCookie })
    const trashHtml = await pageText('/?filter=removed&q=Phase2', ownerCookie)
    expect(trashHtml).toContain('id="removed-table"')
    expect(trashHtml).toContain('id="removed-batch-bar"')
    expect(trashHtml).toContain(`data-removed-select="${small.artifactId}"`)
    expect(trashHtml).toContain('占用空间')
  })
})
