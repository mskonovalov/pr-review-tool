import type { LineCounts } from '../../contract/pullrequest.ts'
import { readPullRequestCounter } from '../page/dom.ts'

const statClass = 'prr-diffstat'

const part = (className: string, text: string) => {
  const element = document.createElement('span')
  element.className = className
  element.textContent = text
  return element
}

const count = (value: number) => value.toLocaleString('en-US')

export const removeDiffstat = () => {
  document.querySelectorAll(`.${statClass}`).forEach((stat) => {
    stat.remove()
  })
}

// GitHub's own numbers stay in the page, hidden by the stylesheet while this element stands before them.
export const renderDiffstat = (left: LineCounts) => {
  const found = readPullRequestCounter(document)
  const same = found?.counts.additions === left.additions && found.counts.deletions === left.deletions
  if (found === undefined || same) {
    removeDiffstat()
    return
  }
  const added = `+${count(left.additions)}`
  const deleted = `-${count(left.deletions)}`
  const allAdded = `+${count(found.counts.additions)}`
  const allDeleted = `-${count(found.counts.deletions)}`
  const existing = found.counter.querySelector(`:scope > .${statClass}`)
  if (existing?.textContent === `${added} ${deleted} (${allAdded} ${allDeleted})`) return
  removeDiffstat()
  const stat = part(statClass, '')
  stat.title = "Lines left to read once what Limelight skims is taken out; GitHub's count is in brackets."
  const all = part('prr-diffstat-all', '')
  all.append('(', part('prr-diffstat-added', allAdded), ' ', part('prr-diffstat-deleted', allDeleted), ')')
  stat.append(part('prr-diffstat-added', added), ' ', part('prr-diffstat-deleted', deleted), ' ', all)
  found.counter.prepend(stat)
}
