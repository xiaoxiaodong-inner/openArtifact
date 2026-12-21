import type { ArtifactFile } from '@open-artifact/core'
import { HttpError } from '../http-error.ts'
import { ArtifactFileJson, MAX_FILES_PER_VERSION } from './artifact-file-json.ts'
import { MAX_BODY_BYTES, type JsonBody } from './json-body.ts'

function operations(body: JsonBody, field: string): unknown[] {
  if (!body.has(field)) return []
  const items = body.raw(field)
  if (!Array.isArray(items) || items.length > MAX_FILES_PER_VERSION) {
    throw HttpError.fieldInvalid(field, `${field} must be an array of at most ${MAX_FILES_PER_VERSION} items`)
  }
  return items
}

/** Construct the next snapshot in memory. Never mutate the base or publish a partially applied edit. */
export function applyPatch(base: ArtifactFile[], body: JsonBody): ArtifactFile[] {
  const files = new Map(base.map(file => [file.path, file]))
  const replaced = new Set<string>()
  const claim = (path: string) => {
    if (replaced.has(path)) throw HttpError.badRequest(`${path}: use only one upsert or delete per path`)
    replaced.add(path)
  }
  for (const value of operations(body, 'deletePaths')) {
    const path = ArtifactFileJson.validPath(value)
    claim(path)
    if (!files.delete(path)) throw HttpError.badRequest(`${path}: cannot delete a missing file`)
  }
  for (const value of operations(body, 'upsertFiles')) {
    const file = ArtifactFileJson.fileFrom(value)
    claim(file.path)
    files.set(file.path, file)
  }

  const edits = operations(body, 'edits')
  if (!edits.length && !replaced.size) throw HttpError.badRequest('send edits, upsertFiles or deletePaths')
  const edited = new Map<ArtifactFile, string>()
  for (const value of edits) {
    if (!value || typeof value !== 'object') throw HttpError.badRequest('each edit must be an object')
    const { path: rawPath, target, replacement } = value as Record<string, unknown>
    const path = ArtifactFileJson.validPath(rawPath)
    if (replaced.has(path)) throw HttpError.badRequest(`${path}: cannot edit and upsert or delete the same file`)
    const file = files.get(path)
    if (!file) throw HttpError.badRequest(`${path}: cannot edit a missing file`)
    if (typeof target !== 'string' || !target || typeof replacement !== 'string') {
      throw HttpError.badRequest(`${path}: supply a non-empty target and a string replacement`)
    }
    const text = edited.get(file) ?? ArtifactFileJson.editableText(file)
    const start = text.indexOf(target)
    if (start === -1) throw HttpError.badRequest(`${path}: target not found. Read the latest text and check whitespace.`)
    if (text.indexOf(target, start + 1) !== -1) throw HttpError.badRequest(`${path}: target matched multiple times. Include more context.`)
    edited.set(file, text.slice(0, start) + replacement + text.slice(start + target.length))
  }
  for (const [{ path, contentType }, content] of edited) {
    files.set(path, ArtifactFileJson.fileFrom({ path, content, contentType }))
  }
  const snapshot = ArtifactFileJson.validate([...files.values()])
  // Repeated small patches must not grow a snapshot beyond what a full read/restore can handle.
  if (snapshot.reduce((sum, file) => sum + file.body.byteLength, 0) > MAX_BODY_BYTES) {
    throw HttpError.tooLarge('patched files may total at most 25 MB')
  }
  return snapshot
}
