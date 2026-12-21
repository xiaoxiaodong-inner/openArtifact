import type { DirectUploads, UploadFormat, UploadOwner, UploadTarget } from '@open-artifact/core'

const objectKey = (id: string) => 'direct-uploads/' + id
const MAX_PENDING = 5
const CLEANUP_GRACE_MS = 15 * 60 * 1000

/** D1 owns one-use transitions. The private R2 prefix holds only temporary, unpublished bytes. */
export class CloudflareDirectUploads implements DirectUploads {
  readonly #db: D1Database
  readonly #files: R2Bucket

  constructor(db: D1Database, files: R2Bucket) {
    this.#db = db
    this.#files = files
  }

  async reserve(id: string, ticketHash: string, owner: UploadOwner, target: UploadTarget, now: number, expiresAt: number) {
    const result = await this.#db.prepare(
      `INSERT INTO direct_uploads (id, ticket_hash, user_id, token_id, workspace_id, artifact_id, base_version, format, expires_at, state)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'pending'
       WHERE (SELECT COUNT(*) FROM direct_uploads WHERE user_id = ?3 AND expires_at > ?10) < ?11`,
    ).bind(id, ticketHash, owner.userId, owner.tokenId, owner.workspaceId, target.artifactId, target.baseVersion, target.format, expiresAt, now, MAX_PENDING).run()
    return result.meta.changes === 1
  }

  async begin(id: string, ticketHash: string, now: number) {
    return this.#db.prepare(
      `UPDATE direct_uploads SET state = 'receiving'
       WHERE id = ?1 AND ticket_hash = ?2 AND state = 'pending' AND expires_at > ?3
         AND EXISTS (SELECT 1 FROM personal_access_tokens t JOIN workspaces w ON w.id = t.workspace_id
                     WHERE t.id = direct_uploads.token_id AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > ?3)
                       AND w.deleted_at IS NULL)
       RETURNING format`,
    ).bind(id, ticketHash, now).first<UploadFormat>('format')
  }

  async stage(id: string, bytes: Uint8Array) {
    await this.#files.put(objectKey(id), bytes)
    const result = await this.#db.prepare(
      `UPDATE direct_uploads SET state = 'ready' WHERE id = ? AND state = 'receiving' AND expires_at > ?`,
    ).bind(id, Date.now()).run()
    return result.meta.changes === 1
  }

  async claim(id: string, owner: UploadOwner, now: number) {
    return this.#db.prepare(
      `UPDATE direct_uploads SET state = 'finishing'
       WHERE id = ? AND user_id = ? AND token_id = ? AND workspace_id = ? AND state = 'ready' AND expires_at > ?
       RETURNING format, artifact_id AS artifactId, base_version AS baseVersion`,
    ).bind(id, owner.userId, owner.tokenId, owner.workspaceId, now).first<UploadTarget>()
  }

  async read(id: string) {
    const stored = await this.#files.get(objectKey(id))
    if (!stored) throw new Error('Staged upload is missing')
    return new Uint8Array(await stored.arrayBuffer())
  }

  // Remove bytes first. If deletion fails, the next daily job still knows which object to remove.
  async discard(id: string) {
    await this.#files.delete(objectKey(id))
    await this.#db.prepare('DELETE FROM direct_uploads WHERE id = ?').bind(id).run()
  }

  async purgeExpired(now: number) {
    const cutoff = now - CLEANUP_GRACE_MS
    for (let batch = 0; batch < 20; batch++) {
      const { results } = await this.#db.prepare(
        'SELECT id FROM direct_uploads WHERE expires_at <= ? ORDER BY expires_at LIMIT 500',
      ).bind(cutoff).all<{ id: string }>()
      if (!results.length) break
      const ids = results.map(row => row.id)
      await this.#files.delete(ids.map(objectKey))
      await this.#db.prepare('DELETE FROM direct_uploads WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).run()
      if (ids.length < 500) break
    }
  }
}
