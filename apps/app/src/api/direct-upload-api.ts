import { AccessTokenSecret, type UploadOwner } from '@open-artifact/core'
import { HttpError } from '../http-error.ts'
import type { Identity } from '../auth/request-identity.ts'
import type { ApiContext } from './api-context.ts'
import { ArtifactApi } from './artifact-api.ts'
import { JsonBody } from './json-body.ts'
import { uploadBytes, uploadFiles, uploadLimit } from './upload-files.ts'

const LIFETIME_MS = 10 * 60 * 1000
const PRIVATE = { 'Cache-Control': 'no-store' }
const unavailable = () => new HttpError(404, 'not_found', 'Upload unavailable for this caller or step. If expired or already used, prepare a new upload.')

/** A ticket can only stage bytes. Publishing requires the same active API token as preparation. */
export class DirectUploadApi {
  readonly #context: ApiContext

  constructor(context: ApiContext) {
    this.#context = context
  }

  static #owner(identity: Identity): UploadOwner {
    if (!identity.tokenId) throw HttpError.forbidden('prepare or finish an agent upload without an API token')
    return { userId: identity.userId, tokenId: identity.tokenId, workspaceId: identity.membership.workspace.workspaceId }
  }

  async prepareUpload(request: Request, artifactId: string | null): Promise<Response> {
    const identity = await this.#context.requireIdentity()
    const owner = DirectUploadApi.#owner(identity)
    const body = await JsonBody.of(request)
    const format = body.oneOf('format', ['html', 'directory'] as const, 'html')
    let baseVersion: number | null = null
    if (artifactId !== null) {
      baseVersion = body.positiveInteger('baseVersion', 'pass the version you read')
      const opened = await this.#context.gate.require(artifactId, identity, request, 'canEdit', 'update this artifact')
      if (opened.summary.version !== baseVersion) return ArtifactApi.versionConflict(opened.summary.version)
    } else if (body.has('baseVersion')) {
      throw HttpError.badRequest('baseVersion needs an existing artifact')
    }
    const now = Date.now()
    const expiresAt = now + LIFETIME_MS
    const uploadId = crypto.randomUUID()
    const ticket = crypto.randomUUID()
    const reserved = await this.#context.repositories.directUploads.reserve(
      uploadId, await AccessTokenSecret.hashOf(ticket), owner, { artifactId, baseVersion, format }, now, expiresAt,
    )
    if (!reserved) throw new HttpError(429, 'rate_limited', 'finish a pending upload or wait for it to expire')
    const uploadUrl = `${this.#context.appOrigin}/api/uploads/${uploadId}`
    return Response.json({
      uploadId, uploadUrl, expiresAt, format, maxBytes: uploadLimit(format),
      headers: { Origin: this.#context.appOrigin, 'X-Open-Artifact-Upload': ticket },
    }, { status: 201, headers: PRIVATE })
  }

  async put(request: Request, id: string): Promise<Response> {
    const uploads = this.#context.repositories.directUploads
    const ticket = request.headers.get('X-Open-Artifact-Upload')
    if (!ticket || ticket.length !== 36) throw unavailable()
    const format = await uploads.begin(id, await AccessTokenSecret.hashOf(ticket), Date.now())
    if (!format) throw unavailable()
    try {
      const bytes = await uploadBytes(request, format)
      if (!(await uploads.stage(id, bytes))) throw unavailable()
      return Response.json({ uploadId: id, bytes: bytes.length, ready: true }, { headers: PRIVATE })
    } catch (error) {
      await this.#discard(id)
      throw error
    }
  }

  async finish(request: Request, id: string, artifacts: ArtifactApi): Promise<Response> {
    const uploads = this.#context.repositories.directUploads
    const owner = DirectUploadApi.#owner(await this.#context.requireIdentity())
    const requestBody = await JsonBody.of(request)
    const template = requestBody.optionalText('template', 100)
    const target = await uploads.claim(id, owner, Date.now())
    if (!target) throw unavailable()
    try {
      if (target.artifactId !== null && template !== null) {
        throw HttpError.badRequest('template can only be used when creating a new artifact')
      }
      const files = uploadFiles(await uploads.read(id), target.format, { requireEntryPage: template === null })
      if (target.artifactId === null) return await artifacts.create(request, files, requestBody)
      if (target.baseVersion === null) throw HttpError.badRequest('upload is missing its baseVersion')
      return await artifacts.update(request, target.artifactId, { files, baseVersion: target.baseVersion, requestBody })
    } finally {
      await this.#discard(id)
    }
  }

  async #discard(id: string) {
    try {
      await this.#context.repositories.directUploads.discard(id)
    } catch (error) {
      // The ticket has already been consumed. Let the scheduled purge retry cleanup.
      console.error('Temporary upload cleanup failed', error)
    }
  }
}
