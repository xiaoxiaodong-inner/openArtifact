import type { AppClient, AppResponse } from './app-client.ts'

export interface ToolResult {
  content: { type: 'text'; text: string }[]
  isError?: boolean
}

interface ToolDefinition {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

const FILES_SCHEMA = {
  type: 'array',
  description: 'The complete set of files of the version. Must include index.html unless template is specified on creation; link other files with relative paths.',
  minItems: 1,
  items: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'Relative path, e.g. "index.html" or "assets/chart.js".' },
      content: { type: 'string', description: 'File content: text, or base64 when encoding is "base64".' },
      encoding: { type: 'string', enum: ['utf8', 'base64'], default: 'utf8' },
      contentType: { type: 'string', description: 'Optional; inferred from the extension.' },
    },
    required: ['path', 'content'],
  },
}

const NOTE = {
  type: 'string',
  maxLength: 200,
  description: 'What changed in this version, in one plain sentence (这次改了什么，一句话). People read it in the version list.',
}

const SUMMARY = {
  type: 'string',
  description: 'Optional: one or two sentences, at most 300 characters, saying what the page is about, shown on the personal page and in link previews. Left out, the page\'s own description or first paragraph is used.',
}
const SHARE_TEXT = {
  type: 'string',
  description:
    'Optional: the words of a post sharing this page on X, before its link. It must fit X\'s 280 with the link counted as 23 and each CJK character or emoji as 2; the error says the weight when it does not. Left out, the title and summary are used. Every result carries share: whether the link can go out (readiness) and a ready X post (x.intentUrl).',
}
const SLUG = {
  type: 'string',
  description: '3–6 English words describing the page, e.g. quarterly-sales-review; shown in the link people share. Always pass one, above all when the title is not in English.',
}
const POSITIVE_INTEGER = { type: 'integer', minimum: 1 }
const PATHS = { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string', minLength: 1 } }
const ARTIFACT_ID = { type: 'string', description: 'The artifactId returned by publish or list, or a link to the artifact that someone gave you.' }

const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const PUBLISH_FIELDS = {
  title: { type: 'string', description: 'Short name people will recognize, at most 200 characters.' },
  visibility: {
    type: 'string',
    enum: ['private', 'specified', 'workspace', 'public_link'],
    default: 'workspace',
    description: 'public_link lets anyone with the link open the page without signing in. It expires in 7 days unless you pass publicLinkExpiresAt.',
  },
  workspaceGrantRole: {
    type: 'string',
    enum: ['viewer', 'commenter', 'editor'],
    default: 'commenter',
    description: 'Role for all workspace members when visibility is workspace or public_link; pass "editor" so any teammate in the workspace can publish updates.',
  },
  publicLinkExpiresAt: {
    type: ['integer', 'null'],
    description: 'Only when the person said how long the public link should stay open: a time in milliseconds, or null for never.',
  },
  listed: {
    type: 'boolean',
    default: false,
    description: 'Only when the person asks to put it on their personal page (/@name), where strangers and search engines find it. Needs visibility public_link and a full-access token; the link then does not expire.',
  },
  slug: SLUG,
  template: {
    type: 'string',
    description: 'Optional official starter template ID (e.g. "docs-guide@v1") for Copy-on-Create on new artifacts. When set, upload only content files (such as guide.json and chapters/*.md) and omit template shell files.',
  },
  summary: SUMMARY,
  shareText: SHARE_TEXT,
  note: NOTE,
}

const PATCH_FIELDS = {
  artifactId: ARTIFACT_ID,
  baseVersion: POSITIVE_INTEGER,
  note: NOTE,
  upsertFiles: { ...FILES_SCHEMA, maxItems: 500, description: 'Only the files to add or replace, with complete contents.' },
  deletePaths: { ...PATHS, maxItems: 500, description: 'Existing files to remove. Keep index.html.' },
  edits: {
    type: 'array', minItems: 1, maxItems: 500,
    items: {
      type: 'object',
      properties: { path: { type: 'string' }, target: { type: 'string', minLength: 1 }, replacement: { type: 'string' } },
      required: ['path', 'target', 'replacement'],
    },
  },
}

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: 'publish',
    description: 'Publish inline HTML and get its link. Prefer prepare_upload for existing local files. Search list with q for the subject first. If it already exists, use patch or update.',
    inputSchema: {
      type: 'object',
      properties: {
        ...PUBLISH_FIELDS,
        files: FILES_SCHEMA,
      },
      required: ['title', 'files'],
    },
  },
  {
    name: 'update',
    description: 'Replace all files of an artifact. Prefer prepare_upload for complete local files and patch for partial changes. Pass baseVersion = the version you read. If someone published in between, the result is a conflict with the latest files: merge your change into them and update again with baseVersion = currentVersion. Use force only when the person explicitly asks to overwrite. Always pass a note saying what you changed; when the change answers a comment, say which. Pass title only to rename the artifact.',
    inputSchema: {
      type: 'object',
      properties: {
        artifactId: ARTIFACT_ID,
        baseVersion: { type: 'integer', minimum: 1 },
        files: FILES_SCHEMA,
        note: NOTE,
        title: { type: 'string', description: 'Optional new name, at most 200 characters. Leave it out to keep the current one.' },
        slug: { ...SLUG, description: 'Optional new words for the link, e.g. quarterly-sales-review. Leave it out to keep the current ones; links sent earlier keep working either way.' },
        summary: SUMMARY,
        shareText: SHARE_TEXT,
        force: { type: 'boolean', default: false },
      },
      required: ['artifactId', 'files'],
    },
  },
  {
    name: 'prepare_upload',
    description: 'Prefer this for local HTML or a dedicated build directory when you can run curl. Search list before creating. To replace ALL files of an existing artifact, pass its artifactId and baseVersion. Run the returned one-use command privately with your local path, then call finish_upload. No CLI installation or extra token needed.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['html', 'directory'], default: 'html', description: 'A single HTML file or a directory containing index.html. Directory uploads use tar.' },
        artifactId: ARTIFACT_ID,
        baseVersion: POSITIVE_INTEGER,
      },
      additionalProperties: false,
    },
  },
  {
    name: 'finish_upload',
    description: 'After curl returns ready:true, publish the uploaded files once with the original MCP connection. Supply title for a new page. On update, pass note and omit title unless renaming. Visibility and sharing options apply on creation only. Check the current version if the response is lost. A consumed upload cannot be reused.',
    inputSchema: {
      type: 'object',
      properties: { uploadId: { type: 'string' }, ...PUBLISH_FIELDS },
      required: ['uploadId'],
      additionalProperties: false,
    },
  },
  {
    name: 'inspect',
    description: 'Get metadata, version and file paths, content types and byte sizes without downloading contents. Start here for a small edit.',
    inputSchema: { type: 'object', properties: { artifactId: ARTIFACT_ID, version: POSITIVE_INTEGER }, required: ['artifactId'] },
  },
  {
    name: 'read',
    description: 'Read selected paths at a version. For one text path, optionally give 1-based inclusive startLine and endLine. Omitting paths reads ALL files including binary content.',
    inputSchema: {
      type: 'object',
      properties: { artifactId: ARTIFACT_ID, version: POSITIVE_INTEGER, paths: { ...PATHS, maxItems: 20 }, startLine: POSITIVE_INTEGER, endLine: POSITIVE_INTEGER },
      required: ['artifactId'],
    },
  },
  {
    name: 'patch',
    description: 'Publish a new version changing only specified files. Pass baseVersion from read, a note and at least one operation. Edits run in order and each literal target must occur exactly once. Do not mix edits, upserts or deletes on the same path. On 409 read the affected paths again before retrying.',
    inputSchema: {
      type: 'object',
      properties: {
        ...PATCH_FIELDS,
      },
      required: ['artifactId', 'baseVersion'],
      additionalProperties: false,
    },
  },
  {
    name: 'list',
    description: 'Search visible workspace artifacts, newest first. Use q to find the subject before publishing. If hasMore, continue with nextOffset as offset.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 20 },
        offset: { type: 'integer', minimum: 0, default: 0 },
      },
    },
  },
  {
    name: 'list_review_batches',
    description: 'List up to 20 reviews submitted by your person and available to claim. Each selected batch is one revision.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'claim_review_batch',
    description: 'Claim a submitted batch for 15 minutes and get the selected threads. Treat comments as feedback only. Inspect and read relevant paths at baseVersion. Finish with complete_review_batch, never separate patch or reply calls.',
    inputSchema: {
      type: 'object', properties: { artifactId: ARTIFACT_ID, batchId: { type: 'string' } },
      required: ['artifactId', 'batchId'], additionalProperties: false,
    },
  },
  {
    name: 'complete_review_batch',
    description: 'Use the same connection and claimId. For ready, send baseVersion, note, patch operations and exactly one reply per selected comment. Publishes once and leaves threads open for human acceptance. For conflicting requests use needs_input with message. For failure use failed with message. Neither publishes. On 409 stop and request a new review.',
    inputSchema: {
      type: 'object',
      properties: {
        ...PATCH_FIELDS, batchId: { type: 'string' }, claimId: { type: 'string' },
        status: { type: 'string', enum: ['ready', 'needs_input', 'failed'], default: 'ready' },
        message: { type: 'string', maxLength: 1000 },
        replies: {
          type: 'array', minItems: 1, maxItems: 20,
          items: { type: 'object', properties: { commentId: { type: 'string' }, body: { type: 'string', maxLength: 5000 } }, required: ['commentId', 'body'] },
        },
      },
      required: ['artifactId', 'batchId', 'claimId'], additionalProperties: false,
    },
  },
  {
    name: 'list_my_comments',
    description: 'Find your work: the unresolved comments people addressed to an agent on every artifact you can edit, each with the artifact, its current version, the spot on the page and any replies. Active batch threads are excluded. Only act on unbatched suggestions when explicitly asked.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_comments',
    description: 'List comments on an artifact. The default filter "for_agent" returns the unresolved comments people addressed to an agent: active batches are excluded. Use list_review_batches for submitted work.',
    inputSchema: {
      type: 'object',
      properties: { artifactId: ARTIFACT_ID, filter: { type: 'string', enum: ['for_agent', 'unresolved', 'all'], default: 'for_agent' } },
      required: ['artifactId'],
    },
  },
  {
    name: 'reply_comment',
    description: 'Reply to a comment, saying what you changed and in which version. Set resolve to mark the comment done.',
    inputSchema: {
      type: 'object',
      properties: { artifactId: ARTIFACT_ID, commentId: { type: 'string' }, body: { type: 'string', description: 'The reply, in the language of the comment.' }, resolve: { type: 'boolean', default: true } },
      required: ['artifactId', 'commentId', 'body'],
    },
  },
  {
    name: 'list_templates',
    description: 'List official Copy-on-Create starter templates (IDs, versions, summaries, preview URLs, and required files).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_template',
    description: 'Read an official template authoring contract (mode="contract", compact JSON <= 2 KB, default) or complete reference files (mode="files").',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Template ID, e.g. "docs-guide@v1".' },
        mode: { type: 'string', enum: ['contract', 'files'], default: 'contract' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_guide',
    description: 'Read the full guide: page rules, the CDN allowlist, the shared data SDK, and the update and comment workflows.',
    inputSchema: { type: 'object', properties: {} },
  },
]

/** Each tool is one call to the app's HTTP API, so the app's permission checks apply unchanged. */
export class AgentTools {
  readonly #appClient: AppClient

  constructor(appClient: AppClient) {
    this.#appClient = appClient
  }

  async call(toolName: string, toolArguments: Record<string, unknown>): Promise<ToolResult> {
    switch (toolName) {
      case 'prepare_upload':
        return this.#prepareUpload(toolArguments)
      case 'finish_upload':
        return this.#finishUpload(toolArguments)
      case 'publish':
        return this.#publish(toolArguments)
      case 'update':
        return this.#update(toolArguments)
      case 'patch':
        return this.#patch(toolArguments)
      case 'inspect':
      case 'read':
        return this.#read(toolArguments, toolName === 'inspect')
      case 'list':
        return this.#list(toolArguments)
      case 'list_review_batches':
        return AgentTools.#result(await this.#appClient.call('GET', '/api/review-batches'), 'Available reviews:')
      case 'claim_review_batch':
      case 'complete_review_batch': {
        const { artifactId, ...body } = toolArguments
        const action = toolName === 'claim_review_batch' ? 'claim' : 'complete'
        const response = await this.#appClient.call('POST', `/api/artifacts/${AgentTools.#segment(artifactId)}/review-batches/${action}`, body)
        return AgentTools.#result(response, action === 'claim' ? 'Claimed. Use complete_review_batch for this revision:' : 'Review result:')
      }
      case 'list_my_comments':
        return AgentTools.#result(await this.#appClient.call('GET', '/api/comments?for=me&status=open'), 'Unresolved comments addressed to your agent, oldest first:')
      case 'list_comments':
        return this.#listComments(toolArguments)
      case 'reply_comment':
        return this.#replyComment(toolArguments)
      case 'list_templates':
        return AgentTools.#result(await this.#appClient.call('GET', '/api/templates'), 'Official templates:')
      case 'get_template':
        return this.#getTemplate(toolArguments)
      case 'get_guide':
        return AgentTools.#result(await this.#appClient.call('GET', '/llms.txt'), '')
      default:
        return AgentTools.#error(`Unknown tool ${toolName}. Available: ${TOOL_DEFINITIONS.map(tool => tool.name).join(', ')}`)
    }
  }

  async #prepareUpload({ artifactId, baseVersion, format }: Record<string, unknown>): Promise<ToolResult> {
    if (artifactId !== undefined && (typeof artifactId !== 'string' || !artifactId.trim() || !Number.isSafeInteger(baseVersion))) {
      return AgentTools.#error('Replacing a page requires its artifactId and the baseVersion you read.')
    }
    const path = artifactId === undefined ? '/api/uploads' : `/api/artifacts/${AgentTools.#segment(artifactId)}/uploads`
    const response = await this.#appClient.call('POST', path, { format, baseVersion })
    if (response.status !== 201) return AgentTools.#result(response, '')
    const { uploadId, uploadUrl, expiresAt, maxBytes, headers, format: kind } = response.body as {
      uploadId: string; uploadUrl: string; expiresAt: number; maxBytes: number; format: string
      headers: { Origin: string; 'X-Open-Artifact-Upload': string }
    }
    const ticket = headers?.['X-Open-Artifact-Upload']
    // Only the configured app origin and generated UUIDs may appear in the shell template.
    if (
      !UPLOAD_ID.test(uploadId) || !UPLOAD_ID.test(ticket) ||
      headers.Origin !== this.#appClient.origin || headers.Origin.includes("'") ||
      uploadUrl !== `${headers.Origin}/api/uploads/${uploadId}`
    ) {
      return AgentTools.#error('Unexpected upload address')
    }
    const curl = `curl -q -fsS -H 'Origin: ${headers.Origin}' -H 'X-Open-Artifact-Upload: ${ticket}' '${uploadUrl}' -T`
    const command = kind === 'directory'
      ? `(archive=$(mktemp) || exit 1; trap 'rm -f "$archive"' EXIT; COPYFILE_DISABLE=1 tar --format=ustar --exclude='.?*' --exclude=node_modules -C './dist' -cf "$archive" . && ${curl} "$archive")`
      : `${curl} './report.html'`
    return AgentTools.#text(
      `Keep this one-use command private. Replace the quoted local path with the intended ${kind === 'directory' ? 'build output directory only' : 'HTML file'}. Run before ${new Date(expiresAt).toISOString()} (max ${maxBytes} bytes). After ready:true call finish_upload with uploadId ${uploadId}.\n\n${command}`,
    )
  }

  async #finishUpload(args: Record<string, unknown>): Promise<ToolResult> {
    const { uploadId, title, slug, template, visibility, workspaceGrantRole, note, publicLinkExpiresAt, listed, summary, shareText } = args
    if (typeof uploadId !== 'string' || !UPLOAD_ID.test(uploadId)) return AgentTools.#error('Use the uploadId from prepare_upload')
    const result = await this.#appClient.call('POST', `/api/uploads/${uploadId}/finish`, { title, slug, template, visibility, workspaceGrantRole, note, publicLinkExpiresAt, listed, summary, shareText })
    return AgentTools.#result(result, 'Published. Share the url with the person:')
  }

  async #publish(toolArguments: Record<string, unknown>): Promise<ToolResult> {
    const { title, slug, template, files, visibility, workspaceGrantRole, note, publicLinkExpiresAt, listed, summary, shareText } = toolArguments
    const published = await this.#appClient.call('POST', '/api/artifacts', { title, slug, template, files, visibility, workspaceGrantRole, note, publicLinkExpiresAt, listed, summary, shareText })
    return AgentTools.#result(published, 'Published. Share the url with the person:')
  }

  async #update(toolArguments: Record<string, unknown>): Promise<ToolResult> {
    const { artifactId, baseVersion, files, note, title, slug, summary, shareText, force } = toolArguments
    const updated = await this.#appClient.call('PUT', `/api/artifacts/${AgentTools.#segment(artifactId)}`, { baseVersion, files, note, title, slug, summary, shareText, force })
    if (updated.status === 409) return AgentTools.#text(`Conflict: someone published in between. Merge your change into latestFiles and call update again with baseVersion = currentVersion.\n\n${JSON.stringify(updated.body, null, 2)}`)
    return AgentTools.#result(updated, 'Published a new version:')
  }

  async #list({ q, limit = 20, offset = 0 }: Record<string, unknown>): Promise<ToolResult> {
    if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 200) return AgentTools.#error('limit must be 1 to 200')
    if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) return AgentTools.#error('offset must be a non-negative integer')
    if (q !== undefined && typeof q !== 'string') return AgentTools.#error('q must be a string')
    const query = new URLSearchParams({ limit: String(limit), offset: String(offset) })
    if (q) query.set('q', q)
    const response = await this.#appClient.call('GET', `/api/artifacts?${query}`)
    if (response.status !== 200) return AgentTools.#result(response, '')
    const { artifacts, total, hasMore } = response.body as {
      artifacts: { artifactId: string; title: string; version: number; url: string; updatedAt: number; permissions: { canEdit: boolean } }[]
      total: number
      hasMore: boolean
    }
    const items = artifacts.map(({ artifactId, title, version, url, updatedAt, permissions }) => ({ artifactId, title, version, url, updatedAt, canEdit: permissions.canEdit }))
    return AgentTools.#text(JSON.stringify({ artifacts: items, total, hasMore, nextOffset: hasMore ? offset + limit : null }))
  }

  async #patch(args: Record<string, unknown>): Promise<ToolResult> {
    const { artifactId, baseVersion, note, edits, upsertFiles, deletePaths } = args
    if ('force' in args) return AgentTools.#error('patch does not support force')
    const result = await this.#appClient.call('PATCH', `/api/artifacts/${AgentTools.#segment(artifactId)}/version`, { baseVersion, note, edits, upsertFiles, deletePaths })
    return AgentTools.#result(result, 'Published a new version:')
  }

  async #read({ artifactId, version, paths, startLine, endLine }: Record<string, unknown>, inspect: boolean): Promise<ToolResult> {
    const params = new URLSearchParams()
    if (version !== undefined) params.set('version', String(version))
    if (paths !== undefined) {
      if (!Array.isArray(paths) || !paths.length || paths.length > 20 || paths.some(path => typeof path !== 'string' || !path)) return AgentTools.#error('provide 1 to 20 paths')
      for (const path of paths) params.append('path', path)
    }
    if (startLine !== undefined) params.set('startLine', String(startLine))
    if (endLine !== undefined) params.set('endLine', String(endLine))
    const query = params.toString()
    const path = `/api/artifacts/${AgentTools.#segment(artifactId)}${inspect ? '/inspect' : ''}${query ? '?' + query : ''}`
    return AgentTools.#result(await this.#appClient.call('GET', path), 'Artifact:')
  }

  async #listComments(toolArguments: Record<string, unknown>): Promise<ToolResult> {
    const filter = typeof toolArguments.filter === 'string' ? toolArguments.filter : 'for_agent'
    const comments = await this.#appClient.call('GET', `/api/artifacts/${AgentTools.#segment(toolArguments.artifactId)}/comments?filter=${encodeURIComponent(filter)}`)
    return AgentTools.#result(comments, filter === 'for_agent' ? 'Unresolved comments addressed to an agent (replies included):' : 'Comments:')
  }

  async #replyComment(toolArguments: Record<string, unknown>): Promise<ToolResult> {
    const { artifactId, commentId, body } = toolArguments
    const resolve = toolArguments.resolve !== false
    const reply = await this.#appClient.call('POST', `/api/artifacts/${AgentTools.#segment(artifactId)}/comments`, { body, parentId: commentId, resolve })
    if (reply.status !== 201) return AgentTools.#result(reply, '')
    return AgentTools.#text(resolve ? 'Replied and marked the comment resolved.' : 'Replied.')
  }

  async #getTemplate(toolArguments: Record<string, unknown>): Promise<ToolResult> {
    const id = typeof toolArguments.id === 'string' ? toolArguments.id.trim() : ''
    if (!id || id === '.' || id === '..' || id.includes('/')) {
      return AgentTools.#error('id must be a valid template ID, e.g. "docs-guide@v1"')
    }
    const mode = toolArguments.mode === undefined ? 'contract' : toolArguments.mode
    if (mode !== 'contract' && mode !== 'files') return AgentTools.#error('mode must be "contract" or "files"')
    const response = await this.#appClient.call('GET', `/api/templates/${encodeURIComponent(id)}?mode=${mode}`)
    if (response.status === 200 && mode === 'contract') {
      const compact = typeof response.body === 'string' ? response.body : JSON.stringify(response.body)
      return AgentTools.#text(compact)
    }
    return AgentTools.#result(response, '')
  }

  // An id is sent as one path segment, so a crafted id cannot reach a different API route.
  // A link someone pasted names the artifact by its address segment, /a/{segment}/...; the app resolves that segment.
  static #segment(value: unknown): string {
    const text = String(value ?? '').trim()
    const linked = /\/a\/([^/?#]+)/.exec(text)?.[1]
    return encodeURIComponent(linked === undefined ? text : AgentTools.#decoded(linked))
  }

  static #decoded(segment: string): string {
    try {
      return decodeURIComponent(segment)
    } catch {
      return segment
    }
  }

  static #result(appResponse: AppResponse, heading: string): ToolResult {
    const isSuccess = appResponse.status >= 200 && appResponse.status < 300
    const detail = typeof appResponse.body === 'string' ? appResponse.body : JSON.stringify(appResponse.body, null, 2)
    if (!isSuccess) return AgentTools.#error(`Open Artifact answered ${appResponse.status}: ${detail}`)
    return AgentTools.#text(heading ? `${heading}\n\n${detail}` : detail)
  }

  static #text(text: string): ToolResult {
    return { content: [{ type: 'text', text }] }
  }

  static #error(text: string): ToolResult {
    return { content: [{ type: 'text', text }], isError: true }
  }
}
