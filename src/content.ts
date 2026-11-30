import { removeBanner, showBanner } from './banner.ts'
import { readPage } from './reader.ts'
import { changesPath, observedAttributes } from './selectors.ts'

const recognitionDeadlineMs = 10_000
const settleDelayMs = 250

const messages = {
  unrecognised: "PR review: page layout not recognised. GitHub's default view is shown.",
  virtualized: "PR review: this pull request is too large to group. GitHub's default view is shown.",
}

const state = { pathname: '', enteredAt: 0, scheduled: false, running: Promise.resolve() }

const update = async () => {
  if (!changesPath.test(location.pathname)) {
    state.pathname = ''
    removeBanner()
    return
  }
  if (location.pathname !== state.pathname) {
    state.pathname = location.pathname
    state.enteredAt = Date.now()
    setTimeout(schedule, recognitionDeadlineMs)
  }
  const readPathname = location.pathname
  const page = await readPage(document)
  if (location.pathname !== readPathname || (page.kind === 'ready' && !page.list.isConnected)) return
  if (page.kind === 'ready') removeBanner()
  else if (page.kind === 'virtualized') showBanner(messages.virtualized)
  else if (Date.now() - state.enteredAt >= recognitionDeadlineMs) showBanner(messages.unrecognised)
}

const schedule = () => {
  if (state.scheduled) return
  state.scheduled = true
  setTimeout(() => {
    state.scheduled = false
    state.running = state.running.then(update)
  }, settleDelayMs)
}

new MutationObserver(schedule).observe(document.body, {
  childList: true,
  subtree: true,
  attributeFilter: observedAttributes,
})
schedule()
