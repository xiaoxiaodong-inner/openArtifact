import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import { TestApp } from './test-app.ts'

const app = new TestApp()
let cookie = ''
let token = ''

const VALID_GUIDE = {
  schemaVersion: 1,
  title: 'Engineering Playbook',
  description: 'How our team ships cleanly',
  lang: 'zh-CN',
  nav: [
    {
      group: '概览',
      items: [
        { id: 'quick-start', num: '01', title: '快速上手', file: 'chapters/01-start.md' },
        {
          id: 'checklist',
          num: '02',
          title: '交付自检',
          type: 'checklist',
          groups: [{ title: '发布前检查', items: [{ no: '01', text: '所有测试通过' }] }],
        },
      ],
    },
  ],
}

const VALID_FILES = [
  { path: 'guide.json', content: JSON.stringify(VALID_GUIDE) },
  { path: 'chapters/01-start.md', content: '## 快速上手\n\n第一段示例文案。' },
]

function archive(...entries: [string, string][]) {
  const blocks = entries.map(([path, content]) => {
    const data = new TextEncoder().encode(content)
    const dataBlocks = Math.ceil(data.length / 512)
    const chunk = new Uint8Array((1 + dataBlocks) * 512)
    const header = chunk.subarray(0, 512)
    const enc = (value: string) => new TextEncoder().encode(value)
    header.set(enc(path))
    header.set(enc(data.length.toString(8).padStart(11, '0')), 124)
    header.fill(32, 148, 156)
    header.set(enc('0'), 156)
    header.set(enc('ustar'), 257)
    const sum = header.reduce((total, n) => total + n, 0)
    header.set(enc(sum.toString(8).padStart(6, '0') + '\0 '), 148)
    chunk.set(data, 512)
    return chunk
  })
  const totalBytes = blocks.reduce((sum, b) => sum + b.length, 0) + 1024
  const output = new Uint8Array(totalBytes)
  let offset = 0
  for (const block of blocks) {
    output.set(block, offset)
    offset += block.length
  }
  return output
}

beforeAll(async () => {
  cookie = await app.signIn('templates@example.com')
  token = await app.createToken(cookie)
})

describe('official starter templates (docs-guide@v1)', () => {
  it('lists templates and serves contract (<= 2,048 bytes) and files modes', async () => {
    expect((await app.request('/api/templates')).status).toBe(401)

    const listed = await app.json<{ templates: { id: string; version: string; previewUrl: string; requiredFiles: string[]; contentPattern: string }[] }>('/api/templates', { token })
    expect(listed.status).toBe(200)
    expect(listed.body.templates).toEqual([
      expect.objectContaining({
        id: 'docs-guide@v1',
        version: '1.0.0',
        previewUrl: 'http://app.test/templates/docs-guide-v1',
        requiredFiles: ['guide.json'],
        contentPattern: 'chapters/*.md',
      }),
    ])

    const contractResponse = await app.request('/api/templates/docs-guide%40v1', { token })
    expect(contractResponse.status).toBe(200)
    const contractText = await contractResponse.text()
    expect(new TextEncoder().encode(contractText).byteLength).toBeLessThanOrEqual(2048)
    expect(contractText).not.toContain('MutationObserver')
    expect(JSON.parse(contractText)).toMatchObject({ id: 'docs-guide@v1', version: '1.0.0' })

    const filesResponse = await app.json<{ template: { id: string }; files: { path: string; content: string }[] }>('/api/templates/docs-guide%40v1?mode=files', { token })
    expect(filesResponse.status).toBe(200)
    expect(filesResponse.body.template.id).toBe('docs-guide@v1')
    expect(filesResponse.body.files.map(file => file.path)).toEqual(
      expect.arrayContaining(['index.html', 'styles.css', 'app.js', 'favicon.svg', 'guide.json', 'chapters/00-quick-start.md']),
    )

    expect(await app.json('/api/templates/does-not-exist%40v1', { token })).toMatchObject({ status: 404, body: { code: 'template_not_found' } })
    expect((await app.json('/api/templates/docs-guide%40v1?mode=invalid', { token })).status).toBe(400)
  })

  it('publishes inline with Copy-on-Create, escapes metadata, persists sourceTemplate, and allows free patching afterwards', async () => {
    const xssGuide = { ...VALID_GUIDE, title: 'Guide </title><script>alert(1)</script>', description: 'Desc "safe" & <b>bold</b>' }
    const created = await app.json<{ artifactId: string; version: number; sourceTemplate: string | null }>('/api/artifacts', {
      method: 'POST',
      token,
      body: {
        title: 'Engineering Playbook',
        slug: 'engineering-playbook',
        template: 'docs-guide@v1',
        files: [
          { path: 'guide.json', content: JSON.stringify(xssGuide) },
          { path: 'chapters/01-start.md', content: '## 快速上手\n\n第一段示例文案。' },
        ],
      },
    })
    expect(created.status).toBe(201)
    expect(created.body.sourceTemplate).toBe('docs-guide@v1')

    const row = await env.DB.prepare('SELECT source_template FROM artifacts WHERE id = ?').bind(created.body.artifactId).first<{ source_template: string | null }>()
    expect(row?.source_template).toBe('docs-guide@v1')

    const inspect = await app.json<{ sourceTemplate: string | null; files: { path: string }[] }>(`/api/artifacts/${created.body.artifactId}/inspect`, { token })
    expect(inspect.status).toBe(200)
    expect(inspect.body.sourceTemplate).toBe('docs-guide@v1')
    expect(inspect.body.files.map(file => file.path)).toEqual(
      expect.arrayContaining(['index.html', 'styles.css', 'app.js', 'favicon.svg', 'guide.json', 'chapters/01-start.md']),
    )

    const indexFile = await app.repositories.artifacts.readVersionFile(created.body.artifactId, 1, 'index.html')
    const indexHtml = new TextDecoder().decode(indexFile!.body)
    expect(indexHtml).toContain('&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(indexHtml).toContain('&quot;safe&quot; &amp; &lt;b&gt;bold&lt;/b&gt;')

    // Zero lock-in: patch both Markdown content and styles.css directly.
    const patchedMd = await app.json<{ version: number }>(`/api/artifacts/${created.body.artifactId}/version`, {
      method: 'PATCH',
      token,
      body: {
        baseVersion: 1,
        note: 'Revise chapter copy',
        edits: [{ path: 'chapters/01-start.md', target: '第一段示例文案。', replacement: '修订后的第二版文案。' }],
      },
    })
    expect(patchedMd).toMatchObject({ status: 200, body: { version: 2 } })

    const patchedCss = await app.json<{ version: number }>(`/api/artifacts/${created.body.artifactId}/version`, {
      method: 'PATCH',
      token,
      body: {
        baseVersion: 2,
        note: 'Customize styles',
        edits: [{ path: 'styles.css', target: '--bg: #fdfcfb;', replacement: '--bg: #ffffff;' }],
      },
    })
    expect(patchedCss).toMatchObject({ status: 200, body: { version: 3 } })

    // Reject template on existing-artifact updates (PUT and PATCH).
    const putWithTemplate = await app.json(`/api/artifacts/${created.body.artifactId}`, {
      method: 'PUT',
      token,
      body: { baseVersion: 3, template: 'docs-guide@v1', files: [{ path: 'index.html', content: '<h1>hi</h1>' }] },
    })
    expect(putWithTemplate.status).toBe(400)

    const patchWithTemplate = await app.json(`/api/artifacts/${created.body.artifactId}/version`, {
      method: 'PATCH',
      token,
      body: { baseVersion: 3, template: 'docs-guide@v1', edits: [{ path: 'chapters/01-start.md', target: '修订后的第二版文案。', replacement: 'x' }] },
    })
    expect(patchWithTemplate.status).toBe(400)

    const renameWithTemplate = await app.json(`/api/artifacts/${created.body.artifactId}`, {
      method: 'PATCH',
      token,
      body: { title: 'Renamed', template: 'docs-guide@v1' },
    })
    expect(renameWithTemplate.status).toBe(400)
  })

  it('rejects bad template inputs with exact error codes and zero dirty writes', async () => {
    const countBefore = Number(await env.DB.prepare('SELECT COUNT(*) n FROM artifacts').first('n'))

    expect(
      await app.json('/api/artifacts', { method: 'POST', token, body: { title: 'Unknown', template: 'missing@v1', files: VALID_FILES } }),
    ).toMatchObject({ status: 404, body: { code: 'template_not_found' } })

    expect(
      await app.json('/api/artifacts', {
        method: 'POST',
        token,
        body: { title: 'Conflict', template: 'docs-guide@v1', files: [...VALID_FILES, { path: 'index.html', content: '<h1>clash</h1>' }] },
      }),
    ).toMatchObject({ status: 400, body: { code: 'template_shell_conflict' } })

    const invalidPayloads = [
      [{ path: 'chapters/01-start.md', content: '# no guide.json' }],
      [{ path: 'guide.json', content: '{not json' }],
      [{ path: 'guide.json', content: JSON.stringify({ ...VALID_GUIDE, schemaVersion: 99 }) }, VALID_FILES[1]!],
      [{ path: 'guide.json', content: JSON.stringify(VALID_GUIDE) }], // missing referenced chapter file
      [{ path: 'guide.json', content: JSON.stringify({ ...VALID_GUIDE, nav: [{ group: 'G', items: [{ id: 'a', title: 'A', file: '../etc/passwd' }] }] }) }],
      [
        {
          path: 'guide.json',
          content: JSON.stringify({
            ...VALID_GUIDE,
            nav: [{ group: 'G', items: [{ id: 'dup', title: 'A', file: 'chapters/01-start.md' }, { id: 'dup', title: 'B', file: 'chapters/01-start.md' }] }],
          }),
        },
        VALID_FILES[1]!,
      ],
      [{ path: 'guide.json', content: JSON.stringify({ ...VALID_GUIDE, nav: [{ group: 'G', items: [{ id: 'cl', title: 'C', type: 'checklist', groups: [] }] }] }) }],
    ]
    for (const files of invalidPayloads) {
      expect(
        await app.json('/api/artifacts', { method: 'POST', token, body: { title: 'Invalid', template: 'docs-guide@v1', files } }),
      ).toMatchObject({ status: 400, body: { code: 'template_validation_failed' } })
    }

    const countAfter = Number(await env.DB.prepare('SELECT COUNT(*) n FROM artifacts').first('n'))
    expect(countAfter).toBe(countBefore)
  })

  it('supports direct upload directory without index.html when template is set, and rejects template on update upload', async () => {
    const prepare = await app.json<{ uploadId: string; uploadUrl: string; headers: Record<string, string> }>('/api/uploads', {
      method: 'POST',
      token,
      body: { format: 'directory' },
    })
    expect(prepare.status).toBe(201)

    const tarBytes = archive(
      ['./guide.json', JSON.stringify(VALID_GUIDE)],
      ['./chapters/01-start.md', '## 目录直传\n\n通过 tar 直传的正文。'],
    )
    const put = await app.routes.respond(new Request(prepare.body.uploadUrl, { method: 'PUT', headers: prepare.body.headers, body: tarBytes }))
    expect(put.status).toBe(200)

    const finished = await app.json<{ artifactId: string; version: number; sourceTemplate: string | null }>(`/api/uploads/${prepare.body.uploadId}/finish`, {
      method: 'POST',
      token,
      body: { title: 'Uploaded Guide', slug: 'uploaded-guide', template: 'docs-guide@v1' },
    })
    expect(finished.status).toBe(201)
    expect(finished.body.sourceTemplate).toBe('docs-guide@v1')

    const uploadedIndex = await app.repositories.artifacts.readVersionFile(finished.body.artifactId, 1, 'index.html')
    expect(new TextDecoder().decode(uploadedIndex!.body)).toContain('<title>Engineering Playbook</title>')

    // Updating an existing artifact via direct upload must reject template.
    const updatePrepare = await app.json<{ uploadId: string; uploadUrl: string; headers: Record<string, string> }>(
      `/api/artifacts/${finished.body.artifactId}/uploads`,
      { method: 'POST', token, body: { format: 'html', baseVersion: 1 } },
    )
    expect(updatePrepare.status).toBe(201)
    await app.routes.respond(new Request(updatePrepare.body.uploadUrl, { method: 'PUT', headers: updatePrepare.body.headers, body: '<h1>Updated</h1>' }))
    const updateFinish = await app.json(`/api/uploads/${updatePrepare.body.uploadId}/finish`, {
      method: 'POST',
      token,
      body: { note: 'Update', template: 'docs-guide@v1' },
    })
    expect(updateFinish.status).toBe(400)
  })

  it('exposes template entry on home page, public preview page, strict sandbox assets, and llms.txt hint', async () => {
    const homeZh = await app.request('/', { cookie })
    expect(homeZh.status).toBe(200)
    const homeZhHtml = await homeZh.text()
    expect(homeZhHtml).toContain('data-open-templates')
    expect(homeZhHtml).toContain('id="templates-dialog"')
    expect(homeZhHtml).toContain('data-preview-base="/templates/docs-guide-v1/sandbox/"')
    // Lazy-loaded iframe must NOT carry an eager src on initial home render.
    expect(homeZhHtml).not.toContain('id="templates-dialog-frame" src=')
    expect(homeZh.headers.get('Content-Security-Policy')).toContain("frame-src http://usercontent.test 'self'")

    const previewPage = await app.request('/templates/docs-guide-v1')
    expect(previewPage.status).toBe(200)
    const previewHtml = await previewPage.text()
    expect(previewHtml).toContain('docs-guide@v1')
    expect(previewHtml).toContain('/templates/docs-guide-v1/sandbox/?theme=light')
    expect(previewPage.headers.get('Content-Security-Policy')).toContain("frame-src 'self'")

    expect((await app.request('/templates/non-existent')).status).toBe(404)

    const sandboxRedirect = await app.request('/templates/docs-guide-v1/sandbox?theme=dark')
    expect(sandboxRedirect.status).toBe(302)
    expect(sandboxRedirect.headers.get('Location')).toBe('/templates/docs-guide-v1/sandbox/?theme=dark')

    const sandboxIndex = await app.request('/templates/docs-guide-v1/sandbox/')
    expect(sandboxIndex.status).toBe(200)
    expect(sandboxIndex.headers.get('Content-Type')).toContain('text/html')
    expect(sandboxIndex.headers.get('Access-Control-Allow-Origin')).toBe('*')
    const sandboxCsp = sandboxIndex.headers.get('Content-Security-Policy') ?? ''
    expect(sandboxCsp).toContain('sandbox allow-scripts')
    expect(sandboxCsp).not.toContain('allow-same-origin')

    const sandboxGuide = await app.request('/templates/docs-guide-v1/sandbox/guide.json')
    expect(sandboxGuide.status).toBe(200)
    expect(sandboxGuide.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(await sandboxGuide.json()).toMatchObject({ schemaVersion: 1 })

    const llms = await (await app.request('/llms.txt')).text()
    expect(llms).toContain('list_templates')
    expect(llms).toContain('get_template')
    expect(llms).toContain('docs-guide@v1')
  })
})
