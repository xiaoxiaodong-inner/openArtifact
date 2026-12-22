import { afterEach, describe, expect, it, vi } from 'vitest'
import { CommentThreads } from '../public/static/viewer/comment-threads.js'
import { LiveUpdates } from '../public/static/viewer/live-updates.js'

const api = vi.hoisted(() => vi.fn())
vi.mock('../public/static/common.js', () => ({
  api,
  m: { viewerClient: { review: { ready: String }, actions: { view: 'View' }, liveUpdates: { published: String, seeNew: 'Open' } } },
}))

const root = { commentId: 'root', author: { userId: 'me' }, parentId: null, forAgent: true, resolved: false, postedVia: null }
const batch = { batchId: 'b', requestedBy: 'me', commentIds: ['root'], state: 'queued' }

afterEach(() => {
  api.mockReset()
  vi.unstubAllGlobals()
})

async function viewer() {
  const threads = new CommentThreads('a', { userId: 'me', name: 'Editor' })
  api.mockResolvedValueOnce({ comments: [{ ...root }] })
  await threads.load()
  return threads
}

describe('review updates in the viewer', () => {
  it('keeps both successful writes visible through failed background reads', async () => {
    const threads = await viewer()
    api.mockResolvedValueOnce({ batch }).mockRejectedValue(new Error('offline'))
    expect(await threads.changeReview('', {})).toEqual({ batch })
    expect(await threads.refresh()).toBeNull()
    expect(threads.review).toEqual(batch)
    expect(threads.thread('root')?.root.inReview).toBe(true)
    api.mockResolvedValueOnce({ batchId: 'b', state: 'accepted', resolvedIds: ['root'], resolvedAt: 123 })
    await threads.changeReview('/close', {})
    expect(await threads.refresh()).toBeNull()
    expect(threads.review).toBeNull()
    expect(threads.openCount).toBe(0)
  })

  it.each([
    { requestedBy: 'me', accepted: false, history: false, swaps: 1 },
    { requestedBy: 'me', accepted: false, history: true, swaps: 0 },
    { requestedBy: 'other', accepted: false, history: false, swaps: 0 },
    { requestedBy: 'other', accepted: true, history: false, swaps: 0 },
  ])('handles a review by $requestedBy (accepted=$accepted, history=$history)', async ({ requestedBy, accepted, history, swaps }) => {
    const threads = await viewer()
    const toast = vi.fn()
    let poll!: () => Promise<void>
    vi.stubGlobal('setInterval', (callback: typeof poll) => { poll = callback })
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn() })
    vi.stubGlobal('Xxd', { toast })
    const versions = {
      latest: 1, isShowingLatest: !history, latestIsReview: true, addEventListener: vi.fn(),
      refresh: vi.fn(async () => { versions.latest = 2 }),
      show: vi.fn(async () => ({ before: [], after: [] })),
    }
    if (swaps) versions.refresh.mockImplementationOnce(async () => {}) // History lags the comment response.
    const frame = { version: 1, wash: vi.fn() }
    const list = { noteArrived: vi.fn(), select: vi.fn() }
    new LiveUpdates({ threads, versions, frame, list, drawer: {}, stage: {} }).start()
    api.mockResolvedValueOnce({
      comments: [{ ...root, resolved: accepted }, { commentId: 'reply', parentId: 'root', author: { userId: requestedBy }, postedVia: 'Codex' }],
      review: accepted ? null : { ...batch, requestedBy, resultVersion: 2, state: 'ready' },
    })
    await poll()
    expect(versions.show).toHaveBeenCalledTimes(swaps)
    if (swaps) expect(versions.refresh).toHaveBeenCalledTimes(2)
    if (requestedBy === 'other') expect(toast).toHaveBeenCalledWith('2', expect.objectContaining({ action: expect.objectContaining({ label: 'Open' }) }))
  })
})
