import type { ArtifactFile } from '../artifact-repository.ts'
import {
  DOCS_GUIDE_V1_CONTRACT,
  DOCS_GUIDE_V1_MANAGED_PATHS,
  DOCS_GUIDE_V1_METADATA,
  buildDocsGuidePreviewFiles,
  buildDocsGuideShellFiles,
} from './docs-guide-v1/shell.ts'
import {
  DOCS_GUIDE_V1_ID,
  type GuideChecklistGroup,
  type GuideConfig,
  type GuideNavGroup,
  type GuideNavItem,
  type TemplateApplyResult,
  type TemplateContract,
  type TemplateMetadata,
} from './types.ts'

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/
const MANAGED_SET = new Set<string>(DOCS_GUIDE_V1_MANAGED_PATHS)
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value: unknown, maxLength = 2000): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : null
}

function isStringArray(value: unknown, maxItemLength = 500): value is string[] {
  return Array.isArray(value) && value.every(entry => nonEmptyString(entry, maxItemLength) !== null)
}

function isSafeRelativePath(path: string): boolean {
  if (!path || path.length > 512 || path.includes('\\')) return false
  const segments = path.split('/')
  return !segments.some(segment => segment === '' || segment === '.' || segment === '..')
}

function validateChecklistGroups(raw: unknown, itemId: string): { ok: true; groups: GuideChecklistGroup[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: `guide.json: checklist item "${itemId}" must have a non-empty groups array` }
  const groups: GuideChecklistGroup[] = []
  for (let gi = 0; gi < raw.length; gi++) {
    const group = raw[gi]
    if (!isRecord(group)) return { ok: false, error: `guide.json: checklist "${itemId}" group[${gi}] must be an object` }
    const title = nonEmptyString(group.title, 200)
    if (!title) return { ok: false, error: `guide.json: checklist "${itemId}" group[${gi}] must have a non-empty title` }
    if (!Array.isArray(group.items) || group.items.length === 0) {
      return { ok: false, error: `guide.json: checklist "${itemId}" group[${gi}] must have a non-empty items array` }
    }
    const items = []
    for (let ii = 0; ii < group.items.length; ii++) {
      const entry = group.items[ii]
      if (!isRecord(entry)) return { ok: false, error: `guide.json: checklist "${itemId}" group[${gi}].items[${ii}] must be an object` }
      const no = nonEmptyString(entry.no, 24)
      const text = nonEmptyString(entry.text, 500)
      if (!no || !text) return { ok: false, error: `guide.json: checklist "${itemId}" group[${gi}].items[${ii}] must have non-empty "no" and "text"` }
      const hint = entry.hint === undefined ? undefined : (nonEmptyString(entry.hint, 500) ?? undefined)
      items.push({ no, text, ...(hint ? { hint } : {}) })
    }
    groups.push({ title, items })
  }
  return { ok: true, groups }
}

function validateGuideConfig(raw: unknown, submittedPaths: ReadonlySet<string>): { ok: true; guide: GuideConfig } | { ok: false; error: string } {
  if (!isRecord(raw)) return { ok: false, error: 'guide.json must be a JSON object' }
  if (raw.schemaVersion !== 1) return { ok: false, error: 'guide.json: schemaVersion must be 1' }
  const title = nonEmptyString(raw.title, 200)
  if (!title) return { ok: false, error: 'guide.json: title is required (1 to 200 characters)' }
  if (raw.lang !== undefined && raw.lang !== 'zh-CN' && raw.lang !== 'en') {
    return { ok: false, error: 'guide.json: lang must be "zh-CN" or "en"' }
  }
  if (raw.description !== undefined && typeof raw.description !== 'string') {
    return { ok: false, error: 'guide.json: description must be a string' }
  }
  if (raw.brand !== undefined && !isRecord(raw.brand)) {
    return { ok: false, error: 'guide.json: brand must be an object' }
  }
  if (raw.glossary !== undefined && !isRecord(raw.glossary)) {
    return { ok: false, error: 'guide.json: glossary must be an object' }
  }
  if (!Array.isArray(raw.nav) || raw.nav.length === 0) {
    return { ok: false, error: 'guide.json: nav must be a non-empty array of navigation groups' }
  }

  const seenIds = new Set<string>()
  const nav: GuideNavGroup[] = []
  for (let gi = 0; gi < raw.nav.length; gi++) {
    const group = raw.nav[gi]
    if (!isRecord(group)) return { ok: false, error: `guide.json: nav[${gi}] must be an object` }
    const groupName = nonEmptyString(group.group, 120)
    if (!groupName) return { ok: false, error: `guide.json: nav[${gi}].group must be a non-empty string` }
    if (!Array.isArray(group.items) || group.items.length === 0) {
      return { ok: false, error: `guide.json: nav[${gi}].items must be a non-empty array` }
    }
    const items: GuideNavItem[] = []
    for (let ii = 0; ii < group.items.length; ii++) {
      const item = group.items[ii]
      if (!isRecord(item)) return { ok: false, error: `guide.json: nav[${gi}].items[${ii}] must be an object` }
      const id = nonEmptyString(item.id, 80)
      if (!id || !SAFE_ID.test(id)) return { ok: false, error: `guide.json: nav[${gi}].items[${ii}].id must match [A-Za-z0-9_-]{1,80}` }
      if (seenIds.has(id)) return { ok: false, error: `guide.json: duplicate chapter id "${id}"` }
      seenIds.add(id)
      const itemTitle = nonEmptyString(item.title, 200)
      if (!itemTitle) return { ok: false, error: `guide.json: chapter "${id}" must have a non-empty title` }
      if (item.badges !== undefined && !isStringArray(item.badges, 80)) {
        return { ok: false, error: `guide.json: chapter "${id}".badges must be an array of non-empty strings` }
      }
      if (item.checkpoint !== undefined && !isStringArray(item.checkpoint, 500)) {
        return { ok: false, error: `guide.json: chapter "${id}".checkpoint must be an array of non-empty strings` }
      }

      if (item.type === 'checklist') {
        const checkedGroups = validateChecklistGroups(item.groups, id)
        if (!checkedGroups.ok) return checkedGroups
        items.push({
          ...(item as unknown as Omit<Extract<GuideNavItem, { type: 'checklist' }>, 'id' | 'title' | 'type' | 'groups'>),
          id,
          title: itemTitle,
          type: 'checklist',
          groups: checkedGroups.groups,
        })
      } else {
        const file = nonEmptyString(item.file, 512)
        if (!file || !isSafeRelativePath(file) || !file.startsWith('chapters/') || !file.endsWith('.md')) {
          return { ok: false, error: `guide.json: chapter "${id}" must reference a safe Markdown path under chapters/*.md` }
        }
        if (MANAGED_SET.has(file)) {
          return { ok: false, error: `guide.json: chapter "${id}" cannot reference managed shell path "${file}"` }
        }
        if (!submittedPaths.has(file)) {
          return { ok: false, error: `guide.json: chapter "${id}" references missing file "${file}"` }
        }
        items.push({
          ...(item as unknown as Omit<Extract<GuideNavItem, { file: string }>, 'id' | 'title' | 'file'>),
          id,
          title: itemTitle,
          file,
        })
      }
    }
    nav.push({ group: groupName, items })
  }

  const brand = isRecord(raw.brand)
    ? {
        ...(nonEmptyString(raw.brand.mark, 8) ? { mark: nonEmptyString(raw.brand.mark, 8)! } : {}),
        ...(nonEmptyString(raw.brand.name, 120) ? { name: nonEmptyString(raw.brand.name, 120)! } : {}),
        ...(nonEmptyString(raw.brand.badge, 80) ? { badge: nonEmptyString(raw.brand.badge, 80)! } : {}),
      }
    : undefined

  return {
    ok: true,
    guide: {
      schemaVersion: 1,
      ...(raw.lang ? { lang: raw.lang } : {}),
      ...(brand ? { brand } : {}),
      title,
      ...(typeof raw.description === 'string' && raw.description.trim() ? { description: raw.description.trim() } : {}),
      ...(typeof raw.footer === 'string' && raw.footer.trim() ? { footer: raw.footer.trim() } : {}),
      ...(isRecord(raw.glossary) ? { glossary: raw.glossary as Record<string, string> } : {}),
      nav,
    },
  }
}

/**
 * Registry of built-in official Copy-on-Create starter templates.
 * First release ships exactly one template: docs-guide@v1.
 */
export class OfficialTemplates {
  static list(): readonly TemplateMetadata[] {
    return [DOCS_GUIDE_V1_METADATA]
  }

  static find(id: string): TemplateMetadata | null {
    return id === DOCS_GUIDE_V1_ID ? DOCS_GUIDE_V1_METADATA : null
  }

  static findBySlug(slug: string): TemplateMetadata | null {
    return slug === DOCS_GUIDE_V1_METADATA.slug ? DOCS_GUIDE_V1_METADATA : null
  }

  static contract(id: string): TemplateContract | null {
    return id === DOCS_GUIDE_V1_ID ? DOCS_GUIDE_V1_CONTRACT : null
  }

  static previewFiles(id: string): ArtifactFile[] | null {
    return id === DOCS_GUIDE_V1_ID ? buildDocsGuidePreviewFiles() : null
  }

  static apply(templateId: string, submittedFiles: readonly ArtifactFile[]): TemplateApplyResult {
    if (templateId !== DOCS_GUIDE_V1_ID) {
      return { ok: false, status: 404, code: 'template_not_found', error: `unknown template "${templateId}"; available: ${DOCS_GUIDE_V1_ID}` }
    }

    const conflicting = submittedFiles.find(file => MANAGED_SET.has(file.path))
    if (conflicting) {
      return {
        ok: false,
        status: 400,
        code: 'template_shell_conflict',
        error: `path "${conflicting.path}" conflicts with a managed shell file of ${DOCS_GUIDE_V1_ID}; submit only guide.json, chapters/*.md, and optional assets`,
      }
    }

    const guideFile = submittedFiles.find(file => file.path === 'guide.json')
    if (!guideFile) {
      return { ok: false, status: 400, code: 'template_validation_failed', error: `guide.json is required when publishing with template "${DOCS_GUIDE_V1_ID}"` }
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(decoder.decode(guideFile.body))
    } catch {
      return { ok: false, status: 400, code: 'template_validation_failed', error: 'guide.json must be valid UTF-8 JSON' }
    }

    const submittedPaths = new Set(submittedFiles.map(file => file.path))
    const checked = validateGuideConfig(parsed, submittedPaths)
    if (!checked.ok) {
      return { ok: false, status: 400, code: 'template_validation_failed', error: checked.error }
    }

    const shellFiles = buildDocsGuideShellFiles(checked.guide)
    return { ok: true, templateId: DOCS_GUIDE_V1_ID, files: [...shellFiles, ...submittedFiles] }
  }
}
