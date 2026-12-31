import type { ArtifactFile, UploadFormat } from '@open-artifact/core'
import { HttpError } from '../http-error.ts'
import { ArtifactFileJson, MAX_FILE_BYTES, MAX_FILES_PER_VERSION } from './artifact-file-json.ts'
import { MAX_BODY_BYTES } from './json-body.ts'

const BLOCK = 512
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export function uploadLimit(format: UploadFormat) {
  return format === 'html' ? MAX_FILE_BYTES : MAX_BODY_BYTES
}

/** Enforce a byte limit even on a chunked request, before putting anything in temporary storage. */
export async function uploadBytes(request: Request, format: UploadFormat) {
  const max = uploadLimit(format)
  const declared = Number(request.headers.get('Content-Length'))
  const tooLarge = () => HttpError.tooLarge(`upload exceeds ${max} bytes`)
  if (declared > max) throw tooLarge()
  if (!request.body) throw HttpError.badRequest('empty upload')
  const reader = request.body.getReader()
  const buffer = new Uint8Array(declared > 0 && Number.isInteger(declared) ? declared : max)
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (size + value.byteLength > buffer.length) {
      await reader.cancel()
      throw tooLarge()
    }
    buffer.set(value, size)
    size += value.byteLength
  }
  if (!size || (declared && size !== declared)) throw HttpError.badRequest('empty or incomplete upload')
  return buffer.subarray(0, size)
}

function field(bytes: Uint8Array) {
  const end = bytes.indexOf(0)
  try {
    return decoder.decode(end < 0 ? bytes : bytes.subarray(0, end))
  } catch {
    throw HttpError.badRequest('archive names must use UTF-8')
  }
}

function octal(bytes: Uint8Array) {
  const value = field(bytes).trim()
  if (!/^[0-7]+$/.test(value)) throw HttpError.badRequest('invalid tar number')
  return parseInt(value, 8)
}

/** Accept only uncompressed POSIX ustar regular files. No extraction, links, devices or extension records. */
export function uploadFiles(bytes: Uint8Array, format: UploadFormat, options: { requireEntryPage?: boolean } = {}): ArtifactFile[] {
  if (format === 'html') return [ArtifactFileJson.fromBytes('index.html', bytes)]
  const files: ArtifactFile[] = []
  let offset = 0
  while (offset + BLOCK <= bytes.length) {
    const header = bytes.subarray(offset, offset + BLOCK)
    if (header.every(byte => byte === 0)) {
      if (offset + 2 * BLOCK > bytes.length || bytes.subarray(offset).some(byte => byte !== 0)) break
      return ArtifactFileJson.validate(files, options)
    }
    const checksum = header.reduce((sum, byte, i) => sum + (i >= 148 && i < 156 ? 32 : byte), 0)
    if (field(header.subarray(257, 263)) !== 'ustar' || checksum !== octal(header.subarray(148, 156))) {
      throw HttpError.badRequest('expected an uncompressed tar --format=ustar archive')
    }
    const size = octal(header.subarray(124, 136))
    const type = header[156]
    offset += BLOCK
    if (type === 53 && size === 0) continue // directory
    if (type !== 48 && type !== 0) throw HttpError.badRequest('only regular files and directories are supported')
    const prefix = field(header.subarray(345, 500))
    const name = field(header.subarray(0, 100))
    const path = (prefix ? prefix + '/' + name : name).replace(/^\.\//, '')
    if (path.split('/').some(segment => segment.startsWith('.') || segment === 'node_modules')) {
      throw HttpError.badRequest('exclude hidden files and node_modules from the directory')
    }
    if (files.length >= MAX_FILES_PER_VERSION) throw HttpError.badRequest('too many files in archive')
    if (offset + size > bytes.length) break
    files.push(ArtifactFileJson.fromBytes(path, bytes.subarray(offset, offset + size)))
    offset += Math.ceil(size / BLOCK) * BLOCK
  }
  throw HttpError.badRequest('incomplete or malformed tar archive')
}
