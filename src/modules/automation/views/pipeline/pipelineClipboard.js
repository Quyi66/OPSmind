export async function copyPipelineText(text, trigger) {
  const clipboard = globalThis.navigator?.clipboard
  if (typeof clipboard?.writeText === 'function') {
    try {
      await clipboard.writeText(text)
      return true
    } catch {
      // Try the legacy clipboard path when the browser denies direct access.
    }
  }

  const doc = trigger?.ownerDocument ?? globalThis.document
  if (typeof doc?.execCommand !== 'function') return false

  const container = trigger?.closest('[role="dialog"]') ?? doc.body
  const previousFocus = doc.activeElement
  const textarea = doc.createElement('textarea')
  textarea.value = text
  textarea.readOnly = true
  textarea.tabIndex = -1
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  container.appendChild(textarea)

  try {
    textarea.focus({ preventScroll: true })
    textarea.select()
    return doc.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
    previousFocus?.focus?.({ preventScroll: true })
  }
}
