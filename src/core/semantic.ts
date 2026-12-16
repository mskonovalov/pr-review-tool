import type { ChangeItem, ChangeKind } from '../contract/plan.ts'
import type { SemanticChange } from '../contract/pullrequest.ts'
import type { Move } from './moves.ts'

const parsedExtensions = '.ts .mts .cts .tsx .js .jsx .mjs .cjs .es6 .py .pyi .go .sh .hcl .tf .tfvars'.split(' ')

export const isParsed = (path: string) => {
  const extension = /\.[^./]+$/.exec(path)?.[0]
  return extension === undefined || parsedExtensions.includes(extension)
}

const symbols: Record<ChangeKind, string> = {
  added: '+',
  modified: '~',
  deleted: '−',
  moved: '⇄',
  renamed: '→',
  reordered: '↕',
  cosmetic: '≈',
}

export const topLevel = 'orphan'
export const unparsedChunk = 'chunk'

const describeChange = (change: SemanticChange, moves: Move[]): ChangeItem => {
  const kind = change.changeType === 'modified' && change.cosmetic ? 'cosmetic' : change.changeType
  const name = change.entityType === topLevel ? 'top-level code' : change.name
  const was = change.oldName === undefined ? '' : ` (was ${change.oldName})`
  const subject = change.entityType === topLevel ? name : `${change.entityType.replaceAll('_', ' ')} ${name}`
  const lines = `lines ${String(change.startLine)}–${String(change.endLine)}`
  const note = kind === 'cosmetic' ? ', comments or formatting only' : ''
  const move = moves.find(({ from, to }) => from === change || to === change)
  if (move !== undefined) {
    const other = move.to === change ? { word: 'from', path: move.from.path } : { word: 'to', path: move.to.path }
    return {
      kind: 'moved',
      text: `${symbols.moved} ${name} (${other.word} ${other.path.slice(other.path.lastIndexOf('/') + 1)})`,
      title: `moved ${subject} ${other.word} ${other.path}, ${move.edited ? 'edited' : 'unchanged'}, ${lines}`,
    }
  }
  return {
    kind,
    text: `${symbols[kind]} ${name}${was}`,
    title: `${change.changeType} ${subject}${was}, ${lines}${note}`,
  }
}

export const describeChanges = (changes: SemanticChange[], moves: Move[] = []): ChangeItem[] =>
  changes.filter(({ entityType }) => entityType !== unparsedChunk).map((change) => describeChange(change, moves))
