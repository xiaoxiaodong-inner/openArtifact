import type { ArtifactFile } from '../artifact-repository.ts'

export const DOCS_GUIDE_V1_ID = 'docs-guide@v1' as const
export type TemplateId = typeof DOCS_GUIDE_V1_ID

export interface TemplateMetadata {
  id: TemplateId
  slug: string
  name: string
  version: string
  summary: string
  requiredFiles: readonly string[]
  contentPattern: string
  managedPaths: readonly string[]
}

export interface TemplateContract {
  id: TemplateId
  version: string
  requiredFiles: readonly string[]
  managedPaths: readonly string[]
  guideSchema: Record<string, unknown>
  shortcodes: Record<string, string>
  rules: readonly string[]
}

export type TemplateApplyErrorCode = 'template_not_found' | 'template_validation_failed' | 'template_shell_conflict'

export type TemplateApplyResult =
  | { ok: true; templateId: TemplateId; files: ArtifactFile[] }
  | { ok: false; status: 400 | 404; code: TemplateApplyErrorCode; error: string }

export interface GuideBrand {
  mark?: string
  name?: string
  badge?: string
}

export interface GuideChecklistItem {
  no: string
  text: string
  hint?: string
}

export interface GuideChecklistGroup {
  title: string
  items: GuideChecklistItem[]
}

export interface GuideMarkdownNavItem {
  id: string
  num?: string
  title: string
  file: string
  type?: 'markdown'
  wide?: boolean
  highlight?: boolean
  eyebrow?: string
  lead?: string
  badges?: string[]
  keywords?: string
  checkpoint?: string[]
}

export interface GuideChecklistNavItem {
  id: string
  num?: string
  title: string
  type: 'checklist'
  highlight?: boolean
  eyebrow?: string
  lead?: string
  badges?: string[]
  keywords?: string
  caveat?: string
  groups: GuideChecklistGroup[]
}

export type GuideNavItem = GuideMarkdownNavItem | GuideChecklistNavItem

export interface GuideNavGroup {
  group: string
  items: GuideNavItem[]
}

export interface GuideConfig {
  schemaVersion: 1
  lang?: 'zh-CN' | 'en'
  brand?: GuideBrand
  title: string
  description?: string
  footer?: string
  glossary?: Record<string, string>
  nav: GuideNavGroup[]
}
