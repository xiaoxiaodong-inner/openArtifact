import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const cli = fileURLToPath(new URL('../oa.mjs', import.meta.url))

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'oa-cli-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeFile(join(dir, 'index.html'), '<h1>Report</h1>')
  await writeFile(join(dir, '.env'), 'hidden')
  await mkdir(join(dir, 'images'))
  await writeFile(join(dir, 'images', 'chart.png'), Buffer.from([255, 0]))
  const calls = []
  const server = createServer(async (request, response) => {
    let raw = ''
    request.setEncoding('utf8')
    for await (const chunk of request) raw += chunk
    const body = JSON.parse(raw)
    calls.push({ path: request.url, method: request.method, headers: request.headers, body })
    response.setHeader('Server-Timing', 'write;dur=1')
    if (body.title === 'Proxy error') {
      response.statusCode = 502
      response.end('<html>Bad Gateway</html>' + 'x'.repeat(500))
    } else if (body.baseVersion === 1) {
      response.statusCode = 409
      response.end(JSON.stringify({ currentVersion: 3, latestFiles: ['unneeded'] }))
    } else {
      response.end(JSON.stringify({ url: 'https://example.org/a/report', version: 4 }))
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const env = { OA_ORIGIN: 'http://127.0.0.1:' + server.address().port, OA_TOKEN: 'test-only' }
  const oa = (...args) => promisify(execFile)(process.execPath, [cli, ...args], { cwd: dir, env })
  return { calls, oa, dir }
}

test('publishes local HTML and updates complete directories including binary files', async t => {
  const { calls, oa } = await fixture(t)
  const published = await oa('publish', 'index.html', '--title', 'Report', '--slug', 'data-report', '--timing')
  assert.equal(published.stdout.trim(), 'https://example.org/a/report')
  assert.equal(JSON.parse(published.stderr).serverTiming, 'write;dur=1')
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].headers.authorization, 'Bearer test-only')
  assert.equal(calls[0].body.files.length, 1)
  assert.equal(calls[0].body.files[0].content, '<h1>Report</h1>')
  const updated = await oa('update', '.', '--id', 'a1', '--base-version', '3', '--note', 'Chart', '--json')
  assert.equal(JSON.parse(updated.stdout).version, 4)
  assert.equal(calls[1].method, 'PUT')
  assert.equal(calls[1].path, '/api/artifacts/a1')
  assert.deepEqual(calls[1].body.files, [
    { path: 'images/chart.png', encoding: 'base64', content: '/wA=' },
    { path: 'index.html', encoding: 'utf8', content: '<h1>Report</h1>' },
  ])
})

test('dry runs, invalid updates and symlinks make no requests', async t => {
  const { calls, oa, dir } = await fixture(t)
  const preview = await oa('publish', '.', '--title', 'Report', '--dry-run')
  assert.deepEqual(JSON.parse(preview.stdout).files, ['images/chart.png', 'index.html'])
  await assert.rejects(oa('update', '.', '--id', 'a1'), /base-version/)
  await symlink(join(dir, '.env'), join(dir, 'link'))
  await assert.rejects(oa('publish', '.', '--title', 'Report'), /symlink/)
  assert.equal(calls.length, 0)
})

test('reports the new version on conflict without printing files or retrying', async t => {
  const { calls, oa } = await fixture(t)
  await assert.rejects(oa('update', '.', '--id', 'a1', '--base-version', '1'), error => {
    assert.match(error.stderr, /version 3/)
    assert.doesNotMatch(error.stderr, /unneeded/)
    return true
  })
  assert.equal(calls.length, 1)
})

test('accepts the published URL and percent-encoded viewer paths without changing the API origin', async t => {
  const { calls, oa } = await fixture(t)
  const published = await oa('publish', '.', '--title', 'Report')
  const update = id => oa('update', '.', '--id', id, '--base-version', '4')
  await update(published.stdout)
  await update('https://example.org/a/%E6%8A%A5%E8%A1%A8-abc/full?v=2#page')
  assert.equal(calls[1].path, '/api/artifacts/report')
  assert.equal(calls[2].path, '/api/artifacts/%E6%8A%A5%E8%A1%A8-abc')
  await assert.rejects(update('https://example.org/a/%2e%2e'), /--id/)
  assert.equal(calls.length, 3)
})

test('shows the HTTP status, bounded gateway error and timing for non-JSON responses', async t => {
  const { oa } = await fixture(t)
  await assert.rejects(oa('publish', '.', '--title', 'Proxy error', '--timing'), error => {
    assert.equal(JSON.parse(error.stderr.split('\n')[0]).serverTiming, 'write;dur=1')
    assert.match(error.stderr, /HTTP 502 .*Bad Gateway/)
    assert.ok(error.stderr.length < 400)
    return true
  })
})

test('encodes UTF-8-compatible NUL bytes as base64', async t => {
  const { dir, oa, calls } = await fixture(t)
  await writeFile(join(dir, 'zeros.bin'), Buffer.alloc(30))
  await oa('publish', '.', '--title', 'Binary')
  assert.deepEqual(calls[0].body.files.at(-1), { path: 'zeros.bin', encoding: 'base64', content: 'A'.repeat(40) })
})
