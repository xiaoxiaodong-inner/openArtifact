import { api, m, readJsonData, removalText, renderServerTimes, restoreArtifact, userMessageOf } from './common.js'

const homeConfig = readJsonData('home-config')

// Arriving from the viewer right after a removal: the address loses ?removed so a reload does not offer it again.
function offerUndo(justRemoved) {
  const homeUrl = new URL(location.href)
  homeUrl.searchParams.delete('removed')
  history.replaceState(null, '', homeUrl.pathname + homeUrl.search)
  Xxd.toast(removalText(justRemoved.removedAsAdmin).done(justRemoved.title), {
    tone: 'success',
    action: { label: m.client.home.undo, onClick: () => undoRemoval(justRemoved) },
  })
}

async function undoRemoval(justRemoved) {
  try {
    const { url } = await restoreArtifact(justRemoved.artifactId)
    location.href = url
  } catch (error) {
    Xxd.toast(m.client.home.undoFailed(userMessageOf(error)), { tone: 'danger' })
  }
}

async function restoreFromList(restoreButton) {
  restoreButton.setAttribute('aria-busy', 'true')
  try {
    const { url } = await restoreArtifact(restoreButton.dataset.restoreArtifact)
    restoreButton.closest('tr')?.remove()
    showOneFewerRemoved()
    Xxd.toast(m.client.restore.done(restoreButton.dataset.title), { tone: 'success', action: { label: m.client.restore.open, onClick: () => { location.href = url } } })
  } catch (error) {
    Xxd.toast(m.client.restore.failed(userMessageOf(error)), { tone: 'danger' })
  } finally {
    restoreButton.removeAttribute('aria-busy')
  }
}

async function purgeFromList(purgeButton) {
  const { title } = purgeButton.dataset
  const confirmed = await Xxd.confirmDialog({
    title: m.client.purge.confirmTitle(title),
    message: m.client.purge.confirmMessage,
    confirmLabel: m.client.purge.confirm,
    cancelLabel: m.client.dialog.cancel,
    closeLabel: m.client.dialog.close,
    tone: 'danger',
  })
  if (!confirmed) return
  purgeButton.setAttribute('aria-busy', 'true')
  try {
    await api(`/api/artifacts/${encodeURIComponent(purgeButton.dataset.purgeArtifact)}/purge`, { method: 'POST' })
    purgeButton.closest('tr')?.remove()
    showOneFewerRemoved()
    Xxd.toast(m.client.purge.done(title), { tone: 'success' })
  } catch (error) {
    Xxd.toast(m.client.purge.failed(userMessageOf(error)), { tone: 'danger' })
  } finally {
    purgeButton.removeAttribute('aria-busy')
  }
}

function showOneFewerRemoved() {
  const removedCount = document.querySelector('[data-removed-count] .xxd-badge')
  if (!removedCount) return
  const remaining = Math.max(0, Number(removedCount.textContent) - 1)
  removedCount.textContent = remaining > 0 ? String(remaining) : ''
  removedCount.title = m.client.home.artifactCount(remaining)
}

const MAX_CONCURRENT_PREVIEWS = 4
const MAX_LIVE_PREVIEWS = 15
const PREVIEW_LOAD_TIMEOUT_MS = 8000

/**
 * Virtualized iframe preview pool for home cards:
 * - Mounts iframes only when cards enter the load zone around the viewport (no 24-iframe burst on initial load)
 * - Caps concurrent loading to 4 at a time, prioritizing cards visible in the viewport
 * - Evicts off-screen iframes when more than MAX_LIVE_PREVIEWS are mounted, keeping memory flat on long scrolls
 * - Fades iframes in only after load, preventing harsh white rectangles over the cover sketch
 */
class PreviewPool {
  #activeLoads = 0
  #queue = []
  #queued = new Set()
  #mounted = new Map()
  #inKeepZone = new Set()
  #inLoadZone = new Set()
  #loadObserver
  #keepObserver

  constructor() {
    this.#loadObserver = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          const cover = entry.target
          if (entry.isIntersecting) {
            this.#inLoadZone.add(cover)
            this.#enqueue(cover)
          } else {
            this.#inLoadZone.delete(cover)
          }
        }
        this.#drain()
      },
      { rootMargin: '350px 0px' },
    )
    this.#keepObserver = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          const cover = entry.target
          if (entry.isIntersecting) this.#inKeepZone.add(cover)
          else this.#inKeepZone.delete(cover)
        }
        this.#evictOffscreen()
      },
      { rootMargin: '950px 0px' },
    )
  }

  observe(root = document) {
    for (const cover of root.querySelectorAll('.artifact-cover[data-preview-src]')) {
      if (cover.dataset.previewObserved) continue
      cover.dataset.previewObserved = '1'
      this.#loadObserver.observe(cover)
      this.#keepObserver.observe(cover)
    }
  }

  #enqueue(cover) {
    if (this.#mounted.has(cover) || this.#queued.has(cover)) return
    this.#queued.add(cover)
    this.#queue.push(cover)
  }

  #drain() {
    while (this.#activeLoads < MAX_CONCURRENT_PREVIEWS && this.#queue.length > 0) {
      // Prioritize cards closest to the viewport center.
      const center = window.innerHeight / 2
      let bestIndex = 0
      let bestDistance = Infinity
      for (let i = 0; i < this.#queue.length; i++) {
        const candidate = this.#queue[i]
        if (!candidate.isConnected || !this.#inLoadZone.has(candidate)) {
          bestIndex = i
          bestDistance = -1
          break
        }
        const rect = candidate.getBoundingClientRect()
        const distance = Math.abs((rect.top + rect.bottom) / 2 - center)
        if (distance < bestDistance) {
          bestDistance = distance
          bestIndex = i
        }
      }
      const [cover] = this.#queue.splice(bestIndex, 1)
      this.#queued.delete(cover)
      if (!cover.isConnected || !this.#inLoadZone.has(cover) || this.#mounted.has(cover)) continue
      this.#mount(cover)
    }
  }

  #mount(cover) {
    const previewUrl = cover.dataset.previewSrc
    if (!previewUrl) return
    this.#activeLoads++
    const iframe = document.createElement('iframe')
    iframe.className = 'artifact-cover__preview'
    iframe.setAttribute('sandbox', 'allow-scripts')
    iframe.setAttribute('tabindex', '-1')
    iframe.setAttribute('referrerpolicy', 'no-referrer')
    iframe.setAttribute('title', '')
    iframe.setAttribute('aria-hidden', 'true')
    let settled = false
    const finish = loaded => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (loaded && iframe.isConnected) requestAnimationFrame(() => iframe.setAttribute('data-loaded', ''))
      this.#activeLoads = Math.max(0, this.#activeLoads - 1)
      this.#drain()
    }
    const timer = setTimeout(() => finish(false), PREVIEW_LOAD_TIMEOUT_MS)
    iframe.addEventListener('load', () => finish(true), { once: true })
    iframe.addEventListener('error', () => finish(false), { once: true })
    iframe.src = previewUrl
    cover.append(iframe)
    this.#mounted.set(cover, iframe)
    this.#evictOffscreen()
  }

  #evictOffscreen() {
    if (this.#mounted.size <= MAX_LIVE_PREVIEWS) return
    const center = window.innerHeight / 2
    const candidates = [...this.#mounted.keys()]
      .filter(cover => !this.#inKeepZone.has(cover))
      .map(cover => {
        const rect = cover.getBoundingClientRect()
        return { cover, distance: Math.abs((rect.top + rect.bottom) / 2 - center) }
      })
      .sort((a, b) => b.distance - a.distance)
    for (const { cover } of candidates) {
      if (this.#mounted.size <= MAX_LIVE_PREVIEWS) break
      const iframe = this.#mounted.get(cover)
      iframe?.remove()
      this.#mounted.delete(cover)
    }
  }
}

/**
 * The rest of a long list arrives as the person nears its end: the server renders the next screenful at the "load
 * more" link's address, and its cards join the grid. Without scripts the link is plain paging.
 */
class MoreCards {
  #grid
  #previewPool
  #loading = false
  #nearEnd = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) this.#load() }, { rootMargin: '600px' })

  constructor(grid, previewPool) {
    this.#grid = grid
    this.#previewPool = previewPool
    document.addEventListener('click', event => {
      if (!event.target.closest('[data-load-more]')) return
      event.preventDefault()
      this.#load()
    })
    this.#watch()
  }

  get #link() {
    return document.querySelector('[data-load-more]')
  }

  #watch() {
    this.#nearEnd.disconnect()
    if (this.#link) this.#nearEnd.observe(this.#link)
  }

  async #load() {
    const link = this.#link
    if (!link || this.#loading) return
    this.#loading = true
    link.setAttribute('aria-busy', 'true')
    try {
      const response = await fetch(link.href, { credentials: 'same-origin' })
      if (!response.ok) throw new Error(`home page answered ${response.status}`)
      const nextPage = new DOMParser().parseFromString(await response.text(), 'text/html')
      const cards = [...nextPage.querySelectorAll('[data-artifact-grid] > *')]
      this.#grid.append(...cards)
      renderServerTimes(this.#grid)
      this.#previewPool?.observe(this.#grid)
      const nextLink = nextPage.querySelector('[data-load-more]')
      if (nextLink) link.replaceWith(nextLink)
      else link.closest('.home-more').remove()
    } catch (error) {
      // The link stays, so pressing it tries again or, failing that, pages the plain way.
      link.removeAttribute('aria-busy')
      console.error(new Error('could not load more of the home page', { cause: error }))
    } finally {
      this.#loading = false
      this.#watch()
    }
  }
}

if (homeConfig?.justRemoved) offerUndo(homeConfig.justRemoved)
// Delegated, because more cards and rows arrive after the page loads.
document.addEventListener('click', event => {
  const restoreButton = event.target.closest('[data-restore-artifact]')
  if (restoreButton) restoreFromList(restoreButton)
  const purgeButton = event.target.closest('[data-purge-artifact]')
  if (purgeButton) purgeFromList(purgeButton)
  const viewChoice = event.target.closest('[data-view-choice]')
  if (viewChoice) {
    document.cookie = `oa_home_view=${encodeURIComponent(viewChoice.dataset.viewChoice)}; path=/; max-age=31536000; SameSite=Lax`
  }
})
document.addEventListener('change', event => {
  const navigatingSelect = event.target.closest('select[data-navigate]')
  if (navigatingSelect) location.href = navigatingSelect.value
})
const previewPool = new PreviewPool()
previewPool.observe(document)
const grid = document.querySelector('[data-artifact-grid]')
if (grid) new MoreCards(grid, previewPool)
