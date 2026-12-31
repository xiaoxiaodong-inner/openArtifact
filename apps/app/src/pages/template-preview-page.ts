import { OfficialTemplates, type TemplateMetadata } from '@open-artifact/core'
import type { Identity } from '../auth/request-identity.ts'
import type { Messages } from '../i18n/messages.ts'
import { html } from './html.ts'
import { PageShell } from './page-shell.ts'

export interface TemplatePreviewModel {
  m: Messages
  identity: Identity | null
  template: TemplateMetadata
}

/** Public read-only live preview of an official starter template, embedded inside a strict sandbox frame. */
export class TemplatePreviewPage {
  static render({ m, identity, template }: TemplatePreviewModel): Response {
    const t = m.home.templates
    const backLink = identity
      ? html`<a class="xxd-btn app-topbar__action" data-variant="ghost" data-size="sm" href="/">${PageShell.icon('ArrowLeft', 14)}${t.backToHome}</a>`
      : ''
    const sandboxBase = `/templates/${template.slug}/sandbox/`
    const body = html`${PageShell.topBar(m, identity, backLink)}
<div class="template-preview-bar" role="region" aria-label="${t.previewPageTitle}">
  <div class="template-preview-bar__info">
    <span class="xxd-badge xxd-mono" data-size="sm">${template.id}</span>
    <span class="template-preview-bar__title">${t.docsGuideName}</span>
    <span class="xxd-badge template-preview-bar__tag" data-size="sm">${t.copyOnCreateBadge}</span>
  </div>
  <div class="template-preview-bar__actions">
    <div class="xxd-btn-group template-theme-switch" role="group" aria-label="${t.themeToggleLabel}">
      <button type="button" class="xxd-btn" data-variant="ghost" data-size="xs" data-template-theme="light" aria-pressed="true">${t.lightPreview}</button>
      <button type="button" class="xxd-btn" data-variant="ghost" data-size="xs" data-template-theme="dark" aria-pressed="false">${t.darkPreview}</button>
    </div>
    <button type="button" class="xxd-btn" data-variant="primary" data-size="sm" data-copy-template-prompt="${t.promptText}">${PageShell.icon('Copy', 14)}<span>${t.copyPrompt}</span></button>
  </div>
</div>
<main class="template-preview-main" id="main" tabindex="-1">
  <iframe
    class="template-preview-frame"
    id="template-preview-frame"
    src="${sandboxBase}?theme=light"
    data-preview-base="${sandboxBase}"
    title="${t.previewFrameTitle}"
    sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
    referrerpolicy="no-referrer"
  ></iframe>
</main>`
    return PageShell.render({
      m,
      title: `${t.previewPageTitle} · Open Artifact`,
      description: t.docsGuideSummary,
      body,
      scripts: ['common.js', 'template-preview.js'],
      allowSelfFrame: true,
    })
  }

  /** Serves preview assets under /templates/:slug/sandbox/* with the same strict sandbox CSP as UsercontentFiles. */
  static sandboxFile(request: Request, slug: string, rawFilePath: string | undefined, appOrigin: string): Response {
    const template = OfficialTemplates.findBySlug(slug)
    if (!template) return new Response('Not found', { status: 404 })
    const requestUrl = new URL(request.url)
    const canonicalBase = `/templates/${template.slug}/sandbox/`
    if (requestUrl.pathname === `/templates/${template.slug}/sandbox`) {
      return new Response(null, { status: 302, headers: { Location: `${canonicalBase}${requestUrl.search}` } })
    }
    const files = OfficialTemplates.previewFiles(template.id)
    if (!files) return new Response('Not found', { status: 404 })
    let decodedPath: string
    try {
      decodedPath = decodeURIComponent(rawFilePath ?? '')
    } catch {
      return new Response('Not found', { status: 404 })
    }
    const storedPath = decodedPath === '' || decodedPath.endsWith('/') ? `${decodedPath}index.html` : decodedPath
    const file = files.find(candidate => candidate.path === storedPath)
    if (!file) return new Response('Not found', { status: 404 })
    const csp = [
      "default-src 'none'",
      `script-src 'unsafe-inline' ${appOrigin}`,
      `style-src 'unsafe-inline' ${appOrigin} https://fonts.googleapis.com`,
      `font-src ${appOrigin} https://fonts.gstatic.com data:`,
      `img-src ${appOrigin} data: blob:`,
      `media-src ${appOrigin} data: blob:`,
      `connect-src ${appOrigin}`,
      `frame-ancestors ${appOrigin}`,
      "base-uri 'none'",
      "form-action 'none'",
      'sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads',
    ].join('; ')
    return new Response(request.method === 'HEAD' ? null : file.body, {
      headers: {
        'Content-Type': file.contentType,
        'Content-Security-Policy': csp,
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'public, max-age=300',
        'X-Robots-Tag': 'noindex',
      },
    })
  }
}
