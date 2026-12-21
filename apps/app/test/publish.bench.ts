import { expect, it } from 'vitest'
import { TestApp } from './test-app.ts'

const samples = 30
const warmups = 3
const path = 'index.html'
const target = '<h1>Quarter 1</h1>'
const replacement = '<h1>Quarter 2</h1>'
const html = target + '<p>Sales increased by 13%.</p>\n'.repeat(1320)
const note = 'Change heading'
const measurements = new Map<string, number[]>()

function record(name: string, value: number) {
  const data = measurements.get(name) ?? []
  data.push(value)
  measurements.set(name, data)
}

// Isolated Workers runtime with local D1/R2. Never contact a deployment.
it('measures the same one-line change through full update and patch', async () => {
  const app = new TestApp()
  const token = await app.createToken(await app.signIn('benchmark@example.com'))
  for (let i = -warmups; i < samples; i++) {
    async function measure(method: string, url: string, body: object) {
      const start = performance.now()
      const response = await app.request(url, { token, method, body })
      const result = await response.json() as { artifactId: string; version: number }
      const elapsed = performance.now() - start
      expect(response.ok, JSON.stringify(result)).toBe(true)
      if (i >= 0) {
        record(method + ' bytes', new TextEncoder().encode(JSON.stringify(body)).length)
        record(method + ' total ms', elapsed)
        for (const match of response.headers.get('Server-Timing')!.matchAll(/(\w+);dur=([\d.]+)/g)) {
          record(method + ' ' + match[1] + ' ms', Number(match[2]))
        }
      }
      return result
    }
    const created = await measure('POST', '/api/artifacts', { title: 'Quarterly sales', slug: 'quarterly-sales-report', files: [{ path, content: html }] })
    const url = '/api/artifacts/' + created.artifactId
    const updated = await measure('PUT', url, { baseVersion: 1, note, files: [{ path, content: html.replace(target, replacement) }] })
    const patched = await measure('PATCH', url + '/version', { baseVersion: updated.version, note, edits: [{ path, target: replacement, replacement: target }] })
    expect(patched.version).toBe(3)
  }
  const rows = [...measurements].map(([metric, values]) => {
    values.sort((a, b) => a - b)
    return { metric, p50: values[Math.ceil(samples * 0.5) - 1], p95: values[Math.ceil(samples * 0.95) - 1] }
  })
  console.log('Local Worker, ' + samples + ' samples after ' + warmups + ' warmups\n' + rows.map(row => row.metric.padEnd(22) + ' P50 ' + row.p50 + '  P95 ' + row.p95).join('\n'))
}, 60_000)
