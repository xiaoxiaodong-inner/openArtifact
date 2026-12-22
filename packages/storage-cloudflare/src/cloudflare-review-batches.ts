import type { PendingReview, ReviewBatch, ReviewBatches, ReviewClaim } from '@open-artifact/core'
import { CloudflareCommentRepository, COMMENT_COLUMNS, type CommentRow } from './cloudflare-comment-repository.ts'

const FIELDS = `id AS batchId, artifact_id AS artifactId, requested_by AS requestedBy, base_version AS baseVersion,
  comment_ids AS commentIds, instructions, state, client, lease_until AS leaseUntil, message, result_version AS resultVersion`
type Row = Omit<ReviewBatch, 'commentIds'> & { commentIds: string }
function batch(row: Row): ReviewBatch {
  return { ...row, commentIds: JSON.parse(row.commentIds) as string[] }
}

export const LIVE_CLAIM = "id = ? AND claim_id = ? AND token_id = ? AND state = 'running' AND lease_until > ?"
export const claimArgs = (claim: ReviewClaim) => [claim.batchId, claim.claimId, claim.tokenId, Date.now()]

export class CloudflareReviewBatches implements ReviewBatches {
  readonly #db: D1Database

  constructor(db: D1Database) {
    this.#db = db
  }

  async enqueue(input: Parameters<ReviewBatches['enqueue']>[0]) {
    const { artifactId, requestedBy, baseVersion, commentIds, instructions } = input
    const row = await this.#db.prepare(
      `INSERT INTO review_batches (id, artifact_id, requested_by, base_version, comment_ids, instructions, state, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'queued', ?7
       WHERE EXISTS (SELECT 1 FROM artifacts WHERE id = ?2 AND current_version = ?4 AND removed_at IS NULL)
         AND (SELECT COUNT(*) FROM comments WHERE artifact_id = ?2 AND parent_id IS NULL AND for_agent = 1
              AND resolved_at IS NULL AND id IN (SELECT value FROM json_each(?5))) = json_array_length(?5)
       ON CONFLICT DO NOTHING RETURNING ${FIELDS}`,
    ).bind(crypto.randomUUID(), artifactId, requestedBy, baseVersion, JSON.stringify(commentIds), instructions, Date.now()).first<Row>()
    return row && batch(row)
  }

  async active(artifactId: string) {
    const row = await this.#db.prepare(`SELECT ${FIELDS} FROM review_batches WHERE artifact_id = ? AND closed_at IS NULL`).bind(artifactId).first<Row>()
    return row && batch(row)
  }

  async pending(userId: string, workspaceId: string) {
    const rows = await this.#db.prepare(
      `SELECT id AS batchId, artifact_id AS artifactId, base_version AS baseVersion, json_array_length(comment_ids) AS count
       FROM review_batches WHERE requested_by = ? AND closed_at IS NULL
       AND (state = 'queued' OR (state = 'running' AND lease_until <= ?))
       AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = artifact_id AND a.workspace_id = ? AND a.removed_at IS NULL AND a.current_version = base_version)
       ORDER BY created_at, id`,
    ).bind(userId, Date.now(), workspaceId).all<PendingReview>()
    return rows.results
  }

  async claim(claim: ReviewClaim, userId: string, client: string, leaseUntil: number) {
    const result = await this.#db.prepare(
      `UPDATE review_batches SET state = 'running', claim_id = ?, token_id = ?, client = ?, lease_until = ?
       WHERE id = ? AND requested_by = ? AND (state = 'queued' OR (state = 'running' AND lease_until <= ?))
       AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = artifact_id AND a.current_version = base_version AND a.removed_at IS NULL)`,
    ).bind(claim.claimId, claim.tokenId, client, leaseUntil, claim.batchId, userId, Date.now()).run()
    return result.meta.changes === 1
  }

  async owns(claim: ReviewClaim) {
    return !!(await this.#db.prepare(`SELECT 1 FROM review_batches WHERE ${LIVE_CLAIM}`).bind(...claimArgs(claim)).first())
  }

  async stop(claim: ReviewClaim, state: 'needs_input' | 'failed', message: string) {
    const result = await this.#db.prepare(
      `UPDATE review_batches SET state = ?, message = ?, lease_until = NULL WHERE ${LIVE_CLAIM}`,
    ).bind(state, message, ...claimArgs(claim)).run()
    return result.meta.changes === 1
  }

  async close(batchId: string, userId: string, state: 'accepted' | 'cancelled', expected: ReviewBatch['state']) {
    const now = Date.now()
    const statements = []
    // Resolve inside the same transaction, only while this exact batch is still awaiting acceptance.
    if (state === 'accepted') {
      if (expected !== 'ready') return null
      statements.push(this.#db.prepare(
        `UPDATE comments SET resolved_at = ?, resolved_by = ? WHERE resolved_at IS NULL AND id IN (
          SELECT j.value FROM review_batches b, json_each(b.comment_ids) j WHERE b.id = ? AND b.state = 'ready') RETURNING ${COMMENT_COLUMNS}`,
      ).bind(now, userId, batchId))
    }
    statements.push(this.#db.prepare(
      'UPDATE review_batches SET state = ?, closed_by = ?, closed_at = ?, lease_until = NULL WHERE id = ? AND state = ? AND closed_at IS NULL',
    ).bind(state, userId, now, batchId, expected))
    const results = await this.#db.batch<CommentRow>(statements)
    if (results.at(-1)?.meta.changes !== 1) return null
    return state === 'accepted' ? results[0]!.results.map(CloudflareCommentRepository.commentOf) : []
  }
}
