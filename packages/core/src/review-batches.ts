import type { ArtifactComment } from './comment-repository.ts'

export interface ReviewBatch {
  batchId: string
  artifactId: string
  requestedBy: string
  baseVersion: number
  commentIds: string[]
  instructions: string | null
  state: 'queued' | 'running' | 'ready' | 'needs_input' | 'failed' | 'accepted' | 'cancelled'
  client: string | null
  leaseUntil: number | null
  message: string | null
  resultVersion: number | null
}

export type PendingReview = Pick<ReviewBatch, 'artifactId' | 'batchId' | 'baseVersion'> & { count: number }

export interface ReviewClaim {
  batchId: string
  claimId: string
  tokenId: string
}

export interface ReviewPublication extends ReviewClaim {
  replies: { commentId: string; body: string }[]
}

export interface ReviewBatches {
  enqueue(batch: Pick<ReviewBatch, 'artifactId' | 'requestedBy' | 'baseVersion' | 'commentIds' | 'instructions'>): Promise<ReviewBatch | null>
  active(artifactId: string): Promise<ReviewBatch | null>
  pending(userId: string, workspaceId: string): Promise<PendingReview[]>
  claim(claim: ReviewClaim, userId: string, client: string, leaseUntil: number): Promise<boolean>
  owns(claim: ReviewClaim): Promise<boolean>
  stop(claim: ReviewClaim, state: 'needs_input' | 'failed', message: string): Promise<boolean>
  /** Only the successful closer receives the roots actually resolved by this transaction. */
  close(batchId: string, userId: string, state: 'accepted' | 'cancelled', expected: ReviewBatch['state']): Promise<ArtifactComment[] | null>
}
