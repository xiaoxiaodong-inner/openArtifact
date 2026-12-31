import { m } from './common.js'

const frame = document.getElementById('template-preview-frame')
const themeButtons = [...document.querySelectorAll('[data-template-theme]')]

function setTheme(theme) {
  if (!frame || (theme !== 'light' && theme !== 'dark')) return
  const base = frame.dataset.previewBase
  if (!base) return
  for (const button of themeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.templateTheme === theme))
  }
  frame.src = `${base}?theme=${theme}`
}

async function copyPrompt(text) {
  try {
    await navigator.clipboard.writeText(text)
    Xxd.toast(m.client.home.templatePromptCopied, { tone: 'success' })
  } catch {
    Xxd.toast(m.client.home.templatePromptCopyFailed, { tone: 'danger' })
  }
}

document.addEventListener('click', event => {
  const themeBtn = event.target.closest('[data-template-theme]')
  if (themeBtn) {
    setTheme(themeBtn.dataset.templateTheme)
    return
  }
  const copyBtn = event.target.closest('[data-copy-template-prompt]')
  if (copyBtn) {
    copyPrompt(copyBtn.dataset.copyTemplatePrompt ?? '')
  }
})
