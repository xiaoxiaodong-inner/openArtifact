import { OfficialTemplates } from '@open-artifact/core'
import { HttpError } from '../http-error.ts'
import type { ApiContext } from './api-context.ts'
import { ArtifactFileJson } from './artifact-file-json.ts'

const MODES = ['contract', 'files'] as const

/** Read-only discovery of official Copy-on-Create starter templates. */
export class TemplateApi {
  readonly #context: ApiContext

  constructor(context: ApiContext) {
    this.#context = context
  }

  async list(): Promise<Response> {
    await this.#context.requireIdentity()
    const templates = OfficialTemplates.list().map(template => ({
      id: template.id,
      name: template.name,
      version: template.version,
      summary: template.summary,
      previewUrl: `${this.#context.appOrigin}/templates/${template.slug}`,
      requiredFiles: template.requiredFiles,
      contentPattern: template.contentPattern,
    }))
    return Response.json({ templates })
  }

  async read(request: Request, templateId: string): Promise<Response> {
    await this.#context.requireIdentity()
    const modeParam = new URL(request.url).searchParams.get('mode') ?? 'contract'
    const mode = MODES.find(candidate => candidate === modeParam)
    if (!mode) throw HttpError.fieldInvalid('mode', `mode must be one of ${MODES.join(', ')}`)
    const metadata = OfficialTemplates.find(templateId)
    if (!metadata) throw new HttpError(404, 'template_not_found', `unknown template "${templateId}"`)
    if (mode === 'contract') {
      const contract = OfficialTemplates.contract(templateId)
      if (!contract) throw new HttpError(404, 'template_not_found', `unknown template "${templateId}"`)
      return Response.json(contract)
    }
    const files = OfficialTemplates.previewFiles(templateId)
    if (!files) throw new HttpError(404, 'template_not_found', `unknown template "${templateId}"`)
    return Response.json({
      template: {
        id: metadata.id,
        name: metadata.name,
        version: metadata.version,
        summary: metadata.summary,
        previewUrl: `${this.#context.appOrigin}/templates/${metadata.slug}`,
        requiredFiles: metadata.requiredFiles,
        contentPattern: metadata.contentPattern,
      },
      files: files.map(file => ArtifactFileJson.toJson(file)),
    })
  }
}
