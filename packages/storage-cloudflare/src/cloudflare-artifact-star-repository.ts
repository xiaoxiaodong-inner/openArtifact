import type { ArtifactStar, ArtifactStarRepository } from '@open-artifact/core'

interface StarRow {
  user_id: string
  artifact_id: string
  starred_at: number
}

export class CloudflareArtifactStarRepository implements ArtifactStarRepository {
  readonly #db: D1Database

  constructor(db: D1Database) {
    this.#db = db
  }

  async star(userId: string, artifactId: string, starredAt: number): Promise<ArtifactStar> {
    await this.#db
      .prepare('INSERT OR IGNORE INTO artifact_stars (user_id, artifact_id, starred_at) VALUES (?, ?, ?)')
      .bind(userId, artifactId, starredAt)
      .run()
    const saved = await this.findStar(userId, artifactId)
    if (!saved) throw new Error(`Artifact star for user ${userId} and artifact ${artifactId} was not stored`)
    return saved
  }

  async unstar(userId: string, artifactId: string): Promise<void> {
    await this.#db.prepare('DELETE FROM artifact_stars WHERE user_id = ? AND artifact_id = ?').bind(userId, artifactId).run()
  }

  async findStar(userId: string, artifactId: string): Promise<ArtifactStar | null> {
    const row = await this.#db
      .prepare('SELECT user_id, artifact_id, starred_at FROM artifact_stars WHERE user_id = ? AND artifact_id = ?')
      .bind(userId, artifactId)
      .first<StarRow>()
    return row ? CloudflareArtifactStarRepository.#starOf(row) : null
  }

  async listByUser(userId: string): Promise<ArtifactStar[]> {
    const { results } = await this.#db
      .prepare('SELECT user_id, artifact_id, starred_at FROM artifact_stars WHERE user_id = ? ORDER BY starred_at DESC, rowid DESC')
      .bind(userId)
      .all<StarRow>()
    return results.map(CloudflareArtifactStarRepository.#starOf)
  }

  static #starOf(row: StarRow): ArtifactStar {
    return { userId: row.user_id, artifactId: row.artifact_id, starredAt: row.starred_at }
  }
}
