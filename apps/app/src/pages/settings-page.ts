import type { Messages } from '../i18n/messages.ts'
import { ArtifactPath, ArtifactRemoval, type AccessToken, type AuditEvent, type WorkspaceMember, type WorkspaceUsage } from '@open-artifact/core'
import type { OpenedArtifact } from '../access/artifact-gate.ts'
import type { Identity } from '../auth/request-identity.ts'
import type { GuideFile, GuidePackFormat } from '../guide/agent-guide.ts'
import { AgentConnectSection } from './agent-connect-section.ts'
import type { DeploymentSettingsView } from '../api/deployment-api.ts'
import { INVITE_LIFETIME_DAYS } from '../api/invite-api.ts'
import { MAX_PUBLISHES_PER_PERSON_PER_DAY, PUBLISHES_PER_PERSON_PER_DAY, WORKSPACE_LIMITS, workspaceLimitsOf } from '../api/publish-limits.ts'
import { People } from '../people.ts'
import { ArtifactLabels } from './artifact-labels.ts'
import { formatBytes } from './format-bytes.ts'
import { html, SafeHtml } from './html.ts'
import { PageShell } from './page-shell.ts'
import { SETTINGS_SECTION_ICONS, THEME_CHOICES, WIDE_SETTINGS_SECTIONS, type SettingsSection, type ThemeChoice } from './settings-sections.ts'

export const CONTENT_STATUSES = ['all', 'active', 'public_link', 'removed'] as const
export type ContentStatus = (typeof CONTENT_STATUSES)[number]
export const CONTENT_SORTS = ['updated', 'size', 'title'] as const
export type ContentSort = (typeof CONTENT_SORTS)[number]
export const CONTENT_PAGE_SIZE = 30

export interface ContentQuery {
  status: ContentStatus
  search: string
  author: string | null
  sort: ContentSort
  page: number
}

export const AUDIT_CATEGORIES = ['all', 'artifact', 'member', 'workspace'] as const
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number]
export const AUDIT_PAGE_SIZE = 50

export interface AuditQuery {
  category: AuditCategory
  search: string
  page: number
}


/** What only an admin sees: every artifact of the workspace as metadata, and the latest audit events. */
export interface WorkspaceAdministration {
  artifacts: OpenedArtifact[]
  /** Total stored file bytes per artifact across all versions. */
  fileBytes?: Map<string, number>
  auditEvents: AuditEvent[]
  /** Authors, removers, actors and members, by user id. */
  names: Map<string, string>
}

export interface DeploymentSettingsModel {
  settings: DeploymentSettingsView
  workspaces: { workspaceId: string; name: string }[]
  hasOtherOAuthProviders: boolean
}

export interface SettingsModel {
  m: Messages
  identity: Identity
  section: SettingsSection
  mcpUrl: string
  appOrigin: string
  accessTokens: AccessToken[]
  guideFiles: GuideFile<GuidePackFormat>[]
  members: WorkspaceMember[]
  administration: WorkspaceAdministration | null
  /** Shown on the workspace section only; null elsewhere. */
  usage: SettingsUsage | null
  /** Count of live public links in this workspace, for the public-links confirmation dialog. */
  livePublicLinkCount?: number
  contentQuery?: ContentQuery | null
  auditQuery?: AuditQuery | null
  isInstanceAdmin?: boolean
  deployment?: DeploymentSettingsModel | null
  now: number
}


/** What the workspace holds, files and shared data apart, since each has its own limit. */
export type SettingsUsage = WorkspaceUsage & { sharedDataBytes: number }

export class SettingsPage {
  static render(model: SettingsModel): Response {
    const flowClass = WIDE_SETTINGS_SECTIONS.has(model.section) ? 'settings-flow settings-flow--wide' : 'settings-flow settings-flow--form'
    const body = html`
${PageShell.topBar(model.m, model.identity, html`<span class="xxd-text app-topbar__context" data-variant="secondary">${model.m.settings.topBarContext}</span>`)}
${PageShell.withSidebar(SettingsPage.#sidebar(model), html`<div class="${flowClass}">${SettingsPage.#section(model)}</div>`)}
${PageShell.jsonData('settings-config', { userId: model.identity.userId, accessTokens: model.accessTokens })}`
    return PageShell.render({ m: model.m, title: `${model.m.settings.sections[model.section]} · Open Artifact`, body, scripts: ['common.js', 'settings.js'] })
  }

  static #sidebar(model: SettingsModel): SafeHtml {
    const isWorkspaceAdmin = model.identity.membership.role === 'admin'
    const sectionLink = (section: SettingsSection) =>
      html`<a class="xxd-sidebar__item" href="/settings/${section}" ${model.section === section ? html`aria-current="page"` : ''}>${PageShell.icon(SETTINGS_SECTION_ICONS[section], 18)}<span>${model.m.settings.sections[section]}</span></a>`
    return html`<nav class="xxd-sidebar app-sidebar" aria-label="${model.m.settings.sidebar.label}"><div class="xxd-sidebar__body">
  <a class="xxd-sidebar__item settings-back" href="/">${PageShell.icon('ArrowLeft', 18)}<span>${model.m.settings.sidebar.back}</span></a>
  <div class="xxd-sidebar__group"><div class="xxd-sidebar__label">${model.m.settings.sidebar.personal}</div>${sectionLink('profile')}${sectionLink('agents')}</div>
  <div class="xxd-sidebar__group"><div class="xxd-sidebar__label" data-workspace-name>${model.identity.membership.workspace.name}</div>${sectionLink('members')}${sectionLink('workspace')}${isWorkspaceAdmin ? html`${sectionLink('content')}${sectionLink('audit')}` : ''}</div>
  ${model.isInstanceAdmin ? html`<div class="xxd-sidebar__group"><div class="xxd-sidebar__label">${model.m.settings.sidebar.instance}</div>${sectionLink('deployment')}</div>` : ''}
</div></nav>`
  }

  static #section(model: SettingsModel): SafeHtml {
    switch (model.section) {
      case 'agents':
        return SettingsPage.#agentsSection(model)
      case 'profile':
        return SettingsPage.#profileSection(model.m, model.identity)
      case 'members':
        return SettingsPage.#membersSection(model)
      case 'workspace':
        return SettingsPage.#workspaceSection(model)
      case 'content':
        return SettingsPage.#contentPageSection(model)
      case 'audit':
        return SettingsPage.#auditPageSection(model)
      case 'deployment':
        return SettingsPage.#deploymentSection(model)
    }
  }

  static #pageHeader(title: string, description: string | SafeHtml = ''): SafeHtml {
    return html`<header class="xxd-page-header">
  <div class="xxd-page-header__row"><h1 class="xxd-page-header__title">${title}</h1></div>
  ${description ? html`<p class="xxd-page-header__desc">${description}</p>` : ''}
</header>`
  }

  static #agentsSection(model: SettingsModel): SafeHtml {
    return html`${SettingsPage.#pageHeader(model.m.settings.sections.agents, model.m.settings.agents.description)}
${AgentConnectSection.render(model)}`
  }

  static #profileSection(m: Messages, identity: Identity): SafeHtml {
    const { profile } = m.settings
    return html`${SettingsPage.#pageHeader(m.settings.sections.profile)}
<div class="profile-identity">
  ${PageShell.avatar(identity.name, { size: 'lg', accountInitial: true })}
  <div class="xxd-text-pair"><span class="xxd-text profile-identity__name" data-account-name>${identity.name}</span><span class="xxd-text profile-email" data-variant="secondary" aria-label="${profile.emailLabel}">${identity.email} · ${profile.emailHelp}</span></div>
</div>
<form class="xxd-stack profile-form" id="profile-form" data-xxd-validate>
  <div class="xxd-field">
    <label class="xxd-label" for="profile-name">${profile.nameLabel}</label>
    <div class="profile-form__row">
      <input class="xxd-input" id="profile-name" name="name" required maxlength="60" value="${identity.name}" autocomplete="name" aria-describedby="profile-name-help" data-error-required="${profile.nameRequired}">
      <button type="submit" class="xxd-btn" data-variant="primary" disabled>${m.settings.save}</button>
    </div>
    <p class="xxd-help" id="profile-name-help">${profile.nameHelp}</p>
  </div>
</form>
${SettingsPage.#appearanceSection(m)}`
  }

  // The choice lives in this browser, so the server cannot know it: 'system' is checked until settings.js reads the real one.
  static #appearanceSection(m: Messages): SafeHtml {
    const { profile } = m.settings
    const choice = (theme: ThemeChoice) =>
      html`<label class="theme-tile" for="theme-${theme}"><input type="radio" class="xxd-radio" name="theme" id="theme-${theme}" value="${theme}" ${theme === 'system' ? new SafeHtml('checked') : ''}><span class="theme-tile__preview" data-preview="${theme}" aria-hidden="true"><i></i><i></i><b></b></span><span>${profile.themes[theme]}</span></label>`
    return html`<fieldset class="theme-tiles" aria-describedby="appearance-help">
  <legend class="xxd-label">${profile.appearance}</legend>
  <div class="theme-tiles__row">${THEME_CHOICES.map(choice)}</div>
  <p class="xxd-help" id="appearance-help">${profile.appearanceHelp}</p>
</fieldset>`
  }

  static #membersSection(model: SettingsModel): SafeHtml {
    const { members, identity } = model
    const { m } = model
    const isAdmin = identity.membership.role === 'admin'
    const adminCount = members.filter(member => member.role === 'admin').length
    const memberRow = (member: WorkspaceMember) => {
      const name = People.displayName(member)
      const isSelf = member.userId === identity.userId
      return html`<tr data-member-row="${member.userId}">
    <td><span class="xxd-cluster">${PageShell.avatar(name, { size: 'sm' })}<span>${name}${isSelf ? html`<span class="xxd-text" data-variant="secondary">${m.settings.members.you}</span>` : ''}</span></span></td>
    <td><span class="xxd-text" data-variant="secondary">${member.email}</span></td>
    ${isAdmin ? SettingsPage.#memberControls(m, member, name, identity.userId, adminCount) : html`<td>${ArtifactLabels.role(m, member.role)}</td>`}
  </tr>`
    }
    return html`${SettingsPage.#pageHeader(m.settings.sections.members, m.settings.members.summary({ count: members.length, isAdmin }))}
${isAdmin ? SettingsPage.#inviteSection(m) : ''}
<section class="xxd-stack member-list" aria-labelledby="member-list-title">
  ${isAdmin ? html`<h2 class="xxd-text" data-variant="heading3" id="member-list-title">${m.settings.members.allMembers}</h2>` : html`<h2 class="xxd-sr-only" id="member-list-title">${m.settings.members.allMembers}</h2>`}
  <div class="xxd-table-wrap"><table class="xxd-table stack-table">
    <thead><tr><th>${m.settings.members.columns.name}</th><th>${m.settings.members.columns.email}</th><th>${m.settings.members.columns.role}</th>${isAdmin ? html`<th class="xxd-table__actions"><span class="xxd-sr-only">${m.settings.actions}</span></th>` : ''}</tr></thead>
    <tbody>${SettingsPage.#adminsFirst(members).map(memberRow)}</tbody>
  </table></div>
</section>`
  }

  static #adminsFirst(members: WorkspaceMember[]): WorkspaceMember[] {
    const roleOrder = (member: WorkspaceMember) => (member.role === 'admin' ? 0 : 1)
    return [...members].sort((left, right) => roleOrder(left) - roleOrder(right) || People.displayName(left).localeCompare(People.displayName(right), 'zh-CN'))
  }

  // The pending list is drawn by settings.js from /api/workspace/invites, the same JSON every later change returns.
  static #inviteSection(m: Messages): SafeHtml {
    const { invite } = m.settings
    return html`<section class="xxd-stack invite-section" aria-labelledby="invite-title">
  <div class="xxd-text-pair">
    <h2 class="xxd-text" data-variant="heading3" id="invite-title">${invite.title}</h2>
    <p class="xxd-text" data-variant="secondary">${invite.description(INVITE_LIFETIME_DAYS)}</p>
  </div>
  <form class="invite-form" id="invite-email-form" novalidate>
    <div class="xxd-field invite-form__emails">
      <label class="xxd-label" for="invite-emails">${invite.emailsLabel}</label>
      <textarea class="xxd-textarea" id="invite-emails" name="emails" rows="1" data-autosize placeholder="name@example.com" aria-describedby="invite-emails-help"></textarea>
      <p class="xxd-help" id="invite-emails-help">${invite.emailsHelp}</p>
    </div>
    <div class="xxd-cluster invite-form__actions">
      <button type="submit" class="xxd-btn" data-variant="primary">${invite.send}</button>
      <span class="xxd-cluster invite-form__link">
        <label class="xxd-select" data-size="sm"><span class="xxd-sr-only">${invite.linkExpiry}</span><select id="invite-link-expiry">
          <option value="7">${invite.linkExpiries[7]}</option><option value="30">${invite.linkExpiries[30]}</option><option value="never">${invite.linkExpiries.never}</option>
        </select></label>
        <button type="button" class="xxd-btn" id="create-invite-link">${PageShell.icon('Link', 14)}${invite.createLink}</button>
      </span>
    </div>
  </form>
  <div class="xxd-stack" id="pending-invites" aria-live="polite"></div>
</section>`
  }

  // An admin acting on someone else always leaves themselves as admin, so only their own row can hit the limits.
  static #memberControls(m: Messages, member: WorkspaceMember, name: string, adminId: string, adminCount: number): SafeHtml {
    const isSelf = member.userId === adminId
    const isLastAdmin = member.role === 'admin' && adminCount === 1
    const roleLocked = isSelf && isLastAdmin
    const roleOption = (role: WorkspaceMember['role']) => html`<option value="${role}" ${member.role === role ? new SafeHtml('selected') : ''}>${ArtifactLabels.role(m, role)}</option>`
    // What cannot change is shown as plain text with its reason on hover, not as a disabled control with a caption.
    const roleCell = roleLocked
      ? html`<span class="member-role">${ArtifactLabels.role(m, member.role)}<span class="xxd-sr-only">${m.settings.members.lastAdmin}</span></span>`
      : html`<label class="xxd-select" data-size="sm"><span class="xxd-sr-only">${m.settings.members.roleOf(name)}</span><select data-member-role="${member.userId}" data-name="${name}">${roleOption('admin')}${roleOption('member')}</select></label>`
    const removeCell = isSelf
      ? html`<span class="xxd-sr-only">${m.settings.members.cannotRemoveSelf}</span>`
      : html`<button type="button" class="xxd-btn" data-variant="danger-outline" data-size="xs" data-remove-member="${member.userId}" data-name="${name}">${m.settings.members.remove}</button>`
    return html`<td>${roleCell}</td>
    <td class="xxd-table__actions">${removeCell}</td>`
  }

  static #workspaceSection(model: SettingsModel): SafeHtml {
    const { identity, m } = model
    const isAdmin = identity.membership.role === 'admin'
    const { publicLinks } = m.settings.workspace
    return html`${SettingsPage.#pageHeader(m.settings.sections.workspace)}
${isAdmin ? SettingsPage.#workspaceNameForm(m, identity) : ''}
<section class="xxd-group" aria-labelledby="public-links-title">
  <h2 class="xxd-group__title" id="public-links-title">${publicLinks.title}</h2>
  <div class="xxd-group__body">
    <div class="xxd-row">
      <div class="xxd-row__text"><span class="xxd-row__title" id="public-links-label">${publicLinks.label}</span><span class="xxd-row__desc" id="public-links-help">${publicLinks.help}</span></div>
      <div class="xxd-row__control">${isAdmin ? SettingsPage.#publicLinksSwitch(identity, model.livePublicLinkCount ?? 0) : SettingsPage.#publicLinksState(m, identity)}</div>
    </div>
  </div>
</section>
${model.usage ? SettingsPage.#usageSection(m, model.usage, identity, isAdmin, Boolean(model.isInstanceAdmin)) : ''}
${SettingsPage.#lifecycleSection(m, identity)}`
  }

  static #usageSection(m: Messages, usage: SettingsUsage, identity: Identity, isAdmin: boolean, isInstanceAdmin: boolean): SafeHtml {
    const { usage: words, content } = m.settings.workspace
    const workspace = identity.membership.workspace
    const limits = workspaceLimitsOf(workspace)
    const maxGb = SettingsPage.#roundLimit(limits.fileBytes / 1024 ** 3)
    const maxSharedDataMb = SettingsPage.#roundLimit(limits.sharedDataBytes / 1024 ** 2)
    const meter = (id: string, label: string, value: string, used: number, max: number) => {
      const share = Math.min(used / max, 1)
      const tone = share >= 0.9 ? 'danger' : share >= 0.75 ? 'warning' : null
      return html`<div class="xxd-meter" ${tone ? html`data-tone="${tone}"` : ''} style="--value: ${share.toFixed(4)}" data-usage="${id}">
        <div class="xxd-meter__head"><span>${label}</span><span>${value}</span></div>
        <div class="xxd-meter__track" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${used}" aria-valuetext="${value}"><div class="xxd-meter__fill"></div></div>
      </div>`
    }
    return html`<section class="xxd-group" aria-labelledby="usage-title">
  <h2 class="xxd-group__title" id="usage-title">${words.title}</h2>
  <div class="xxd-group__body">
    <div class="xxd-row"><div class="xxd-row__text xxd-stack workspace-usage">
      ${meter('artifacts', words.artifacts, words.artifactCount({ used: usage.activeArtifacts, max: limits.activeArtifacts }), usage.activeArtifacts, limits.activeArtifacts)}
      ${meter('files', words.files, words.filesSize({ usedMb: SettingsPage.#shownMegabytes(usage.fileBytes), maxGb }), usage.fileBytes, limits.fileBytes)}
      ${meter('shared-data', words.sharedData, words.sharedDataSize({ usedMb: SettingsPage.#shownMegabytes(usage.sharedDataBytes), maxMb: maxSharedDataMb }), usage.sharedDataBytes, limits.sharedDataBytes)}
      <span class="xxd-row__desc">${words.help({ maxArtifacts: limits.activeArtifacts, maxGb, maxSharedDataMb })}</span>
      ${isAdmin ? html`<p class="usage-manage-link"><a class="xxd-link" href="/settings/content">${content.manageLink}${PageShell.icon('ArrowRight', 14)}</a></p>` : ''}
    </div></div>
    ${isInstanceAdmin ? SettingsPage.#quotaFormRow(m, workspace.quotas) : ''}
  </div>
</section>`
  }

  static #quotaFormRow(m: Messages, quotas: Identity['membership']['workspace']['quotas']): SafeHtml {
    const { quotas: words } = m.settings.workspace.usage
    const defaultGb = WORKSPACE_LIMITS.fileBytes / 1024 ** 3
    const defaultSharedMb = WORKSPACE_LIMITS.sharedDataBytes / 1024 ** 2
    const artifactsValue = quotas?.maxActiveArtifacts ?? ''
    const fileGbValue = quotas?.maxFileBytes !== null && quotas?.maxFileBytes !== undefined ? SettingsPage.#roundLimit(quotas.maxFileBytes / 1024 ** 3) : ''
    const sharedMbValue = quotas?.maxSharedDataBytes !== null && quotas?.maxSharedDataBytes !== undefined ? SettingsPage.#roundLimit(quotas.maxSharedDataBytes / 1024 ** 2) : ''
    return html`<div class="xxd-row">
      <div class="xxd-row__text xxd-stack">
        <span class="xxd-row__title">${words.title}</span>
        <span class="xxd-row__desc">${words.help}</span>
        <form class="xxd-stack workspace-quotas-form" id="workspace-quotas-form" novalidate>
          <div class="workspace-quotas__grid">
            <div class="xxd-field">
              <label class="xxd-label" for="quota-max-artifacts">${words.artifactsLabel}</label>
              <input class="xxd-input" id="quota-max-artifacts" name="maxActiveArtifacts" type="number" min="1" max="1000000" step="1" value="${artifactsValue}" placeholder="${WORKSPACE_LIMITS.activeArtifacts}">
            </div>
            <div class="xxd-field">
              <label class="xxd-label" for="quota-max-file-gb">${words.filesLabel}</label>
              <input class="xxd-input" id="quota-max-file-gb" name="maxFileGb" type="number" min="0.1" max="10240" step="any" value="${fileGbValue}" placeholder="${defaultGb}">
            </div>
            <div class="xxd-field">
              <label class="xxd-label" for="quota-max-shared-mb">${words.sharedDataLabel}</label>
              <input class="xxd-input" id="quota-max-shared-mb" name="maxSharedDataMb" type="number" min="1" max="5120" step="any" value="${sharedMbValue}" placeholder="${defaultSharedMb}">
            </div>
          </div>
          <div class="xxd-cluster">
            <button type="submit" class="xxd-btn" data-variant="primary" data-size="sm">${m.settings.save}</button>
          </div>
        </form>
      </div>
    </div>`
  }

  static #roundLimit(value: number): number {
    return Math.round(value * 100) / 100
  }

  // A few pages weigh a few kilobytes, which would round to 0 MB and read as nothing stored.
  static #shownMegabytes(bytes: number): number {
    return bytes === 0 ? 0 : Math.max(bytes / 1024 ** 2, 0.1)
  }

  // Last on the page, since it ends the person's or everyone's access; a personal workspace only says why it has none.
  static #lifecycleSection(m: Messages, identity: Identity): SafeHtml {
    const { lifecycle } = m.settings.workspace
    const workspace = identity.membership.workspace
    if (workspace.personalOf === identity.userId) {
      return html`<section class="xxd-group" aria-labelledby="lifecycle-title"><h2 class="xxd-group__title" id="lifecycle-title">${lifecycle.title}</h2><div class="xxd-group__body"><div class="xxd-row"><div class="xxd-row__text"><span class="xxd-row__desc">${lifecycle.personalNote}</span></div></div></div></section>`
    }
    const deleteRow = html`<div class="xxd-row">
      <div class="xxd-row__text"><span class="xxd-row__title">${lifecycle.deleteLabel}</span><span class="xxd-row__desc">${lifecycle.deleteHelp}</span></div>
      <div class="xxd-row__control"><button type="button" class="xxd-btn" data-variant="danger" data-size="sm" data-delete-workspace data-name="${workspace.name}">${PageShell.icon('Trash2', 14)}${lifecycle.delete}</button></div>
    </div>`
    return html`<section class="xxd-group" aria-labelledby="lifecycle-title">
  <h2 class="xxd-group__title" id="lifecycle-title">${lifecycle.title}</h2>
  <div class="xxd-group__body">
    <div class="xxd-row">
      <div class="xxd-row__text"><span class="xxd-row__title">${lifecycle.leaveLabel}</span><span class="xxd-row__desc">${lifecycle.leaveHelp}</span></div>
      <div class="xxd-row__control"><button type="button" class="xxd-btn" data-variant="danger-outline" data-size="sm" data-leave-workspace data-name="${workspace.name}">${PageShell.icon('LogOut', 14)}${lifecycle.leave}</button></div>
    </div>
    ${identity.membership.role === 'admin' ? deleteRow : ''}
  </div>
</section>`
  }

  static #workspaceNameForm(m: Messages, identity: Identity): SafeHtml {
    const { workspace } = m.settings
    return html`<form class="xxd-stack workspace-name-form" id="workspace-name-form" data-xxd-validate>
  <div class="xxd-field">
    <label class="xxd-label" for="workspace-name">${workspace.nameLabel}</label>
    <div class="profile-form__row">
      <input class="xxd-input" id="workspace-name" name="name" required maxlength="40" value="${identity.membership.workspace.name}" aria-describedby="workspace-name-help" data-error-required="${workspace.nameRequired}">
      <button type="submit" class="xxd-btn" data-variant="primary" disabled>${m.settings.save}</button>
    </div>
    <p class="xxd-help" id="workspace-name-help">${workspace.nameHelp}</p>
  </div>
</form>`
  }

  // Turning public links off ends every live one at once, so the switch carries how many that is for the confirmation.
  static #publicLinksSwitch(identity: Identity, livePublicLinkCount: number): SafeHtml {
    return html`<input type="checkbox" role="switch" class="xxd-switch" id="public-links-enabled" aria-labelledby="public-links-label" aria-describedby="public-links-help" data-public-link-count="${livePublicLinkCount}" ${identity.membership.workspace.publicLinksEnabled ? new SafeHtml('checked') : ''}>`
  }

  // A disabled switch reads as "off", so a member sees the setting as words.
  static #publicLinksState(m: Messages, identity: Identity): SafeHtml {
    return html`<span class="xxd-text" data-variant="secondary">${m.settings.workspace.publicLinks.state(identity.membership.workspace.publicLinksEnabled)}</span>`
  }

  static #contentPath(query: ContentQuery): string {
    const params = new URLSearchParams()
    if (query.status !== 'all') params.set('status', query.status)
    if (query.search.trim() !== '') params.set('q', query.search.trim())
    if (query.author !== null) params.set('author', query.author)
    if (query.sort !== 'updated') params.set('sort', query.sort)
    if (query.page > 1) params.set('page', String(query.page))
    const qs = params.toString()
    return qs === '' ? '/settings/content' : `/settings/content?${qs}`
  }

  static #matchesContentStatus(openedArtifact: OpenedArtifact, status: ContentStatus): boolean {
    const { summary } = openedArtifact
    switch (status) {
      case 'all':
        return true
      case 'active':
        return summary.removal === null
      case 'public_link':
        return summary.removal === null && summary.sharing.visibility === 'public_link'
      case 'removed':
        return summary.removal !== null
    }
  }

  // Dedicated wide content governance workbench with status tabs, search, author filter, batch actions and pagination.
  static #contentPageSection(model: SettingsModel): SafeHtml {
    const { m, administration, identity, now } = model
    if (!administration) return html``
    const { content } = m.settings.workspace
    const query: ContentQuery = model.contentQuery ?? { status: 'all', search: '', author: null, sort: 'updated', page: 1 }
    const allArtifacts = administration.artifacts
    const statusCounts: Record<ContentStatus, number> = {
      all: allArtifacts.length,
      active: allArtifacts.filter(artifact => SettingsPage.#matchesContentStatus(artifact, 'active')).length,
      public_link: allArtifacts.filter(artifact => SettingsPage.#matchesContentStatus(artifact, 'public_link')).length,
      removed: allArtifacts.filter(artifact => SettingsPage.#matchesContentStatus(artifact, 'removed')).length,
    }
    const statusScoped = allArtifacts.filter(artifact => SettingsPage.#matchesContentStatus(artifact, query.status))
    const authorCountMap = new Map<string, number>()
    for (const { summary } of statusScoped) authorCountMap.set(summary.authorId, (authorCountMap.get(summary.authorId) ?? 0) + 1)
    const authorOptions = [...authorCountMap]
      .map(([authorId, count]) => ({ authorId, name: administration.names.get(authorId) ?? authorId, count }))
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, m.meta.lang))

    const searchText = query.search.trim().toLowerCase()
    const filtered = statusScoped.filter(({ summary }) => {
      const matchesAuthor = query.author === null || summary.authorId === query.author
      const authorName = administration.names.get(summary.authorId) ?? ''
      const matchesSearch =
        searchText === '' ||
        summary.title.toLowerCase().includes(searchText) ||
        authorName.toLowerCase().includes(searchText) ||
        summary.slug.toLowerCase().includes(searchText)
      return matchesAuthor && matchesSearch
    })
    const sizeOf = (artifactId: string) => administration.fileBytes?.get(artifactId) ?? 0
    const ordered =
      query.sort === 'title'
        ? [...filtered].sort((left, right) => left.summary.title.localeCompare(right.summary.title, m.meta.lang))
        : query.sort === 'size'
          ? [...filtered].sort((left, right) => sizeOf(right.summary.artifactId) - sizeOf(left.summary.artifactId) || right.summary.updatedAt - left.summary.updatedAt)
          : filtered
    const total = ordered.length
    const totalPages = Math.max(1, Math.ceil(total / CONTENT_PAGE_SIZE))
    const currentPage = Math.min(Math.max(1, query.page), totalPages)
    const start = (currentPage - 1) * CONTENT_PAGE_SIZE
    const pageRows = ordered.slice(start, start + CONTENT_PAGE_SIZE)

    const pathWith = (change: Partial<ContentQuery>) => SettingsPage.#contentPath({ ...query, page: 1, ...change })
    const statusTab = (status: ContentStatus) => html`<a class="settings-status-tab" href="${pathWith({ status, author: null })}" ${query.status === status ? html`aria-current="page"` : ''}><span>${content.tabs[status]}</span><span class="settings-status-tab__count">${String(statusCounts[status])}</span></a>`

    const row = (openedArtifact: OpenedArtifact) => {
      const { summary, permissions } = openedArtifact
      const authorName = administration.names.get(summary.authorId) ?? ''
      const titleCell = permissions.canView
        ? html`<a class="xxd-link content-table__title" href="${ArtifactPath.of(summary)}">${summary.title}</a>`
        : html`<span class="content-table__title content-table__title--private">${PageShell.icon('Lock', 14)}${summary.title}</span>`
      const metaParts = [summary.version > 1 ? `v${summary.version}` : null, summary.publishedVia, summary.slug].filter(Boolean).join(' · ')
      const isRemoved = summary.removal !== null
      const canAct = permissions.canRestore || permissions.canRemove
      return html`<tr data-content-row="${summary.artifactId}" data-state="${isRemoved ? 'removed' : 'active'}">
    <td class="content-table__check">${canAct ? html`<input type="checkbox" class="xxd-check" data-content-select="${summary.artifactId}" data-title="${summary.title}" data-row-state="${isRemoved ? 'removed' : 'active'}" aria-label="${content.selectRow(summary.title)}">` : ''}</td>
    <td><div class="content-table__name">${titleCell}${metaParts ? html`<span class="xxd-text content-table__sub" data-variant="caption">${metaParts}</span>` : ''}</div></td>
    <td><span class="xxd-cluster content-table__author">${PageShell.avatar(authorName, { size: 'sm' })}<span class="xxd-text" data-variant="secondary">${authorName}</span></span></td>
    <td data-content-state-cell>${SettingsPage.#contentState(m, summary, administration.names, now)}</td>
    <td><span class="xxd-text xxd-mono" data-variant="secondary">${formatBytes(sizeOf(summary.artifactId))}</span></td>
    <td><span class="xxd-text" data-variant="secondary">${PageShell.relativeTime(m, summary.updatedAt, now)}</span></td>
    <td class="xxd-table__actions" data-content-action-cell>${SettingsPage.#contentAction(m, openedArtifact, identity)}</td>
  </tr>`
    }

    const hasFilters = query.status !== 'all' || query.search.trim() !== '' || query.author !== null
    const pagination =
      totalPages > 1
        ? html`<nav class="settings-pagination" aria-label="${content.title}">
    <span class="xxd-text" data-variant="secondary">${content.pagination({ page: currentPage, totalPages, total })}</span>
    <div class="xxd-cluster">
      ${currentPage > 1 ? html`<a class="xxd-btn" data-size="sm" href="${SettingsPage.#contentPath({ ...query, page: currentPage - 1 })}">${PageShell.icon('ChevronLeft', 14)}${content.prevPage}</a>` : html`<button type="button" class="xxd-btn" data-size="sm" disabled>${PageShell.icon('ChevronLeft', 14)}${content.prevPage}</button>`}
      ${currentPage < totalPages ? html`<a class="xxd-btn" data-size="sm" href="${SettingsPage.#contentPath({ ...query, page: currentPage + 1 })}">${content.nextPage}${PageShell.icon('ChevronRight', 14)}</a>` : html`<button type="button" class="xxd-btn" data-size="sm" disabled>${content.nextPage}${PageShell.icon('ChevronRight', 14)}</button>`}
    </div>
  </nav>`
        : total > 0
          ? html`<p class="xxd-text settings-pagination__summary" data-variant="secondary">${content.pagination({ page: currentPage, totalPages, total })}</p>`
          : ''

    return html`${SettingsPage.#pageHeader(content.title, content.description)}
<div class="settings-status-tabs" role="navigation" aria-label="${content.title}">${CONTENT_STATUSES.map(statusTab)}</div>
<div class="settings-toolbar">
  <form class="settings-toolbar__search" action="/settings/content" method="get">
    ${query.status !== 'all' ? html`<input type="hidden" name="status" value="${query.status}">` : ''}
    ${query.author !== null ? html`<input type="hidden" name="author" value="${query.author}">` : ''}
    ${query.sort !== 'updated' ? html`<input type="hidden" name="sort" value="${query.sort}">` : ''}
    ${PageShell.icon('Search', 14)}
    <input class="settings-toolbar__input" type="search" name="q" value="${query.search}" placeholder="${content.searchPlaceholder}" aria-label="${content.searchPlaceholder}">
    ${query.search.trim() !== '' ? html`<a class="settings-toolbar__clear" href="${pathWith({ search: '' })}" aria-label="${content.clearFilters}">${PageShell.icon('X', 14)}</a>` : ''}
  </form>
  ${
    authorOptions.length > 1 || query.author !== null
      ? html`<label class="xxd-select" data-size="sm"><span class="xxd-sr-only">${content.columns.author}</span><select data-settings-navigate>
    <option value="${pathWith({ author: null })}" ${query.author === null ? new SafeHtml('selected') : ''}>${content.allAuthors}</option>
    ${authorOptions.map(item => html`<option value="${pathWith({ author: item.authorId })}" ${query.author === item.authorId ? new SafeHtml('selected') : ''}>${item.name} (${item.count})</option>`)}
  </select></label>`
      : ''
  }
  <span class="settings-toolbar__spacer"></span>
  <label class="xxd-select" data-size="sm" data-variant="bare"><span class="xxd-sr-only">${content.sorts.updated}</span><select data-settings-navigate>
    ${CONTENT_SORTS.map(sortBy => html`<option value="${pathWith({ sort: sortBy })}" ${query.sort === sortBy ? new SafeHtml('selected') : ''}>${content.sorts[sortBy]}</option>`)}
  </select></label>
</div>
<div class="settings-batch-bar" id="content-batch-bar" hidden>
  <span class="settings-batch-bar__count" data-batch-count></span>
  <button type="button" class="xxd-btn" data-variant="danger-outline" data-size="xs" data-batch-remove hidden>${content.batchRemove}</button>
  <button type="button" class="xxd-btn" data-size="xs" data-batch-restore hidden>${content.batchRestore}</button>
  <button type="button" class="xxd-btn" data-variant="ghost" data-size="xs" data-batch-clear>${content.clearSelection}</button>
</div>
${
  pageRows.length > 0
    ? html`<div class="xxd-table-wrap"><table class="xxd-table content-table stack-table" id="content-table">
  <thead><tr><th class="content-table__check"><input type="checkbox" class="xxd-check" id="content-select-all" aria-label="${content.selectAll}"></th><th>${content.columns.title}</th><th>${content.columns.author}</th><th>${content.columns.state}</th><th>${content.columns.size}</th><th>${content.columns.updated}</th><th class="xxd-table__actions"><span class="xxd-sr-only">${m.settings.actions}</span></th></tr></thead>
  <tbody>${pageRows.map(row)}</tbody>
</table></div>${pagination}`
    : html`<section class="xxd-empty">
  ${PageShell.icon('SearchX', 24)}
  <h2 class="xxd-empty__title">${content.empty}</h2>
  ${hasFilters ? html`<div class="xxd-empty__actions"><a class="xxd-btn" href="/settings/content">${content.clearFilters}</a></div>` : ''}
</section>`
}`
  }

  static #contentState(m: Messages, summary: OpenedArtifact['summary'], names: Map<string, string>, now: number): SafeHtml {
    const removal = summary.removal
    if (removal === null) return html`<span class="xxd-badge">${ArtifactLabels.sharingBadge(m, summary.sharing, now)}</span>`
    const { content } = m.settings.workspace
    const takenDown = removal.removedAsAdmin
    return html`<span class="xxd-badge" data-tone="danger">${content.removedBadge(takenDown)}</span> <span class="xxd-text" data-variant="caption">${content.removedBy({ name: names.get(removal.removedBy) ?? '', takenDown, purge: ArtifactLabels.purgeIn(m, removal.purgeAt, now) })}</span>`
  }

  static #contentAction(m: Messages, { summary, permissions }: OpenedArtifact, identity: Identity): SafeHtml | string {
    if (permissions.canRestore) {
      return html`<button type="button" class="xxd-btn" data-size="xs" data-restore-artifact="${summary.artifactId}" data-title="${summary.title}">${m.settings.workspace.content.restore}</button>`
    }
    if (!permissions.canRemove) return ''
    const takesDown = ArtifactRemoval.isTakedown(identity.userId, summary.authorId)
    return html`<button type="button" class="xxd-btn" data-variant="danger-outline" data-size="xs" data-remove-artifact="${summary.artifactId}" data-title="${summary.title}" ${takesDown ? new SafeHtml('data-takes-down') : ''}>${ArtifactLabels.removal(m, takesDown)}</button>`
  }

  static #auditCategoryOf(action: AuditEvent['action']): Exclude<AuditCategory, 'all'> {
    if (action.startsWith('artifact.')) return 'artifact'
    if (action.startsWith('workspace.')) return 'workspace'
    return 'member'
  }

  static #auditPath(query: AuditQuery): string {
    const params = new URLSearchParams()
    if (query.category !== 'all') params.set('category', query.category)
    if (query.search.trim() !== '') params.set('q', query.search.trim())
    if (query.page > 1) params.set('page', String(query.page))
    const qs = params.toString()
    return qs === '' ? '/settings/audit' : `/settings/audit?${qs}`
  }

  static #auditPageSection(model: SettingsModel): SafeHtml {
    const { m, administration, now } = model
    if (!administration) return html``
    const { auditEvents, names } = administration
    const { audit, content } = m.settings.workspace
    const query: AuditQuery = model.auditQuery ?? { category: 'all', search: '', page: 1 }
    const categoryCounts: Record<AuditCategory, number> = {
      all: auditEvents.length,
      artifact: auditEvents.filter(event => SettingsPage.#auditCategoryOf(event.action) === 'artifact').length,
      member: auditEvents.filter(event => SettingsPage.#auditCategoryOf(event.action) === 'member').length,
      workspace: auditEvents.filter(event => SettingsPage.#auditCategoryOf(event.action) === 'workspace').length,
    }
    const searchText = query.search.trim().toLowerCase()
    const filtered = auditEvents
      .map(event => ({ event, sentence: SettingsPage.#auditSentence(m, event, names) }))
      .filter(({ event, sentence }) => {
        const matchesCategory = query.category === 'all' || SettingsPage.#auditCategoryOf(event.action) === query.category
        const matchesSearch = searchText === '' || sentence.toLowerCase().includes(searchText)
        return matchesCategory && matchesSearch
      })
    const total = filtered.length
    const totalPages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE))
    const currentPage = Math.min(Math.max(1, query.page), totalPages)
    const start = (currentPage - 1) * AUDIT_PAGE_SIZE
    const pageEvents = filtered.slice(start, start + AUDIT_PAGE_SIZE)
    const pathWith = (change: Partial<AuditQuery>) => SettingsPage.#auditPath({ ...query, page: 1, ...change })
    const tab = (category: AuditCategory) => html`<a class="settings-status-tab" href="${pathWith({ category })}" ${query.category === category ? html`aria-current="page"` : ''}><span>${audit.tabs[category]}</span><span class="settings-status-tab__count">${String(categoryCounts[category])}</span></a>`
    const eventItem = ({ event, sentence }: { event: AuditEvent; sentence: string }) => html`<li class="xxd-list__item"><span class="xxd-list__main">
    <span class="xxd-list__title">${sentence}</span>
    <span class="xxd-list__meta">${PageShell.relativeTime(m, event.createdAt, now)}</span>
  </span></li>`
    const pagination =
      totalPages > 1
        ? html`<nav class="settings-pagination" aria-label="${audit.title}">
    <span class="xxd-text" data-variant="secondary">${audit.pagination({ page: currentPage, totalPages, total })}</span>
    <div class="xxd-cluster">
      ${currentPage > 1 ? html`<a class="xxd-btn" data-size="sm" href="${SettingsPage.#auditPath({ ...query, page: currentPage - 1 })}">${PageShell.icon('ChevronLeft', 14)}${content.prevPage}</a>` : html`<button type="button" class="xxd-btn" data-size="sm" disabled>${PageShell.icon('ChevronLeft', 14)}${content.prevPage}</button>`}
      ${currentPage < totalPages ? html`<a class="xxd-btn" data-size="sm" href="${SettingsPage.#auditPath({ ...query, page: currentPage + 1 })}">${content.nextPage}${PageShell.icon('ChevronRight', 14)}</a>` : html`<button type="button" class="xxd-btn" data-size="sm" disabled>${content.nextPage}${PageShell.icon('ChevronRight', 14)}</button>`}
    </div>
  </nav>`
        : ''
    return html`${SettingsPage.#pageHeader(audit.title, audit.description(auditEvents.length))}
${
  auditEvents.length > 0
    ? html`<div class="settings-status-tabs" role="navigation" aria-label="${audit.title}">${AUDIT_CATEGORIES.map(tab)}</div>
<div class="settings-toolbar">
  <form class="settings-toolbar__search" action="/settings/audit" method="get">
    ${query.category !== 'all' ? html`<input type="hidden" name="category" value="${query.category}">` : ''}
    ${PageShell.icon('Search', 14)}
    <input class="settings-toolbar__input" type="search" name="q" value="${query.search}" placeholder="${audit.searchPlaceholder}" aria-label="${audit.searchPlaceholder}">
    ${query.search.trim() !== '' ? html`<a class="settings-toolbar__clear" href="${pathWith({ search: '' })}" aria-label="${content.clearFilters}">${PageShell.icon('X', 14)}</a>` : ''}
  </form>
</div>
${pageEvents.length > 0 ? html`<ul class="xxd-list">${pageEvents.map(eventItem)}</ul>${pagination}` : html`<p class="xxd-text" data-variant="secondary">${audit.emptyFiltered}</p>`}`
    : html`<p class="xxd-text" data-variant="secondary">${audit.empty}</p>`
}`
  }

  static #auditSentence(m: Messages, auditEvent: AuditEvent, names: Map<string, string>): string {
    const { events } = m.settings.workspace.audit
    const actor = names.get(auditEvent.actorId) ?? ''
    switch (auditEvent.action) {
      case 'artifact.removed':
        return events[auditEvent.action]({ actor, takenDown: auditEvent.detail.removedAsAdmin, title: auditEvent.detail.title })
      case 'artifact.restored':
      case 'artifact.purged':
        return events[auditEvent.action]({ actor, title: auditEvent.detail.title })
      case 'artifact.renamed':
        return events[auditEvent.action]({ actor, from: auditEvent.detail.from, to: auditEvent.detail.to })
      case 'member.removed':
        return events[auditEvent.action]({ actor, target: names.get(auditEvent.targetId) ?? '' })
      case 'member.role_changed':
        return events[auditEvent.action]({ actor, target: names.get(auditEvent.targetId) ?? '', role: ArtifactLabels.role(m, auditEvent.detail.to) })
      case 'member.invited':
        return events[auditEvent.action]({ actor, email: auditEvent.detail.email })
      case 'invite.revoked':
        return events[auditEvent.action]({ actor, email: auditEvent.detail.email })
      case 'member.joined':
        return events[auditEvent.action]({ actor, viaLink: auditEvent.detail.via === 'link' })
      case 'workspace.renamed':
        return events[auditEvent.action]({ actor, from: auditEvent.detail.from, to: auditEvent.detail.to })
      case 'member.left':
      case 'workspace.deleted':
      case 'workspace.restored':
        return events[auditEvent.action]({ actor })
    }
  }

  static #deploymentSection(model: SettingsModel): SafeHtml {
    const { m, deployment } = model
    if (!deployment) return html``
    const { settings, workspaces } = deployment
    const words = m.settings.deployment
    const workspaceOptions = workspaces.map(workspace =>
      html`<option value="${workspace.workspaceId}" ${settings.defaultWorkspaceId === workspace.workspaceId ? new SafeHtml('selected') : ''}>${workspace.name}</option>`,
    )
    return html`${SettingsPage.#pageHeader(m.settings.sections.deployment, words.description)}
<form class="xxd-stack deployment-form" id="deployment-settings-form" novalidate data-has-other-oauth="${String(deployment.hasOtherOAuthProviders)}">
  <section class="xxd-group" aria-labelledby="deployment-oidc-title">
    <h2 class="xxd-group__title" id="deployment-oidc-title">${words.oidc.title}</h2>
    <div class="xxd-group__body">
      <div class="xxd-row">
        <div class="xxd-row__text"><span class="xxd-row__title" id="oidc-enabled-label">${words.oidc.enableLabel}</span><span class="xxd-row__desc" id="oidc-enabled-help">${words.oidc.enableHelp}</span></div>
        <div class="xxd-row__control"><input type="checkbox" role="switch" class="xxd-switch" id="oidc-enabled" name="oidcEnabled" aria-labelledby="oidc-enabled-label" aria-describedby="oidc-enabled-help" ${settings.oidcEnabled ? new SafeHtml('checked') : ''}></div>
      </div>
      <div class="xxd-row">
        <div class="xxd-row__text xxd-stack deployment-fields">
          <div class="xxd-field">
            <label class="xxd-label" for="oidc-display-name">${words.oidc.displayNameLabel}</label>
            <input class="xxd-input" id="oidc-display-name" name="oidcDisplayName" maxlength="60" value="${settings.oidcDisplayName ?? ''}" placeholder="${words.oidc.displayNamePlaceholder}" aria-describedby="oidc-display-name-help">
            <p class="xxd-help" id="oidc-display-name-help">${words.oidc.displayNameHelp}</p>
          </div>
          <div class="xxd-field">
            <label class="xxd-label" for="oidc-discovery-url">${words.oidc.discoveryUrlLabel}</label>
            <input class="xxd-input" id="oidc-discovery-url" name="oidcDiscoveryUrl" type="url" maxlength="500" value="${settings.oidcDiscoveryUrl ?? ''}" placeholder="https://login.microsoftonline.com/<tenant-id>/v2.0" aria-describedby="oidc-discovery-url-help">
            <p class="xxd-help" id="oidc-discovery-url-help">${words.oidc.discoveryUrlHelp}</p>
          </div>
          <div class="xxd-field">
            <label class="xxd-label" for="oidc-client-id">${words.oidc.clientIdLabel}</label>
            <input class="xxd-input" id="oidc-client-id" name="oidcClientId" maxlength="200" value="${settings.oidcClientId ?? ''}" autocomplete="off">
          </div>
          <div class="xxd-field">
            <label class="xxd-label" for="oidc-client-secret">${words.oidc.clientSecretLabel}</label>
            <input class="xxd-input" id="oidc-client-secret" name="oidcClientSecret" type="password" maxlength="500" autocomplete="new-password" placeholder="${settings.hasOidcClientSecret ? words.oidc.clientSecretKeepPlaceholder : words.oidc.clientSecretPlaceholder}" aria-describedby="oidc-client-secret-help">
            <p class="xxd-help" id="oidc-client-secret-help">${settings.hasOidcClientSecret ? words.oidc.clientSecretSavedHelp : words.oidc.clientSecretHelp}</p>
            ${settings.hasOidcClientSecret ? html`<label class="xxd-cluster deployment-clear-secret"><input type="checkbox" id="oidc-clear-secret" name="clearOidcClientSecret"><span>${words.oidc.clearSecret}</span></label>` : ''}
          </div>
          <div class="xxd-field">
            <span class="xxd-label">${words.oidc.callbackUrlLabel}</span>
            <div class="xxd-clipboard"><code>${settings.callbackUrl}</code><button type="button" class="xxd-btn" data-size="xs" data-copy="${settings.callbackUrl}" data-copy-done="${words.oidc.callbackCopied}">${PageShell.icon('Copy', 14)}${words.oidc.copyCallback}</button></div>
            <p class="xxd-help">${words.oidc.callbackUrlHelp}</p>
          </div>
        </div>
      </div>
    </div>
  </section>
  <section class="xxd-group" aria-labelledby="deployment-signin-title">
    <h2 class="xxd-group__title" id="deployment-signin-title">${words.signIn.title}</h2>
    <div class="xxd-group__body">
      <div class="xxd-row">
        <div class="xxd-row__text"><span class="xxd-row__title" id="disable-email-label">${words.signIn.disableEmailLabel}</span><span class="xxd-row__desc" id="disable-email-help">${words.signIn.disableEmailHelp}</span></div>
        <div class="xxd-row__control"><input type="checkbox" role="switch" class="xxd-switch" id="disable-email-sign-in" name="disableEmailSignIn" aria-labelledby="disable-email-label" aria-describedby="disable-email-help" ${settings.disableEmailSignIn ? new SafeHtml('checked') : ''}></div>
      </div>
    </div>
  </section>
  <section class="xxd-group" aria-labelledby="deployment-workspace-title">
    <h2 class="xxd-group__title" id="deployment-workspace-title">${words.defaultWorkspace.title}</h2>
    <div class="xxd-group__body">
      <div class="xxd-row">
        <div class="xxd-row__text"><label class="xxd-row__title" for="default-workspace-id">${words.defaultWorkspace.label}</label><span class="xxd-row__desc" id="default-workspace-help">${words.defaultWorkspace.help}</span></div>
        <div class="xxd-row__control">
          <label class="xxd-select" data-size="sm"><select id="default-workspace-id" name="defaultWorkspaceId" aria-describedby="default-workspace-help">
            <option value="" ${settings.defaultWorkspaceId === null ? new SafeHtml('selected') : ''}>${words.defaultWorkspace.none}</option>
            ${workspaceOptions}
          </select></label>
        </div>
      </div>
    </div>
  </section>
  <section class="xxd-group" aria-labelledby="deployment-limits-title">
    <h2 class="xxd-group__title" id="deployment-limits-title">${words.publishLimit.title}</h2>
    <div class="xxd-group__body">
      <div class="xxd-row">
        <div class="xxd-row__text xxd-stack deployment-fields">
          <div class="xxd-field">
            <label class="xxd-label" for="publishes-per-person-per-day">${words.publishLimit.label}</label>
            <input class="xxd-input" id="publishes-per-person-per-day" name="publishesPerPersonPerDay" type="number" min="1" max="${MAX_PUBLISHES_PER_PERSON_PER_DAY}" step="1" value="${settings.publishesPerPersonPerDay ?? ''}" placeholder="${PUBLISHES_PER_PERSON_PER_DAY}" aria-describedby="publishes-per-person-per-day-help">
            <p class="xxd-help" id="publishes-per-person-per-day-help">${words.publishLimit.help(PUBLISHES_PER_PERSON_PER_DAY)}</p>
          </div>
        </div>
      </div>
    </div>
  </section>
  <div class="xxd-cluster">
    <button type="submit" class="xxd-btn" data-variant="primary">${m.settings.save}</button>
  </div>
</form>`
  }
}
