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
