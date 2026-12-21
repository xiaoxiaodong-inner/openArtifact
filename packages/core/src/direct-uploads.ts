export type UploadFormat = 'html' | 'directory'

export interface UploadOwner {
  userId: string
  tokenId: string
  workspaceId: string
}

export interface UploadTarget {
  format: UploadFormat
  artifactId: string | null
  baseVersion: number | null
}

export interface DirectUploads {
  reserve(id: string, ticketHash: string, owner: UploadOwner, target: UploadTarget, now: number, expiresAt: number): Promise<boolean>
  /** Atomically spend the write ticket before reading the request stream. */
  begin(id: string, ticketHash: string, now: number): Promise<UploadFormat | null>
  stage(id: string, bytes: Uint8Array): Promise<boolean>
  /** Only the original authenticated caller may claim staged bytes, once. */
  claim(id: string, owner: UploadOwner, now: number): Promise<UploadTarget | null>
  read(id: string): Promise<Uint8Array>
  discard(id: string): Promise<void>
  purgeExpired(now: number): Promise<void>
}
