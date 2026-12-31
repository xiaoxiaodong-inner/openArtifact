import { ArtifactRemoval, ArtifactSlug, OfficialTemplates, type ArtifactFile, type ArtifactSummary, type ArtifactVisibility, type GrantRole, type PublishResult, type ReviewPublication, type VersionOrigin } from '@open-artifact/core'
import { ArtifactGate, type OpenedArtifact } from '../access/artifact-gate.ts'
import type { Identity } from '../auth/request-identity.ts'
import { HttpError, type ErrorCode } from '../http-error.ts'
import { MAX_POST_WEIGHT, postWeight } from '../../public/static/share-text.js'
import { ShareCard } from '../share/share-card.ts'
import type { ApiContext } from './api-context.ts'
import { ArtifactFileJson } from './artifact-file-json.ts'
import { applyPatch } from './artifact-patch.ts'
import { readFiles } from './artifact-read.ts'
import { reviewConflict } from './review-api.ts'
import { PublishTiming } from './publish-timing.ts'
import { JsonBody } from './json-body.ts'
import { PageExcerpt } from './page-excerpt.ts'
import { PublicLinkExpiry } from './public-link-expiry.ts'

const VISIBILITIES: readonly ArtifactVisibility[] = ['private', 'specified', 'workspace', 'public_link']
const GRANT_ROLES: readonly GrantRole[] = ['viewer', 'commenter', 'editor']
const MAX_TITLE_LENGTH = 200
// The words kept in the address are cut to 60 characters; this only bounds what a caller may send.
const MAX_SLUG_INPUT_LENGTH = 200
const MAX_NOTE_LENGTH = 200
export const MAX_SUMMARY_LENGTH = 300
// Links in it may be long, as each weighs 23 whatever its length; the weight is the real limit.
const MAX_SHARE_TEXT_LENGTH = 1000
const LIST_ON_PERSONAL_PAGE = 'list it on your personal page'
const BASE_VERSION_HINT = 'pass the version you read; pass force: true only when told to overwrite'

/** Publishing, reading, versions, renaming and removal of artifacts: what agents call through MCP or the HTTP API. */
export class ArtifactApi {
  readonly #context: ApiContext

  constructor(context: ApiContext) {
    this.#context = context
  }

  async create(request: Request, uploaded?: ArtifactFile[], parsedBody?: JsonBody): Promise<Response> {
    const timing = new PublishTiming()
    const identity = await this.#context.requireIdentity()
    const requestBody = parsedBody ?? await JsonBody.of(request)
    const title = requestBody.text('title', MAX_TITLE_LENGTH)
    const requestedSlug = requestBody.optionalText('slug', MAX_SLUG_INPUT_LENGTH)
    const visibility = requestBody.oneOf('visibility', VISIBILITIES, 'workspace')
    const workspaceGrantRole = requestBody.oneOf('workspaceGrantRole', GRANT_ROLES, 'commenter')
    const listed = ArtifactApi.#listedOnCreate(requestBody, identity, visibility)
    const publicLinkExpiry = PublicLinkExpiry.of(requestBody, identity, { visibilityBefore: null, visibilityAfter: visibility, savedExpiresAt: null, listedAfter: listed }, Date.now())
    const template = requestBody.optionalText('template', 100)
    const submittedFiles = uploaded ?? ArtifactFileJson.filesFrom(requestBody.raw('files'), { requireEntryPage: template === null })
    let files: ArtifactFile[]
    if (template !== null) {
      const applied = OfficialTemplates.apply(template, submittedFiles)
      if (!applied.ok) throw new HttpError(applied.status, applied.code, applied.error)
      files = ArtifactFileJson.validate(applied.files)
    } else {
      files = submittedFiles
    }
    const workspaceId = identity.membership.workspace.workspaceId
    const note = requestBody.optionalText('note', MAX_NOTE_LENGTH)
    const summary = requestBody.optionalText('summary', MAX_SUMMARY_LENGTH)
    const shareText = ArtifactApi.#shareTextFrom(requestBody)
    timing.mark('input')
    const { slug, createdArtifact } = await this.#context.publishLimits.publishWithin({ publisherId: identity.userId, workspaceId, files, newArtifact: true }, async () => {
      timing.mark('limits')
      const [englishTitle, excerpt] = await Promise.all([this.#englishTitle('', requestedSlug, title), PageExcerpt.of(files)])
      const slug = ArtifactSlug.forNewArtifact(requestedSlug, title, englishTitle)
      timing.mark('prepare')
      const createdArtifact = await this.#context.repositories.artifacts.create({
        workspaceId,
        authorId: identity.userId,
        publishedVia: identity.agentClient,
        note,
        excerpt,
        title,
        slug,
        visibility,
        workspaceGrantRole,
        publicLinkExpiresAt: publicLinkExpiry.expiresAt,
        listed,
        summary,
        shareText,
        sourceTemplate: template,
        files,
      })
      return { slug, createdArtifact }
    })
    timing.mark('write')
    const createdSummary = { artifactId: createdArtifact.artifactId, shortId: createdArtifact.shortId, slug, title, authorId: identity.userId }
    if (listed) await this.#context.personalPages.claim(identity.userId)
    if (publicLinkExpiry.agentDefaultExpiresAt !== null) {
      await this.#context.notifier.notify(identity, createdSummary, { kind: 'public_link_opened_by_agent', expiresAt: publicLinkExpiry.agentDefaultExpiresAt })
    }
    const share = await this.#shareJson(createdArtifact.artifactId, identity, request)
    const createdJson = { ...createdArtifact, slug, url: this.#context.artifactUrl(createdSummary), visibility, workspaceGrantRole, publicLinkExpiresAt: publicLinkExpiry.expiresAt, listed, sourceTemplate: template, share }
    return timing.finish(Response.json(createdJson, { status: 201 }))
  }

  // Listing puts the page in front of strangers, so it takes the same full-access token as changing sharing later.
  static #listedOnCreate(requestBody: JsonBody, identity: Identity, visibility: ArtifactVisibility): boolean {
    const listed = requestBody.boolean('listed', false)
    if (!listed) return false
    if (identity.tokenScope === 'publish') throw HttpError.outsideTokenScope(LIST_ON_PERSONAL_PAGE)
    if (visibility !== 'public_link') throw new HttpError(400, 'not_listable', 'only an artifact with visibility public_link can be listed on your personal page')
    return true
  }

  /**
   * Lists artifacts visible to the caller.
   * - `?removed=true` lists removed artifacts the caller may restore.
   * - Passing any query/pagination parameter (`q`, `limit`, `offset`, `includeShared`, `author`, `agent`, `visibility`, `sort`)
   *   runs SQL-backed search & pagination and returns `{ artifacts, total, hasMore }` (merging cross-workspace shared pages when `includeShared=true`).
   */
  async list(request: Request): Promise<Response> {
    const identity = await this.#context.requireIdentity()
    const params = new URL(request.url).searchParams
    const listsRemoved = params.get('removed') === 'true'
    const usesQuery =
      params.has('q') ||
      params.has('limit') ||
      params.has('offset') ||
      params.has('includeShared') ||
      params.has('includeStarred') ||
      params.has('author') ||
      params.has('agent') ||
      params.has('visibility') ||
      params.has('sort')
    if (!usesQuery) {
      const listedArtifacts = listsRemoved ? await this.#context.gate.listRestorable(identity) : await this.#context.gate.listVisible(identity)
      return this.#listResponse(listedArtifacts)
    }
    const requestedLimit = Number(params.get('limit') ?? '50')
    const limit = Number.isInteger(requestedLimit) && requestedLimit >= 1 ? Math.min(requestedLimit, 200) : 50
    const requestedOffset = Number(params.get('offset') ?? '0')
    const offset = Number.isInteger(requestedOffset) && requestedOffset >= 0 ? requestedOffset : 0
    const visibilityParam = params.get('visibility')
    const visibility = VISIBILITIES.find(candidate => candidate === visibilityParam) ?? null
    const sort = params.get('sort') === 'title' ? 'title' : 'updated'
    const includeShared = params.get('includeShared') === 'true'
    const includeStarred = params.get('includeStarred') === 'true'
    const page = await this.#context.gate.searchVisible(identity, {
      search: params.get('q') ?? '',
      authorId: params.get('author') || null,
      agent: params.has('agent') ? params.get('agent') : null,
      visibility,
      removed: listsRemoved,
      sort,
      includeShared,
      includeStarred,
      limit,
      offset,
    })
    const currentWorkspaceId = identity.membership.workspace.workspaceId
    const otherWorkspaceIds = [...new Set(page.items.map(item => item.summary.workspaceId).filter(id => id !== currentWorkspaceId))]
    const [names, workspaces] = await Promise.all([
      this.#namesOf(page.items),
      Promise.all(otherWorkspaceIds.map(id => this.#context.repositories.workspaces.findWorkspace(id))),
    ])
    const workspaceNames = new Map(workspaces.flatMap(workspace => (workspace ? [[workspace.workspaceId, workspace.name] as const] : [])))
    return Response.json({
      artifacts: page.items.map(openedArtifact => {
        const starredAt = page.starredAtByArtifact.get(openedArtifact.summary.artifactId) ?? null
        return {
          ...this.#summaryJson(openedArtifact, names),
          workspaceName: workspaceNames.get(openedArtifact.summary.workspaceId) ?? null,
          ...(includeStarred ? { starred: starredAt !== null, starredAt } : {}),
        }
      }),
      total: page.total,
      hasMore: page.hasMore,
    })
  }

  /** Every artifact of the workspace for its admin, as metadata only: a private one comes without a link. */
  async listWorkspace(): Promise<Response> {
    const identity = await this.#context.requireWorkspaceAdmin('see every artifact of the workspace')
    return this.#listResponse(await this.#context.gate.listWorkspace(identity))
  }

  /** Idempotently stars an artifact for the signed-in person when they hold account-level view access. */
  async star(request: Request, artifactId: string): Promise<Response> {
    const identity = await this.#context.requireBrowserSession()
    const openedArtifact = await this.#context.gate.open(artifactId, identity, request)
    if (!openedArtifact || !ArtifactGate.canStar(openedArtifact, identity)) throw HttpError.notFound(`artifact ${artifactId}`)
    const saved = await this.#context.repositories.artifactStars.star(identity.userId, openedArtifact.summary.artifactId, Date.now())
    return Response.json({ artifactId: saved.artifactId, starred: true, starredAt: saved.starredAt })
  }

  /** Idempotently removes a personal star without modifying the artifact or leaking private artifact existence. */
  async unstar(request: Request, artifactId: string): Promise<Response> {
    const identity = await this.#context.requireBrowserSession()
    const existingStar = await this.#context.repositories.artifactStars.findStar(identity.userId, artifactId)
    if (existingStar !== null) {
      await this.#context.repositories.artifactStars.unstar(identity.userId, artifactId)
      return Response.json({ artifactId, starred: false })
    }
    const openedArtifact = await this.#context.gate.open(artifactId, identity, request)
    if (!openedArtifact || !ArtifactGate.canStar(openedArtifact, identity)) throw HttpError.notFound(`artifact ${artifactId}`)
    return Response.json({ artifactId: openedArtifact.summary.artifactId, starred: false })
  }

  async read(request: Request, artifactId: string, inspect = false): Promise<Response> {
    const identity = await this.#context.identity()
    const openedArtifact = await this.#context.gate.require(artifactId, identity, request, 'canView', 'view this artifact')
    const params = new URL(request.url).searchParams
    const requestedVersion = params.get('version')
    const version = requestedVersion === null ? openedArtifact.summary.version : Number(requestedVersion)
    const readsOlderVersion = version !== openedArtifact.summary.version
    if (readsOlderVersion) ArtifactGate.demand(openedArtifact, identity, 'canSeeVersions', 'read older versions of this artifact')
    if (!ArtifactGate.hasVersion(openedArtifact, version)) throw HttpError.notFound(`version ${requestedVersion} of artifact ${artifactId}`)
    const repository = this.#context.repositories.artifacts
    const files = inspect ? await repository.listVersionFiles(artifactId, version) : await readFiles(repository, artifactId, version, params)
    if (!files.length) throw HttpError.notFound(`version ${version} of artifact ${artifactId}`)
    const names = await this.#namesOf([openedArtifact])
    return Response.json({ ...this.#summaryJson(openedArtifact, names), version, files })
  }

  async patch(request: Request, artifactId: string, batch?: { body: JsonBody; review: ReviewPublication }): Promise<Response> {
    const timing = new PublishTiming()
    const identity = await this.#context.requireIdentity()
    const { summary } = await this.#context.gate.require(artifactId, identity, request, 'canEdit', 'publish a new version of this artifact')
    const body = batch?.body ?? await JsonBody.of(request)
    const baseVersion = body.positiveInteger('baseVersion', 'pass the version you read')
    if (body.has('force')) throw HttpError.badRequest('patch does not support force')
    if (body.has('template') && body.raw('template') !== null) throw HttpError.badRequest('template can only be used when creating a new artifact')
    const note = body.optionalText('note', MAX_NOTE_LENGTH)
    timing.mark('input')
    if (batch && summary.version !== baseVersion) throw reviewConflict()
    if (summary.version !== baseVersion) return ArtifactApi.versionConflict(summary.version)
    const base = await this.#context.repositories.artifacts.readVersion(artifactId, baseVersion)
    if (!base) throw HttpError.notFound(`version ${baseVersion} of artifact ${artifactId}`)
    const files = applyPatch(base.files, body)
    timing.mark('patch')
    const result = await this.#saveVersion(identity, summary, baseVersion, files, note, timing, batch?.review)
    if (batch && result.status === 'conflict') throw reviewConflict()
    if (result.status === 'conflict') return ArtifactApi.versionConflict(result.currentVersion)
    return timing.finish(await this.#publishResponse(request, identity, summary, result))
  }

  static versionConflict(currentVersion: number): Response {
    return Response.json({
      code: 'version_conflict' satisfies ErrorCode,
      currentVersion,
      error: 'Read the affected paths at currentVersion and reapply your change with that baseVersion.',
    }, { status: 409 })
  }

  async update(request: Request, artifactId: string, uploaded?: { files: ArtifactFile[]; baseVersion: number; requestBody?: JsonBody }): Promise<Response> {
    const timing = new PublishTiming()
    const identity = await this.#context.requireIdentity()
    const openedArtifact = await this.#context.gate.require(artifactId, identity, request, 'canEdit', 'publish a new version of this artifact')
    const requestBody = uploaded?.requestBody ?? await JsonBody.of(request)
    if (requestBody.has('template') && requestBody.raw('template') !== null) throw HttpError.badRequest('template can only be used when creating a new artifact')
    const files = uploaded?.files ?? ArtifactFileJson.filesFrom(requestBody.raw('files'))
    const newName = { title: requestBody.optionalText('title', MAX_TITLE_LENGTH), slug: requestBody.optionalText('slug', MAX_SLUG_INPUT_LENGTH) }
    const newSummary = requestBody.optionalText('summary', MAX_SUMMARY_LENGTH)
    const newShareText = requestBody.has('shareText') ? { shareText: ArtifactApi.#shareTextFrom(requestBody) } : null
    const baseVersion = uploaded?.baseVersion ?? (requestBody.boolean('force', false) ? openedArtifact.summary.version : requestBody.positiveInteger('baseVersion', BASE_VERSION_HINT))
    const note = requestBody.optionalText('note', MAX_NOTE_LENGTH)
    timing.mark('input')
    const publishResult = await this.#saveVersion(identity, openedArtifact.summary, baseVersion, files, note, timing)
    if (uploaded && publishResult.status === 'conflict') return ArtifactApi.versionConflict(publishResult.currentVersion)
    if (publishResult.status !== 'published') return this.#publishResponse(request, identity, openedArtifact.summary, publishResult)
    const renamedSummary = await this.#rename(identity, openedArtifact.summary, newName)
    if (newSummary !== null) await this.#context.repositories.artifacts.setSummary(artifactId, newSummary)
    if (newShareText !== null) await this.#context.repositories.artifacts.setShareText(artifactId, newShareText.shareText)
    return timing.finish(await this.#publishResponse(request, identity, renamedSummary, publishResult))
  }

  async #saveVersion(identity: Identity, summary: ArtifactSummary, baseVersion: number, files: ArtifactFile[], note: string | null, timing: PublishTiming, review?: ReviewPublication) {
    const result = await this.#context.publishLimits.publishWithin(
      { publisherId: identity.userId, workspaceId: summary.workspaceId, files, newArtifact: false },
      async () => {
        timing.mark('limits')
        const excerpt = await PageExcerpt.of(files)
        timing.mark('prepare')
        return this.#context.repositories.artifacts.publishOnTopOf(summary.artifactId, baseVersion, {
          ...(review ? { review } : {}),
          authorId: identity.userId,
          publishedVia: identity.agentClient,
          origin: { kind: 'published' },
          note,
          excerpt,
          files,
        })
      },
      ArtifactApi.#counts,
    )
    timing.mark('write')
    return result
  }

  /**
   * Changes the title, the words in the address, the summary on the personal page, the words for X, or any of
   * them; a summary of null goes back to the page's opening words, a shareText of null to words made from both.
   */
  async rename(request: Request, artifactId: string): Promise<Response> {
    const identity = await this.#context.requireIdentity()
    const { summary } = await this.#context.gate.require(artifactId, identity, request, 'canRename', 'rename this artifact')
    const requestBody = await JsonBody.of(request)
    if (requestBody.has('template') && requestBody.raw('template') !== null) {
      throw HttpError.badRequest('template can only be used when creating a new artifact')
    }
    const changesSummary = requestBody.has('summary')
    const changesShareText = requestBody.has('shareText')
    if (!requestBody.has('title') && !requestBody.has('slug') && !changesSummary && !changesShareText) throw HttpError.badRequest('send a title, a slug, a summary, a shareText, or several of them')
    const newName = {
      title: requestBody.has('title') ? requestBody.text('title', MAX_TITLE_LENGTH) : null,
      slug: requestBody.optionalText('slug', MAX_SLUG_INPUT_LENGTH),
    }
    const renamedSummary = await this.#rename(identity, summary, newName)
    if (changesSummary) await this.#context.repositories.artifacts.setSummary(artifactId, requestBody.optionalText('summary', MAX_SUMMARY_LENGTH))
    if (changesShareText) await this.#context.repositories.artifacts.setShareText(artifactId, ArtifactApi.#shareTextFrom(requestBody))
    const savedSummary = await this.#context.repositories.artifacts.findSummary(artifactId)
    const { title, shortId, slug } = renamedSummary
    const share = await this.#shareJson(artifactId, identity, request)
    return Response.json({ artifactId, title, shortId, slug, url: this.#context.artifactUrl(renamedSummary), summary: savedSummary?.summary ?? null, share })
  }

  /** Hides the artifact from everyone at once; it can be restored for 30 days, then it is purged. */
  async remove(request: Request, artifactId: string): Promise<Response> {
    const identity = await this.#context.requireIdentity()
    const { summary } = await this.#context.gate.require(artifactId, identity, request, 'canRemove', 'remove this artifact')
    const removal = ArtifactRemoval.by(identity.userId, summary.authorId, Date.now())
    const removedNow = await this.#context.repositories.artifacts.remove(artifactId, removal)
    if (!removedNow) throw HttpError.notFound(`artifact ${artifactId}`)
    await this.#context.repositories.auditLog.record({
      workspaceId: summary.workspaceId,
      actorId: identity.userId,
      action: 'artifact.removed',
      targetType: 'artifact',
      targetId: artifactId,
      detail: { title: summary.title, removedAsAdmin: removal.removedAsAdmin },
    })
    return Response.json({ artifactId, removal: { removedAt: removal.removedAt, removedAsAdmin: removal.removedAsAdmin, purgeAt: removal.purgeAt } })
  }

  async restoreRemoved(request: Request, artifactId: string): Promise<Response> {
    const identity = await this.#context.requireIdentity()
    const { summary } = await this.#context.gate.require(artifactId, identity, request, 'canRestore', 'restore this artifact')
    await this.#context.publishLimits.ensureRoomToRestore(summary.workspaceId)
    const restoredNow = await this.#context.repositories.artifacts.restore(artifactId)
    if (!restoredNow) throw HttpError.notFound(`removed artifact ${artifactId}`)
    await this.#context.repositories.auditLog.record({
      workspaceId: summary.workspaceId,
      actorId: identity.userId,
      action: 'artifact.restored',
      targetType: 'artifact',
      targetId: artifactId,
      detail: { title: summary.title },
    })
    return Response.json({ artifactId, title: summary.title, url: this.#context.artifactUrl(summary) })
  }

  /**
   * Deletes a removed artifact for good now instead of in 30 days, so its files stop counting at once. Whoever may
   * restore it may do this; nobody may for a page the operator took down, which the operator keeps until the purge.
   */
  async purgeRemoved(request: Request, artifactId: string): Promise<Response> {
    const identity = await this.#context.requireIdentity()
    const { summary } = await this.#context.gate.require(artifactId, identity, request, 'canRestore', 'delete this artifact forever')
    const purgedNow = await this.#context.repositories.artifacts.purgeRemovedNow(artifactId, ArtifactRemoval.purgeCutoff(Date.now()))
    if (!purgedNow) throw HttpError.notFound(`removed artifact ${artifactId}`)
    await this.#context.repositories.auditLog.record({
      workspaceId: summary.workspaceId,
      actorId: identity.userId,
      action: 'artifact.purged',
      targetType: 'artifact',
      targetId: artifactId,
      detail: { title: summary.title },
    })
    return Response.json({ artifactId, title: summary.title })
  }

  async listVersions(request: Request, artifactId: string): Promise<Response> {
    await this.#context.gate.require(artifactId, await this.#context.identity(), request, 'canSeeVersions', 'see the versions of this artifact')
    const versionHistory = await this.#context.repositories.artifacts.listVersions(artifactId)
    const authorNames = await this.#context.people.namesOf(versionHistory.map(versionRecord => versionRecord.authorId))
    const versions = versionHistory.map(versionRecord => ({
      version: versionRecord.version,
      author: { userId: versionRecord.authorId, name: authorNames.get(versionRecord.authorId) },
      publishedVia: versionRecord.publishedVia,
      ...ArtifactApi.#originJson(versionRecord.origin),
      note: versionRecord.note,
      reviewCount: versionRecord.reviewCount,
      createdAt: versionRecord.createdAt,
    }))
    return Response.json({ versions })
  }

  /** The signed address of a version's page, so the viewer can show another version without reloading itself. */
  async versionPage(request: Request, artifactId: string, version: number): Promise<Response> {
    const identity = await this.#context.identity()
    const openedArtifact = await this.#context.gate.require(artifactId, identity, request, 'canView', 'view this artifact')
    const isCurrentVersion = version === openedArtifact.summary.version
    if (!isCurrentVersion) ArtifactGate.demand(openedArtifact, identity, 'canSeeVersions', 'see older versions of this artifact')
    if (!ArtifactGate.hasVersion(openedArtifact, version)) throw HttpError.notFound(`version ${version} of artifact ${artifactId}`)
    return Response.json({ version, url: await this.#context.artifactPages.entryPageUrl(artifactId, version, Date.now()) })
  }

  /**
   * Publishes the files of an older version as a new version; history is never rewritten. Undoing a restore
   * is one more restore, of the version it replaced.
   */
  async restoreVersion(request: Request, artifactId: string, version: number): Promise<Response> {
    const identity = await this.#context.requireIdentity()
    const openedArtifact = await this.#context.gate.require(artifactId, identity, request, 'canEdit', 'restore a version of this artifact')
    const requestBody = await JsonBody.of(request)
    const baseVersion = requestBody.positiveInteger('baseVersion', BASE_VERSION_HINT)
    const [olderVersion, versionHistory] = await Promise.all([this.#context.repositories.artifacts.readVersion(artifactId, version), this.#context.repositories.artifacts.listVersions(artifactId)])
    const olderVersionRecord = versionHistory.find(versionRecord => versionRecord.version === version)
    if (!olderVersion || !olderVersionRecord) throw HttpError.notFound(`version ${version} of artifact ${artifactId}`)
    const note = requestBody.optionalText('note', MAX_NOTE_LENGTH)
    const publishResult = await this.#context.publishLimits.publishWithin(
      { publisherId: identity.userId, workspaceId: openedArtifact.summary.workspaceId, files: olderVersion.files, newArtifact: false },
      async () =>
        this.#context.repositories.artifacts.publishOnTopOf(artifactId, baseVersion, {
          authorId: identity.userId,
          // The files are the older version's, so the source people see stays the one that made them.
          publishedVia: olderVersionRecord.publishedVia,
          origin: { kind: 'restored', restoredFrom: version },
          note,
          excerpt: await PageExcerpt.of(olderVersion.files),
          files: olderVersion.files,
        }),
      ArtifactApi.#counts,
    )
    return this.#publishResponse(request, identity, openedArtifact.summary, publishResult)
  }

  // A conflict found after the files were stored was a real race and cost what a publish costs; one found before,
  // on a stale base version, stored nothing, so retrying it to find the current version is free.
  static #counts(publishResult: PublishResult): boolean {
    return publishResult.status === 'published' || (publishResult.status === 'conflict' && publishResult.uploaded)
  }

  static #originJson(origin: VersionOrigin): { origin: VersionOrigin['kind']; restoredFrom: number | null } {
    switch (origin.kind) {
      case 'published':
        return { origin: 'published', restoredFrom: null }
      case 'restored':
        return { origin: 'restored', restoredFrom: origin.restoredFrom }
    }
  }

  async #publishResponse(request: Request, publisher: Identity, summary: ArtifactSummary, publishResult: PublishResult): Promise<Response> {
    const { artifactId, shortId, slug } = summary
    switch (publishResult.status) {
      case 'published':
        await Promise.all([
          this.#context.notifier.notify(publisher, summary, { kind: 'version_published' }),
          ...(publishResult.reviewReplies ?? []).map(comment =>
            this.#context.notifier.notify(publisher, summary, { kind: 'comment_added', comment, resolvesThread: false })),
        ])
        return Response.json({ artifactId, shortId, slug, version: publishResult.version, url: this.#context.artifactUrl(summary), share: await this.#shareJson(artifactId, publisher, request) })
      case 'conflict':
        return this.#conflict(artifactId, publishResult.currentVersion)
      case 'not_found':
        throw HttpError.notFound(`artifact ${artifactId}`)
    }
  }

  // Read again after the write, so the card names the new version and the words just saved.
  async #shareJson(artifactId: string, identity: Identity, request: Request) {
    const openedArtifact = await this.#context.gate.open(artifactId, identity, request)
    if (!openedArtifact) throw new Error(`artifact ${artifactId} disappeared while it was being saved`)
    return ShareCard.of(openedArtifact.summary, openedArtifact.shareReadiness, this.#context.appOrigin).toJson()
  }

  // Blank goes back to the words made from the title and summary.
  static #shareTextFrom(requestBody: JsonBody): string | null {
    const shareText = requestBody.optionalText('shareText', MAX_SHARE_TEXT_LENGTH)
    if (shareText === null) return null
    const weight = postWeight(shareText)
    if (weight > MAX_POST_WEIGHT) {
      const message = `shareText weighs ${weight} on X with the link, over the ${MAX_POST_WEIGHT} a post may weigh; CJK characters and emoji count 2, each link 23`
      throw new HttpError(400, 'share_text_too_long', message, { field: 'shareText' })
    }
    return shareText
  }

  // The agent merges its change into the latest files and publishes again on top of currentVersion.
  async #conflict(artifactId: string, currentVersion: number): Promise<Response> {
    const latestVersion = await this.#context.repositories.artifacts.readVersion(artifactId, currentVersion)
    const latestFiles: ArtifactFile[] = latestVersion?.files ?? []
    const conflictBody = {
      code: 'version_conflict' satisfies ErrorCode,
      error: `artifact is at version ${currentVersion}; merge your change into latestFiles and publish again with baseVersion ${currentVersion}`,
      currentVersion,
      latestFiles: latestFiles.map(file => ArtifactFileJson.toJson(file)),
    }
    return Response.json(conflictBody, { status: 409 })
  }

  /** Returns the summary as renamed; null in either field keeps what the artifact has, see ArtifactSlug.afterChange. */
  async #rename(identity: Identity, summary: ArtifactSummary, newName: { title: string | null; slug: string | null }): Promise<ArtifactSummary> {
    const title = newName.title ?? summary.title
    const changedTitle = title === summary.title ? null : title
    const englishTitle = await this.#englishTitle(summary.slug, newName.slug, changedTitle)
    const slug = ArtifactSlug.afterChange(summary.slug, newName.slug, changedTitle, englishTitle)
    if (changedTitle === null && slug === summary.slug) return summary
    await this.#context.repositories.artifacts.rename(summary.artifactId, { title, slug })
    if (changedTitle !== null) await this.#recordRename(identity, summary, title)
    return { ...summary, title, slug }
  }

  async #englishTitle(currentSlug: string, requestedSlug: string | null, changedTitle: string | null): Promise<string | null> {
    const titleToTranslate = ArtifactSlug.titleToTranslate(currentSlug, requestedSlug, changedTitle)
    return titleToTranslate === null ? null : this.#context.titleTranslator.toEnglish(titleToTranslate)
  }

  async #recordRename(identity: Identity, summary: ArtifactSummary, title: string): Promise<void> {
    await this.#context.repositories.auditLog.record({
      workspaceId: summary.workspaceId,
      actorId: identity.userId,
      action: 'artifact.renamed',
      targetType: 'artifact',
      targetId: summary.artifactId,
      detail: { from: summary.title, to: title },
    })
  }

  async #listResponse(listedArtifacts: OpenedArtifact[]): Promise<Response> {
    const names = await this.#namesOf(listedArtifacts)
    return Response.json({ artifacts: listedArtifacts.map(openedArtifact => this.#summaryJson(openedArtifact, names)) })
  }

  #namesOf(openedArtifacts: OpenedArtifact[]): Promise<Map<string, string>> {
    return this.#context.people.namesOf(openedArtifacts.flatMap(({ summary }) => [summary.authorId, summary.removal?.removedBy ?? null]))
  }

  #summaryJson(openedArtifact: OpenedArtifact, names: Map<string, string>) {
    const { summary, permissions } = openedArtifact
    return {
      artifactId: summary.artifactId,
      title: summary.title,
      version: summary.version,
      visibility: summary.sharing.visibility,
      author: { userId: summary.authorId, name: names.get(summary.authorId) },
      publishedVia: summary.publishedVia,
      sourceTemplate: summary.sourceTemplate ?? null,
      updatedAt: summary.updatedAt,
      removal: summary.removal === null ? null : ArtifactApi.#removalJson(summary.removal, names),
      url: permissions.canView ? this.#context.artifactUrl(summary) : null,
      permissions: {
        canEdit: permissions.canEdit,
        canComment: permissions.canComment,
        canManageSharing: permissions.canManageSharing,
        canRename: permissions.canRename,
        canRemove: permissions.canRemove,
        canRestore: permissions.canRestore,
      },
    }
  }

  static #removalJson(removal: ArtifactRemoval, names: Map<string, string>) {
    return {
      removedAt: removal.removedAt,
      removedBy: { userId: removal.removedBy, name: names.get(removal.removedBy) },
      removedAsAdmin: removal.removedAsAdmin,
      purgeAt: removal.purgeAt,
    }
  }
}
