export interface ArtifactStar {
  userId: string
  artifactId: string
  starredAt: number
}

/** Personal stars an account places on artifacts; every read still passes through ArtifactGate. */
export interface ArtifactStarRepository {
  /** Idempotent: keeps the existing timestamp when already starred, or inserts a new star with `starredAt`. */
  star(userId: string, artifactId: string, starredAt: number): Promise<ArtifactStar>
  /** Idempotent: removes the star when present. */
  unstar(userId: string, artifactId: string): Promise<void>
  findStar(userId: string, artifactId: string): Promise<ArtifactStar | null>
  /** Every star of `userId`, most recently starred first. */
  listByUser(userId: string): Promise<ArtifactStar[]>
}
