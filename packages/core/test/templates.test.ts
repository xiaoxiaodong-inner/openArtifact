import { describe, expect, it } from 'vitest'
import {
  DOCS_GUIDE_V1_APP_JS,
  DOCS_GUIDE_V1_CONTRACT,
  DOCS_GUIDE_V1_ID,
  DOCS_GUIDE_V1_MANAGED_PATHS,
  OfficialTemplates,
  type ArtifactFile,
} from '../src/index.ts'

const enc = (text: string) => new TextEncoder().encode(text)
const dec = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

function file(path: string, content: string, contentType = 'text/plain; charset=utf-8'): ArtifactFile {
  return { path, contentType, body: enc(content) }
}

function minimalGuideFiles(overrides: Record<string, unknown> = {}, extraFiles: ArtifactFile[] = []): ArtifactFile[] {
  const guide = {
    schemaVersion: 1,
    title: 'Team Playbook',
    description: 'Clean engineering workflow',
    lang: 'zh-CN',
    nav: [
      {
        group: '开始',
        items: [
          { id: 'intro', num: '01', title: '快速上手', file: 'chapters/01-intro.md' },
          {
            id: 'check',
            num: '02',
            title: '自检清单',
            type: 'checklist',
            groups: [{ title: '基础门禁', items: [{ no: '01', text: '测试通过' }] }],
          },
        ],
      },
    ],
    ...overrides,
  }
  return [
    file('guide.json', JSON.stringify(guide), 'application/json; charset=utf-8'),
    file('chapters/01-intro.md', '## 快速上手\n\n第一行正文。', 'text/markdown; charset=utf-8'),
    ...extraFiles,
  ]
}

describe('OfficialTemplates (docs-guide@v1)', () => {
  it('lists docs-guide@v1 and finds it by id or slug', () => {
    const listed = OfficialTemplates.list()
    expect(listed.map(item => item.id)).toEqual([DOCS_GUIDE_V1_ID])
    expect(listed[0]).toMatchObject({
      id: 'docs-guide@v1',
      slug: 'docs-guide-v1',
      version: '1.0.0',
      requiredFiles: ['guide.json'],
      contentPattern: 'chapters/*.md',
    })
    expect(OfficialTemplates.find('docs-guide@v1')?.slug).toBe('docs-guide-v1')
    expect(OfficialTemplates.findBySlug('docs-guide-v1')?.id).toBe('docs-guide@v1')
    expect(OfficialTemplates.find('unknown@v1')).toBeNull()
  })

  it('keeps mode=contract compact JSON <= 2,048 UTF-8 bytes without shell code', () => {
    const contract = OfficialTemplates.contract(DOCS_GUIDE_V1_ID)
    expect(contract).toEqual(DOCS_GUIDE_V1_CONTRACT)
    const serialized = JSON.stringify(contract)
    const byteLength = enc(serialized).byteLength
    expect(byteLength).toBeLessThanOrEqual(2048)
    expect(serialized).not.toContain('<html')
    expect(serialized).not.toContain('MutationObserver')
    expect(serialized).toContain(':::compare')
    expect(serialized).toContain(':::flow')
  })

  it('keeps docs-guide@v1 app.js <= 18 KiB (18,432 bytes) with zero storage API calls', () => {
    const byteLength = enc(DOCS_GUIDE_V1_APP_JS).byteLength
    expect(byteLength).toBeLessThanOrEqual(18_432)
    expect(DOCS_GUIDE_V1_APP_JS).not.toMatch(/\blocalStorage\b|\bsessionStorage\b|document\.cookie/)
    // Verify valid JS syntax.
    expect(() => new Function(DOCS_GUIDE_V1_APP_JS)).not.toThrow()
  })

  it('injects all managed shell files and escapes guide metadata into index.html', () => {
    const xssTitle = 'Guide </title><script>alert(1)</script>'
    const xssDesc = 'Desc "quoted" & <tag>'
    const applied = OfficialTemplates.apply(
      DOCS_GUIDE_V1_ID,
      minimalGuideFiles({ title: xssTitle, description: xssDesc, lang: 'en' }),
    )
    expect(applied.ok).toBe(true)
    if (!applied.ok) return
    const paths = applied.files.map(f => f.path)
    for (const shellPath of DOCS_GUIDE_V1_MANAGED_PATHS) expect(paths).toContain(shellPath)
    expect(paths).toContain('guide.json')
    expect(paths).toContain('chapters/01-intro.md')

    const indexHtml = dec(applied.files.find(f => f.path === 'index.html')!.body)
    expect(indexHtml).toContain('<html lang="en">')
    expect(indexHtml).toContain('<title>Guide &lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>')
    expect(indexHtml).toContain('content="Desc &quot;quoted&quot; &amp; &lt;tag&gt;"')
    expect(indexHtml).not.toContain('<script>alert(1)</script>')
  })

  it('rejects unknown templates, managed shell conflicts, and invalid guide.json', () => {
    expect(OfficialTemplates.apply('nope@v1', minimalGuideFiles())).toMatchObject({ ok: false, code: 'template_not_found' })

    for (const shellPath of DOCS_GUIDE_V1_MANAGED_PATHS) {
      const conflict = OfficialTemplates.apply(DOCS_GUIDE_V1_ID, minimalGuideFiles({}, [file(shellPath, 'custom')]))
      expect(conflict).toMatchObject({ ok: false, code: 'template_shell_conflict' })
    }

    const cases: ArtifactFile[][] = [
      [file('chapters/01-intro.md', '# hi')], // missing guide.json
      [file('guide.json', '{bad json')], // malformed JSON
      minimalGuideFiles({ schemaVersion: 2 }), // wrong schemaVersion
      minimalGuideFiles({ title: '   ' }), // empty title
      minimalGuideFiles({ nav: [] }), // empty nav
      minimalGuideFiles({
        nav: [{ group: 'G', items: [{ id: 'dup', title: 'A', file: 'chapters/01-intro.md' }, { id: 'dup', title: 'B', file: 'chapters/01-intro.md' }] }],
      }), // duplicate id
      minimalGuideFiles({
        nav: [{ group: 'G', items: [{ id: 'a', title: 'A', file: 'chapters/missing.md' }] }],
      }), // missing chapter file
      minimalGuideFiles({
        nav: [{ group: 'G', items: [{ id: 'a', title: 'A', file: '../secret.md' }] }],
      }), // traversal path
      minimalGuideFiles({
        nav: [{ group: 'G', items: [{ id: 'a', title: 'A', file: 'notes/outside.md' }] }],
      }, [file('notes/outside.md', '# hi')]), // outside chapters/*.md
      minimalGuideFiles({
        nav: [{ group: 'G', items: [{ id: 'cl', title: 'Checklist', type: 'checklist', groups: [] }] }],
      }), // empty checklist groups
      minimalGuideFiles({
        nav: [{ group: 'G', items: [{ id: 'cl', title: 'Checklist', type: 'checklist', groups: [{ title: 'G', items: [] }] }] }],
      }), // empty checklist items
      minimalGuideFiles({
        nav: [{ group: 'G', items: [{ id: 'intro', title: 'A', file: 'chapters/01-intro.md', badges: 'not-an-array' }] }],
      }), // invalid badges type
      minimalGuideFiles({
        nav: [{ group: 'G', items: [{ id: 'intro', title: 'A', file: 'chapters/01-intro.md', checkpoint: 'not-an-array' }] }],
      }), // invalid checkpoint type
    ]
    for (const files of cases) {
      expect(OfficialTemplates.apply(DOCS_GUIDE_V1_ID, files)).toMatchObject({ ok: false, code: 'template_validation_failed' })
    }
  })
})
