import type { Messages } from '../i18n/messages.ts'
import { ArtifactPath, ArtifactRemoval, type ArtifactVisibility, type CommentThread, type DeletedWorkspace } from '@open-artifact/core'
import type { OpenedArtifact } from '../access/artifact-gate.ts'
import type { Identity } from '../auth/request-identity.ts'
import { ArtifactLabels } from './artifact-labels.ts'
import { formatBytes } from './format-bytes.ts'
import { html, SafeHtml } from './html.ts'
import { type IconName, PageShell } from './page-shell.ts'

const ARTIFACT_FILTERS = ['all', 'starred', 'mine', 'shared', 'removed'] as const
const WAITING_FILTERS = ['waiting_for_me', 'waiting_for_my_agent'] as const
export const HOME_FILTERS = [...ARTIFACT_FILTERS, ...WAITING_FILTERS] as const
export type HomeFilter = (typeof HOME_FILTERS)[number]

export const HOME_SORTS = ['starred', 'updated', 'title', 'comments'] as const
export type HomeSort = (typeof HOME_SORTS)[number]
export const HOME_VIEWS = ['grid', 'list'] as const
export type HomeView = (typeof HOME_VIEWS)[number]
export const HOME_VISIBILITIES = ['workspace', 'private', 'specified', 'public_link'] as const satisfies readonly ArtifactVisibility[]
/** Cards on the page at first, and how many more each further load brings. */
export const HOME_PAGE_SIZE = 24
export const REMOVED_PAGE_SIZE = 30

export interface HomeQuery {
  filter: HomeFilter
  author: string | null
  agent: string | null
  visibility: ArtifactVisibility | null
  sort: HomeSort
  search: string
  view: HomeView
  /** How many matching artifacts come before the first card shown. */
  from: number
  /** 1-based page number for paginated trash view (`?filter=removed&page=...`). */
  page?: number
}

/** One screenful of a listing: the cards to show, how many match in all, and where the next screenful starts. */
export interface HomeListingPage {
  artifacts: OpenedArtifact[]
  total: number
  nextFrom: number | null
}

/**
 * The artifacts the home page shows for one query, and the counts its side navigation needs. 最近删除 holds the
 * removed artifacts the person may restore; 与我共享 and 星标 follow the person across workspaces; every other filter
 * holds the current workspace's artifacts they can view.
 */
export class HomeListing {
  readonly #visibleArtifacts: OpenedArtifact[]
  readonly #restorableArtifacts: OpenedArtifact[]
  readonly #identity: Identity
  readonly #openThreadsByArtifact: Map<string, CommentThread[]>
  readonly #sharedArtifacts: OpenedArtifact[]
  readonly #starredArtifacts: OpenedArtifact[]
  readonly #starredIds: Set<string>

  constructor(
    workspaceArtifacts: OpenedArtifact[],
    identity: Identity,
    openThreads: CommentThread[],
    sharedArtifacts: OpenedArtifact[],
    starredArtifacts: { artifact: OpenedArtifact; starredAt: number }[] = [],
  ) {
    this.#visibleArtifacts = workspaceArtifacts.filter(openedArtifact => openedArtifact.permissions.canView)
    this.#restorableArtifacts = workspaceArtifacts.filter(openedArtifact => openedArtifact.permissions.canRestore)
    this.#identity = identity
    this.#openThreadsByArtifact = new Map()
    for (const thread of openThreads) this.#openThreadsByArtifact.set(thread.root.artifactId, [...this.#openThreadsOf(thread.root.artifactId), thread])
    this.#sharedArtifacts = sharedArtifacts
    this.#starredArtifacts = starredArtifacts.map(entry => entry.artifact)
    this.#starredIds = new Set(this.#starredArtifacts.map(({ summary }) => summary.artifactId))
  }

  isStarred(artifactId: string): boolean {
    return this.#starredIds.has(artifactId)
  }

  unresolvedCount(artifactId: string): number {
    return this.#openThreadsOf(artifactId).length
  }

  forAgentCount(artifactId: string): number {
    return this.#openThreadsOf(artifactId).filter(thread => thread.root.forAgent).length
  }

  countFor(filter: HomeFilter): number {
    return this.#scopedArtifacts(filter).length
  }

  /** The artifact just removed on the viewer page, when the person may still restore it. */
  restorable(artifactId: string | null): OpenedArtifact | null {
    return this.#restorableArtifacts.find(openedArtifact => openedArtifact.summary.artifactId === artifactId) ?? null
  }

  /** Everyone named on the page: authors, and who removed what. */
  peopleIds(): (string | null)[] {
    return [...this.#visibleArtifacts, ...this.#restorableArtifacts, ...this.#sharedArtifacts, ...this.#starredArtifacts].flatMap(({ summary }) => [
      summary.authorId,
      summary.removal?.removedBy ?? null,
    ])
  }

  /** Counts per publishing source within the active sidebar filter. */
  agentCounts(filter: HomeFilter = 'all'): { agent: string; count: number }[] {
    const countByAgent = new Map<string, number>()
    for (const { summary } of this.#scopedArtifacts(filter)) {
      const agent = HomeListing.sourceOf(summary.publishedVia)
      countByAgent.set(agent, (countByAgent.get(agent) ?? 0) + 1)
    }
    return [...countByAgent].map(([agent, count]) => ({ agent, count })).sort((left, right) => right.count - left.count)
  }

  /** Counts per author within the active sidebar filter. */
  authorCounts(filter: HomeFilter, authorNames: Map<string, string>, locale: string): { authorId: string; name: string; count: number }[] {
    const countByAuthor = new Map<string, number>()
    for (const { summary } of this.#scopedArtifacts(filter)) {
      countByAuthor.set(summary.authorId, (countByAuthor.get(summary.authorId) ?? 0) + 1)
    }
    return [...countByAuthor]
      .map(([authorId, count]) => ({ authorId, name: authorNames.get(authorId) ?? authorId, count }))
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, locale))
  }

  /**
   * The source a listing filters by, in the address as `?agent=`: the agent's client name, or the empty string for
   * the web page, which no agent can be called. The address stays the same whatever language the page is in.
   */
  static sourceOf(publishedVia: string | null): string {
    return publishedVia ?? ''
  }

  static sourceLabel(m: Messages, source: string): string {
    return ArtifactLabels.publishedVia(m, source === '' ? null : source)
  }

  /** A search matches the title, the author's name or the source, ignoring case. The list comes most recently updated first. */
  matching(m: Messages, query: HomeQuery, authorNames: Map<string, string>): OpenedArtifact[] {
    const searchText = query.search.trim().toLowerCase()
    const matches = this.#scopedArtifacts(query.filter).filter(openedArtifact => {
      const { summary } = openedArtifact
      const matchesAuthor = query.author === null || summary.authorId === query.author
      const matchesAgent = query.agent === null || HomeListing.sourceOf(summary.publishedVia) === query.agent
      const matchesVisibility = query.visibility === null || summary.sharing.visibility === query.visibility
      const searchedFields = [
        summary.title,
        authorNames.get(summary.authorId) ?? '',
        summary.removal ? (authorNames.get(summary.removal.removedBy) ?? '') : '',
        ArtifactLabels.publishedVia(m, summary.publishedVia),
      ]
      const matchesSearch = searchText === '' || searchedFields.some(field => field.toLowerCase().includes(searchText))
      return matchesAuthor && matchesAgent && matchesVisibility && matchesSearch
    })
    switch (query.sort) {
      case 'starred':
        return matches
      case 'updated':
        return query.filter === 'starred' ? [...matches].sort((left, right) => right.summary.updatedAt - left.summary.updatedAt) : matches
      case 'title':
        return [...matches].sort((left, right) => left.summary.title.localeCompare(right.summary.title, m.meta.lang))
      case 'comments':
        return [...matches].sort((left, right) => this.unresolvedCount(right.summary.artifactId) - this.unresolvedCount(left.summary.artifactId))
    }
  }

  page(m: Messages, query: HomeQuery, authorNames: Map<string, string>): HomeListingPage {
    const matches = this.matching(m, query, authorNames)
    const end = query.from + HOME_PAGE_SIZE
    return { artifacts: matches.slice(query.from, end), total: matches.length, nextFrom: end < matches.length ? end : null }
  }

  /** How many artifacts of the current sidebar filter each visibility holds, for the filter that narrows by it. */
  visibilityCounts(filter: HomeFilter = 'all'): Map<ArtifactVisibility, number> {
    const counts = new Map<ArtifactVisibility, number>()
    for (const { summary } of this.#scopedArtifacts(filter)) counts.set(summary.sharing.visibility, (counts.get(summary.sharing.visibility) ?? 0) + 1)
    return counts
  }

  #scopedArtifacts(filter: HomeFilter): OpenedArtifact[] {
    return this.#artifactsFor(filter).filter(openedArtifact => this.#matchesFilter(openedArtifact, filter))
  }

  /** The workspaces of shared or starred artifacts outside the current one, whose cards name where they come from. */
  otherWorkspaceIds(): string[] {
    const currentWorkspaceId = this.#identity.membership.workspace.workspaceId
    return [...new Set([...this.#sharedArtifacts, ...this.#starredArtifacts].map(({ summary }) => summary.workspaceId))].filter(
      workspaceId => workspaceId !== currentWorkspaceId,
    )
  }

  #artifactsFor(filter: HomeFilter): OpenedArtifact[] {
    switch (filter) {
      case 'removed':
        return this.#restorableArtifacts
      case 'shared':
        return this.#sharedArtifacts
      case 'starred':
        return this.#starredArtifacts
      default:
        return this.#visibleArtifacts
    }
  }

  #matchesFilter(openedArtifact: OpenedArtifact, filter: HomeFilter): boolean {
    switch (filter) {
      case 'all':
        return true
      case 'starred':
        return true
      case 'mine':
        return openedArtifact.summary.authorId === this.#identity.userId
      case 'shared':
        return true
      case 'waiting_for_me':
        return this.#openThreadsOf(openedArtifact.summary.artifactId).some(thread => thread.isWaitingFor(this.#identity.userId, openedArtifact.summary.authorId))
      case 'waiting_for_my_agent':
        return this.#openThreadsOf(openedArtifact.summary.artifactId).some(thread => thread.isWaitingForAgentOf(this.#identity.userId, openedArtifact.summary.authorId))
      case 'removed':
        return openedArtifact.summary.removal !== null
    }
  }

  #openThreadsOf(artifactId: string): CommentThread[] {
    return this.#openThreadsByArtifact.get(artifactId) ?? []
  }
}

export interface HomeModel {
  m: Messages
  identity: Identity
  listing: HomeListing
  query: HomeQuery
  /** The screenful of cards this page shows. */
  page: HomeListingPage
  authorNames: Map<string, string>
  /** The deleted workspaces the person may restore as their admin. */
  deletedWorkspaces: DeletedWorkspace[]
  /** Names of the workspaces, other than the current one, that shared artifacts come from. */
  workspaceNames: Map<string, string>
  /** Signed preview addresses of the cards on this page (for live iframe fallback). */
  previewUrls: Map<string, string>
  /** Signed optional static cover image URLs (cards with `_cover.*` render `<img>` with 0 iframes). */
  coverUrls?: Map<string, string>
  /** Per-artifact total file bytes across all versions (loaded for Recently deleted). */
  fileBytes?: Map<string, number>
  /** Origin for building copyable absolute links in quick actions. */
  appOrigin?: string
  /** Removed on the viewer page a moment ago; the page offers to undo it. */
  justRemoved: OpenedArtifact | null
  usercontentOrigin: string
  now: number
}

const FILTER_ICONS: Record<HomeFilter, IconName> = {
  all: 'LayoutGrid',
  starred: 'Star',
  mine: 'UserRound',
  shared: 'Users',
  removed: 'Trash2',
  waiting_for_me: 'MessageSquareText',
  waiting_for_my_agent: 'Bot',
}

interface EmptyState {
  icon: IconName
  title: string
  text: string
  actions: { label: string; href: string; primary: boolean }[]
  /** How a new workspace gets going, shown as numbered cards under the text. */
  steps?: readonly string[]
}

const SHARING_ICONS = { private: 'Lock', specified: 'UserRound', public_link: 'Globe' } as const satisfies Record<Exclude<ArtifactVisibility, 'workspace'>, IconName>

export class HomePage {
  static render(model: HomeModel): Response {
    const topBarMiddle = html`${PageShell.workspaceSwitcher(model.m, model.identity, model.deletedWorkspaces, model.now)}${PageShell.searchButton(model.m, model.query.search)}<a class="xxd-btn app-topbar__action" data-variant="ghost" data-size="sm" href="/settings/agents">${PageShell.icon('Bot')}${model.m.home.connectAgents}</a>`
    const main = model.query.filter === 'removed' ? HomePage.#removedSection(model.listing.matching(model.m, model.query, model.authorNames), model) : HomePage.#artifactsSection(model)
    const renameDialog = model.query.filter === 'removed' ? '' : HomePage.#renameDialog(model.m)
    const body = html`${PageShell.topBar(model.m, model.identity, topBarMiddle)}${PageShell.withSidebar(HomePage.#sidebar(model), main)}
${renameDialog}
${HomePage.#templatesDialog(model.m)}
${PageShell.jsonData('home-config', { justRemoved: HomePage.#justRemovedJson(model.justRemoved) })}`
    return PageShell.render({ m: model.m, title: 'Open Artifact', body, scripts: ['common.js', 'home.js'], frameOrigin: model.usercontentOrigin, allowSelfFrame: true })
  }

  static #renameDialog(m: Messages): SafeHtml {
    const words = m.home.cardActions
    return html`<dialog class="xxd-dialog" id="rename-artifact-dialog" aria-labelledby="rename-artifact-title">
  <form id="rename-artifact-form" novalidate>
    <div class="xxd-dialog__head">
      <h2 class="xxd-dialog__title" id="rename-artifact-title">${words.renameTitle}</h2>
      <button type="button" class="xxd-btn" data-variant="ghost" data-icon-only data-size="sm" data-close-rename aria-label="${m.client.dialog.close}">${PageShell.icon('X', 16)}</button>
    </div>
    <div class="xxd-dialog__body">
      <div class="xxd-field">
        <label class="xxd-label" for="rename-artifact-input">${words.renameLabel}</label>
        <input class="xxd-input" id="rename-artifact-input" name="title" maxlength="200" required data-error-required="${words.renameRequired}">
      </div>
    </div>
    <div class="xxd-dialog__actions">
      <button type="button" class="xxd-btn" data-close-rename>${m.client.dialog.cancel}</button>
      <button type="submit" class="xxd-btn" data-variant="primary">${words.renameSave}</button>
    </div>
  </form>
</dialog>`
  }

  static #templatesDialog(m: Messages): SafeHtml {
    const t = m.home.templates
    return html`<dialog class="xxd-dialog templates-dialog" id="templates-dialog" aria-labelledby="templates-dialog-title">
  <div class="xxd-dialog__head">
    <h2 class="xxd-dialog__title" id="templates-dialog-title">${t.dialogTitle}</h2>
    <button type="button" class="xxd-btn" data-variant="ghost" data-icon-only data-size="sm" data-close-templates aria-label="${m.client.dialog.close}">${PageShell.icon('X', 16)}</button>
  </div>
  <div class="xxd-dialog__body templates-dialog__body">
    <p class="xxd-text templates-dialog__desc" data-variant="secondary">${t.dialogDesc}</p>
    <div class="templates-dialog__card">
      <div class="templates-dialog__card-head">
        <div class="templates-dialog__meta">
          <div class="templates-dialog__badges">
            <span class="xxd-badge xxd-mono" data-size="sm">docs-guide@v1</span>
            <span class="xxd-badge" data-size="sm">${t.copyOnCreateBadge}</span>
          </div>
          <h3 class="templates-dialog__name">${t.docsGuideName}</h3>
          <p class="xxd-text templates-dialog__summary" data-variant="secondary">${t.docsGuideSummary}</p>
        </div>
        <div class="templates-dialog__controls">
          <div class="xxd-btn-group template-theme-switch" role="group" aria-label="${t.themeToggleLabel}">
            <button type="button" class="xxd-btn" data-variant="ghost" data-size="xs" data-modal-template-theme="light" aria-pressed="true">${t.lightPreview}</button>
            <button type="button" class="xxd-btn" data-variant="ghost" data-size="xs" data-modal-template-theme="dark" aria-pressed="false">${t.darkPreview}</button>
          </div>
        </div>
      </div>
      <div class="templates-dialog__preview">
        <iframe
          class="templates-dialog__frame"
          id="templates-dialog-frame"
          data-preview-base="/templates/docs-guide-v1/sandbox/"
          title="${t.previewFrameTitle}"
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
          referrerpolicy="no-referrer"
        ></iframe>
      </div>
      <div class="templates-dialog__prompt-wrap">
        <span class="templates-dialog__prompt-label">${t.promptLabel}</span>
        <pre class="templates-dialog__prompt"><code>${t.promptText}</code></pre>
      </div>
    </div>
  </div>
  <div class="xxd-dialog__actions templates-dialog__actions">
    <a class="xxd-btn" href="/templates/docs-guide-v1" target="_blank" rel="noopener">${PageShell.icon('ExternalLink', 14)}<span>${t.openFullPreview}</span></a>
    <button type="button" class="xxd-btn" data-variant="primary" data-copy-template-prompt="${t.promptText}">${PageShell.icon('Copy', 14)}<span>${t.copyPrompt}</span></button>
  </div>
</dialog>`
  }

  static #artifactsSection(model: HomeModel): SafeHtml {
    const { m, query, page } = model
    const isNarrowed = query.author !== null || query.agent !== null || query.visibility !== null || query.search.trim() !== ''
    const hasCards = page.total > 0
    const scope = query.filter === 'shared' || query.filter === 'starred' ? m.home.across : model.identity.membership.workspace.name
    return html`${model.identity.hasChosenName || !hasCards ? '' : HomePage.#nameNudge(m, model.identity)}<header class="xxd-page-header home-header">
  <div class="xxd-page-header__row">
    <h1 class="xxd-page-header__title">${query.search.trim() !== '' ? m.home.headingSearch : query.filter === 'all' ? m.home.headingAll : m.home.filters[query.filter]}<span class="home-scope">${scope}${query.search.trim() === '' ? html` · <span class="home-count" data-total="${page.total}">${m.home.pages(page.total)}</span>` : ''}</span></h1>
    <div class="xxd-page-header__actions">
      <button type="button" class="xxd-btn" data-size="sm" data-open-templates>${PageShell.icon('Columns2', 14)}<span>${m.home.templates.button}</span></button>
    </div>
  </div>
  <p class="xxd-page-header__desc">${m.home.filterDescriptions[query.filter]}</p>
</header>
${hasCards || isNarrowed ? HomePage.#toolbar(model) : ''}
${query.search.trim() !== '' ? HomePage.#resultLine(m, page.total, query) : ''}
${hasCards ? (query.view === 'list' ? HomePage.#list(model) : HomePage.#grid(model)) : HomePage.#emptyState(HomePage.#emptyStateOf(m, query, model.identity))}`
  }

  /**
   * Compact unified filter bar: inline quick filter, pill popover menus whose counts follow the current sidebar view
   * (with inline clear × instead of duplicate tags), quiet sort select, and Grid/List view switch.
   */
  static #toolbar(model: HomeModel): SafeHtml {
    const { m, query, listing, authorNames } = model
    const tools = m.home.toolbar
    const pathWith = (change: Partial<HomeQuery>) => HomePage.#homePath({ ...query, from: 0, ...change })
    const compactFilters: SafeHtml[] = []
    const filterPill = (
      id: string,
      label: string,
      selectedLabel: string | null,
      clearPath: string,
      allLabel: string,
      items: { label: string; count: number; path: string; selected: boolean }[],
    ) => {
      const menuId = `home-filter-${id}`
      const menuItems = html`<a class="xxd-menu__item home-pill__item" role="menuitemradio" aria-checked="${String(selectedLabel === null)}" href="${clearPath}"><span>${allLabel}</span></a>
        ${items.map(item => html`<a class="xxd-menu__item home-pill__item" role="menuitemradio" aria-checked="${String(item.selected)}" href="${item.path}"><span>${item.label}</span><span class="home-pill__count">${String(item.count)}</span></a>`)}`
      compactFilters.push(html`<div class="xxd-menu__label">${label}</div>${menuItems}`)
      const trigger =
        selectedLabel !== null
          ? html`<span class="home-pill home-pill--active" data-filter-pill="${id}"><button type="button" class="home-pill__trigger" data-xxd-menu="${menuId}">${tools.selected({ label, value: selectedLabel })}</button><a class="home-pill__clear" href="${clearPath}" aria-label="${tools.clear(selectedLabel)}">${PageShell.icon('X', 14)}</a></span>`
          : html`<button type="button" class="home-pill" data-filter-pill="${id}" data-xxd-menu="${menuId}"><span>${label}</span>${PageShell.icon('ChevronDown', 14)}</button>`
      return html`${trigger}<div class="xxd-menu home-pill__menu" id="${menuId}" role="menu" popover>${menuItems}</div>`
    }

    const authorCounts = query.filter === 'mine' ? [] : listing.authorCounts(query.filter, authorNames, m.meta.lang)
    const selectedAuthorName = query.author === null ? null : (authorNames.get(query.author) ?? query.author)
    const authorPill =
      query.filter !== 'mine' && (authorCounts.length > 1 || query.author !== null)
        ? filterPill(
            'author',
            tools.author,
            selectedAuthorName,
            pathWith({ author: null }),
            tools.allAuthors,
            authorCounts.map(({ authorId, name, count }) => ({ label: name, count, path: pathWith({ author: authorId }), selected: query.author === authorId })),
          )
        : ''

    const agentCounts = listing.agentCounts(query.filter)
    const selectedSourceLabel = query.agent === null ? null : HomeListing.sourceLabel(m, query.agent)
    const sourcePill =
      agentCounts.length > 1 || query.agent !== null
        ? filterPill(
            'source',
            tools.source,
            selectedSourceLabel,
            pathWith({ agent: null }),
            tools.allSources,
            agentCounts.map(({ agent, count }) => ({ label: HomeListing.sourceLabel(m, agent), count, path: pathWith({ agent }), selected: query.agent === agent })),
          )
        : ''

    const visibilityCounts = listing.visibilityCounts(query.filter)
    const selectedVisibilityLabel = query.visibility === null ? null : ArtifactLabels.visibility(m, query.visibility)
    const visibilityPill =
      visibilityCounts.size > 1 || query.visibility !== null
        ? filterPill(
            'visibility',
            tools.visibility,
            selectedVisibilityLabel,
            pathWith({ visibility: null }),
            tools.allVisibilities,
            HOME_VISIBILITIES.filter(visibility => visibilityCounts.has(visibility) || query.visibility === visibility).map(visibility => ({
              label: ArtifactLabels.visibility(m, visibility),
              count: visibilityCounts.get(visibility) ?? 0,
              path: pathWith({ visibility }),
              selected: query.visibility === visibility,
            })),
          )
        : ''

    const count = [query.author, query.agent, query.visibility].filter(value => value !== null).length
    const localSearch = m.home.filterPages(listing.countFor(query.filter))
    const hasActiveFilter = query.author !== null || query.agent !== null || query.visibility !== null || query.search.trim() !== ''
    const resetLink = hasActiveFilter
      ? html`<a class="home-toolbar__reset" href="${pathWith({ author: null, agent: null, visibility: null, search: '' })}">${tools.resetAll}</a>`
      : ''

    const availableSorts = query.filter === 'starred' ? HOME_SORTS : HOME_SORTS.filter(sortBy => sortBy !== 'starred')
    const defaultSort: HomeSort = query.filter === 'starred' ? 'starred' : 'updated'
    const sortOptions = availableSorts.map(sortBy => html`<option value="${pathWith({ sort: sortBy })}" ${query.sort === sortBy ? new SafeHtml('selected') : ''}>${tools.sorts[sortBy]}</option>`)
    const sort = html`<label class="xxd-select home-toolbar__sort" data-size="sm" data-variant="bare"><span class="xxd-sr-only">${tools.sort}</span><select data-navigate data-toolbar="sort">${sortOptions}</select></label>`

    const viewSwitch = html`<div class="home-view-switch" role="group" aria-label="${tools.viewLabel}">
      <a class="home-view-switch__btn" href="${pathWith({ view: 'grid' })}" ${query.view === 'grid' ? html`aria-current="true"` : ''} data-view-choice="grid" title="${tools.views.grid}" aria-label="${tools.views.grid}">${PageShell.icon('LayoutGrid', 14)}<span>${tools.views.grid}</span></a>
      <a class="home-view-switch__btn" href="${pathWith({ view: 'list' })}" ${query.view === 'list' ? html`aria-current="true"` : ''} data-view-choice="list" title="${tools.views.list}" aria-label="${tools.views.list}">${PageShell.icon('List', 14)}<span>${tools.views.list}</span></a>
    </div>`

    return html`<div class="home-toolbar" role="group" aria-label="${tools.label}">
  <form class="home-toolbar__search" action="/" method="get">
    ${query.filter !== 'all' ? html`<input type="hidden" name="filter" value="${query.filter}">` : ''}
    ${query.author !== null ? html`<input type="hidden" name="author" value="${query.author}">` : ''}
    ${query.agent !== null ? html`<input type="hidden" name="agent" value="${query.agent}">` : ''}
    ${query.visibility !== null ? html`<input type="hidden" name="visibility" value="${query.visibility}">` : ''}
    ${query.sort !== defaultSort ? html`<input type="hidden" name="sort" value="${query.sort}">` : ''}
    ${query.view !== 'grid' ? html`<input type="hidden" name="view" value="${query.view}">` : ''}
    ${PageShell.icon('Funnel', 14)}
    <input class="home-toolbar__search-input" type="search" name="q" value="${query.search}" placeholder="${localSearch}" aria-label="${localSearch}">
    ${query.search.trim() !== '' ? html`<a class="home-toolbar__search-clear" href="${pathWith({ search: '' })}" aria-label="${tools.clearSearch}">${PageShell.icon('X', 14)}</a>` : ''}
  </form>
  ${compactFilters.length ? html`<button type="button" class="home-pill home-compact" data-xxd-menu="home-filters" aria-label="${tools.label}">${PageShell.icon('Funnel', 14)}<span>${m.home.filter}</span>${count || ''}</button><div class="xxd-menu home-pill__menu" id="home-filters" role="menu" popover>${compactFilters}</div>` : ''}
  <div class="home-toolbar__pills" data-active="${String(count > 0)}">${authorPill}${sourcePill}${visibilityPill}${resetLink}</div>
  <div class="home-toolbar__end">${sort}${viewSwitch}</div>
</div>`
  }

  static #nameNudge(m: Messages, identity: Identity): SafeHtml {
    return html`<a class="home-name-nudge" href="/settings/profile">${PageShell.avatar(identity.name, { size: 'sm' })}<b>${m.home.nameNudge.title}</b><span>${m.home.nameNudge.text(identity.name)}</span>${PageShell.icon('ArrowRight', 14)}</a>`
  }

  // Said in a live region, so a screen reader hears the count change as the search narrows.
  static #resultLine(m: Messages, shownCount: number, query: HomeQuery): SafeHtml {
    const searchText = query.search.trim()
    const line = searchText === '' ? m.home.resultCount(shownCount) : m.home.searchResultCount({ search: searchText, count: shownCount })
    return html`<p class="xxd-text home-result-line" data-variant="secondary" data-result-count="${String(shownCount)}" role="status">${line}</p>`
  }

  // Removed artifacts have no page to open; the workbench offers search, pagination, per-item size, and batch restore/purge.
  static #removedSection(removedArtifacts: OpenedArtifact[], model: HomeModel): SafeHtml {
    const { m, query } = model
    const table = m.home.removedTable
    const totalAll = model.listing.countFor('removed')
    const searchText = query.search.trim()
    const total = removedArtifacts.length
    const totalPages = Math.max(1, Math.ceil(total / REMOVED_PAGE_SIZE))
    const currentPage = Math.min(Math.max(1, query.page ?? 1), totalPages)
    const start = (currentPage - 1) * REMOVED_PAGE_SIZE
    const pageRows = removedArtifacts.slice(start, start + REMOVED_PAGE_SIZE)
    const header = html`<header class="xxd-page-header">
  <div class="xxd-page-header__row"><h1 class="xxd-page-header__title">${m.home.filters.removed}${totalAll > 0 ? html`<span class="home-count">${String(totalAll)}</span>` : ''}</h1></div>
  <p class="xxd-page-header__desc">${m.home.filterDescriptions.removed}</p>
</header>`
    if (totalAll === 0) return html`${header}${HomePage.#emptyState({ icon: 'Trash2', ...m.home.empty.filters.removed, actions: [] })}`

    const removedPath = (nextPage: number, nextSearch: string = searchText) => {
      const params = new URLSearchParams({ filter: 'removed' })
      if (nextSearch !== '') params.set('q', nextSearch)
      if (nextPage > 1) params.set('page', String(nextPage))
      return `/?${params.toString()}`
    }
    const toolbar = html`<div class="settings-toolbar removed-toolbar">
  <form class="settings-toolbar__search" action="/" method="get">
    <input type="hidden" name="filter" value="removed">
    ${PageShell.icon('Search', 14)}
    <input class="settings-toolbar__input" type="search" name="q" value="${query.search}" placeholder="${table.searchPlaceholder}" aria-label="${table.searchPlaceholder}">
    ${searchText !== '' ? html`<a class="settings-toolbar__clear" href="${removedPath(1, '')}" aria-label="${table.clearSearch}">${PageShell.icon('X', 14)}</a>` : ''}
  </form>
</div>
<div class="settings-batch-bar" id="removed-batch-bar" hidden>
  <span class="settings-batch-bar__count" data-removed-batch-count></span>
  <button type="button" class="xxd-btn" data-size="xs" data-batch-restore-removed>${PageShell.icon('RotateCcw', 14)}${table.batchRestore}</button>
  <button type="button" class="xxd-btn" data-variant="danger-outline" data-size="xs" data-batch-purge-removed>${PageShell.icon('Trash2', 14)}${table.batchPurge}</button>
  <button type="button" class="xxd-btn" data-variant="ghost" data-size="xs" data-removed-batch-clear>${table.clearSelection}</button>
</div>`

    if (pageRows.length === 0) {
      return html`${header}${toolbar}${HomePage.#emptyState({
        icon: 'SearchX',
        title: m.home.empty.searchTitle(searchText),
        text: m.home.empty.searchText,
        actions: [{ label: m.home.empty.clearSearch, href: removedPath(1, ''), primary: false }],
      })}`
    }

    const row = ({ summary }: OpenedArtifact) => {
      const removal = summary.removal
      if (removal === null) throw new Error(`Artifact ${summary.artifactId} is listed as removed but has no removal`)
      const bytes = model.fileBytes?.get(summary.artifactId) ?? 0
      return html`<tr data-removed-row="${summary.artifactId}">
    <td class="content-table__check"><input type="checkbox" class="xxd-check" data-removed-select="${summary.artifactId}" data-title="${summary.title}" aria-label="${table.selectRow(summary.title)}"></td>
    <td>${summary.title}</td>
    <td><span class="xxd-text" data-variant="secondary">${ArtifactLabels.removedBy(m, model.authorNames.get(removal.removedBy) ?? '', removal.removedAsAdmin)} · ${PageShell.relativeTime(m, removal.removedAt, model.now)}</span></td>
    <td><span class="xxd-text xxd-mono" data-variant="secondary">${formatBytes(bytes)}</span></td>
    <td><span class="xxd-text" data-variant="secondary">${ArtifactLabels.purgeIn(m, removal.purgeAt, model.now)}</span></td>
    <td class="xxd-table__actions"><button type="button" class="xxd-btn" data-size="xs" data-restore-artifact="${summary.artifactId}" data-title="${summary.title}">${PageShell.icon('RotateCcw', 14)}${table.restore}</button>
      <button type="button" class="xxd-btn" data-size="xs" data-variant="danger-outline" data-purge-artifact="${summary.artifactId}" data-title="${summary.title}">${PageShell.icon('Trash2', 14)}${table.purge}</button></td>
  </tr>`
    }

    const pagination =
      totalPages > 1
        ? html`<nav class="settings-pagination" aria-label="${m.home.filters.removed}">
  <span class="xxd-text" data-variant="secondary">${table.pagination({ page: currentPage, totalPages, total })}</span>
  <div class="xxd-cluster">
    ${currentPage > 1 ? html`<a class="xxd-btn" data-size="sm" href="${removedPath(currentPage - 1)}">${PageShell.icon('ChevronLeft', 14)}${table.prevPage}</a>` : html`<button type="button" class="xxd-btn" data-size="sm" disabled>${PageShell.icon('ChevronLeft', 14)}${table.prevPage}</button>`}
    ${currentPage < totalPages ? html`<a class="xxd-btn" data-size="sm" href="${removedPath(currentPage + 1)}">${table.nextPage}${PageShell.icon('ChevronRight', 14)}</a>` : html`<button type="button" class="xxd-btn" data-size="sm" disabled>${table.nextPage}${PageShell.icon('ChevronRight', 14)}</button>`}
  </div>
</nav>`
        : html`<p class="xxd-text settings-pagination__summary" data-variant="secondary">${table.pagination({ page: currentPage, totalPages, total })}</p>`

    return html`${header}${toolbar}<div class="xxd-table-wrap"><table class="xxd-table content-table stack-table" id="removed-table">
  <thead><tr><th class="content-table__check"><input type="checkbox" class="xxd-check" id="removed-select-all" aria-label="${table.selectAll}"></th><th>${table.title}</th><th>${table.removed}</th><th>${table.size}</th><th>${table.kept}</th><th class="xxd-table__actions"><span class="xxd-sr-only">${table.actions}</span></th></tr></thead>
  <tbody>${pageRows.map(row)}</tbody>
</table></div>${pagination}`
  }

  static #justRemovedJson(justRemoved: OpenedArtifact | null) {
    if (justRemoved === null) return null
    const { summary } = justRemoved
    return { artifactId: summary.artifactId, title: summary.title, removedAsAdmin: summary.removal?.removedAsAdmin ?? false }
  }

  /** The home address of a query; whatever is at its default stays out of the address. */
  static #homePath(query: HomeQuery): string {
    const searchParams = new URLSearchParams()
    const defaultSort: HomeSort = query.filter === 'starred' ? 'starred' : 'updated'
    if (query.filter !== 'all') searchParams.set('filter', query.filter)
    if (query.author !== null) searchParams.set('author', query.author)
    if (query.agent !== null) searchParams.set('agent', query.agent)
    if (query.visibility !== null) searchParams.set('visibility', query.visibility)
    if (query.sort !== defaultSort) searchParams.set('sort', query.sort)
    if (query.search.trim() !== '') searchParams.set('q', query.search.trim())
    if (query.view !== 'grid') searchParams.set('view', query.view)
    if (query.from > 0) searchParams.set('from', String(query.from))
    const queryString = searchParams.toString()
    return queryString === '' ? '/' : `/?${queryString}`
  }

  static #sidebar(model: HomeModel): SafeHtml {
    const { m } = model
    // Desktop and compact navigation share the same counts.
    const counts = new Map(HOME_FILTERS.map(filter => [filter, model.listing.countFor(filter)]))
    const filterLink = (filter: HomeFilter, inMenu = false) => {
      const isCurrent = model.query.filter === filter
      const count = counts.get(filter) ?? 0
      const somethingWaits = WAITING_FILTERS.some(waitingFilter => waitingFilter === filter) && count > 0
      const defaultSort: HomeSort = filter === 'starred' ? 'starred' : 'updated'
      const countMarker = filter === 'removed' ? html`data-removed-count` : filter === 'starred' ? html`data-starred-count` : ''
      const q = model.query
      const trash = filter !== q.filter && (filter === 'removed' || q.filter === 'removed')
      const author = trash || filter === 'mine' ? null : q.author
      const clears = (q.author !== author) || (trash && (q.agent || q.visibility || q.search))
      const sort = q.sort === 'title' || q.sort === 'comments' ? q.sort : defaultSort
      const href = HomePage.#homePath({ ...q, filter, sort, author, agent: trash ? null : q.agent, visibility: trash ? null : q.visibility, search: trash ? '' : q.search, from: 0 })
      return html`<a class="${inMenu ? 'xxd-menu__item' : 'xxd-sidebar__item'}" ${inMenu ? html`role="menuitem"` : ''} ${countMarker} href="${href}" ${clears ? html`title="${m.home.resetScope}" data-resets-scope` : ''} ${isCurrent ? html`aria-current="page"` : ''}>${PageShell.icon(FILTER_ICONS[filter], 18)}<span>${m.home.filters[filter]}</span><span class="xxd-badge" ${somethingWaits ? html`data-tone="warning"` : ''} title="${m.home.sidebar.countTitle(count)}">${count > 0 ? count : ''}</span></a>`
    }
    const current = model.query.filter
    const waiting = WAITING_FILTERS.some(filter => filter === current)
    const pending = WAITING_FILTERS.reduce((total, filter) => total + (counts.get(filter) ?? 0), 0)
    const menu = (id: string, label: string, filters: readonly HomeFilter[], badge = 0) => html`<button class="xxd-btn" type="button" data-variant="ghost" data-xxd-menu="${id}"><span>${label}</span>${badge ? html`<b>${badge}</b>` : ''}${PageShell.icon('ChevronDown', 14)}</button>
      <div class="xxd-menu" role="menu" id="${id}" popover>${filters.map(filter => filterLink(filter, true))}</div>`
    return html`<nav class="xxd-sidebar app-sidebar home-sidebar" aria-label="${m.home.sidebar.filter}"><div class="xxd-sidebar__body">
  <div class="home-nav">
    ${menu('home-views', m.home.filters[waiting || current === 'starred' ? 'all' : current], ARTIFACT_FILTERS.filter(filter => filter !== 'starred'))}
    ${filterLink('starred')}
    ${menu('home-pending', waiting ? m.home.filters[current] : m.home.pending, WAITING_FILTERS, pending)}
  </div>
  <div class="home-sidebar__filter-row">
    <div class="xxd-sidebar__group"><div class="xxd-sidebar__label">${m.home.sidebar.filter}</div>${ARTIFACT_FILTERS.map(filter => filterLink(filter))}</div>
    <div class="xxd-sidebar__group"><div class="xxd-sidebar__label">${m.home.sidebar.waiting}</div>${WAITING_FILTERS.map(filter => filterLink(filter))}</div>
  </div>
</div></nav>`
  }

  static #grid(model: HomeModel): SafeHtml {
    const { m, query, page } = model
    const more = page.nextFrom === null
      ? ''
      : html`<p class="home-more"><a class="xxd-btn" href="${HomePage.#homePath({ ...query, from: page.nextFrom })}" data-load-more>${m.home.loadMore(page.total - page.nextFrom)}</a></p>`
    const earlier = query.from > 0 ? html`<p class="home-more"><a class="xxd-btn" data-variant="ghost" href="${HomePage.#homePath({ ...query, from: 0 })}">${PageShell.icon('ArrowLeft', 14)}${m.home.backToFirst}</a></p>` : ''
    return html`${earlier}<div class="xxd-grid artifact-grid" data-artifact-grid>${page.artifacts.map(openedArtifact => HomePage.#card(openedArtifact, model))}</div>${more}`
  }

  /** Compact list view: zero iframes, full untruncated titles, summaries, and inline quick actions. */
  static #list(model: HomeModel): SafeHtml {
    const { m, query, page } = model
    const cols = m.home.listTable
    const more = page.nextFrom === null
      ? ''
      : html`<p class="home-more"><a class="xxd-btn" href="${HomePage.#homePath({ ...query, from: page.nextFrom })}" data-load-more>${m.home.loadMore(page.total - page.nextFrom)}</a></p>`
    const earlier = query.from > 0 ? html`<p class="home-more"><a class="xxd-btn" data-variant="ghost" href="${HomePage.#homePath({ ...query, from: 0 })}">${PageShell.icon('ArrowLeft', 14)}${m.home.backToFirst}</a></p>` : ''
    const row = (openedArtifact: OpenedArtifact) => {
      const { summary } = openedArtifact
      const unresolvedCount = model.listing.unresolvedCount(summary.artifactId)
      const forAgentCount = model.listing.forAgentCount(summary.artifactId)
      const authorName = model.authorNames.get(summary.authorId) ?? ''
      const visibility = summary.sharing.visibility
      const otherWorkspace = model.workspaceNames.get(summary.workspaceId)
      const commentsText = m.home.unresolvedComments({ count: unresolvedCount, forAgent: forAgentCount })
      const isStarred = model.listing.isStarred(summary.artifactId)
      return html`<tr data-artifact-card="${summary.artifactId}" data-artifact-title="${summary.title}" ${isStarred ? new SafeHtml('data-starred') : ''}>
    <td class="artifact-list__title-cell">
      <a class="xxd-link artifact-list__title" data-artifact-link href="${ArtifactPath.of(summary)}" title="${summary.title}">${summary.title}</a>
      ${summary.summary ? html`<span class="xxd-text artifact-list__summary" data-variant="caption">${summary.summary}</span>` : ''}
      ${otherWorkspace !== undefined ? html`<span class="xxd-badge artifact-list__workspace">${PageShell.icon('Users', 14)}${otherWorkspace}</span>` : ''}
    </td>
    <td>
      <span class="artifact-meta" title="${ArtifactLabels.publishedBy(m, authorName, summary.publishedVia)}">${PageShell.avatar(authorName, { size: 'sm' })}<span class="artifact-meta__who">${authorName}</span>${summary.publishedVia ? html`<span class="artifact-meta__agent">${PageShell.agentMark(summary.publishedVia)}${summary.publishedVia}</span>` : ''}</span>
    </td>
    <td><span class="xxd-badge" ${visibility === 'public_link' ? html`data-tone="success"` : ''}>${ArtifactLabels.visibility(m, visibility)}</span></td>
    <td>${unresolvedCount > 0 ? html`<span class="xxd-badge" data-tone="warning" title="${commentsText}">${PageShell.icon('MessageSquare', 14)}${String(unresolvedCount)}</span>` : html`<span class="xxd-text" data-variant="secondary">—</span>`}</td>
    <td><span class="artifact-card__when">${summary.version > 1 ? html`<span class="xxd-mono">v${summary.version}</span>` : ''}${PageShell.relativeTime(m, summary.updatedAt, model.now)}</span></td>
    <td class="xxd-table__actions artifact-list__actions">${HomePage.#quickActions(openedArtifact, model, 'list')}</td>
  </tr>`
    }
    return html`${earlier}<div class="xxd-table-wrap"><table class="xxd-table artifact-list-table stack-table" data-interactive>
  <thead><tr><th>${cols.title}</th><th>${cols.author}</th><th>${cols.visibility}</th><th>${cols.comments}</th><th>${cols.updated}</th><th class="xxd-table__actions"><span class="xxd-sr-only">${cols.actions}</span></th></tr></thead>
  <tbody data-artifact-grid>${page.artifacts.map(row)}</tbody>
</table></div>${more}`
  }

  static #quickActions(openedArtifact: OpenedArtifact, model: HomeModel, surface: 'card' | 'list'): SafeHtml {
    const { summary, permissions } = openedArtifact
    const { m, identity } = model
    const actions = m.home.cardActions
    const path = ArtifactPath.of(summary)
    const fullUrl = model.appOrigin ? `${model.appOrigin}${path}` : path
    const menuId = `artifact-actions-${surface}-${summary.artifactId}`
    const takesDown = ArtifactRemoval.isTakedown(identity.userId, summary.authorId)
    const hasMenu = permissions.canRename || permissions.canRemove
    const isStarred = model.listing.isStarred(summary.artifactId)
    const starLabel = isStarred ? actions.unstar(summary.title) : actions.star(summary.title)
    const starButton = html`<button type="button" class="${surface === 'card' ? 'artifact-card__action-btn artifact-card__action-star' : 'xxd-btn artifact-list__star-btn'}" ${surface === 'list' ? html`data-variant="ghost" data-icon-only data-size="xs"` : ''} data-star-artifact="${summary.artifactId}" data-title="${summary.title}" aria-pressed="${String(isStarred)}" aria-label="${starLabel}" title="${starLabel}">${PageShell.icon('Star', 14)}</button>`
    const audience = ArtifactLabels.sharingBadge(m, summary.sharing, model.now)
    const copyButton = html`<button type="button" class="${surface === 'card' ? 'artifact-card__action-btn artifact-card__action-copy' : 'xxd-btn'}" ${surface === 'list' ? html`data-variant="ghost" data-icon-only data-size="xs"` : ''} data-copy-artifact-url="${fullUrl}" data-audience="${audience}" aria-label="${actions.copyLink} · ${audience}" title="${actions.copyLink} · ${audience}">${PageShell.icon('Copy', 14)}</button>`
    if (!hasMenu) {
      return surface === 'card'
        ? html`<div class="artifact-card__actions" data-single-action>${starButton}${copyButton}</div>`
        : html`<span class="xxd-cluster artifact-list__action-group">${starButton}${copyButton}</span>`
    }
    const menuItems = html`<button type="button" class="xxd-menu__item" role="menuitem" data-copy-artifact-url="${fullUrl}" data-audience="${audience}">${PageShell.icon('Copy', 14)}<span>${actions.copyLink} · ${audience}</span></button>
      ${permissions.canRename ? html`<button type="button" class="xxd-menu__item" role="menuitem" data-rename-artifact="${summary.artifactId}" data-title="${summary.title}">${PageShell.icon('Pen', 14)}<span>${actions.rename}</span></button>` : ''}
      ${permissions.canRemove ? html`<button type="button" class="xxd-menu__item" role="menuitem" data-tone="danger" data-remove-artifact="${summary.artifactId}" data-title="${summary.title}" ${takesDown ? new SafeHtml('data-takes-down') : ''}>${PageShell.icon('Trash2', 14)}<span>${ArtifactLabels.removal(m, takesDown)}</span></button>` : ''}`
    const moreButton = html`<button type="button" class="${surface === 'card' ? 'artifact-card__action-btn artifact-card__action-more' : 'xxd-btn'}" ${surface === 'list' ? html`data-variant="ghost" data-icon-only data-size="xs"` : ''} data-xxd-menu="${menuId}" aria-label="${actions.more(summary.title)}" title="${actions.more(summary.title)}">${PageShell.icon('Ellipsis', 14)}</button><div class="xxd-menu" id="${menuId}" role="menu" popover>${menuItems}</div>`
    return surface === 'card'
      ? html`<div class="artifact-card__actions">${starButton}${copyButton}${moreButton}</div>`
      : html`<span class="xxd-cluster artifact-list__action-group">${starButton}${copyButton}${moreButton}</span>`
  }

  static #card(openedArtifact: OpenedArtifact, model: HomeModel): SafeHtml {
    const { summary } = openedArtifact
    const { m } = model
    const unresolvedCount = model.listing.unresolvedCount(summary.artifactId)
    const forAgentCount = model.listing.forAgentCount(summary.artifactId)
    const authorName = model.authorNames.get(summary.authorId) ?? ''
    const publishedBy = ArtifactLabels.publishedBy(m, authorName, summary.publishedVia)
    // Visible to the workspace is the default, which the 全部 description states, so only a different reach gets a badge.
    const visibility = summary.sharing.visibility
    // The chip names the reach alone; a public link's expiry and password are a hover away, off the cover.
    const sharingBadge = visibility === 'workspace' ? '' : html`<span class="artifact-chip" data-visibility="${visibility}" title="${ArtifactLabels.sharingBadge(m, summary.sharing, model.now)}">${PageShell.icon(SHARING_ICONS[visibility], 14)}${ArtifactLabels.visibility(m, visibility)}</span>`
    const commentsText = m.home.unresolvedComments({ count: unresolvedCount, forAgent: forAgentCount })
    const commentBadge = unresolvedCount > 0 ? html`<span class="artifact-chip artifact-chip--comments" title="${commentsText}"><span class="artifact-chip__dot"></span>${PageShell.icon('MessageSquare', 14)}<span aria-hidden="true">${String(unresolvedCount)}</span><span class="xxd-sr-only">${commentsText}</span></span>` : ''
    const otherWorkspace = model.workspaceNames.get(summary.workspaceId)
    const workspaceBadge = otherWorkspace === undefined ? '' : html`<span class="artifact-chip" title="${m.home.fromWorkspace(otherWorkspace)}">${PageShell.icon('Users', 14)}${otherWorkspace}</span>`
    const coverUrl = model.coverUrls?.get(summary.artifactId)
    const previewUrl = coverUrl ? undefined : model.previewUrls.get(summary.artifactId)
    const coverImage = coverUrl ? html`<img class="artifact-cover__preview artifact-cover__image" src="${coverUrl}" loading="lazy" decoding="async" alt="">` : ''
    const isStarred = model.listing.isStarred(summary.artifactId)
    // Static `_cover.*` files render as zero-iframe <img>; otherwise PreviewPool mounts/recycles iframes via data-preview-src.
    return html`<article class="xxd-card artifact-card" data-artifact-card="${summary.artifactId}" data-artifact-title="${summary.title}" ${isStarred ? new SafeHtml('data-starred') : ''}>
  <a class="artifact-card__link" data-artifact-link href="${ArtifactPath.of(summary)}">
    <div class="xxd-card__media artifact-cover"${previewUrl ? html` data-preview-src="${previewUrl}"` : ''}>
      <span class="artifact-cover__sketch" aria-hidden="true"><span class="artifact-cover__title"></span><span class="artifact-cover__line"></span><span class="artifact-cover__line"></span>
      <span class="artifact-cover__blocks"><span></span><span></span><span></span></span></span>
      ${coverImage}
      ${workspaceBadge || sharingBadge ? html`<span class="artifact-cover__chips">${workspaceBadge}${sharingBadge}</span>` : ''}
      ${commentBadge}
    </div>
    <div class="xxd-card__body">
      <div class="artifact-card__head">
        <p class="xxd-card__title artifact-card__title" title="${summary.title}">${summary.title}</p>
      </div>
      <p class="xxd-card__meta artifact-meta" title="${publishedBy}">${PageShell.avatar(authorName, { size: 'sm' })}<span class="artifact-meta__who">${authorName}</span>${summary.publishedVia ? html`<span class="artifact-meta__agent">${PageShell.agentMark(summary.publishedVia)}${summary.publishedVia}</span>` : ''}<span class="artifact-card__when">${summary.version > 1 ? html`<span class="xxd-mono">v${summary.version}</span>` : ''}${PageShell.relativeTime(m, summary.updatedAt, model.now)}</span></p>
    </div>
  </a>
  ${HomePage.#quickActions(openedArtifact, model, 'card')}
</article>`
  }

  // A search that finds nothing is undone by clearing the search alone; each filter says what would fill it.
  static #emptyStateOf(m: Messages, query: HomeQuery, identity: Identity): EmptyState {
    const { empty } = m.home
    const searchText = query.search.trim()
    if (searchText !== '') {
      return { icon: 'SearchX', title: empty.searchTitle(searchText), text: empty.searchText, actions: [
        { label: empty.clearSearch, href: HomePage.#homePath({ ...query, search: '', from: 0 }), primary: false },
        ...((query.filter !== 'all' || query.author || query.agent || query.visibility) ? [{ label: m.home.expandSearch, href: HomePage.#homePath({ ...query, filter: 'all', author: null, agent: null, visibility: null, sort: 'updated', from: 0 }), primary: true }] : []),
      ] }
    }
    if (query.author !== null || query.agent !== null || query.visibility !== null) {
      return { icon: 'SearchX', title: empty.narrowedTitle, text: '', actions: [{ label: empty.viewAll, href: HomePage.#homePath({ ...query, author: null, agent: null, visibility: null, from: 0 }), primary: false }] }
    }
    const connectAgent = { label: empty.connectAgent, href: '/settings/agents', primary: true }
    // An empty workspace is the moment to bring people in; only its admins can invite them.
    const inviteMembers = identity.membership.role === 'admin' ? [{ label: empty.inviteMembers, href: '/settings/members', primary: false }] : []
    switch (query.filter) {
      case 'all':
        return { icon: 'Inbox', ...empty.filters.all, actions: [connectAgent, ...inviteMembers], steps: empty.firstSteps }
      case 'starred':
        return { icon: 'Star', ...empty.filters.starred, actions: [{ label: empty.viewAll, href: '/', primary: false }] }
      case 'mine':
        return { icon: 'UserRound', ...empty.filters.mine, actions: [connectAgent] }
      case 'shared':
        return { icon: 'Users', ...empty.filters.shared, actions: [] }
      case 'waiting_for_me':
        return { icon: 'MessageSquareText', ...empty.filters.waiting_for_me, actions: [] }
      case 'waiting_for_my_agent':
        return { icon: 'Bot', ...empty.filters.waiting_for_my_agent, actions: [] }
      case 'removed':
        return { icon: 'Trash2', title: empty.filters.removed.title, text: '', actions: [] }
    }
  }

  static #emptyState(emptyState: EmptyState): SafeHtml {
    const { icon, title, text, actions, steps } = emptyState
    return html`<section class="xxd-empty">
  ${PageShell.icon(icon, 24)}
  <h2 class="xxd-empty__title">${title}</h2>
  ${text ? html`<p class="xxd-empty__text">${text}</p>` : ''}
  ${steps ? html`<ol class="home-first-steps">${steps.map(step => html`<li>${step}</li>`)}</ol>` : ''}
  ${actions.length > 0 ? html`<div class="xxd-empty__actions xxd-cluster">${actions.map(action => html`<a class="xxd-btn" ${action.primary ? html`data-variant="primary"` : ''} href="${action.href}">${action.label}</a>`)}</div>` : ''}
</section>`
  }
}
