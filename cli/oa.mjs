#!/usr/bin/env node
import { lstat, readdir, readFile } from 'node:fs/promises'
import { isUtf8 } from 'node:buffer'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const help = `oa publish <page.html|dist> --title <title> [--visibility workspace|private|specified|public_link]
oa update <page.html|dist> --id <artifactId> --base-version <n> [--title <title>]
Both accept --slug <slug> --note <note> --json --dry-run --timing.
Set OA_ORIGIN to the app origin and OA_TOKEN to a personal API token.
A single HTML file becomes index.html. A directory must contain index.html.
Update replaces ALL files. Use --dry-run to check the file list before sending.`

const MiB = 1024 * 1024
async function collect(source) {
  const files = []
  let bytes = 0
  async function visit(localPath, path) {
    const stat = await lstat(localPath)
    if (stat.isDirectory()) {
      for (const name of (await readdir(localPath)).sort()) {
        if (name.startsWith('.') || name === 'node_modules') continue
        await visit(join(localPath, name), path ? path + '/' + name : name)
      }
      return
    }
    if (!stat.isFile()) throw new Error(`Expected a regular file, refusing symlink or special file: ${localPath}`)
    if (!path && !/\.html?$/i.test(source)) throw new Error('Specify an HTML file or a directory')
    if (stat.size > 10 * MiB || files.length >= 500) throw new Error('Limit of 500 files and 10 MiB per file')
    bytes += stat.size
    if (bytes > 25 * MiB) throw new Error('Files exceed 25 MiB')
    const data = await readFile(localPath)
    const encoding = isUtf8(data) ? 'utf8' : 'base64'
    files.push({ path: path || 'index.html', encoding, content: data.toString(encoding) })
  }
  await visit(resolve(source), '')
  if (!files.some(file => file.path === 'index.html')) throw new Error('Directory must contain index.html')
  return files
}

async function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      title: { type: 'string' }, slug: { type: 'string' }, note: { type: 'string' },
      id: { type: 'string' }, 'base-version': { type: 'string' }, visibility: { type: 'string' },
      json: { type: 'boolean' }, timing: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) return console.log(help)
  const [command, source] = positionals
  const create = command === 'publish'
  if ((!create && command !== 'update') || !source || positionals.length !== 2) throw new Error(help)
  const { title, slug, note, visibility, id } = values
  if (create && (!title?.trim() || id !== undefined || values['base-version'] !== undefined)) throw new Error('Publish requires --title and does not take --id or --base-version')
  const baseVersion = create ? undefined : Number(values['base-version'])
  if (!create && (!id || !/^[a-zA-Z0-9_-]+$/.test(id) || !Number.isSafeInteger(baseVersion) || baseVersion < 1 || visibility !== undefined)) {
    throw new Error('Update requires --id and a positive --base-version. Set visibility on publish only.')
  }
  const start = performance.now()
  const files = await collect(source)
  const body = JSON.stringify({ title, slug, note, visibility, baseVersion, files })
  const bytes = Buffer.byteLength(body)
  if (bytes > 25 * MiB) throw new Error('Encoded request exceeds 25 MiB')
  if (values['dry-run']) return console.log(JSON.stringify({ command, id, baseVersion, bytes, files: files.map(file => file.path) }))
  const { OA_ORIGIN, OA_TOKEN } = process.env
  if (!OA_ORIGIN || !OA_TOKEN) throw new Error('Set OA_ORIGIN and OA_TOKEN, or use --dry-run')
  const url = new URL(OA_ORIGIN)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || !(url.protocol === 'https:' || (url.protocol === 'http:' && local))) {
    throw new Error('Use an HTTPS app origin without a path, or HTTP on localhost')
  }
  const response = await fetch(url.origin + '/api/artifacts' + (create ? '' : '/' + id), {
    method: create ? 'POST' : 'PUT', redirect: 'error',
    headers: { Authorization: 'Bearer ' + OA_TOKEN, 'X-Open-Artifact-Client': 'oa CLI', 'Content-Type': 'application/json' },
    body,
  })
  const result = await response.json()
  if (values.timing) console.error(JSON.stringify({ ms: performance.now() - start, bytes, serverTiming: response.headers.get('Server-Timing') }))
  if (response.status === 409) throw new Error(`Conflict at version ${result.currentVersion}. Read and merge the latest files before retrying.`)
  if (!response.ok) throw new Error(`HTTP ${response.status} ${result.code || ''} ${result.error || response.statusText}`)
  console.log(values.json ? JSON.stringify(result) : result.url)
}

run().catch(error => {
  console.error('oa:', error.message)
  process.exitCode = 1
})
