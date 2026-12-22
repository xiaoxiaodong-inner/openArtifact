import type { ArtifactComment, CommentAnchor, CommentRepository, NewComment } from '@open-artifact/core'

export const COMMENT_COLUMNS = 'id, artifact_id, parent_id, author_id, body, for_agent, posted_via, anchor, resolved_at, resolved_by, created_at'
const JOINED_COMMENT_COLUMNS = COMMENT_COLUMNS.split(', ').map(column => `comments.${column}`).join(', ')

export interface CommentRow {
  id: string
  artifact_id: string
  parent_id: string | null
  author_id: string
  body: string
  for_agent: number
  posted_via: string | null
  anchor: string | null
  resolved_at: number | null
  resolved_by: string | null
  created_at: number
}

export class CloudflareCommentRepository implements CommentRepository {
  readonly #db: D1Database

  constructor(db: D1Database) {
    this.#db = db
  }

  async add(newComment: NewComment): Promise<ArtifactComment> {
    const commentRow = await this.#db
      .prepare(
        `INSERT INTO comments (id, artifact_id, parent_id, author_id, body, for_agent, posted_via, anchor, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COMMENT_COLUMNS}`,
      )
      .bind(
        crypto.randomUUID(),
        newComment.artifactId,
        newComment.parentId,
        newComment.authorId,
        newComment.body,
        newComment.forAgent ? 1 : 0,
        newComment.postedVia,
        newComment.anchor === null ? null : JSON.stringify(newComment.anchor),
        Date.now(),
      )
      .first<CommentRow>()
    if (!commentRow) throw new Error(`Comment on artifact ${newComment.artifactId} was not saved`)
    return CloudflareCommentRepository.commentOf(commentRow)
  }

  async replyAndResolve(reply: NewComment & { parentId: string }) {
    const id = crypto.randomUUID()
    const now = Date.now()
    const [insert, resolve] = await this.#db.batch<CommentRow>([
      this.#db.prepare(
        `INSERT INTO comments (id, artifact_id, parent_id, author_id, body, for_agent, posted_via, created_at)
         SELECT ?, root.artifact_id, root.id, ?, ?, 0, ?, ? FROM comments root
         WHERE root.id = ? AND root.artifact_id = ? AND root.parent_id IS NULL
           AND NOT EXISTS (SELECT 1 FROM review_batches b, json_each(b.comment_ids) j
             WHERE b.artifact_id = root.artifact_id AND b.closed_at IS NULL AND j.value = root.id)
         RETURNING ${COMMENT_COLUMNS}`,
      ).bind(id, reply.authorId, reply.body, reply.postedVia, now, reply.parentId, reply.artifactId),
      // A previously resolved thread keeps its original resolution and gets only a reply notification.
      this.#db.prepare(
        `UPDATE comments SET resolved_at = ?, resolved_by = ?
         WHERE id = (SELECT parent_id FROM comments WHERE id = ?) AND resolved_at IS NULL`,
      ).bind(now, reply.authorId, id),
    ])
    const row = insert?.results[0]
    return row ? { comment: CloudflareCommentRepository.commentOf(row), resolvesThread: resolve?.meta.changes === 1 } : null
  }

  async find(commentId: string): Promise<ArtifactComment | null> {
    const commentRow = await this.#db.prepare(`SELECT ${COMMENT_COLUMNS} FROM comments WHERE id = ?`).bind(commentId).first<CommentRow>()
    return commentRow ? CloudflareCommentRepository.commentOf(commentRow) : null
  }

  async listForArtifact(artifactId: string): Promise<ArtifactComment[]> {
    const { results: commentRows } = await this.#db
      .prepare(`SELECT ${COMMENT_COLUMNS} FROM comments WHERE artifact_id = ? ORDER BY created_at, rowid`)
      .bind(artifactId)
      .all<CommentRow>()
    return commentRows.map(CloudflareCommentRepository.commentOf)
  }

  async setResolved(commentId: string, resolvedBy: string | null): Promise<boolean> {
    const resolvedAt = resolvedBy === null ? null : Date.now()
    const result = await this.#db.prepare(
      `UPDATE comments SET resolved_at = ?, resolved_by = ? WHERE id = ? AND NOT EXISTS (
        SELECT 1 FROM review_batches b, json_each(b.comment_ids) j
        WHERE b.artifact_id = comments.artifact_id AND b.closed_at IS NULL AND j.value = comments.id)`,
    ).bind(resolvedAt, resolvedBy, commentId).run()
    return result.meta.changes === 1
  }

  // Notifications about these comments go with them, through their foreign key.
  async remove(commentId: string): Promise<boolean> {
    const [, deletion] = await this.#db.batch([
      this.#db.prepare(`UPDATE review_batches SET state = 'cancelled', closed_at = ?2, lease_until = NULL
        WHERE artifact_id = (SELECT artifact_id FROM comments WHERE id = ?1) AND closed_at IS NULL AND state <> 'ready'
          AND ?1 IN (SELECT value FROM json_each(comment_ids))`).bind(commentId, Date.now()),
      this.#db.prepare(
        `DELETE FROM comments WHERE (id = ?1 OR parent_id = ?1) AND NOT EXISTS (
           SELECT 1 FROM review_batches b, json_each(b.comment_ids) j
           WHERE b.artifact_id = comments.artifact_id AND b.closed_at IS NULL AND j.value = ?1)`,
      ).bind(commentId),
    ])
    return Boolean(deletion?.meta.changes)
  }

  async listInOpenThreads(workspaceId: string, options?: { excludeInReview: boolean }): Promise<ArtifactComment[]> {
    const excludeInReview = options?.excludeInReview
      ? `AND NOT EXISTS (SELECT 1 FROM review_batches b, json_each(b.comment_ids) j
           WHERE b.artifact_id = artifacts.id AND b.closed_at IS NULL AND j.value = thread_root.id)`
      : ''
    const { results: commentRows } = await this.#db
      .prepare(
        `SELECT ${JOINED_COMMENT_COLUMNS}
         FROM comments
         JOIN artifacts ON artifacts.id = comments.artifact_id
         JOIN comments AS thread_root ON thread_root.id = COALESCE(comments.parent_id, comments.id)
         WHERE artifacts.workspace_id = ? AND thread_root.resolved_at IS NULL
           ${excludeInReview}
         ORDER BY comments.created_at, comments.rowid`,
      )
      .bind(workspaceId)
      .all<CommentRow>()
    return commentRows.map(CloudflareCommentRepository.commentOf)
  }

  static commentOf(commentRow: CommentRow): ArtifactComment {
    return {
      commentId: commentRow.id,
      artifactId: commentRow.artifact_id,
      parentId: commentRow.parent_id,
      authorId: commentRow.author_id,
      body: commentRow.body,
      forAgent: commentRow.for_agent === 1,
      postedVia: commentRow.posted_via,
      anchor: commentRow.anchor === null ? null : CloudflareCommentRepository.#anchorOf(commentRow.anchor),
      resolvedAt: commentRow.resolved_at,
      resolvedBy: commentRow.resolved_by,
      createdAt: commentRow.created_at,
    }
  }

  // Anchors saved before the version, the element and the selected words were recorded hold only what existed then.
  static #anchorOf(anchorJson: string): CommentAnchor {
    const storedAnchor = JSON.parse(anchorJson) as Partial<CommentAnchor> & Pick<CommentAnchor, 'x' | 'y'>
    return {
      x: storedAnchor.x,
      y: storedAnchor.y,
      version: storedAnchor.version ?? null,
      selector: storedAnchor.selector ?? null,
      textQuote: storedAnchor.textQuote ?? null,
      quote: storedAnchor.quote ?? null,
    }
  }
}
