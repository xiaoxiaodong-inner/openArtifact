import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import { uploadFiles } from '../src/api/upload-files.ts'
import { TestApp } from './test-app.ts'

const app = new TestApp()
let cookie: string
let token: string
let otherToken: string
beforeAll(async () => {
  cookie = await app.signIn('uploader@example.com')
  token = await app.createToken(cookie)
  otherToken = await app.createToken(await app.signIn('reader@example.com'))
})

interface Ticket {
  uploadId: string
  uploadUrl: string
  headers: Record<string, string>
  expiresAt: number
}
async function prepare(body = {}, path = '/api/uploads', caller = token) {
  const result = await app.json<Ticket>(path, { method: 'POST', token: caller, body })
  expect(result.status).toBe(201)
  expect(JSON.stringify(result.body)).not.toContain(caller)
  return result.body
}
function put(ticket: Ticket, body: BodyInit = '<h1>Uploaded</h1>') {
  return app.routes.respond(new Request(ticket.uploadUrl, { method: 'PUT', headers: ticket.headers, body }))
}
function finish(ticket: Ticket, body: object = { title: 'Uploaded' }, caller = token) {
  return app.json<{ artifactId: string; version: number }>(`/api/uploads/${ticket.uploadId}/finish`, { method: 'POST', token: caller, body })
}

function archive(...entries: [string, string, string?][]) {
  const bytes = new Uint8Array((entries.length + 1) * 1024)
  const encode = (value: string) => new TextEncoder().encode(value)
  for (const [i, [path, content, type = '0']] of entries.entries()) {
    const offset = i * 1024
    const header = bytes.subarray(offset, offset + 512)
    const data = encode(content)
    header.set(encode(path))
    header.set(encode(data.length.toString(8).padStart(11, '0')), 124)
    header.fill(32, 148, 156)
    header.set(encode(type), 156)
    header.set(encode('ustar'), 257)
    const sum = header.reduce((total, n) => total + n, 0)
    header.set(encode(sum.toString(8).padStart(6, '0') + '\0 '), 148)
    bytes.set(data, offset + 512)
  }
  return bytes
}

describe('one-use direct uploads', () => {
  it('only stages once, then lets the original token publish once even under contention', async () => {
    const ticket = await prepare()
    expect((await finish(ticket)).status).toBe(404)
    expect((await put({ ...ticket, headers: { ...ticket.headers, 'X-Open-Artifact-Upload': 'wrong' } })).status).toBe(404)
    const writes = await Promise.all([put(ticket), put(ticket)])
    expect(writes.map(r => r.status).sort()).toEqual([200, 404])
    expect((await finish(ticket, {}, otherToken)).status).toBe(404)
    expect((await finish(ticket, {}, await app.createToken(cookie))).status).toBe(404)
    const results = await Promise.all([finish(ticket), finish(ticket)])
    expect(results.map(r => r.status).sort()).toEqual([201, 404])
    const id = results.find(r => r.status === 201)!.body.artifactId
    const file = await app.repositories.artifacts.readVersionFile(id, 1, 'index.html')
    expect(new TextDecoder().decode(file!.body)).toBe('<h1>Uploaded</h1>')
    expect(await env.FILES.head('direct-uploads/' + ticket.uploadId)).toBeNull()
  })

  it('replaces a complete bundle with an update bound to the prepared artifact and version', async () => {
    const item = await app.publish({ token }, 'Old')
    const path = '/api/artifacts/' + item.artifactId + '/uploads'
    expect((await app.request(path, { token: otherToken, method: 'POST', body: { baseVersion: 1 } })).status).toBe(403)
    expect((await app.request(path, { token, method: 'POST', body: {} })).status).toBe(400)
    const first = await prepare({ baseVersion: 1, format: 'directory' }, path)
    const stale = await prepare({ baseVersion: 1 }, path)
    expect((await put(first, archive(['./index.html', 'New'], ['./assets/app.js', 'alert(1)']))).status).toBe(200)
    expect((await put(stale)).status).toBe(200)
    expect(await finish(first, { note: 'Bundle' })).toMatchObject({ status: 200, body: { artifactId: item.artifactId, version: 2 } })
    const js = await app.repositories.artifacts.readVersionFile(item.artifactId, 2, 'assets/app.js')
    expect(new TextDecoder().decode(js!.body)).toBe('alert(1)')
    const conflict = await finish(stale, { force: true, baseVersion: 2 })
    expect(conflict).toMatchObject({ status: 409, body: { currentVersion: 2 } })
    expect(conflict.body).not.toHaveProperty('latestFiles')
    expect((await app.request(path, { token, method: 'POST', body: { baseVersion: 1 } })).status).toBe(409)
  })

  it('rejects incomplete, duplicate, missing, linked, hidden and out-of-directory entries', async () => {
    const index: [string, string] = ['index.html', 'Hi']
    for (const bytes of [
      archive(index).slice(0, 1536), archive(index, index), archive(['style.css', 'x']),
      archive(index, ['link', 'x', '2']), archive(index, ['.env', 'x']), archive(index, ['../x', 'x']),
    ]) expect(() => uploadFiles(bytes, 'directory')).toThrow()
    const ticket = await prepare({ format: 'directory' })
    await put(ticket, 'not an archive')
    expect((await finish(ticket)).status).toBe(400)
    expect(await env.FILES.head('direct-uploads/' + ticket.uploadId)).toBeNull()
  })

  it('rejects revoked tokens at both upload and finish and keeps the same publishing quota', async () => {
    const limited = new TestApp({ allowedEmailDomains: 'example.com', publishesPerPersonPerDay: '1' })
    const me = await limited.signIn('limits@example.com')
    const caller = await limited.createToken(me)
    const pending = await prepare({}, '/api/uploads', caller)
    const staged = await prepare({}, '/api/uploads', caller)
    const overLimit = await prepare({}, '/api/uploads', caller)
    await put(staged)
    await put(overLimit)
    await limited.publish({ token: caller }, 'Uses one publish')
    const refusal = await limited.json('/api/uploads/' + overLimit.uploadId + '/finish', {
      method: 'POST', token: caller, body: { title: 'Second' },
    })
    expect(refusal).toMatchObject({ status: 429, body: { code: 'publish_limit_reached' } })
    const profile = await limited.json<{ user: { userId: string } }>('/api/me', { cookie: me })
    const userId = profile.body.user.userId
    const [issued] = await limited.repositories.accessTokens.listForUser(userId)
    await limited.repositories.accessTokens.revoke(issued!.tokenId, userId)
    expect((await put(pending)).status).toBe(404)
    expect((await finish(staged, { title: 'Revoked' }, caller)).status).toBe(401)
  })

  it('rejects expired tickets, cleans up abandoned bytes and bounds pending uploads', async () => {
    const tickets = await Promise.all(Array.from({ length: 5 }, () => prepare()))
    const ticket = tickets[0]!
    expect((await app.request('/api/uploads', { method: 'POST', token, body: {} })).status).toBe(429)
    await put(ticket)
    await env.DB.prepare('UPDATE direct_uploads SET expires_at = 0').run()
    expect((await finish(ticket)).status).toBe(404)
    expect((await put(tickets[1]!)).status).toBe(404)
    await app.repositories.directUploads.purgeExpired(Date.now())
    expect(await env.FILES.head('direct-uploads/' + ticket.uploadId)).toBeNull()
    expect(await env.DB.prepare('SELECT COUNT(*) n FROM direct_uploads').first('n')).toBe(0)
  })

  it('enforces upload size, publishing scope, and edit permission at finish time', async () => {
    const empty = await prepare()
    expect((await put(empty, '')).status).toBe(400)
    const large = await prepare()
    expect((await put(large, new Uint8Array(10 * 1024 * 1024 + 1))).status).toBe(413)
    const listed = await prepare()
    await put(listed)
    expect((await finish(listed, { title: 'Private', listed: true, visibility: 'public_link' })).status).toBe(403)
    const item = await app.publish({ token }, 'Review', 'Before', 'specified')
    await app.grant(cookie, item.artifactId, 'reader@example.com', 'editor')
    const ticket = await prepare({ baseVersion: 1 }, '/api/artifacts/' + item.artifactId + '/uploads', otherToken)
    await put(ticket)
    await app.grant(cookie, item.artifactId, 'reader@example.com', 'viewer')
    expect((await finish(ticket, {}, otherToken)).status).toBe(403)
  })
})
