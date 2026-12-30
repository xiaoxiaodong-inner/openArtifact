import { CloudflareCommentRepository, COMMENT_COLUMNS, type CommentRow } from './cloudflare-comment-repository.ts'
import { LIVE_CLAIM, claimArgs } from './cloudflare-review-batches.ts'
import {
  ArtifactRemoval,
  COVER_IMAGE_PATHS,
  ShortId,
  type ArtifactFile,
  type ArtifactRepository,
  type ArtifactSearchPage,
  type ArtifactSummary,
  type ArtifactVersionContent,
  type ArtifactVersionRecord,
  type ArtifactVisibility,
  type ArtifactWorkspaceSearch,
  type CreatedArtifact,
  type GrantRole,
  type NewArtifact,
  type Publication,
  type PublishResult,
  type VersionOrigin,
  type WorkspaceUsage,
} from '@open-artifact/core'
import { CloudflareShareCardImages } from './cloudflare-share-card-images.ts'

const COVER_PATHS_SQL = COVER_IMAGE_PATHS.map(path => `'${path}'`).join(', ')

const SUMMARY_COLUMNS = `artifacts.id, artifacts.short_id, artifacts.slug, artifacts.workspace_id, artifacts.title, artifacts.author_id, artifacts.visibility,
         artifacts.workspace_grant_role, artifacts.public_link_expires_at, artifacts.public_link_password_hash, artifacts.anonymous_write_enabled,
         artifacts.public_link_shows_comments, artifacts.listed, COALESCE(artifacts.summary, artifact_versions.excerpt) AS summary, artifacts.share_text,
         artifacts.current_version, artifacts.updated_at, artifact_versions.published_via,
         artifact_versions.note AS current_version_note, artifact_versions.created_at AS current_version_at,
         artifacts.removed_at, artifacts.removed_by, artifacts.removed_as_admin,
         (SELECT artifact_files.path FROM artifact_files
          WHERE artifact_files.artifact_id = artifacts.id AND artifact_files.upload_id = artifacts.current_upload_id
            AND artifact_files.path IN (${COVER_PATHS_SQL})
          LIMIT 1) AS cover_path`

const SUMMARY_FROM = `FROM artifacts
  JOIN workspaces ON workspaces.id = artifacts.workspace_id AND workspaces.deleted_at IS NULL
  JOIN artifact_versions ON artifact_versions.artifact_id = artifacts.id AND artifact_versions.version = artifacts.current_version`

const SUMMARY_SELECT = `
  SELECT ${SUMMARY_COLUMNS}
  ${SUMMARY_FROM}`

const STARRED_SUMMARY_SELECT = `
  SELECT ${SUMMARY_COLUMNS}, artifact_stars.starred_at
  ${SUMMARY_FROM}
  JOIN artifact_stars ON artifact_stars.artifact_id = artifacts.id`

interface SummaryRow {
  id: string
  short_id: string
  slug: string
  workspace_id: string
  title: string
  author_id: string
  visibility: ArtifactVisibility
  workspace_grant_role: GrantRole
  public_link_expires_at: number | null
  public_link_password_hash: string | null
  anonymous_write_enabled: number
  public_link_shows_comments: number
  listed: number
  summary: string | null
  share_text: string | null
  current_version_note: string | null
  current_version_at: number
  current_version: number
  updated_at: number
  published_via: string | null
  removed_at: number | null
  removed_by: string | null
  removed_as_admin: number | null
  cover_path: string | null
}

interface StarredSummaryRow extends SummaryRow {
  starred_at: number
}

// Removed long enough ago, or in a workspace deleted long enough ago; binds the cutoff twice.
const PAST_RESTORING = 'artifacts.removed_at <= ? OR artifacts.workspace_id IN (SELECT id FROM workspaces WHERE deleted_at <= ?)'

const VERSION_SELECT = 'SELECT version, upload_id, author_id, published_via, origin, restored_from, note, created_at FROM artifact_versions'

interface VersionRow {
  version: number
  upload_id: string
  author_id: string
  published_via: string | null
  origin: VersionOrigin['kind']
  restored_from: number | null
  note: string | null
  created_at: number
}

// A new short id clashing with a stored one is a one-in-billions event; a few fresh draws always end it.
const SHORT_ID_ATTEMPTS = 3

interface FileRow {
  path: string
  content_type: string
}

/**
 * Files go to R2 under a fresh upload id before any row is written, and the D1 batch only points the
 * artifact at that upload once its version is claimed. A failed or rejected publish therefore never
 * leaves a version without files; at worst it leaves an unreferenced upload, which is deleted.
 */
export class CloudflareArtifactRepository implements ArtifactRepository {
  readonly #db: D1Database
  readonly #files: R2Bucket
  readonly #generateShortId: () => string

  constructor(db: D1Database, files: R2Bucket, generateShortId: () => string = ShortId.generate) {
    this.#db = db
    this.#files = files
    this.#generateShortId = generateShortId
  }

  async create(newArtifact: NewArtifact): Promise<CreatedArtifact> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.#createWithShortId(newArtifact, this.#generateShortId())
      } catch (error) {
        if (attempt >= SHORT_ID_ATTEMPTS || !CloudflareArtifactRepository.#isShortIdClash(error)) throw error
      }
    }
  }

  async #createWithShortId(newArtifact: NewArtifact, shortId: string): Promise<CreatedArtifact> {
    const artifactId = crypto.randomUUID()
    const firstVersion = 1
    const createdAt = Date.now()
    await this.#writeVersion(artifactId, newArtifact.files, uploadId => [
      this.#db
        .prepare(
          `INSERT INTO artifacts (id, short_id, slug, workspace_id, author_id, title, visibility, workspace_grant_role, public_link_expires_at, listed, summary, share_text, current_version, current_upload_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          artifactId,
          shortId,
          newArtifact.slug,
          newArtifact.workspaceId,
          newArtifact.authorId,
          newArtifact.title,
          newArtifact.visibility,
          newArtifact.workspaceGrantRole ?? 'commenter',
          newArtifact.publicLinkExpiresAt,
          newArtifact.listed ? 1 : 0,
          newArtifact.summary,
          newArtifact.shareText,
          firstVersion,
          uploadId,
          createdAt,
          createdAt,
        ),
      ...this.#recordVersionStatements(artifactId, firstVersion, uploadId, { ...newArtifact, origin: { kind: 'published' } }, createdAt),
    ])
    return { artifactId, shortId, version: firstVersion }
  }

  static #isShortIdClash(error: unknown): boolean {
    const cause = error instanceof Error ? error.cause : null
    return cause instanceof Error && cause.message.includes('UNIQUE constraint failed: artifacts.short_id')
  }

  async publishOnTopOf(artifactId: string, baseVersion: number, publication: Publication): Promise<PublishResult> {
    const stale = await this.#rejectionFor(artifactId, baseVersion, false)
    if (stale) return stale
    const nextVersion = baseVersion + 1
    const publishedAt = Date.now()
    const review = publication.review
    const guard = review ? ` AND EXISTS (SELECT 1 FROM review_batches b WHERE b.artifact_id = artifacts.id
      AND b.base_version = artifacts.current_version AND b.requested_by = ? AND ${LIVE_CLAIM})` : ''
    const { batchResults, uploadId } = await this.#writeVersion(artifactId, publication.files, uploadId => [
      this.#db
        .prepare(`UPDATE artifacts SET current_version = ?, current_upload_id = ?, updated_at = ?
          WHERE id = ? AND current_version = ? AND removed_at IS NULL${guard}`)
        .bind(nextVersion, uploadId, publishedAt, artifactId, baseVersion, ...(review ? [publication.authorId, ...claimArgs(review)] : [])),
      ...this.#recordVersionStatements(artifactId, nextVersion, uploadId, publication, publishedAt),
      // Only the winning upload can mark a batch ready or insert its replies.
      ...(review ? [
        this.#db.prepare(`UPDATE review_batches SET state = 'ready', result_version = ?, lease_until = NULL
          WHERE id = ? AND EXISTS (SELECT 1 FROM artifacts WHERE id = ? AND current_upload_id = ?)`)
          .bind(nextVersion, review.batchId, artifactId, uploadId),
        ...review.replies.map(reply => this.#db.prepare(
          `INSERT INTO comments (id, artifact_id, parent_id, author_id, body, for_agent, posted_via, created_at)
           SELECT ?, ?, ?, ?, ?, 0, ?, ? WHERE EXISTS (SELECT 1 FROM artifacts WHERE id = ? AND current_upload_id = ?)
           RETURNING ${COMMENT_COLUMNS}`,
        ).bind(crypto.randomUUID(), artifactId, reply.commentId, publication.authorId, reply.body, publication.publishedVia, publishedAt, artifactId, uploadId)),
      ] : []),
    ])
    const versionAdvance = batchResults[0]
    const claimedNextVersion = versionAdvance?.meta.changes === 1
    if (claimedNextVersion) {
      if (!review) return { status: 'published', version: nextVersion }
      // Only the final reply inserts return rows. Keep their actual IDs for notification links.
      const inserts = batchResults.slice(-review.replies.length) as D1Result<CommentRow>[]
      const reviewReplies = inserts.flatMap(insert => insert.results.map(CloudflareCommentRepository.commentOf))
      return { status: 'published', version: nextVersion, reviewReplies }
    }
    await this.#discardUpload(artifactId, uploadId, publication.files)
    return (await this.#rejectionFor(artifactId, baseVersion, true)) ?? { status: 'conflict', currentVersion: baseVersion, uploaded: true }
  }

  async readCurrentVersion(artifactId: string): Promise<ArtifactVersionContent | null> {
    const currentVersion = await this.#db.prepare('SELECT current_version FROM artifacts WHERE id = ?').bind(artifactId).first<number>('current_version')
    if (currentVersion === null) return null
    return this.readVersion(artifactId, currentVersion)
  }

  async listVersionFiles(artifactId: string, version: number) {
    const { results } = await this.#db
      .prepare(
        `SELECT f.path, f.content_type AS contentType, f.size_bytes AS sizeBytes
         FROM artifact_versions v
         JOIN artifact_files f ON f.artifact_id = v.artifact_id AND f.upload_id = v.upload_id
         JOIN artifacts a ON a.id = v.artifact_id AND a.removed_at IS NULL
         JOIN workspaces w ON w.id = a.workspace_id AND w.deleted_at IS NULL
         WHERE v.artifact_id = ? AND v.version = ? ORDER BY f.path`,
      )
      .bind(artifactId, version)
      .all<{ path: string; contentType: string; sizeBytes: number }>()
    return results
  }

  async readVersion(artifactId: string, version: number): Promise<ArtifactVersionContent | null> {
    const versionRow = await this.#versionRow(artifactId, version)
    if (!versionRow) return null
    const { results: fileRows } = await this.#db
      .prepare('SELECT path, content_type FROM artifact_files WHERE artifact_id = ? AND upload_id = ? ORDER BY path')
      .bind(artifactId, versionRow.upload_id)
      .all<FileRow>()
    const files = await Promise.all(fileRows.map(fileRow => this.#downloadFile(artifactId, versionRow.upload_id, fileRow)))
    return { artifactId, version, files }
  }

  async readVersionFile(artifactId: string, version: number, path: string): Promise<ArtifactFile | null> {
    const versionFile = await this.#db
      .prepare(
        `SELECT artifact_files.upload_id, artifact_files.path, artifact_files.content_type
         FROM artifact_versions
         JOIN artifacts ON artifacts.id = artifact_versions.artifact_id AND artifacts.removed_at IS NULL
         JOIN workspaces ON workspaces.id = artifacts.workspace_id AND workspaces.deleted_at IS NULL
         JOIN artifact_files ON artifact_files.artifact_id = artifact_versions.artifact_id AND artifact_files.upload_id = artifact_versions.upload_id
         WHERE artifact_versions.artifact_id = ? AND artifact_versions.version = ? AND artifact_files.path = ?`,
      )
      .bind(artifactId, version, path)
      .first<FileRow & { upload_id: string }>()
    if (!versionFile) return null
    return this.#downloadFile(artifactId, versionFile.upload_id, versionFile)
  }

  async findSummary(artifactId: string): Promise<ArtifactSummary | null> {
    const summaryRow = await this.#db.prepare(`${SUMMARY_SELECT} WHERE artifacts.id = ?`).bind(artifactId).first<SummaryRow>()
    return summaryRow ? CloudflareArtifactRepository.#summaryOf(summaryRow) : null
  }

  async findSummaryByShortId(shortId: string): Promise<ArtifactSummary | null> {
    const summaryRow = await this.#db.prepare(`${SUMMARY_SELECT} WHERE artifacts.short_id = ?`).bind(shortId).first<SummaryRow>()
    return summaryRow ? CloudflareArtifactRepository.#summaryOf(summaryRow) : null
  }

  async listRecentlyUpdated(workspaceId: string, artifactIds?: string[]): Promise<ArtifactSummary[]> {
    const subset = artifactIds ? 'AND artifacts.id IN (SELECT value FROM json_each(?))' : ''
    const { results: summaryRows } = await this.#db
      .prepare(`${SUMMARY_SELECT} WHERE artifacts.workspace_id = ? ${subset} ORDER BY artifacts.updated_at DESC`)
      .bind(workspaceId, ...(artifactIds ? [JSON.stringify(artifactIds)] : []))
      .all<SummaryRow>()
    return summaryRows.map(summaryRow => CloudflareArtifactRepository.#summaryOf(summaryRow))
  }

  async searchWorkspace(workspaceId: string, query: ArtifactWorkspaceSearch): Promise<ArtifactSearchPage> {
    const conditions: string[] = ['artifacts.workspace_id = ?']
    const bindings: unknown[] = [workspaceId]
    if (query.removed === true) conditions.push('artifacts.removed_at IS NOT NULL')
    else if (query.removed === false) conditions.push('artifacts.removed_at IS NULL')
    if (query.authorId) {
      conditions.push('artifacts.author_id = ?')
      bindings.push(query.authorId)
    }
    if (query.agent !== undefined && query.agent !== null) {
      if (query.agent === '') conditions.push('artifact_versions.published_via IS NULL')
      else {
        conditions.push('artifact_versions.published_via = ?')
        bindings.push(query.agent)
      }
    }
    if (query.visibility) {
      conditions.push('artifacts.visibility = ?')
      bindings.push(query.visibility)
    }
    if (query.visibleToUserId) {
      conditions.push(
        `(artifacts.visibility IN ('workspace', 'public_link') OR artifacts.author_id = ? OR (artifacts.visibility = 'specified' AND EXISTS (SELECT 1 FROM artifact_grants WHERE artifact_grants.artifact_id = artifacts.id AND artifact_grants.user_id = ?)))`,
      )
      bindings.push(query.visibleToUserId, query.visibleToUserId)
    }
    if (query.restorableBy) {
      conditions.push('artifacts.removed_at > ? AND artifacts.removed_by != ?')
      bindings.push(query.restorableBy.purgeCutoff, ArtifactRemoval.OPERATOR)
      if (!query.restorableBy.isAdmin) {
        conditions.push('artifacts.author_id = ? AND COALESCE(artifacts.removed_as_admin, 0) = 0')
        bindings.push(query.restorableBy.userId)
      }
    }
    const searchText = query.search?.trim() ?? ''
    if (searchText !== '') {
      const pattern = CloudflareArtifactRepository.#likePattern(searchText)
      conditions.push(
        `(lower(artifacts.title) LIKE ? ESCAPE '\\' OR lower(artifacts.slug) LIKE ? ESCAPE '\\' OR lower(COALESCE(artifacts.summary, artifact_versions.excerpt, '')) LIKE ? ESCAPE '\\' OR lower(COALESCE(artifact_versions.published_via, '')) LIKE ? ESCAPE '\\' OR lower(COALESCE(author_user.name, '')) LIKE ? ESCAPE '\\')`,
      )
      bindings.push(pattern, pattern, pattern, pattern, pattern)
    }
    const whereSql = `WHERE ${conditions.join(' AND ')}`
    const authorJoin = searchText !== '' ? 'LEFT JOIN "user" AS author_user ON author_user.id = artifacts.author_id' : ''
    const orderSql = query.sort === 'title' ? 'ORDER BY lower(artifacts.title) ASC, artifacts.updated_at DESC' : 'ORDER BY artifacts.updated_at DESC, artifacts.rowid DESC'
    const limit = Math.max(1, Math.min(200, Math.floor(query.limit)))
    const offset = Math.max(0, Math.floor(query.offset))
    const [countRow, listResult] = await Promise.all([
      this.#db
        .prepare(
          `SELECT COUNT(*) AS total
           FROM artifacts
           JOIN workspaces ON workspaces.id = artifacts.workspace_id AND workspaces.deleted_at IS NULL
           JOIN artifact_versions ON artifact_versions.artifact_id = artifacts.id AND artifact_versions.version = artifacts.current_version
           ${authorJoin}
           ${whereSql}`,
        )
        .bind(...bindings)
        .first<{ total: number }>(),
      this.#db
        .prepare(`${SUMMARY_SELECT} ${authorJoin} ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
        .bind(...bindings, limit, offset)
        .all<SummaryRow>(),
    ])
    return {
      items: listResult.results.map(summaryRow => CloudflareArtifactRepository.#summaryOf(summaryRow)),
      total: countRow?.total ?? 0,
    }
  }

  async listGrantedTo(userId: string): Promise<ArtifactSummary[]> {
    const { results: summaryRows } = await this.#db
      .prepare(
        `${SUMMARY_SELECT} JOIN artifact_grants ON artifact_grants.artifact_id = artifacts.id
         WHERE artifact_grants.user_id = ? AND artifacts.removed_at IS NULL ORDER BY artifacts.updated_at DESC, artifacts.rowid DESC`,
      )
      .bind(userId)
      .all<SummaryRow>()
    return summaryRows.map(CloudflareArtifactRepository.#summaryOf)
  }

  async searchGrantedTo(userId: string, search: string, limit: number): Promise<ArtifactSummary[]> {
    const capped = Math.max(1, Math.min(200, Math.floor(limit)))
    const searchText = search.trim()
    if (searchText === '') {
      const { results: summaryRows } = await this.#db
        .prepare(
          `${SUMMARY_SELECT} JOIN artifact_grants ON artifact_grants.artifact_id = artifacts.id
           WHERE artifact_grants.user_id = ? AND artifacts.removed_at IS NULL AND artifacts.visibility != 'private'
           ORDER BY artifacts.updated_at DESC, artifacts.rowid DESC LIMIT ?`,
        )
        .bind(userId, capped)
        .all<SummaryRow>()
      return summaryRows.map(CloudflareArtifactRepository.#summaryOf)
    }
    const pattern = CloudflareArtifactRepository.#likePattern(searchText)
    const { results: summaryRows } = await this.#db
      .prepare(
        `${SUMMARY_SELECT}
         JOIN artifact_grants ON artifact_grants.artifact_id = artifacts.id
         LEFT JOIN "user" AS author_user ON author_user.id = artifacts.author_id
         WHERE artifact_grants.user_id = ? AND artifacts.removed_at IS NULL AND artifacts.visibility != 'private'
           AND (lower(artifacts.title) LIKE ? ESCAPE '\\' OR lower(artifacts.slug) LIKE ? ESCAPE '\\' OR lower(COALESCE(artifacts.summary, artifact_versions.excerpt, '')) LIKE ? ESCAPE '\\' OR lower(COALESCE(artifact_versions.published_via, '')) LIKE ? ESCAPE '\\' OR lower(COALESCE(author_user.name, '')) LIKE ? ESCAPE '\\')
         ORDER BY artifacts.updated_at DESC, artifacts.rowid DESC LIMIT ?`,
      )
      .bind(userId, pattern, pattern, pattern, pattern, pattern, capped)
      .all<SummaryRow>()
    return summaryRows.map(CloudflareArtifactRepository.#summaryOf)
  }

  async listStarredBy(userId: string): Promise<{ summary: ArtifactSummary; starredAt: number }[]> {
    const { results } = await this.#db
      .prepare(
        `${STARRED_SUMMARY_SELECT}
         WHERE artifact_stars.user_id = ? AND artifacts.removed_at IS NULL
         ORDER BY artifact_stars.starred_at DESC, artifact_stars.rowid DESC`,
      )
      .bind(userId)
      .all<StarredSummaryRow>()
    return results.map(row => ({ summary: CloudflareArtifactRepository.#summaryOf(row), starredAt: row.starred_at }))
  }

  async searchStarredBy(userId: string, search: string, limit: number): Promise<{ summary: ArtifactSummary; starredAt: number }[]> {
    const capped = Math.max(1, Math.min(200, Math.floor(limit)))
    const searchText = search.trim()
    if (searchText === '') {
      const { results } = await this.#db
        .prepare(
          `${STARRED_SUMMARY_SELECT}
           WHERE artifact_stars.user_id = ? AND artifacts.removed_at IS NULL
           ORDER BY artifact_stars.starred_at DESC, artifact_stars.rowid DESC LIMIT ?`,
        )
        .bind(userId, capped)
        .all<StarredSummaryRow>()
      return results.map(row => ({ summary: CloudflareArtifactRepository.#summaryOf(row), starredAt: row.starred_at }))
    }
    const pattern = CloudflareArtifactRepository.#likePattern(searchText)
    const { results } = await this.#db
      .prepare(
        `${STARRED_SUMMARY_SELECT}
         LEFT JOIN "user" AS author_user ON author_user.id = artifacts.author_id
         WHERE artifact_stars.user_id = ? AND artifacts.removed_at IS NULL
           AND (lower(artifacts.title) LIKE ? ESCAPE '\\' OR lower(artifacts.slug) LIKE ? ESCAPE '\\' OR lower(COALESCE(artifacts.summary, artifact_versions.excerpt, '')) LIKE ? ESCAPE '\\' OR lower(COALESCE(artifact_versions.published_via, '')) LIKE ? ESCAPE '\\' OR lower(COALESCE(author_user.name, '')) LIKE ? ESCAPE '\\')
         ORDER BY artifact_stars.starred_at DESC, artifact_stars.rowid DESC LIMIT ?`,
      )
      .bind(userId, pattern, pattern, pattern, pattern, pattern, capped)
      .all<StarredSummaryRow>()
    return results.map(row => ({ summary: CloudflareArtifactRepository.#summaryOf(row), starredAt: row.starred_at }))
  }

  async fileBytesByArtifact(workspaceId: string): Promise<Map<string, number>> {
    const { results } = await this.#db
      .prepare(
        `SELECT artifacts.id AS artifact_id, COALESCE(SUM(artifact_files.size_bytes), 0) AS file_bytes
         FROM artifacts
         LEFT JOIN artifact_files ON artifact_files.artifact_id = artifacts.id
         WHERE artifacts.workspace_id = ?
         GROUP BY artifacts.id`,
      )
      .bind(workspaceId)
      .all<{ artifact_id: string; file_bytes: number }>()
    return new Map(results.map(row => [row.artifact_id, row.file_bytes]))
  }

  static #likePattern(search: string): string {
    return `%${search.toLowerCase().replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`
  }

  async listListedBy(authorId: string): Promise<ArtifactSummary[]> {
    const { results: summaryRows } = await this.#db
      .prepare(`${SUMMARY_SELECT} WHERE artifacts.author_id = ? AND artifacts.listed = 1 AND artifacts.removed_at IS NULL ORDER BY artifacts.updated_at DESC, artifacts.rowid DESC`)
      .bind(authorId)
      .all<SummaryRow>()
    return summaryRows.map(summaryRow => CloudflareArtifactRepository.#summaryOf(summaryRow))
  }

  async setSummary(artifactId: string, summary: string | null): Promise<void> {
    await this.#db.prepare('UPDATE artifacts SET summary = ? WHERE id = ?').bind(summary, artifactId).run()
  }

  async setShareText(artifactId: string, shareText: string | null): Promise<void> {
    await this.#db.prepare('UPDATE artifacts SET share_text = ? WHERE id = ?').bind(shareText, artifactId).run()
  }

  async listVersions(artifactId: string): Promise<ArtifactVersionRecord[]> {
    const { results: versionRows } = await this.#db
      .prepare(`SELECT v.version, v.upload_id, v.author_id, v.published_via, v.origin, v.restored_from, v.note, v.created_at,
          json_array_length(b.comment_ids) AS review_count
        FROM artifact_versions v LEFT JOIN review_batches b ON b.artifact_id = v.artifact_id AND b.result_version = v.version
        WHERE v.artifact_id = ? ORDER BY v.version DESC`)
      .bind(artifactId)
      .all<VersionRow & { review_count: number | null }>()
    return versionRows.map(versionRow => ({
      version: versionRow.version,
      authorId: versionRow.author_id,
      publishedVia: versionRow.published_via,
      origin: CloudflareArtifactRepository.#originOf(versionRow),
      note: versionRow.note,
      ...(versionRow.review_count ? { reviewCount: versionRow.review_count } : {}),
      createdAt: versionRow.created_at,
    }))
  }

  async rename(artifactId: string, name: { title: string; slug: string }): Promise<void> {
    await this.#db.prepare('UPDATE artifacts SET title = ?, slug = ? WHERE id = ?').bind(name.title, name.slug, artifactId).run()
  }

  async remove(artifactId: string, removal: ArtifactRemoval): Promise<boolean> {
    const removalUpdate = await this.#db
      .prepare('UPDATE artifacts SET removed_at = ?, removed_by = ?, removed_as_admin = ? WHERE id = ? AND removed_at IS NULL')
      .bind(removal.removedAt, removal.removedBy, removal.removedAsAdmin ? 1 : 0, artifactId)
      .run()
    return removalUpdate.meta.changes === 1
  }

  async restore(artifactId: string): Promise<boolean> {
    const restoreUpdate = await this.#db
      .prepare('UPDATE artifacts SET removed_at = NULL, removed_by = NULL, removed_as_admin = NULL WHERE id = ? AND removed_at IS NOT NULL')
      .bind(artifactId)
      .run()
    return restoreUpdate.meta.changes === 1
  }

  // Files and share cards go first and the row last, so a crash leaves the artifact listed for the next run.
  // Deleting the row cascades to its versions, file rows, comments, grants and shared data.
  async purgeRemovedBefore(cutoff: number, limit: number): Promise<void> {
    const { results: purgedRows } = await this.#db.prepare(`SELECT id FROM artifacts WHERE ${PAST_RESTORING} LIMIT ?`).bind(cutoff, cutoff, limit).all<{ id: string }>()
    for (const { id: artifactId } of purgedRows) await this.#purge(artifactId, cutoff)
  }

  async purgeRemovedNow(artifactId: string, cutoff: number): Promise<boolean> {
    const madePastRestoring = await this.#db.prepare('UPDATE artifacts SET removed_at = MIN(removed_at, ?) WHERE id = ? AND removed_at IS NOT NULL').bind(cutoff, artifactId).run()
    if (madePastRestoring.meta.changes !== 1) return false
    await this.#purge(artifactId, cutoff)
    return true
  }

  async #purge(artifactId: string, cutoff: number): Promise<void> {
    await this.#deleteObjectsUnder(CloudflareArtifactRepository.#artifactPrefix(artifactId))
    await this.#deleteObjectsUnder(CloudflareShareCardImages.prefixOf(artifactId))
    await this.#db.prepare(`DELETE FROM artifacts WHERE id = ? AND (${PAST_RESTORING})`).bind(artifactId, cutoff, cutoff).run()
  }

  async usageOf(workspaceId: string): Promise<WorkspaceUsage> {
    const usageRow = await this.#db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM artifacts WHERE workspace_id = ?1 AND removed_at IS NULL) AS active_artifacts,
                (SELECT COALESCE(SUM(artifact_files.size_bytes), 0) FROM artifacts JOIN artifact_files ON artifact_files.artifact_id = artifacts.id
                 WHERE artifacts.workspace_id = ?1) AS file_bytes`,
      )
      .bind(workspaceId)
      .first<{ active_artifacts: number; file_bytes: number }>()
    return { activeArtifacts: usageRow?.active_artifacts ?? 0, fileBytes: usageRow?.file_bytes ?? 0 }
  }

  async #deleteObjectsUnder(prefix: string): Promise<void> {
    let listing: R2Objects | null = null
    do {
      listing = await this.#files.list({ prefix, ...(listing?.truncated ? { cursor: listing.cursor } : {}) })
      const objectKeys = listing.objects.map(storedObject => storedObject.key)
      if (objectKeys.length > 0) await this.#files.delete(objectKeys)
    } while (listing.truncated)
  }

  async #versionRow(artifactId: string, version: number): Promise<VersionRow | null> {
    return this.#db
      .prepare(`${VERSION_SELECT} WHERE artifact_id = ? AND version = ?`)
      .bind(artifactId, version)
      .first<VersionRow>()
  }

  async #writeVersion(
    artifactId: string,
    files: ArtifactFile[],
    statementsFor: (uploadId: string) => D1PreparedStatement[],
  ): Promise<{ batchResults: D1Result[]; uploadId: string }> {
    const uploadId = crypto.randomUUID()
    await this.#uploadFiles(artifactId, uploadId, files)
    try {
      const batchResults = await this.#db.batch(statementsFor(uploadId))
      return { batchResults, uploadId }
    } catch (error) {
      await this.#discardUpload(artifactId, uploadId, files)
      throw new Error(`Artifact ${artifactId} version could not be saved`, { cause: error })
    }
  }

  // The version and file rows are written only if this upload is the one the artifact now points at,
  // so a publish that lost the race writes nothing.
  #recordVersionStatements(artifactId: string, version: number, uploadId: string, publication: Publication, createdAt: number): D1PreparedStatement[] {
    const versionRow = this.#db
      .prepare(
        `INSERT INTO artifact_versions (artifact_id, version, upload_id, author_id, published_via, origin, restored_from, note, excerpt, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM artifacts WHERE id = ? AND current_upload_id = ?)`,
      )
      .bind(
        artifactId,
        version,
        uploadId,
        publication.authorId,
        publication.publishedVia,
        publication.origin.kind,
        CloudflareArtifactRepository.#restoredFromOf(publication.origin),
        publication.note,
        publication.excerpt,
        createdAt,
        artifactId,
        uploadId,
      )
    const fileRows = publication.files.map(file =>
      this.#db
        .prepare(
          `INSERT INTO artifact_files (artifact_id, upload_id, path, content_type, size_bytes)
           SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM artifact_versions WHERE artifact_id = ? AND upload_id = ?)`,
        )
        .bind(artifactId, uploadId, file.path, file.contentType, file.body.byteLength, artifactId, uploadId),
    )
    return [versionRow, ...fileRows]
  }

  /** Why a publish on `baseVersion` cannot land now, or null while the artifact is still at it. */
  async #rejectionFor(artifactId: string, baseVersion: number, uploaded: boolean): Promise<PublishResult | null> {
    const currentVersion = await this.#db.prepare('SELECT current_version FROM artifacts WHERE id = ?').bind(artifactId).first<number>('current_version')
    if (currentVersion === null) return { status: 'not_found' }
    return currentVersion === baseVersion ? null : { status: 'conflict', currentVersion, uploaded }
  }

  async #uploadFiles(artifactId: string, uploadId: string, files: ArtifactFile[]): Promise<void> {
    await Promise.all(
      files.map(file =>
        this.#files.put(CloudflareArtifactRepository.#objectKey(artifactId, uploadId, file.path), file.body, {
          httpMetadata: { contentType: file.contentType },
        }),
      ),
    )
  }

  async #discardUpload(artifactId: string, uploadId: string, files: ArtifactFile[]): Promise<void> {
    await this.#files.delete(files.map(file => CloudflareArtifactRepository.#objectKey(artifactId, uploadId, file.path)))
  }

  async #downloadFile(artifactId: string, uploadId: string, fileRow: FileRow): Promise<ArtifactFile> {
    const storedObject = await this.#files.get(CloudflareArtifactRepository.#objectKey(artifactId, uploadId, fileRow.path))
    if (!storedObject) throw new Error(`Artifact ${artifactId} file ${fileRow.path} is missing from storage`)
    return { path: fileRow.path, contentType: fileRow.content_type, body: new Uint8Array(await storedObject.arrayBuffer()) }
  }

  static #summaryOf(summaryRow: SummaryRow): ArtifactSummary {
    return {
      artifactId: summaryRow.id,
      shortId: summaryRow.short_id,
      slug: summaryRow.slug,
      workspaceId: summaryRow.workspace_id,
      title: summaryRow.title,
      authorId: summaryRow.author_id,
      sharing: {
        visibility: summaryRow.visibility,
        workspaceGrantRole: summaryRow.workspace_grant_role,
        publicLinkExpiresAt: summaryRow.public_link_expires_at,
        publicLinkPasswordHash: summaryRow.public_link_password_hash,
        anonymousWriteEnabled: summaryRow.anonymous_write_enabled === 1,
        publicLinkShowsComments: summaryRow.public_link_shows_comments === 1,
        listed: summaryRow.listed === 1,
      },
      summary: summaryRow.summary,
      shareText: summaryRow.share_text,
      currentVersionNote: summaryRow.current_version_note,
      currentVersionAt: summaryRow.current_version_at,
      version: summaryRow.current_version,
      publishedVia: summaryRow.published_via,
      updatedAt: summaryRow.updated_at,
      removal: CloudflareArtifactRepository.#removalOf(summaryRow),
      coverPath: summaryRow.cover_path,
    }
  }

  static #restoredFromOf(origin: VersionOrigin): number | null {
    switch (origin.kind) {
      case 'published':
        return null
      case 'restored':
        return origin.restoredFrom
    }
  }

  static #originOf(versionRow: VersionRow): VersionOrigin {
    switch (versionRow.origin) {
      case 'published':
        return { kind: 'published' }
      case 'restored':
        if (versionRow.restored_from === null) throw new Error(`Version ${versionRow.version} is restored but does not say from which version`)
        return { kind: 'restored', restoredFrom: versionRow.restored_from }
    }
  }

  static #removalOf(summaryRow: SummaryRow): ArtifactRemoval | null {
    if (summaryRow.removed_at === null || summaryRow.removed_by === null) return null
    return new ArtifactRemoval(summaryRow.removed_at, summaryRow.removed_by, summaryRow.removed_as_admin === 1)
  }

  static #objectKey(artifactId: string, uploadId: string, path: string): string {
    return `${CloudflareArtifactRepository.#artifactPrefix(artifactId)}uploads/${uploadId}/${path}`
  }

  static #artifactPrefix(artifactId: string): string {
    return `artifacts/${artifactId}/`
  }
}
