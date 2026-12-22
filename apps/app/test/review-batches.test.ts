import { beforeAll, describe, expect, it } from 'vitest'
import { env } from 'cloudflare:workers'
import { TestApp } from './test-app.ts'
import type { ReviewBatch } from '@open-artifact/core'

const app = new TestApp()
let cookie: string
let reviewer: string
let token: string

beforeAll(async () => {
  cookie = await app.signIn('editor@example.com')
  reviewer = await app.signIn('reader@example.com')
  token = await app.createToken(cookie)
})

async function page() {
  const { artifactId } = await app.publish({ cookie }, 'Review')
  const path = '/api/artifacts/' + artifactId
  const reviews = path + '/review-batches'
  const add = async (body: string, forAgent = true) => (await app.json<{ comment: { commentId: string } }>(path + '/comments',
    { cookie: reviewer, method: 'POST', body: { body, forAgent, anchor: { x: 0, y: 0, selector: 'h1' } } })).body.comment.commentId
  const commentIds = [await add('Edit heading'), await add('Add punctuation')]
  const submit = (ids = commentIds, editor = cookie) => app.json<{ batch: ReviewBatch }>(reviews, {
    method: 'POST', cookie: editor, body: { baseVersion: 1, commentIds: ids, instructions: 'Keep style' },
  })
  return { artifactId, path, reviews, commentIds, submit, add }
}

async function queued() {
  const fixture = await page()
  const result = await fixture.submit()
  expect(result.status, JSON.stringify(result.body)).toBe(201)
  const { batchId } = result.body.batch
  const claim = () => app.json<{ claimId: string }>(fixture.reviews + '/claim', { method: 'POST', token, agentClient: 'Codex', body: { batchId } })
  const close = (state: string, expected: string) => app.request(fixture.reviews + '/close', { method: 'POST', cookie, body: { batchId, state, expected } })
  const complete = (claimId: string, more = {}, owner = token) => app.json(fixture.reviews + '/complete', {
    method: 'POST', token: owner, agentClient: 'Codex', body: {
      batchId, claimId, baseVersion: 1, note: 'Revise heading',
      replies: fixture.commentIds.map(commentId => ({ commentId, body: 'Done in v2' })),
      edits: [{ path: 'index.html', target: 'hello', replacement: 'Welcome!' }], ...more,
    },
  })
  return { ...fixture, batchId, claim, close, complete }
}

describe('review batches', () => {
  it('publishes one patch with replies, then waits for a person to accept only the selected threads', async () => {
    const { artifactId, path, reviews, add, commentIds, batchId, claim, complete, close } = await queued()
    const next = await add('Later')
    const inbox = await app.json<{ batches: unknown[] }>('/api/review-batches', { token })
    expect(inbox.body.batches).toContainEqual(expect.objectContaining({ artifactId, batchId, count: 2 }))
    const legacy = await app.json<{ comments: { commentId: string }[] }>('/api/comments?for=me&status=open', { token })
    expect(legacy.body.comments.map(c => c.commentId)).toContain(next)
    expect(legacy.body.comments.map(c => c.commentId)).not.toContain(commentIds[0])
    const claimed = await claim()
    expect(claimed.body).toMatchObject({ instructions: 'Keep style', threads: commentIds.map(commentId => ({ commentId, anchor: { selector: 'h1' } })) })
    const { claimId } = claimed.body
    expect((await complete(claimId, { replies: [] })).status).toBe(400)
    expect((await complete(claimId, {}, await app.createToken(cookie))).status).toBe(409)
    expect((await complete(claimId, { edits: [{ path: 'index.html', target: 'missing', replacement: 'x' }] })).status).toBe(400)
    expect(await complete(claimId)).toMatchObject({ status: 200, body: { version: 2 } })
    expect((await complete(claimId)).status).toBe(409)
    const read = () => app.json<{ comments: { resolved: boolean; parentId: string | null }[] }>(path + '/comments?filter=all', { cookie })
    const current = await read()
    expect(current.body).toMatchObject({ review: { state: 'ready', resultVersion: 2, client: 'Codex' } })
    expect(current.body.comments.every(c => !c.resolved)).toBe(true)
    expect(current.body.comments.slice(3)).toMatchObject(commentIds.map(parentId => ({ parentId, body: 'Done in v2', postedVia: 'Codex' })))
    expect((await app.request('/api/comments/' + commentIds[0], { method: 'PATCH', cookie: reviewer, body: { resolved: true } })).status).toBe(409)
    expect((await app.request(reviews + '/close', { method: 'POST', token, body: { batchId, state: 'accepted', expected: 'ready' } })).status).toBe(403)
    expect((await close('accepted', 'ready')).status).toBe(200)
    expect((await app.json(path + '/versions', { cookie })).body).toMatchObject({ versions: [{ version: 2, reviewCount: 2 }, { version: 1 }] })
    expect((await read()).body.comments.filter(c => !c.parentId).map(c => c.resolved)).toEqual([true, true, false])
    expect((await app.json(path, { cookie })).body).toMatchObject({ version: 2, files: [{ content: '<h1>Welcome!</h1>' }] })
  })

  it('requires edit access, eligible roots on this page, and an exclusive batch', async () => {
    const { submit, add, commentIds } = await page()
    expect((await submit(commentIds, reviewer)).status).toBe(403)
    expect((await submit([await add('Ordinary', false)])).status).toBe(409)
    expect((await submit((await page()).commentIds)).status).toBe(409)
    expect((await submit([...commentIds, ...commentIds])).status).toBe(400)
    expect((await Promise.all([submit(), submit()])).map(r => r.status).sort()).toEqual([201, 409])
  })

  it('commits exactly one set of replies when two completions race', async () => {
    const { claim, complete, artifactId } = await queued()
    const { claimId } = (await claim()).body
    const results = await Promise.all([complete(claimId), complete(claimId)])
    expect(results.map(r => r.status).sort()).toEqual([200, 409])
    expect(await app.repositories.comments.listForArtifact(artifactId)).toHaveLength(4)
    expect(await app.repositories.artifacts.listVersions(artifactId)).toHaveLength(2)
  })

  it('keeps instructions private and checks the requesting editor even for another editor', async () => {
    const { path, reviews, artifactId, batchId, commentIds } = await queued()
    const visible = await app.json(path + '/comments?filter=all', { cookie: reviewer })
    expect(visible.body).toMatchObject({ comments: [{ inReview: true }, { inReview: true }] })
    expect(visible.body).not.toHaveProperty('review')
    const other = await app.createToken(reviewer)
    await app.grant(cookie, artifactId, 'reader@example.com', 'editor')
    expect((await app.request(reviews + '/claim', { token: other, method: 'POST', body: { batchId } })).status).toBe(409)
    expect((await app.request(path + '/comments', { token, method: 'POST', body: { parentId: commentIds[0], body: 'done', resolve: true } })).status).toBe(409)
    expect(await app.repositories.comments.listForArtifact(artifactId)).toHaveLength(2)
  })

  it('rejects invalid ready parameters as 400 while preserving the lease for correction', async () => {
    const { batchId, reviews, artifactId, complete } = await queued()
    const direct = await app.json<{ claimId: string }>(reviews + '/claim', { method: 'POST', token, body: { batchId } })
    expect(direct.status).toBe(200)
    expect(await app.repositories.reviews.active(artifactId)).toMatchObject({ client: 'API' })
    for (const baseVersion of [undefined, '1', 0, -1, 1.5]) {
      expect(await complete(direct.body.claimId, { baseVersion })).toMatchObject({ status: 400, body: { field: 'baseVersion' } })
    }
    expect((await complete(direct.body.claimId, { baseVersion: 2 })).status).toBe(409)
    expect((await complete(direct.body.claimId)).status).toBe(200)
  })

  it('keeps the ready batch intact when a commenter tries to delete their suggestion', async () => {
    const { claim, complete, close, commentIds, artifactId, path } = await queued()
    expect((await complete((await claim()).body.claimId)).status).toBe(200)
    const read = await app.json<{ comments: { canDelete: boolean }[] }>(path + '/comments', { cookie: reviewer })
    expect(read.body.comments[0]?.canDelete).toBe(false)
    const remove = () => app.request('/api/comments/' + commentIds[0], { method: 'DELETE', cookie: reviewer })
    expect((await remove()).status).toBe(409)
    expect(await app.repositories.reviews.active(artifactId)).toMatchObject({ state: 'ready', resultVersion: 2 })
    expect(await app.repositories.comments.listForArtifact(artifactId)).toHaveLength(4)
    expect((await close('cancelled', 'ready')).status).toBe(200)
    expect((await remove()).status).toBe(204)
  })

  it('commits either reply-and-resolve or the review, with no partial reply', async () => {
    const { submit, path, commentIds, artifactId } = await page()
    const [review, reply] = await Promise.all([
      submit(), app.request(path + '/comments', { method: 'POST', token, body: { parentId: commentIds[0], body: 'done', resolve: true } }),
    ])
    expect([review.status, reply.status].sort()).toEqual([201, 409])
    const rows = await app.repositories.comments.listForArtifact(artifactId)
    expect(rows).toHaveLength(reply.ok ? 3 : 2)
    expect(rows[0]?.resolvedAt !== null).toBe(reply.ok)
    expect(!!await app.repositories.reviews.active(artifactId)).toBe(!reply.ok)
  })

  it('keeps open review threads on the home page, including after an agent requests input', async () => {
    const { artifactId, claim, complete, commentIds } = await queued()
    await complete((await claim()).body.claimId, { status: 'needs_input', message: 'Clarify' })
    const open = await app.repositories.comments.listInOpenThreads(app.teamWorkspaceId)
    expect(open.filter(c => c.artifactId === artifactId).map(c => c.commentId)).toEqual(commentIds)
    const home = await app.request('/?filter=waiting_for_my_agent&view=list&sort=comments', { cookie })
    expect((await home.text()).includes(artifactId)).toBe(true)
    const inbox = await app.json<{ comments: { artifactId: string }[] }>('/api/comments?for=me&status=open', { token })
    expect(inbox.body.comments.some(c => c.artifactId === artifactId)).toBe(false)
  })

  it('limits available reviews after filtering revoked edit grants', async () => {
    const { artifactId, batchId } = await queued()
    const inbox = async () => (await app.json<{ batches: { batchId: string }[] }>('/api/review-batches', { token })).body.batches.map(b => b.batchId)
    const before = await inbox()
    expect(before).toContain(batchId)
    const owner = (await app.repositories.reviews.active(artifactId))!.requestedBy
    const otherId = (await app.json<{ user: { userId: string } }>('/api/me', { cookie: reviewer })).body.user.userId
    // Twenty earlier requests now belong to pages on which the requester can only comment.
    const statements = Array.from({ length: 20 }, (_, i) => {
      const id = crypto.randomUUID()
      return [
        env.DB.prepare(`INSERT INTO artifacts (id, workspace_id, author_id, title, visibility, current_version, current_upload_id, created_at, updated_at)
          VALUES (?, ?, ?, 'Revoked', 'workspace', 1, 'upload', 0, 0)`).bind(id, app.teamWorkspaceId, otherId),
        env.DB.prepare(`INSERT INTO artifact_versions (artifact_id, version, upload_id, author_id, created_at)
          VALUES (?, 1, 'upload', ?, 0)`).bind(id, otherId),
        env.DB.prepare(`INSERT INTO review_batches (id, artifact_id, requested_by, base_version, comment_ids, state, created_at)
          VALUES (?, ?, ?, 1, '["root"]', 'queued', ?)`).bind(crypto.randomUUID(), id, owner, i),
      ]
    })
    await env.DB.batch(statements.flat())
    expect(await inbox()).toEqual(before)
  })

  it('notifies on committed replies and accepted roots only once, including email links', async () => {
    const { artifactId, claim, complete, close, commentIds } = await queued()
    const notifications = async (kind: string) => {
      const { body } = await app.json<{ notifications: { kind: string; artifactId: string; commentId: string }[] }>('/api/notifications', { cookie: reviewer })
      return body.notifications.filter(n => n.artifactId === artifactId && n.kind === kind).map(n => n.commentId).sort()
    }
    const mailLinks = (ids: string[]) => app.mailer.sent.filter(mail =>
      mail.to === 'reader@example.com' && ids.some(id => mail.text.includes('#comment-' + id)))
    const { claimId } = (await claim()).body
    const completions = await Promise.all([complete(claimId), complete(claimId)])
    expect(completions.map(c => c.status).sort()).toEqual([200, 409])
    const replies = (await app.repositories.comments.listForArtifact(artifactId)).filter(c => c.parentId).map(c => c.commentId).sort()
    expect(await notifications('reply_to_my_comment')).toEqual(replies)
    expect(mailLinks(replies)).toHaveLength(2)
    expect(await notifications('my_comment_resolved')).toEqual([])
    const acceptances = await Promise.all([close('accepted', 'ready'), close('accepted', 'ready')])
    expect(acceptances.map(r => r.status).sort()).toEqual([200, 409])
    expect(await notifications('my_comment_resolved')).toEqual([...commentIds].sort())
    expect(mailLinks(commentIds)).toHaveLength(2)
  })

  it('leases once, permits recovery after expiry and refuses the old worker', async () => {
    const { claim, batchId, complete, close } = await queued()
    const attempts = await Promise.all([claim(), claim()])
    expect(attempts.map(r => r.status).sort()).toEqual([200, 409])
    const old = attempts.find(r => r.status === 200)!.body.claimId
    await env.DB.prepare('UPDATE review_batches SET lease_until = 0 WHERE id = ?').bind(batchId).run()
    const fresh = await claim()
    expect(fresh.status).toBe(200)
    expect((await complete(old)).status).toBe(409)
    expect((await close('accepted', 'running')).status).toBe(409)
    expect((await close('cancelled', 'running')).status).toBe(200)
    expect((await complete(fresh.body.claimId)).status).toBe(409)
  })

  it.each(['needs_input', 'failed'])('records %s without publishing or resolving', async status => {
    const { claim, complete, close, path, submit } = await queued()
    const { claimId } = (await claim()).body
    expect((await complete(claimId, { status, message: 'Which heading?' })).status).toBe(200)
    expect((await app.json(path, { cookie })).body).toMatchObject({ version: 1 })
    expect((await close('cancelled', status)).status).toBe(200)
    expect((await submit()).status).toBe(201)
  })

  it('invalidates the claim on root deletion', async () => {
    const { claim, complete, commentIds, artifactId } = await queued()
    const { claimId } = (await claim()).body
    await app.request('/api/comments/' + commentIds[0], { method: 'DELETE', cookie: reviewer })
    expect((await complete(claimId)).status).toBe(409)
    expect(await app.repositories.reviews.active(artifactId)).toBeNull()
  })

  it('never applies the patch over an intervening publication', async () => {
    const { claim, complete, path } = await queued()
    const { claimId } = (await claim()).body
    await app.request(path, { method: 'PUT', cookie, body: { baseVersion: 1, files: [{ path: 'index.html', content: 'hello again' }] } })
    expect((await complete(claimId)).status).toBe(409)
    expect((await app.json(path, { cookie })).body).toMatchObject({ version: 2, files: [{ content: 'hello again' }] })
  })
})
