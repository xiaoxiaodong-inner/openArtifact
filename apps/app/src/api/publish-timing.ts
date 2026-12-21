/** Non-overlapping stages of a publish handler, in milliseconds. No page content or identifiers. */
export class PublishTiming {
  #start = performance.now()
  #metrics: string[] = []

  mark(stage: string) {
    const now = performance.now()
    this.#metrics.push(`${stage};dur=${(now - this.#start).toFixed(2)}`)
    this.#start = now
  }

  finish(response: Response): Response {
    this.mark('response')
    response.headers.set('Server-Timing', this.#metrics.join(', '))
    return response
  }
}
