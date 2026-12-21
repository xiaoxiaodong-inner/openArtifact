import type { ArtifactFile, ArtifactRepository } from '@open-artifact/core'
import { HttpError } from '../http-error.ts'
import { ArtifactFileJson } from './artifact-file-json.ts'

function lineNumber(params: URLSearchParams, field: string) {
  const value = Number(params.get(field))
  if (!Number.isSafeInteger(value) || value < 1) throw HttpError.fieldInvalid(field, `${field} must be a positive integer`)
  return value
}

function readLines(file: ArtifactFile, startLine: number, endLine: number) {
  const text = ArtifactFileJson.editableText(file)
  let start = 0
  let line = 1
  // Scan without allocating a string for every line of a potentially large document.
  while (line < startLine) {
    const newline = text.indexOf('\n', start)
    if (newline === -1 || newline + 1 === text.length) throw HttpError.badRequest('startLine is past the end of the file')
    start = newline + 1
    line++
  }
  let end = start
  while (true) {
    const newline = text.indexOf('\n', end)
    end = newline === -1 ? text.length : newline + 1
    if (end === text.length || line === endLine) break
    line++
  }
  return { path: file.path, contentType: file.contentType, encoding: 'utf8', content: text.slice(start, end), startLine, endLine: line, hasMore: end < text.length }
}

export async function readFiles(repository: ArtifactRepository, artifactId: string, version: number, params: URLSearchParams) {
  const paths = params.getAll('path').map(path => ArtifactFileJson.validPath(path))
  const range = params.has('startLine') || params.has('endLine')
  if (range && paths.length !== 1) throw HttpError.badRequest('line ranges require one path')
  if (!paths.length) {
    const content = await repository.readVersion(artifactId, version)
    if (!content) throw HttpError.notFound(`version ${version} of artifact ${artifactId}`)
    return content.files.map(file => ArtifactFileJson.toJson(file))
  }
  if (paths.length > 20 || new Set(paths).size !== paths.length) throw HttpError.badRequest('provide at most 20 distinct paths')
  const start = params.has('startLine') ? lineNumber(params, 'startLine') : 1
  const end = params.has('endLine') ? lineNumber(params, 'endLine') : Infinity
  if (end < start) throw HttpError.badRequest('endLine must be at least startLine')
  return Promise.all(paths.map(async path => {
    const file = await repository.readVersionFile(artifactId, version, path)
    if (!file) throw HttpError.notFound(`file ${path} at version ${version}`)
    return range ? readLines(file, start, end) : ArtifactFileJson.toJson(file)
  }))
}
