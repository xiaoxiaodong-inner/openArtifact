import { element, icon, m, userMessageOf } from '../common.js'

const words = m.viewerClient.review
const MAX_THREADS = 20

function button(label, onClick, variant = 'ghost') {
  return element('button', { type: 'button', className: 'xxd-btn', 'data-size': 'sm', 'data-variant': variant, onClick }, label)
}

/** The editor chooses a fixed set of suggestions. Later comments stay outside this review. */
export class ReviewPanel {
  constructor({ config, threads, versions, compare, drawer, stage }) {
    this.config = config
    this.threads = threads
    this.versions = versions
    this.compare = compare
    this.drawer = drawer
    this.stage = stage
  }

  render() {
    const waiting = this.threads.all.filter(thread => thread.forAgent && thread.isOpen)
    const batch = this.threads.review
    if (!batch && !waiting.length) return null
    const actions = element('div', { className: 'review-actions' })
    const heading = element('strong')
    const panel = element('section', { className: 'review-panel', 'aria-label': words.title },
      element('div', { className: 'review-panel__title' }, icon('Bot', 16), heading))
    if (!batch) {
      heading.textContent = words.waiting(waiting.length)
      actions.append(button(words.pick, () => this.pick(waiting), 'primary'))
    } else {
      const { state, baseVersion, resultVersion, stale } = batch
      const available = state === 'queued' || batch.reclaimable
      const selected = waiting.filter(thread => batch.commentIds.includes(thread.id))
      heading.textContent = state === 'ready' ? words.ready(resultVersion)
        : stale ? words.stale : available ? words.queued : words[state]
      panel.append(element('p', {}, ['v' + baseVersion, words.waiting(batch.commentIds.length), selected.map(t => '#' + t.number).join(', '), batch.client].filter(Boolean).join(' · ')))
      if (batch.message) panel.append(element('p', {}, batch.message))
      if (batch.requestedBy !== this.config.viewer.userId && batch.requesterName) {
        panel.append(element('p', {}, words.requester(batch.requesterName)))
      }
      if (available && !stale && batch.requestedBy === this.config.viewer.userId) {
        panel.append(element('p', {}, words.hint))
        const text = element('textarea', { className: 'xxd-textarea', rows: 4, readonly: true, 'aria-label': words.manual }, words.prompt(batch))
        text.addEventListener('focus', () => text.select())
        const manual = element('details', { 'data-review-manual': batch.batchId }, element('summary', {}, words.manual), text)
        panel.append(manual)
        actions.append(button(words.copy, () => this.#copy(batch), 'primary'))
      }
      if (resultVersion) {
        if (this.versions.shown === resultVersion) {
          actions.append(button(words.compare, () => this.#compare(resultVersion)))
          actions.append(button(words.accept, () => this.#close(batch, 'accepted'), 'primary'))
        } else {
          actions.append(button(words.viewVersion(resultVersion), () => this.#compare(resultVersion), 'primary'))
        }
      }
      actions.append(button(resultVersion ? words.revise : words.cancel, () => this.#close(batch, 'cancelled')))
      if (waiting.length > selected.length) panel.append(element('p', {}, words.later(waiting.length - selected.length)))
    }
    panel.append(actions)
    return panel
  }

  pick(threads) {
    if (!this.versions.isShowingLatest) return Xxd.toast(words.latest, { within: this.stage })
    const baseVersion = this.versions.shown
    const dialog = element('dialog', { className: 'xxd-dialog review-picker', 'aria-labelledby': 'review-title' })
    const instructions = element('textarea', { className: 'xxd-textarea', rows: 3, maxlength: 1000, placeholder: words.instructions, 'aria-label': words.instructions })
    const choices = threads.map((thread, index) => element('label', {},
      element('input', { type: 'checkbox', name: 'commentId', value: thread.id, checked: index < MAX_THREADS }),
      element('span', {}, '#' + thread.number + ' · ' + thread.root.body)))
    const error = element('p', { role: 'alert' })
    const send = element('button', { type: 'submit', className: 'xxd-btn', 'data-variant': 'primary' })
    const form = element('form', {},
      element('h2', { id: 'review-title' }, words.title),
      element('p', {}, words.explain(baseVersion)),
      element('div', { className: 'review-picker__choices' }, choices),
      instructions, error,
      element('div', { className: 'review-actions' }, button(m.viewerClient.actions.cancel, () => dialog.close()), send))
    const selected = () => new FormData(form).getAll('commentId')
    let busy = false
    let failureMessage = ''
    const update = () => {
      const count = selected().length
      error.textContent = count > MAX_THREADS ? words.tooMany : failureMessage
      send.disabled = busy || !count || count > MAX_THREADS
      send.textContent = words.send(count)
    }
    form.addEventListener('change', update)
    form.addEventListener('submit', async event => {
      event.preventDefault()
      if (send.disabled) return
      busy = true
      failureMessage = ''
      update()
      try {
        const { batch } = await this.threads.changeReview('', { commentIds: selected(), instructions: instructions.value.trim(), baseVersion })
        dialog.close()
        await this.#copy(batch)
      } catch (failure) {
        failureMessage = userMessageOf(failure)
        busy = false
        update()
      }
    })
    update()
    dialog.append(form)
    dialog.addEventListener('close', () => dialog.remove(), { once: true })
    document.body.append(dialog)
    Xxd.openDialog(dialog)
  }

  async #copy(batch) {
    let copied = false
    try {
      copied = await Xxd.copyText(words.prompt(batch))
    } catch {
      // A denied clipboard must never turn a successful submission into another POST.
    }
    if (!copied) {
      const manual = document.querySelector(`[data-review-manual="${CSS.escape(batch.batchId)}"]`)
      if (manual) {
        manual.open = true
        manual.querySelector('textarea').focus()
      }
    }
    Xxd.toast(copied ? words.copied : words.copyFailed, { within: this.stage })
  }

  async #compare(version) {
    try {
      if (this.drawer.isSheet) this.drawer.close()
      await this.versions.refresh()
      if (await this.versions.show(version)) await this.compare.start()
    } catch (error) {
      Xxd.toast(userMessageOf(error), { tone: 'danger', within: this.stage })
    }
  }

  async #close(batch, state) {
    if (state === 'cancelled' && !await Xxd.confirmDialog({
      title: batch.resultVersion ? words.revise : words.cancel,
      message: batch.resultVersion ? words.release : words.cancelMessage, cancelLabel: m.viewerClient.actions.cancel, confirmLabel: words.confirm,
    })) return
    try {
      await this.threads.changeReview('/close', { batchId: batch.batchId, expected: batch.state, state })
      Xxd.toast(state === 'accepted' ? words.accepted : words.released, { within: this.stage })
    } catch (error) {
      Xxd.toast(userMessageOf(error), { tone: 'danger', within: this.stage })
    }
  }
}
