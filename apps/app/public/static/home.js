import { api, showBatchFailure, confirmArtifactRemoval, element, icon, m, readJsonData, removalText, removeArtifact, renderServerTimes, restoreArtifact, userMessageOf } from './common.js'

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

function adjustRemovedCount(delta) {
  adjustSidebarCount('[data-removed-count] .xxd-badge', delta)
}

function adjustStarredCount(delta) {
  adjustSidebarCount('[data-starred-count] .xxd-badge', delta)
}

function adjustSidebarCount(selector, delta) {
  for (const badge of document.querySelectorAll(selector)) {
    const remaining = Math.max(0, Number(badge.textContent) + delta)
    badge.textContent = remaining > 0 ? String(remaining) : ''
    badge.title = m.client.home.artifactCount(remaining)
  }
}

function showOneFewerRemoved() {
  adjustRemovedCount(-1)
}

function applyStarButtonState(button, starred) {
  const title = button.dataset.title ?? ''
  const label = starred ? m.home.cardActions.unstar(title) : m.home.cardActions.star(title)
  button.setAttribute('aria-pressed', String(starred))
  button.setAttribute('aria-label', label)
  button.title = label
  button.closest('[data-artifact-card]')?.toggleAttribute('data-starred', starred)
}

async function undoUnstar(artifactId) {
  try {
    await api(`/api/artifacts/${encodeURIComponent(artifactId)}/star`, { method: 'PUT' })
    location.reload()
  } catch (error) {
    Xxd.toast(m.client.home.undoFailed(userMessageOf(error)), { tone: 'danger' })
  }
}

function decrementLoadMoreOffset() {
  const link = document.querySelector('[data-load-more]')
  if (!link) return
  const url = new URL(link.href, location.origin)
  const from = Number(url.searchParams.get('from') ?? '0')
  if (!Number.isSafeInteger(from) || from <= 0) return
  const nextFrom = from - 1
  if (nextFrom > 0) url.searchParams.set('from', String(nextFrom))
  else url.searchParams.delete('from')
  link.setAttribute('href', `${url.pathname}${url.search}`)
}

function decrementVisibleCount() {
  const count = document.querySelector('.home-header .home-count')
  if (!count) return updateSearchResultCount(-1)
  const next = Math.max(0, Number(count.dataset.total) - 1)
  count.dataset.total = String(next)
  count.textContent = m.home.pages(next)
}

function updateSearchResultCount(delta) {
  const resultLine = document.querySelector('.home-result-line')
  if (!resultLine) return
  const search = new URL(location.href).searchParams.get('q')?.trim() ?? ''
  if (search === '') return
  const current = Number(resultLine.dataset.resultCount ?? '0')
  const nextCount = Math.max(0, (Number.isFinite(current) ? current : 0) + delta)
  resultLine.dataset.resultCount = String(nextCount)
  resultLine.textContent = m.home.searchResultCount({ search, count: nextCount })
}

function renderEmptyStarredState() {
  const grid = document.querySelector('[data-artifact-grid]')
  if (!grid) return
  const container = grid.closest('.xxd-table-wrap') ?? grid
  const currentUrl = new URL(location.href)
  const params = currentUrl.searchParams
  const searchText = params.get('q')?.trim() ?? ''
  const isNarrowed = Boolean(params.get('author') || params.has('agent') || params.get('visibility'))
  let iconName = 'Star'
  let title = m.home.empty.filters.starred.title
  let text = m.home.empty.filters.starred.text
  let actionLabel = m.home.empty.viewAll
  let actionHref = '/'
  if (searchText !== '') {
    iconName = 'SearchX'
    title = m.home.empty.searchTitle(searchText)
    text = m.home.empty.searchText
    actionLabel = m.home.empty.clearSearch
    const clearUrl = new URL(currentUrl.href)
    clearUrl.searchParams.delete('q')
    clearUrl.searchParams.delete('from')
    actionHref = `${clearUrl.pathname}${clearUrl.search}`
  } else if (isNarrowed) {
    iconName = 'SearchX'
    title = m.home.empty.narrowedTitle
    text = ''
    actionLabel = m.home.empty.viewAll
    const clearUrl = new URL(currentUrl.href)
    clearUrl.searchParams.delete('author')
    clearUrl.searchParams.delete('agent')
    clearUrl.searchParams.delete('visibility')
    clearUrl.searchParams.delete('from')
    actionHref = `${clearUrl.pathname}${clearUrl.search}`
  }
  const empty = element(
    'section',
    { className: 'xxd-empty' },
    icon(iconName, 24),
    element('h2', { className: 'xxd-empty__title' }, title),
    text ? element('p', { className: 'xxd-empty__text' }, text) : null,
    element('div', { className: 'xxd-empty__actions xxd-cluster' }, element('a', { className: 'xxd-btn', href: actionHref }, actionLabel)),
  )
  container.replaceWith(empty)
  document.querySelector('.home-more')?.remove()
  if (searchText === '' && !isNarrowed) document.querySelector('.home-toolbar')?.remove()
}

async function toggleStarFromHome(starButton) {
  if (starButton.getAttribute('aria-busy') === 'true') return
  const artifactId = starButton.dataset.starArtifact
  const title = starButton.dataset.title ?? ''
  if (!artifactId) return
  const wasStarred = starButton.getAttribute('aria-pressed') === 'true'
  const nextStarred = !wasStarred
  starButton.setAttribute('aria-busy', 'true')
  applyStarButtonState(starButton, nextStarred)
  adjustStarredCount(nextStarred ? 1 : -1)
  try {
    await api(`/api/artifacts/${encodeURIComponent(artifactId)}/star`, { method: nextStarred ? 'PUT' : 'DELETE' })
    if (document.querySelector('[data-starred-count][aria-current="page"]') !== null && !nextStarred) {
      const card = starButton.closest('[data-artifact-card]')
      card?.remove()
      decrementLoadMoreOffset()
      decrementVisibleCount()
      const grid = document.querySelector('[data-artifact-grid]')
      const moreLink = document.querySelector('[data-load-more]')
      if (grid && grid.children.length === 0) {
        if (moreLink) moreLink.click()
        else renderEmptyStarredState()
      }
      Xxd.toast(m.client.home.unstarred(title), {
        tone: 'success',
        action: { label: m.client.home.undo, onClick: () => undoUnstar(artifactId) },
      })
    } else {
      Xxd.toast(nextStarred ? m.client.home.starred(title) : m.client.home.unstarred(title), { tone: 'success' })
    }
  } catch (error) {
    applyStarButtonState(starButton, wasStarred)
    adjustStarredCount(wasStarred ? 1 : -1)
    Xxd.toast(m.client.home.starFailed(userMessageOf(error)), { tone: 'danger' })
  } finally {
    starButton.removeAttribute('aria-busy')
  }
}

async function copyArtifactLink(button) {
  const url = button.dataset.copyArtifactUrl
  if (!url) return
  const absolute = url.startsWith('http://') || url.startsWith('https://') ? url : `${location.origin}${url}`
  button.closest('[popover]')?.hidePopover?.()
  try {
    await navigator.clipboard.writeText(absolute)
    Xxd.toast([m.client.home.linkCopied, button.dataset.audience].filter(Boolean).join(' · '), { tone: 'success' })
  } catch {
    Xxd.toast(m.client.home.copyFailed, { tone: 'danger' })
  }
}

function wireRenameDialog() {
  const dialog = document.getElementById('rename-artifact-dialog')
  const form = document.getElementById('rename-artifact-form')
  const input = document.getElementById('rename-artifact-input')
  if (!dialog || !form || !input) return () => {}
  let targetId = null
  const close = () => Xxd.closeDialog(dialog)
  for (const closer of dialog.querySelectorAll('[data-close-rename]')) closer.addEventListener('click', close)

  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (!targetId) return
    const nextTitle = input.value.trim()
    if (nextTitle === '') {
      Xxd.setFieldError(input, input.dataset.errorRequired)
      input.focus()
      return
    }
    Xxd.setFieldError(input, '')
    const submitButton = form.querySelector('[type="submit"]')
    try {
      const updated = await Xxd.runBusy(submitButton, () =>
        api(`/api/artifacts/${encodeURIComponent(targetId)}`, { method: 'PATCH', body: { title: nextTitle } }),
      )
      const nextUrl = updated.url
      const nextPath = nextUrl ? new URL(nextUrl).pathname : null
      for (const card of document.querySelectorAll(`[data-artifact-card="${CSS.escape(targetId)}"]`)) {
        card.dataset.artifactTitle = updated.title
        const titleEl = card.querySelector('.artifact-card__title, .artifact-list__title')
        if (titleEl) {
          titleEl.textContent = updated.title
          titleEl.title = updated.title
          showSeriesNumber(titleEl)
        }
        if (nextPath) {
          const link = card.querySelector('[data-artifact-link]')
          if (link) link.setAttribute('href', nextPath)
        }
        if (nextUrl) {
          for (const copyBtn of card.querySelectorAll('[data-copy-artifact-url]')) copyBtn.dataset.copyArtifactUrl = nextUrl
        }
        for (const actionBtn of card.querySelectorAll('[data-rename-artifact], [data-remove-artifact], [data-star-artifact]')) actionBtn.dataset.title = updated.title
        const starBtn = card.querySelector('[data-star-artifact]')
        if (starBtn) applyStarButtonState(starBtn, starBtn.getAttribute('aria-pressed') === 'true')
        const moreBtn = card.querySelector('[data-xxd-menu]')
        if (moreBtn) {
          const nextMoreLabel = m.home.cardActions.more(updated.title)
          moreBtn.setAttribute('aria-label', nextMoreLabel)
          moreBtn.title = nextMoreLabel
        }
      }
      close()
      Xxd.toast(m.client.home.renamed(updated.title), { tone: 'success' })
    } catch (error) {
      Xxd.setFieldError(input, error.field === 'title' ? userMessageOf(error) : m.client.home.renameFailed(userMessageOf(error)))
      input.focus()
    }
  })

  return (artifactId, currentTitle) => {
    targetId = artifactId
    input.value = currentTitle
    Xxd.setFieldError(input, '')
    Xxd.openDialog(dialog)
    requestAnimationFrame(() => {
      input.focus()
      input.select()
    })
  }
}

async function removeFromHome(removeButton) {
  const artifactId = removeButton.dataset.removeArtifact
  const title = removeButton.dataset.title ?? ''
  const takesDown = 'takesDown' in removeButton.dataset
  removeButton.closest('[popover]')?.hidePopover?.()
  if (!(await confirmArtifactRemoval(title, takesDown))) return
  try {
    await removeArtifact(artifactId)
    const card = document.querySelector(`[data-artifact-card="${CSS.escape(artifactId)}"]`)
    if (card?.hasAttribute('data-starred')) adjustStarredCount(-1)
    card?.remove()
    decrementLoadMoreOffset()
    adjustRemovedCount(1)
    decrementVisibleCount()
    Xxd.toast(removalText(takesDown).done(title), {
      tone: 'success',
      action: { label: m.client.home.undo, onClick: () => undoRemoval({ artifactId, title, removedAsAdmin: takesDown }) },
    })
  } catch (error) {
    Xxd.toast(removalText(takesDown).failed(userMessageOf(error)), { tone: 'danger' })
  }
}

function wireRemovedBatchBar() {
  const table = document.getElementById('removed-table')
  const selectAll = document.getElementById('removed-select-all')
  const batchBar = document.getElementById('removed-batch-bar')
  if (!table || !batchBar) return () => {}
  const countEl = batchBar.querySelector('[data-removed-batch-count]')
  const batchRestoreBtn = batchBar.querySelector('[data-batch-restore-removed]')
  const batchPurgeBtn = batchBar.querySelector('[data-batch-purge-removed]')
  const batchClearBtn = batchBar.querySelector('[data-removed-batch-clear]')
  const allBoxes = () => [...table.querySelectorAll('[data-removed-select]')]
  const checkedBoxes = () => [...table.querySelectorAll('[data-removed-select]:checked')]

  const sync = () => {
    const all = allBoxes()
    const checked = checkedBoxes()
    if (selectAll) {
      selectAll.checked = all.length > 0 && checked.length === all.length
      selectAll.indeterminate = checked.length > 0 && checked.length < all.length
    }
    batchBar.hidden = checked.length === 0
    if (countEl) countEl.textContent = m.client.home.selectedCount(checked.length)
  }

  selectAll?.addEventListener('change', () => {
    for (const box of allBoxes()) box.checked = selectAll.checked
    sync()
  })
  table.addEventListener('change', event => {
    if (event.target.closest('[data-removed-select]')) sync()
  })
  batchClearBtn?.addEventListener('click', () => {
    for (const box of allBoxes()) box.checked = false
    sync()
  })
  batchRestoreBtn?.addEventListener('click', async () => {
    const targets = checkedBoxes()
    if (targets.length === 0) return
    let succeeded = 0
    let failed = 0
    await Xxd.runBusy(batchRestoreBtn, async () => {
      for (const box of targets) {
        try {
          await restoreArtifact(box.dataset.removedSelect)
          box.closest('tr')?.remove()
          showOneFewerRemoved()
          succeeded++
        } catch (error) {
          showBatchFailure(box, error)
          failed++
        }
      }
    })
    sync()
    if (failed === 0) Xxd.toast(m.client.home.batchRestored(succeeded), { tone: 'success' })
    else Xxd.toast(m.client.home.batchPartial({ succeeded, failed }), { tone: 'warning' })
  })
  batchPurgeBtn?.addEventListener('click', async () => {
    const targets = checkedBoxes()
    if (targets.length === 0) return
    const confirmed = await Xxd.confirmDialog({
      title: m.client.home.batchPurgeTitle(targets.length),
      message: m.client.home.batchPurgeMessage,
      confirmLabel: m.client.home.batchPurgeConfirm,
      cancelLabel: m.client.dialog.cancel,
      closeLabel: m.client.dialog.close,
      tone: 'danger',
    })
    if (!confirmed) return
    let succeeded = 0
    let failed = 0
    await Xxd.runBusy(batchPurgeBtn, async () => {
      for (const box of targets) {
        try {
          await api(`/api/artifacts/${encodeURIComponent(box.dataset.removedSelect)}/purge`, { method: 'POST' })
          box.closest('tr')?.remove()
          showOneFewerRemoved()
          succeeded++
        } catch (error) {
          showBatchFailure(box, error)
          failed++
        }
      }
    })
    sync()
    if (failed === 0) Xxd.toast(m.client.home.batchPurged(succeeded), { tone: 'success' })
    else Xxd.toast(m.client.home.batchPartial({ succeeded, failed }), { tone: 'warning' })
  })
  return sync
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
      const existingIds = new Set([...this.#grid.querySelectorAll('[data-artifact-card]')].map(card => card.dataset.artifactCard))
      const cards = [...nextPage.querySelectorAll('[data-artifact-grid] > *')].filter(card => !card.dataset?.artifactCard || !existingIds.has(card.dataset.artifactCard))
      this.#grid.append(...cards)
      for (const card of cards) observeTitles(card)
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

function wireTemplatesDialog() {
  const dialog = document.getElementById('templates-dialog')
  const frame = document.getElementById('templates-dialog-frame')
  if (!dialog || !frame) return () => {}
  const themeButtons = [...dialog.querySelectorAll('[data-modal-template-theme]')]
  let activeTheme = 'light'
  const syncTheme = theme => {
    if (theme !== 'light' && theme !== 'dark') return
    activeTheme = theme
    for (const button of themeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.modalTemplateTheme === activeTheme))
    }
    const base = frame.dataset.previewBase
    if (base) frame.src = `${base}?theme=${activeTheme}`
  }
  const close = () => Xxd.closeDialog(dialog)
  for (const closer of dialog.querySelectorAll('[data-close-templates]')) closer.addEventListener('click', close)
  for (const button of themeButtons) {
    button.addEventListener('click', () => syncTheme(button.dataset.modalTemplateTheme))
  }
  return () => {
    if (!frame.getAttribute('src')) syncTheme(activeTheme)
    Xxd.openDialog(dialog)
  }
}

async function copyTemplatePrompt(text) {
  try {
    await navigator.clipboard.writeText(text)
    Xxd.toast(m.client.home.templatePromptCopied, { tone: 'success' })
  } catch {
    Xxd.toast(m.client.home.templatePromptCopyFailed, { tone: 'danger' })
  }
}

if (homeConfig?.justRemoved) offerUndo(homeConfig.justRemoved)
const openRenameDialog = wireRenameDialog()
const openTemplatesDialog = wireTemplatesDialog()
const syncRemovedBatch = wireRemovedBatchBar()
// Delegated, because more cards and rows arrive after the page loads.
document.addEventListener('click', event => {
  const openTemplatesBtn = event.target.closest('[data-open-templates]')
  if (openTemplatesBtn) {
    event.preventDefault()
    openTemplatesDialog()
    return
  }
  const copyPromptBtn = event.target.closest('[data-copy-template-prompt]')
  if (copyPromptBtn) {
    event.preventDefault()
    copyTemplatePrompt(copyPromptBtn.dataset.copyTemplatePrompt ?? '')
    return
  }
  const starButton = event.target.closest('[data-star-artifact]')
  if (starButton) {
    event.preventDefault()
    event.stopPropagation()
    toggleStarFromHome(starButton)
    return
  }
  const copyButton = event.target.closest('[data-copy-artifact-url]')
  if (copyButton) {
    event.preventDefault()
    event.stopPropagation()
    copyArtifactLink(copyButton)
    return
  }
  const renameButton = event.target.closest('[data-rename-artifact]')
  if (renameButton) {
    event.preventDefault()
    event.stopPropagation()
    renameButton.closest('[popover]')?.hidePopover?.()
    openRenameDialog(renameButton.dataset.renameArtifact, renameButton.dataset.title ?? '')
    return
  }
  const removeButton = event.target.closest('[data-remove-artifact]')
  if (removeButton) {
    event.preventDefault()
    event.stopPropagation()
    removeFromHome(removeButton)
    return
  }
  const restoreButton = event.target.closest('[data-restore-artifact]')
  if (restoreButton) restoreFromList(restoreButton).then(syncRemovedBatch)
  const purgeButton = event.target.closest('[data-purge-artifact]')
  if (purgeButton) purgeFromList(purgeButton).then(syncRemovedBatch)
  const viewChoice = event.target.closest('[data-view-choice]')
  if (viewChoice) {
    document.cookie = `oa_home_view=${encodeURIComponent(viewChoice.dataset.viewChoice)}; path=/; max-age=31536000; SameSite=Lax`
  }
})
document.addEventListener('change', event => {
  const navigatingSelect = event.target.closest('select[data-navigate]')
  if (navigatingSelect) location.href = navigatingSelect.value
})
// When clamping hides a trailing series number or date, repeat it beside the version.
function showSeriesNumber(title) {
  const meta = title.closest('.artifact-card')?.querySelector('.artifact-card__when')
  if (!meta) return
  meta.querySelector('[data-series]')?.remove()
  if (title.scrollHeight <= title.clientHeight) return
  const suffix = title.title.match(/(?:#|v)?\d+(?:[-./]\d+){0,2}\s*$/i)?.[0]
  if (suffix) meta.prepend(element('span', { 'data-series': '', 'aria-hidden': true }, suffix))
}

const titles = new ResizeObserver(entries => {
  for (const { target } of entries) showSeriesNumber(target)
})
function observeTitles(root) {
  for (const title of root.querySelectorAll('.artifact-card__title')) titles.observe(title)
}
observeTitles(document)
const previewPool = new PreviewPool()
previewPool.observe(document)
const grid = document.querySelector('[data-artifact-grid]')
if (grid) new MoreCards(grid, previewPool)
