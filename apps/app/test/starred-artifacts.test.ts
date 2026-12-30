import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import { TestApp } from './test-app.ts'

const app = new TestApp()
let linCookie = ''
let zhouCookie = ''
let outsiderCookie = ''
let linToken = ''
let zhouToken = ''
let outsiderToken = ''
let linUserId = ''
let zhouUserId = ''
let outsiderWorkspaceName = ''

beforeAll(async () => {
  linCookie = await app.signIn('lin-stars@example.com')
  zhouCookie = await app.signIn('zhou-stars@example.com')
  outsiderCookie = await app.signInAlone('outsider-stars@example.com')
  const [linMe, zhouMe, outsiderMe] = await Promise.all([
    app.json<{ user: { userId: string } }>('/api/me', { cookie: linCookie }),
    app.json<{ user: { userId: string } }>('/api/me', { cookie: zhouCookie }),
    app.json<{ workspace: { name: string } }>('/api/me', { cookie: outsiderCookie }),
  ])
  linUserId = linMe.body.user.userId
  zhouUserId = zhouMe.body.user.userId
  outsiderWorkspaceName = outsiderMe.body.workspace.name
  linToken = await app.createToken(linCookie, 'full')
  zhouToken = await app.createToken(zhouCookie, 'full')
  outsiderToken = await app.createToken(outsiderCookie, 'full')
})

async function pageText(path: string, cookie: string, headers?: Record<string, string>): Promise<string> {
  const response = await app.request(path, { cookie, ...(headers ? { headers } : {}) })
  expect(response.status).toBe(200)
  return response.text()
}

function cardIdsOf(markup: string): string[] {
  return [...markup.matchAll(/data-artifact-card="([^"]+)"/g)].map(match => match[1] ?? '')
}

function sidebarStarredCount(markup: string): string {
  const match = markup.match(/data-starred-count[\s\S]*?<span class="xxd-badge"[^>]*>([^<]*)<\/span>/)
  return match?.[1]?.trim() ?? ''
}

describe('starred artifacts persistence, privacy and zero side effects (INV-01, INV-02)', () => {
  it('stores unique idempotent stars per account, survives rename and new version, and leaves updated_at and notifications untouched', async () => {
    const doc = await app.publish({ token: linToken, agentClient: 'Claude Code' }, 'Star Target v1')
    const beforeRow = await env.DB.prepare('SELECT updated_at FROM artifacts WHERE id = ?').bind(doc.artifactId).first<{ updated_at: number }>()
    const beforeNotifications = await app.json<{ notifications: unknown[] }>('/api/notifications', { cookie: linCookie })

    // Duplicate PUT is idempotent and stores one DB row with the original timestamp.
    const firstStar = await app.json<{ artifactId: string; starred: boolean; starredAt: number }>(`/api/artifacts/${doc.artifactId}/star`, {
      method: 'PUT',
      cookie: linCookie,
    })
    const secondStar = await app.json<{ artifactId: string; starred: boolean; starredAt: number }>(`/api/artifacts/${doc.artifactId}/star`, {
      method: 'PUT',
      cookie: linCookie,
    })
    expect(firstStar.status).toBe(200)
    expect(secondStar.status).toBe(200)
    expect(firstStar.body.starred).toBe(true)
    expect(secondStar.body.starredAt).toBe(firstStar.body.starredAt)

    const countRow = await env.DB.prepare('SELECT COUNT(*) AS count FROM artifact_stars WHERE user_id = ? AND artifact_id = ?')
      .bind(linUserId, doc.artifactId)
      .first<{ count: number }>()
    expect(countRow?.count).toBe(1)

    // No side effects on updated_at or notifications.
    const afterStarRow = await env.DB.prepare('SELECT updated_at FROM artifacts WHERE id = ?').bind(doc.artifactId).first<{ updated_at: number }>()
    const afterNotifications = await app.json<{ notifications: unknown[] }>('/api/notifications', { cookie: linCookie })
    expect(afterStarRow?.updated_at).toBe(beforeRow?.updated_at)
    expect(afterNotifications.body.notifications).toHaveLength(beforeNotifications.body.notifications.length)

    // Private to Lin: Zhou sees no star on home or viewer.
    const [linGrid, linList, linViewer, zhouStarred, zhouViewer] = await Promise.all([
      pageText('/', linCookie),
      pageText('/?view=list', linCookie),
      pageText(doc.path, linCookie),
      pageText('/?filter=starred', zhouCookie),
      pageText(doc.path, zhouCookie),
    ])
    expect(linGrid).toContain(`data-star-artifact="${doc.artifactId}"`)
    expect(linGrid).toContain('aria-pressed="true"')
    expect(linList).toContain(`data-star-artifact="${doc.artifactId}"`)
    expect(linViewer).toContain('data-star-button aria-pressed="true"')
    expect(zhouStarred).not.toContain(doc.artifactId)
    expect(zhouViewer).toContain('data-star-button aria-pressed="false"')

    // Rename and publish v2 preserve the same star and surface latest title + v2.
    const renamed = await app.request(`/api/artifacts/${doc.artifactId}`, {
      method: 'PATCH',
      cookie: linCookie,
      body: { title: 'Star Target Renamed' },
    })
    expect(renamed.status).toBe(200)
    const v2 = await app.request(`/api/artifacts/${doc.artifactId}`, {
      method: 'PUT',
      token: linToken,
      agentClient: 'Claude Code',
      body: { baseVersion: 1, files: [{ path: 'index.html', content: '<h1>v2</h1>' }] },
    })
    expect(v2.status).toBe(200)

    const starredAfterUpdate = await pageText('/?filter=starred', linCookie)
    expect(starredAfterUpdate).toContain('Star Target Renamed')
    expect(starredAfterUpdate).toContain('v2')

    // Duplicate DELETE is idempotent and leaves the artifact itself intact.
    const firstUnstar = await app.json<{ starred: boolean }>(`/api/artifacts/${doc.artifactId}/star`, { method: 'DELETE', cookie: linCookie })
    const secondUnstar = await app.json<{ starred: boolean }>(`/api/artifacts/${doc.artifactId}/star`, { method: 'DELETE', cookie: linCookie })
    expect(firstUnstar.status).toBe(200)
    expect(firstUnstar.body.starred).toBe(false)
    expect(secondUnstar.status).toBe(200)
    expect(secondUnstar.body.starred).toBe(false)
    const stillReadable = await app.request(doc.path, { cookie: linCookie })
    expect([200, 301]).toContain(stillReadable.status)
  })

  it('requires a signed-in browser session (401 anonymous, 403 API token)', async () => {
    const doc = await app.publish({ token: linToken }, 'Auth Check Page')
    const anonPut = await app.request(`/api/artifacts/${doc.artifactId}/star`, { method: 'PUT' })
    const anonDelete = await app.request(`/api/artifacts/${doc.artifactId}/star`, { method: 'DELETE' })
    const tokenPut = await app.json<{ code: string }>(`/api/artifacts/${doc.artifactId}/star`, { method: 'PUT', token: linToken })
    expect(anonPut.status).toBe(401)
    expect(anonDelete.status).toBe(401)
    expect(tokenPut.status).toBe(403)
    expect(tokenPut.body.code).toBe('browser_session_required')
  })
})

describe('starred view pagination, ordering, cross-workspace, empty states, i18n and ⌘K (INV-03)', () => {
  it('orders 26 starred artifacts by starred_at DESC opposite to updated_at, paginates cleanly, supports filters, i18n and ⌘K priority', async () => {
    const freshCookie = await app.signIn('pager-stars@example.com')
    const freshToken = await app.createToken(freshCookie, 'full')
    const freshMe = await app.json<{ user: { userId: string } }>('/api/me', { cookie: freshCookie })
    const freshUserId = freshMe.body.user.userId

    // Empty state before any star, in both zh-CN and en.
    const emptyZh = await pageText('/?filter=starred', freshCookie)
    const emptyEn = await pageText('/?filter=starred', `${freshCookie}; oa_locale=en`)
    expect(emptyZh).toContain('还没有星标页面')
    expect(emptyEn).toContain('No starred pages yet')

    // Publish 25 workspace artifacts + 1 cross-workspace shared artifact (26 total).
    // Assign strictly increasing updated_at, then star in reverse order so updated_at DESC != starred_at DESC.
    const published: { artifactId: string; title: string }[] = []
    for (let i = 1; i <= 25; i++) {
      const agent = i === 1 ? 'Codex' : 'Claude Code'
      const created = await app.publish({ token: freshToken, agentClient: agent }, `Paged Doc ${String(i).padStart(2, '0')}`)
      published.push({ artifactId: created.artifactId, title: `Paged Doc ${String(i).padStart(2, '0')}` })
      await env.DB.prepare('UPDATE artifacts SET updated_at = ? WHERE id = ?').bind(1_700_000_000_000 + i * 1000, created.artifactId).run()
    }
    const crossWs = await app.publish({ token: outsiderToken, agentClient: 'Cursor' }, 'Cross-Workspace Crucial Spec', '<h1>Spec</h1>', 'specified')
    expect((await app.grant(outsiderCookie, crossWs.artifactId, 'pager-stars@example.com', 'viewer')).status).toBe(200)
    await env.DB.prepare('UPDATE artifacts SET updated_at = ? WHERE id = ?').bind(1_700_000_000_000 + 26 * 1000, crossWs.artifactId).run()

    // Star in REVERSE updated_at order: crossWs first (oldest star), then 25 down to 1 (newest star = Paged Doc 01).
    const starOrder = [crossWs.artifactId, ...published.map(item => item.artifactId).reverse()]
    for (let index = 0; index < starOrder.length; index++) {
      const artifactId = starOrder[index]!
      const res = await app.request(`/api/artifacts/${artifactId}/star`, { method: 'PUT', cookie: freshCookie })
      expect(res.status).toBe(200)
      await env.DB.prepare('UPDATE artifact_stars SET starred_at = ? WHERE user_id = ? AND artifact_id = ?')
        .bind(1_750_000_000_000 + index * 1000, freshUserId, artifactId)
        .run()
    }

    // Expected starred_at DESC order is starOrder reversed: Paged Doc 01 ... Paged Doc 24 on page 1, Paged Doc 25 + crossWs on page 2.
    const expectedAll = [...starOrder].reverse()
    const page1 = await pageText('/?filter=starred', freshCookie)
    const page2 = await pageText('/?filter=starred&from=24', freshCookie)
    const page1Ids = cardIdsOf(page1)
    const page2Ids = cardIdsOf(page2)

    expect(page1Ids).toEqual(expectedAll.slice(0, 24))
    expect(page2Ids).toEqual(expectedAll.slice(24))
    expect(new Set([...page1Ids, ...page2Ids]).size).toBe(26)
    expect(sidebarStarredCount(page1)).toBe('26')
    expect(page1).toContain('加载更多（还有 2 个）')
    expect(page2).toContain(outsiderWorkspaceName)

    // Explicit sort=updated flips order back to updated_at DESC (crossWs first).
    const sortedByUpdated = await pageText('/?filter=starred&sort=updated', freshCookie)
    expect(cardIdsOf(sortedByUpdated)[0]).toBe(crossWs.artifactId)

    // Filtering inside starred view searches across all 26 (including page 2) while sidebar keeps total 26.
    const searchedCross = await pageText('/?filter=starred&q=Crucial', freshCookie)
    expect(cardIdsOf(searchedCross)).toEqual([crossWs.artifactId])
    expect(sidebarStarredCount(searchedCross)).toBe('26')

    const filteredByAgent = await pageText('/?filter=starred&agent=Codex', freshCookie)
    expect(cardIdsOf(filteredByAgent)).toEqual([published[0]!.artifactId])

    // Distinct filtered-empty state vs no-stars empty state.
    const filteredEmptyZh = await pageText('/?filter=starred&q=totally-absent-999', freshCookie)
    const filteredEmptyEn = await pageText('/?filter=starred&q=totally-absent-999', `${freshCookie}; oa_locale=en`)
    expect(filteredEmptyZh).toContain('没有找到「totally-absent-999」')
    expect(filteredEmptyZh).not.toContain('还没有星标页面')
    expect(filteredEmptyEn).toContain('Nothing found for “totally-absent-999”')
    expect(filteredEmptyEn).not.toContain('No starred pages yet')

    // ⌘K API prioritizes starred artifacts (including cross-workspace) and marks starred=true.
    const paletteSearch = await app.json<{ artifacts: { artifactId: string; starred?: boolean; workspaceName?: string | null }[] }>(
      '/api/artifacts?includeShared=true&includeStarred=true&q=Crucial&limit=25',
      { cookie: freshCookie },
    )
    expect(paletteSearch.status).toBe(200)
    expect(paletteSearch.body.artifacts[0]?.artifactId).toBe(crossWs.artifactId)
    expect(paletteSearch.body.artifacts[0]?.starred).toBe(true)
    expect(paletteSearch.body.artifacts[0]?.workspaceName).toBe(outsiderWorkspaceName)

    // Unstarred newer artifact still sorts AFTER starred older artifact in ⌘K default list.
    const unstarredNewest = await app.publish({ token: freshToken }, 'Brand New Unstarred Page')
    await env.DB.prepare('UPDATE artifacts SET updated_at = ? WHERE id = ?').bind(1_900_000_000_000, unstarredNewest.artifactId).run()
    const paletteDefault = await app.json<{ artifacts: { artifactId: string; starred?: boolean }[] }>(
      '/api/artifacts?includeShared=true&includeStarred=true&limit=25',
      { cookie: freshCookie },
    )
    expect(paletteDefault.status).toBe(200)
    expect(paletteDefault.body.artifacts[0]?.artifactId).toBe(expectedAll[0])
    expect(paletteDefault.body.artifacts[0]?.starred).toBe(true)
  })
})

describe('access control matrix and deletion lifecycle (INV-04)', () => {
  it('enforces ArtifactGate on read-only grants, revocation, restore, soft delete, purge cascade and public-link-only visits', async () => {
    const control = await app.publish({ token: zhouToken }, 'Zhou Control Doc')
    expect((await app.request(`/api/artifacts/${control.artifactId}/star`, { method: 'PUT', cookie: zhouCookie })).status).toBe(200)

    // Lin shares a specified doc read-only (viewer) with Zhou.
    const sharedDoc = await app.publish({ token: linToken }, 'Secret Shared Roadmap', '<h1>Roadmap</h1>', 'specified')
    expect((await app.grant(linCookie, sharedDoc.artifactId, 'zhou-stars@example.com', 'viewer')).status).toBe(200)

    // Zhou can star read-only shared doc, and sees it in starred view and viewer.
    expect((await app.request(`/api/artifacts/${sharedDoc.artifactId}/star`, { method: 'PUT', cookie: zhouCookie })).status).toBe(200)
    expect((await app.request(`/api/artifacts/${sharedDoc.artifactId}/star`, { method: 'PUT', cookie: linCookie })).status).toBe(200)
    const zhouBeforeRevoke = await pageText('/?filter=starred', zhouCookie)
    expect(zhouBeforeRevoke).toContain('Secret Shared Roadmap')
    expect(sidebarStarredCount(zhouBeforeRevoke)).toBe('2')

    // Revoke Zhou's grant: disappears immediately from starred view, sidebar count, preview URLs and ⌘K.
    expect(
      (await app.request(`/api/artifacts/${sharedDoc.artifactId}/sharing`, { method: 'PUT', cookie: linCookie, body: { grants: [] } })).status,
    ).toBe(200)
    const zhouAfterRevoke = await pageText('/?filter=starred', zhouCookie)
    expect(zhouAfterRevoke).not.toContain('Secret Shared Roadmap')
    expect(zhouAfterRevoke).not.toContain(sharedDoc.artifactId)
    expect(zhouAfterRevoke).toContain('Zhou Control Doc')
    expect(sidebarStarredCount(zhouAfterRevoke)).toBe('1')
    const zhouPaletteAfterRevoke = await app.json<{ artifacts: { artifactId: string }[] }>(
      '/api/artifacts?includeShared=true&includeStarred=true&q=Roadmap&limit=25',
      { cookie: zhouCookie },
    )
    expect(zhouPaletteAfterRevoke.body.artifacts.map(a => a.artifactId)).not.toContain(sharedDoc.artifactId)

    // Restore Zhou's grant: star automatically returns.
    expect((await app.grant(linCookie, sharedDoc.artifactId, 'zhou-stars@example.com', 'viewer')).status).toBe(200)
    const zhouAfterRestoreGrant = await pageText('/?filter=starred', zhouCookie)
    expect(zhouAfterRestoreGrant).toContain('Secret Shared Roadmap')
    expect(sidebarStarredCount(zhouAfterRestoreGrant)).toBe('2')

    // Soft-delete hides from both Lin and Zhou; restore brings it back.
    expect((await app.request(`/api/artifacts/${sharedDoc.artifactId}`, { method: 'DELETE', cookie: linCookie })).status).toBe(200)
    expect(await pageText('/?filter=starred', linCookie)).not.toContain('Secret Shared Roadmap')
    const zhouDuringDelete = await pageText('/?filter=starred', zhouCookie)
    expect(zhouDuringDelete).not.toContain('Secret Shared Roadmap')
    expect(sidebarStarredCount(zhouDuringDelete)).toBe('1')

    expect((await app.request(`/api/artifacts/${sharedDoc.artifactId}/restore`, { method: 'POST', cookie: linCookie })).status).toBe(200)
    expect(await pageText('/?filter=starred', linCookie)).toContain('Secret Shared Roadmap')
    expect(await pageText('/?filter=starred', zhouCookie)).toContain('Secret Shared Roadmap')

    // Permanent purge cascades and cleans artifact_stars rows in D1.
    expect((await app.request(`/api/artifacts/${sharedDoc.artifactId}`, { method: 'DELETE', cookie: linCookie })).status).toBe(200)
    expect((await app.request(`/api/artifacts/${sharedDoc.artifactId}/purge`, { method: 'POST', cookie: linCookie })).status).toBe(200)
    const remainingStars = await env.DB.prepare('SELECT COUNT(*) AS count FROM artifact_stars WHERE artifact_id = ?')
      .bind(sharedDoc.artifactId)
      .first<{ count: number }>()
    expect(remainingStars?.count).toBe(0)
    expect(await pageText('/?filter=starred', zhouCookie)).toContain('Zhou Control Doc')

    // Public-link-only outsider cannot star, sees no star button on viewer, and gets 404 on PUT/DELETE.
    const publicDoc = await app.publish({ token: linToken }, 'External Public Showcase', '<h1>Public</h1>', 'public_link')
    const outsiderViewer = await pageText(publicDoc.path, outsiderCookie)
    expect(outsiderViewer).toContain('External Public Showcase')
    expect(outsiderViewer).not.toContain('data-star-button')
    const outsiderPut = await app.request(`/api/artifacts/${publicDoc.artifactId}/star`, { method: 'PUT', cookie: outsiderCookie })
    const outsiderDelete = await app.request(`/api/artifacts/${publicDoc.artifactId}/star`, { method: 'DELETE', cookie: outsiderCookie })
    expect(outsiderPut.status).toBe(404)
    expect(outsiderDelete.status).toBe(404)
  })

  it('hides starred pages when a member is removed from a workspace or a workspace is deleted and restores on recovery (INV-04, INV-05)', async () => {
    const ownerCookie = await app.signInAlone('ws-owner-star@example.com')
    const memberCookie = await app.signInAlone('ws-member-star@example.com')
    const memberMe = await app.json<{ user: { userId: string } }>('/api/me', { cookie: memberCookie })
    const createdWs = await app.json<{ workspace: { workspaceId: string } }>('/api/workspaces', {
      method: 'POST',
      cookie: ownerCookie,
      body: { name: 'Ephemeral Starred Team' },
    })
    expect(createdWs.status).toBe(201)
    const wsId = createdWs.body.workspace.workspaceId
    const ownerInWs = `${ownerCookie}; oa_workspace=${wsId}`
    const memberInWs = `${memberCookie}; oa_workspace=${wsId}`
    const invite = await app.json<{ invite: { url: string } }>('/api/workspace/invites/link', {
      method: 'POST',
      cookie: ownerInWs,
      body: {},
    })
    expect(invite.status).toBe(201)
    expect((await app.request(new URL(invite.body.invite.url).pathname, { cookie: memberCookie })).status).toBe(302)

    const ownerWsToken = await app.createToken(ownerInWs, 'full')
    const teamDoc = await app.publish({ token: ownerWsToken }, 'Team Workspace Core Doc', '<h1>Core</h1>', 'workspace')

    // Concurrent PUT /star is idempotent and stores one row.
    const concurrent = await Promise.all(
      Array.from({ length: 5 }, () => app.json<{ starredAt: number }>(`/api/artifacts/${teamDoc.artifactId}/star`, { method: 'PUT', cookie: memberInWs })),
    )
    expect(concurrent.every(r => r.status === 200)).toBe(true)
    expect(new Set(concurrent.map(r => r.body.starredAt)).size).toBe(1)
    expect((await app.request(`/api/artifacts/${teamDoc.artifactId}/star`, { method: 'PUT', cookie: ownerInWs })).status).toBe(200)

    // Removing member from workspace hides workspace-visible starred doc immediately.
    expect((await app.request(`/api/workspace/members/${memberMe.body.user.userId}`, { method: 'DELETE', cookie: ownerInWs })).status).toBe(204)
    expect(await pageText('/?filter=starred', memberCookie)).not.toContain('Team Workspace Core Doc')
    const memberPalette = await app.json<{ artifacts: { artifactId: string }[] }>(
      '/api/artifacts?includeShared=true&includeStarred=true&q=Team%20Workspace&limit=25',
      { cookie: memberCookie },
    )
    expect(memberPalette.body.artifacts.map(a => a.artifactId)).not.toContain(teamDoc.artifactId)

    // Soft-deleting the workspace hides owner's starred doc; restoring brings it back.
    const deleteWs = await app.request('/api/workspace', { method: 'DELETE', cookie: ownerInWs })
    expect([200, 204]).toContain(deleteWs.status)
    expect(await pageText('/?filter=starred', ownerCookie)).not.toContain('Team Workspace Core Doc')
    expect((await app.request(`/api/workspaces/${wsId}/restore`, { method: 'POST', cookie: ownerCookie })).status).toBe(200)
    expect(await pageText('/?filter=starred', ownerCookie)).toContain('Team Workspace Core Doc')
  })
})

describe('search API pagination, filtering, revoked-star slot isolation and state-sequence property (INV-02, INV-03, INV-04, INV-05)', () => {
  it('applies offset, limit, author, agent and visibility consistently across starred and workspace results', async () => {
    const userCookie = await app.signInAlone('filter-api-stars@example.com')
    const otherCookie = await app.signInAlone('filter-api-other@example.com')
    const userToken = await app.createToken(userCookie, 'full')
    const otherToken = await app.createToken(otherCookie, 'full')
    const userMe = await app.json<{ user: { userId: string } }>('/api/me', { cookie: userCookie })
    const userId = userMe.body.user.userId

    const a1 = await app.publish({ token: userToken, agentClient: 'OnlyAgent' }, 'Filter Star 1', '<h1>1</h1>', 'workspace')
    const a2 = await app.publish({ token: userToken, agentClient: 'OtherAgent' }, 'Filter Star 2', '<h1>2</h1>', 'private')
    const a3 = await app.publish({ token: userToken, agentClient: 'OtherAgent' }, 'Filter Star 3', '<h1>3</h1>', 'workspace')
    const a4 = await app.publish({ token: otherToken, agentClient: 'CrossAgent' }, 'Filter Star 4', '<h1>4</h1>', 'specified')
    expect((await app.grant(otherCookie, a4.artifactId, 'filter-api-stars@example.com', 'viewer')).status).toBe(200)

    // Star in order a4 (oldest) -> a3 -> a2 -> a1 (newest) so expected starred order is [a1, a2, a3, a4].
    const orderOldestFirst = [a4.artifactId, a3.artifactId, a2.artifactId, a1.artifactId]
    for (let i = 0; i < orderOldestFirst.length; i++) {
      const id = orderOldestFirst[i]!
      expect((await app.request(`/api/artifacts/${id}/star`, { method: 'PUT', cookie: userCookie })).status).toBe(200)
      await env.DB.prepare('UPDATE artifact_stars SET starred_at = ? WHERE user_id = ? AND artifact_id = ?')
        .bind(1_760_000_000_000 + i * 1000, userId, id)
        .run()
    }

    // Exact offset + limit pagination across merged starred + cross-workspace results.
    const page0 = await app.json<{ artifacts: { artifactId: string; starred?: boolean }[]; total: number; hasMore: boolean }>(
      '/api/artifacts?includeShared=true&includeStarred=true&limit=2&offset=0',
      { cookie: userCookie },
    )
    const page1 = await app.json<{ artifacts: { artifactId: string; starred?: boolean }[]; total: number; hasMore: boolean }>(
      '/api/artifacts?includeShared=true&includeStarred=true&limit=2&offset=2',
      { cookie: userCookie },
    )
    expect(page0.status).toBe(200)
    expect(page1.status).toBe(200)
    expect(page0.body.artifacts.map(a => a.artifactId)).toEqual([a1.artifactId, a2.artifactId])
    expect(page0.body.total).toBe(4)
    expect(page0.body.hasMore).toBe(true)
    expect(page1.body.artifacts.map(a => a.artifactId)).toEqual([a3.artifactId, a4.artifactId])
    expect(page1.body.total).toBe(4)
    expect(page1.body.hasMore).toBe(false)

    // Agent filter applies to starred results too and matches total exactly.
    const byOnlyAgent = await app.json<{ artifacts: { artifactId: string }[]; total: number; hasMore: boolean }>(
      '/api/artifacts?includeShared=true&includeStarred=true&agent=OnlyAgent&limit=10',
      { cookie: userCookie },
    )
    expect(byOnlyAgent.body.artifacts.map(a => a.artifactId)).toEqual([a1.artifactId])
    expect(byOnlyAgent.body.total).toBe(1)
    expect(byOnlyAgent.body.hasMore).toBe(false)

    // Author filter excludes cross-workspace other-author starred item.
    const byAuthor = await app.json<{ artifacts: { artifactId: string }[]; total: number }>(
      `/api/artifacts?includeShared=true&includeStarred=true&author=${encodeURIComponent(userId)}&limit=10`,
      { cookie: userCookie },
    )
    expect(byAuthor.body.artifacts.map(a => a.artifactId)).toEqual([a1.artifactId, a2.artifactId, a3.artifactId])
    expect(byAuthor.body.total).toBe(3)

    // Visibility filter applies to starred results too.
    const byPrivate = await app.json<{ artifacts: { artifactId: string }[]; total: number }>(
      '/api/artifacts?includeShared=true&includeStarred=true&visibility=private&limit=10',
      { cookie: userCookie },
    )
    expect(byPrivate.body.artifacts.map(a => a.artifactId)).toEqual([a2.artifactId])
    expect(byPrivate.body.total).toBe(1)
  })

  it('never lets revoked stars steal ⌘K limit=25 slots or misclassify remaining valid stars as unstarred', async () => {
    const readerCookie = await app.signInAlone('slot-reader@example.com')
    const granterCookie = await app.signInAlone('slot-granter@example.com')
    const readerToken = await app.createToken(readerCookie, 'full')
    const granterToken = await app.createToken(granterCookie, 'full')
    const readerMe = await app.json<{ user: { userId: string } }>('/api/me', { cookie: readerCookie })
    const readerId = readerMe.body.user.userId

    const validIds: string[] = []
    for (let i = 1; i <= 25; i++) {
      const doc = await app.publish({ token: readerToken }, `Valid Star ${String(i).padStart(2, '0')}`)
      validIds.push(doc.artifactId)
      expect((await app.request(`/api/artifacts/${doc.artifactId}/star`, { method: 'PUT', cookie: readerCookie })).status).toBe(200)
      await env.DB.prepare('UPDATE artifact_stars SET starred_at = ? WHERE user_id = ? AND artifact_id = ?')
        .bind(1_770_000_000_000 + i * 1000, readerId, doc.artifactId)
        .run()
    }

    // Star 2 more shared docs with NEWER timestamps, then revoke both grants.
    const revoked1 = await app.publish({ token: granterToken }, 'Soon Revoked 1', '<h1>r1</h1>', 'specified')
    const revoked2 = await app.publish({ token: granterToken }, 'Soon Revoked 2', '<h1>r2</h1>', 'specified')
    for (const [idx, doc] of [revoked1, revoked2].entries()) {
      expect((await app.grant(granterCookie, doc.artifactId, 'slot-reader@example.com', 'viewer')).status).toBe(200)
      expect((await app.request(`/api/artifacts/${doc.artifactId}/star`, { method: 'PUT', cookie: readerCookie })).status).toBe(200)
      await env.DB.prepare('UPDATE artifact_stars SET starred_at = ? WHERE user_id = ? AND artifact_id = ?')
        .bind(1_770_000_100_000 + idx * 1000, readerId, doc.artifactId)
        .run()
      expect((await app.request(`/api/artifacts/${doc.artifactId}/sharing`, { method: 'PUT', cookie: granterCookie, body: { grants: [] } })).status).toBe(200)
    }

    const palette = await app.json<{ artifacts: { artifactId: string; starred?: boolean }[]; total: number }>(
      '/api/artifacts?includeShared=true&includeStarred=true&limit=25',
      { cookie: readerCookie },
    )
    expect(palette.status).toBe(200)
    expect(palette.body.artifacts).toHaveLength(25)
    expect(palette.body.artifacts.every(item => item.starred === true)).toBe(true)
    expect(palette.body.artifacts.map(item => item.artifactId)).toEqual([...validIds].reverse())
    expect(palette.body.total).toBe(25)
  })

  it('maintains exact starred-set invariant across a deterministic 30-step sequence of star, unstar, grant, revoke, delete and restore (property check)', async () => {
    const actorCookie = await app.signInAlone('prop-actor@example.com')
    const peerCookie = await app.signInAlone('prop-peer@example.com')
    const actorToken = await app.createToken(actorCookie, 'full')
    const peerToken = await app.createToken(peerCookie, 'full')
    const actorMe = await app.json<{ user: { userId: string } }>('/api/me', { cookie: actorCookie })
    const actorId = actorMe.body.user.userId

    const docs = [
      { ...(await app.publish({ token: actorToken }, 'Prop Own A')), owned: true, granted: true, deleted: false, starredAt: null as number | null },
      { ...(await app.publish({ token: actorToken }, 'Prop Own B')), owned: true, granted: true, deleted: false, starredAt: null as number | null },
      { ...(await app.publish({ token: peerToken }, 'Prop Peer C', '<h1>c</h1>', 'specified')), owned: false, granted: false, deleted: false, starredAt: null as number | null },
      { ...(await app.publish({ token: peerToken }, 'Prop Peer D', '<h1>d</h1>', 'specified')), owned: false, granted: false, deleted: false, starredAt: null as number | null },
    ]
    // Deterministic PRNG (LCG) so any shrunk failure is 100% reproducible.
    let seed = 424242
    const nextInt = (max: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed % max
    }
    let clock = 1_780_000_000_000

    for (let step = 0; step < 30; step++) {
      const doc = docs[nextInt(docs.length)]!
      const op = nextInt(5)
      if (op === 0) {
        // star
        const res = await app.request(`/api/artifacts/${doc.artifactId}/star`, { method: 'PUT', cookie: actorCookie })
        const canAccess = !doc.deleted && (doc.owned || doc.granted)
        expect(res.status).toBe(canAccess ? 200 : 404)
        if (canAccess && doc.starredAt === null) {
          clock += 1000
          doc.starredAt = clock
          await env.DB.prepare('UPDATE artifact_stars SET starred_at = ? WHERE user_id = ? AND artifact_id = ?')
            .bind(clock, actorId, doc.artifactId)
            .run()
        }
      } else if (op === 1) {
        // unstar
        const res = await app.request(`/api/artifacts/${doc.artifactId}/star`, { method: 'DELETE', cookie: actorCookie })
        const canAccess = !doc.deleted && (doc.owned || doc.granted)
        expect(res.status).toBe(doc.starredAt !== null || canAccess ? 200 : 404)
        doc.starredAt = null
      } else if (op === 2 && !doc.owned && !doc.deleted) {
        // toggle grant
        if (doc.granted) {
          expect((await app.request(`/api/artifacts/${doc.artifactId}/sharing`, { method: 'PUT', cookie: peerCookie, body: { grants: [] } })).status).toBe(200)
          doc.granted = false
        } else {
          expect((await app.grant(peerCookie, doc.artifactId, 'prop-actor@example.com', 'viewer')).status).toBe(200)
          doc.granted = true
        }
      } else if (op === 3 && doc.owned) {
        // toggle soft-delete / restore
        if (doc.deleted) {
          expect((await app.request(`/api/artifacts/${doc.artifactId}/restore`, { method: 'POST', cookie: actorCookie })).status).toBe(200)
          doc.deleted = false
        } else {
          expect((await app.request(`/api/artifacts/${doc.artifactId}`, { method: 'DELETE', cookie: actorCookie })).status).toBe(200)
          doc.deleted = true
        }
      } else if (op === 4 && doc.owned && !doc.deleted) {
        expect((await app.request(`/api/artifacts/${doc.artifactId}`, { method: 'PATCH', cookie: actorCookie, body: { title: `Renamed ${step}` } })).status).toBe(200)
      }

      const expected = docs
        .filter(d => !d.deleted && (d.owned || d.granted) && d.starredAt !== null)
        .sort((a, b) => (b.starredAt ?? 0) - (a.starredAt ?? 0))
        .map(d => d.artifactId)

      const markup = await pageText('/?filter=starred', actorCookie)
      expect(cardIdsOf(markup)).toEqual(expected)
      expect(sidebarStarredCount(markup)).toBe(expected.length > 0 ? String(expected.length) : '')
    }
  })
})
