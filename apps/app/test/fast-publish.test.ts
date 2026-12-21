import { beforeAll, describe, expect, it } from 'vitest'
import { TestApp } from './test-app.ts'

const app = new TestApp()
let token: string
let other: string
beforeAll(async () => {
  token = await app.createToken(await app.signIn('author@example.com'))
  other = await app.signIn('other@example.com')
})

const page = '<html>\r\n<p>Budget</p>\r\n</html>'
const files = [
  { path: 'index.html', content: page },
  { path: 'asset.png', encoding: 'base64', content: 'AAH/' },
  { path: 'a & b.js', content: 'let n = 1' },
]
const edit = { path: 'index.html', target: 'Budget', replacement: 'Sales' }
async function create() {
  const response = await app.request('/api/artifacts', { method: 'POST', token, body: { title: 'Budget', files } })
  expect(response.status).toBe(201)
  expect(response.headers.get('Server-Timing')).toMatch(/input;dur=.*limits;dur=.*prepare;dur=.*write;dur=.*response;dur=/)
  return '/api/artifacts/' + ((await response.json()) as { artifactId: string }).artifactId
}
function patch(path: string, body: object) {
  return app.request(path + '/version', { method: 'PATCH', token, body: { baseVersion: 1, ...body } })
}

describe('fast publish', () => {
  it('inspects sizes, reads exact paths and preserves selected line endings', async () => {
    const path = await create()
    const manifest = await app.json(path + '/inspect', { token })
    expect(manifest.body).toMatchObject({ version: 1, permissions: { canEdit: true } })
    expect((manifest.body as { files: unknown[] }).files).toEqual([
      { path: 'a & b.js', sizeBytes: 9, contentType: 'text/javascript; charset=utf-8' },
      { path: 'asset.png', sizeBytes: 3, contentType: 'image/png' },
      { path: 'index.html', sizeBytes: page.length, contentType: 'text/html; charset=utf-8' },
    ])
    const range = await app.json(path + '?path=index.html&startLine=2&endLine=2', { token })
    expect(range.body).toMatchObject({ files: [{ content: '<p>Budget</p>\r\n', startLine: 2, endLine: 2, hasMore: true }] })
    const pair = await app.json(path + '?path=asset.png&path=a+%26+b.js', { token })
    expect(pair.body).toMatchObject({ files: [{ content: 'AAH/' }, { content: 'let n = 1' }] })
    for (const query of ['startLine=1', 'path=index.html&startLine=4', 'path=index.html&endLine=0', 'path=asset.png&startLine=1', 'path=a&path=a']) {
      expect((await app.request(path + '?' + query, { token })).status).toBe(400)
    }
    expect((await app.request(path + '?path=missing', { token })).status).toBe(404)
    expect((await app.request(path + '/inspect?version=95', { token })).status).toBe(404)
  })

  it('applies ordered literal edits with file additions, replacement and deletion as one restorable version', async () => {
    const path = await create()
    const response = await patch(path, {
      edits: [edit, { ...edit, target: 'Sales', replacement: '$& revenue' }],
      deletePaths: ['a & b.js'],
      upsertFiles: [{ path: 'app.css', content: 'body{}' }, { path: 'asset.png', encoding: 'base64', content: 'Ag==' }],
      note: 'Revise budget',
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('Server-Timing')).toContain('patch;dur=')
    expect(await response.json()).toMatchObject({ version: 2, share: expect.any(Object) })
    expect((await app.json(path, { token })).body).toMatchObject({
      files: [{ path: 'app.css', content: 'body{}' }, { path: 'asset.png', content: 'Ag==' }, { path: 'index.html', content: '<html>\r\n<p>$& revenue</p>\r\n</html>' }],
    })
    expect((await app.json(path + '?version=1&path=index.html', { token })).body).toMatchObject({ files: [{ content: page }] })
    const restore = await app.json(path + '/versions/1/restore', { method: 'POST', token, body: { baseVersion: 2 } })
    expect(restore.body).toMatchObject({ version: 3 })
    expect((await app.json(path + '?path=asset.png', { token })).body).toMatchObject({ files: [{ content: 'AAH/' }] })
  })

  it('rejects malformed or ambiguous changes atomically and does not accept force', async () => {
    const path = await create()
    for (const [target, reason] of [['absent', 'target not found'], ['<', 'target matched multiple times']] as const) {
      const response = await patch(path, { edits: [{ ...edit, target }] })
      expect(response.status).toBe(400)
      expect(await response.text()).toContain(reason)
    }
    for (const change of [
      {}, { baseVersion: undefined, edits: [edit] }, { edits: [edit], force: true },
      { edits: [edit, edit] }, { edits: [{ ...edit, target: '' }] },
      { edits: [{ ...edit, path: 'asset.png' }] }, { deletePaths: ['index.html'] },
      { deletePaths: ['none'] }, { upsertFiles: [{ path: '../a.js', content: 'test' }] },
      { edits: [edit], upsertFiles: [files[0]] }, { deletePaths: ['asset.png'], upsertFiles: [files[1]] },
    ]) {
      expect((await patch(path, change)).status, JSON.stringify(change)).toBe(400)
    }
    expect((await app.json(path + '?path=index.html', { token })).body).toMatchObject({ version: 1, files: [{ content: page }] })
  })

  it('keeps BOM, unicode and line endings intact through text edits', async () => {
    const original = '\uFEFF<h1>Résumé</h1>\r\n<p>東京</p>\r\n'
    const created = await app.publish({ token }, 'Regions', original)
    const path = '/api/artifacts/' + created.artifactId
    const result = await patch(path, { edits: [{ ...edit, target: '東京', replacement: '上海' }] })
    expect(result.status).toBe(200)
    const bytes = await app.repositories.artifacts.readVersionFile(created.artifactId, 2, 'index.html')
    expect(bytes?.body).toEqual(new TextEncoder().encode(original.replace('東京', '上海')))
    const lines = await app.json(path + '?path=index.html&startLine=2', { token })
    expect(lines.body).toMatchObject({ files: [{ content: '<p>上海</p>\r\n', startLine: 2, endLine: 2, hasMore: false }] })
  })

  it('preserves view and edit permissions', async () => {
    const path = await create()
    expect((await app.request(path + '/version', { cookie: other, method: 'PATCH', body: { baseVersion: 1, edits: [edit] } })).status).toBe(403)
    const privatePage = await app.publish({ token }, 'My private draft', page, 'private')
    for (const suffix of ['/inspect', '?path=index.html', '/version']) {
      expect((await app.request('/api/artifacts/' + privatePage.artifactId + suffix, { cookie: other, method: suffix === '/version' ? 'PATCH' : 'GET' })).status).toBe(404)
    }
  })

  it('lets one concurrent writer win and keeps both race and stale conflicts small', async () => {
    const path = await create()
    const results = await Promise.all(['first', 'second'].map(replacement => patch(path, { edits: [{ ...edit, replacement }] })))
    expect(results.map(response => response.status).sort()).toEqual([200, 409])
    for (const conflict of [results.find(response => response.status === 409)!, await patch(path, { edits: [edit] })]) {
      expect(conflict.status).toBe(409)
      expect(await conflict.json()).toEqual({ code: 'version_conflict', currentVersion: 2, error: expect.any(String) })
    }
    expect((await app.json(path + '?path=asset.png', { token })).body).toMatchObject({ version: 2, files: [{ content: 'AAH/' }] })
    const legacy = await app.json(path, { token, method: 'PUT', body: { baseVersion: 1, files } })
    expect(legacy).toMatchObject({ status: 409, body: { latestFiles: expect.any(Array) } })
  })
})
