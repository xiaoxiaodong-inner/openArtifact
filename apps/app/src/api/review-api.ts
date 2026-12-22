import type { ReviewBatch, ReviewPublication } from '@open-artifact/core'
import { HttpError } from '../http-error.ts'
import type { ApiContext } from './api-context.ts'
import type { ArtifactApi } from './artifact-api.ts'
import { JsonBody } from './json-body.ts'

const LEASE_MS = 15 * 60_000
const MAX_THREADS = 20
export function reviewConflict() {
  return new HttpError(409, 'review_conflict', 'Review changed or unavailable. Refresh the batch, check the claim and base version. Do not publish separately.')
}

/** The browser selects the work and accepts it. Only the submitting editor's agent can claim it. */
export class ReviewApi {
  readonly #context: ApiContext

  constructor(context: ApiContext) {
    this.#context = context
  }

  async submit(request: Request, artifactId: string) {
    const identity = await this.#context.requireBrowserSession()
    const { summary } = await this.#context.gate.require(artifactId, identity, request, 'canEdit', 'submit a review')
    const body = await JsonBody.of(request)
    const baseVersion = body.positiveInteger('baseVersion', 'use the version on screen')
    const commentIds = body.raw('commentIds')
    if (!Array.isArray(commentIds) || !commentIds.length || commentIds.length > MAX_THREADS || new Set(commentIds).size !== commentIds.length ||
        !commentIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 64)) {
      throw HttpError.badRequest('select 1 to 20 distinct open agent comments')
    }
    if (summary.version !== baseVersion) throw reviewConflict()
    const batch = await this.#context.repositories.reviews.enqueue({
      artifactId, baseVersion, commentIds, requestedBy: identity.userId, instructions: body.optionalText('instructions', 1000),
    })
    if (!batch) throw reviewConflict()
    return Response.json({ batch }, { status: 201 })
  }

  async list() {
    const identity = await this.#context.requireIdentity()
    const pending = await this.#context.repositories.reviews.pending(identity.userId, identity.membership.workspace.workspaceId)
    if (!pending.length) return Response.json({ batches: [] })
    // Check all candidates together. A revoked grant must not consume a slot or cause one lookup per page.
    const opened = await this.#context.gate.listWorkspace(identity, pending.map(item => item.artifactId))
    const editable = new Map(opened.filter(item => item.permissions.canEdit && item.permissions.canReadComments)
      .map(item => [item.summary.artifactId, item.summary]))
    const batches = []
    for (const item of pending) {
      const summary = editable.get(item.artifactId)
      if (summary?.version !== item.baseVersion) continue
      batches.push({ ...item, title: summary.title })
      if (batches.length === 20) break
    }
    return Response.json({ batches })
  }

  async agent(request: Request, artifactId: string, action: 'claim' | 'complete', artifacts: ArtifactApi) {
    const identity = await this.#context.requireIdentity()
    const { tokenId, agentClient } = identity
    if (!tokenId || !agentClient) throw HttpError.forbidden('claim or complete without an agent token')
    const opened = await this.#context.gate.require(artifactId, identity, request, 'canEdit', 'revise this artifact')
    if (!opened.permissions.canReadComments || !opened.permissions.canComment) throw HttpError.forbidden('review comments')
    const body = await JsonBody.of(request)
    const reviews = this.#context.repositories.reviews
    const batch = await reviews.active(artifactId)
    const batchId = body.text('batchId', 64)
    if (!batch || batch.batchId !== batchId || batch.requestedBy !== identity.userId) throw reviewConflict()
    if (action === 'claim') {
      const leaseUntil = Date.now() + LEASE_MS
      const claimId = crypto.randomUUID()
      const comments = await this.#context.repositories.comments.listForArtifact(artifactId)
      const threads = batch.commentIds.map(id => {
        const root = comments.find(comment => comment.commentId === id)
        if (!root || root.resolvedAt !== null) throw reviewConflict()
        return { commentId: id, body: root.body, anchor: root.anchor,
          replies: comments.filter(reply => reply.parentId === id).map(reply => ({ body: reply.body, postedVia: reply.postedVia })) }
      })
      if (!await reviews.claim({ batchId, claimId, tokenId }, identity.userId, agentClient, leaseUntil)) throw reviewConflict()
      return Response.json({ artifactId, batchId, claimId, leaseUntil, baseVersion: batch.baseVersion, instructions: batch.instructions, threads })
    }
    const claim = { batchId, tokenId, claimId: body.text('claimId', 64) }
    const status = body.oneOf('status', ['ready', 'needs_input', 'failed'] as const, 'ready')
    if (status !== 'ready') {
      if (!await reviews.stop(claim, status, body.text('message', 1000))) throw reviewConflict()
      return Response.json({ batchId, status })
    }
    const baseVersion = body.positiveInteger('baseVersion', 'pass the version returned by claim_review_batch')
    if (batch.baseVersion !== baseVersion || opened.summary.version !== batch.baseVersion || !await reviews.owns(claim)) throw reviewConflict()
    const replies = ReviewApi.#replies(body, batch)
    body.text('note', 200)
    return artifacts.patch(request, artifactId, { body, review: { ...claim, replies } })
  }

  static #replies(body: JsonBody, batch: ReviewBatch): ReviewPublication['replies'] {
    const replies = body.raw('replies')
    const remaining = new Set(batch.commentIds)
    if (!Array.isArray(replies) || replies.length !== remaining.size) throw HttpError.badRequest('send one reply per selected comment')
    return replies.map(reply => {
      if (!remaining.delete(reply?.commentId) || typeof reply.body !== 'string' || !reply.body.trim() || reply.body.length > 5000) {
        throw HttpError.badRequest('each reply needs a distinct selected commentId and body of 1 to 5000 characters')
      }
      return { commentId: reply.commentId, body: reply.body.trim() }
    })
  }

  async close(request: Request, artifactId: string) {
    const identity = await this.#context.requireBrowserSession()
    const { summary } = await this.#context.gate.require(artifactId, identity, request, 'canEdit', 'accept or cancel a review')
    const body = await JsonBody.of(request)
    const state = body.oneOf('state', ['accepted', 'cancelled'] as const)
    const batchId = body.text('batchId', 64)
    const expected = body.oneOf('expected', ['queued', 'running', 'ready', 'needs_input', 'failed'] as const)
    const reviews = this.#context.repositories.reviews
    if ((await reviews.active(artifactId))?.batchId !== batchId) throw reviewConflict()
    const roots = await reviews.close(batchId, identity.userId, state, expected)
    if (!roots) throw reviewConflict()
    await Promise.all(roots.map(threadRoot => this.#context.notifier.notify(identity, summary, { kind: 'thread_resolved', threadRoot })))
    return Response.json({ batchId, state, resolvedIds: roots.map(root => root.commentId), resolvedAt: roots[0]?.resolvedAt ?? null })
  }
}
