import type { HunkRange } from '../../contract/hunk.ts'
import type { FileStatus } from '../../contract/pullrequest.ts'

export const changesPath = /^\/[^/]+\/[^/]+\/pull\/\d+\/changes(\/|$)/

export const pullRequestPagePath = /^\/[^/]+\/[^/]+\/pull\/\d+(?=\/|$)/

export const pullRequestKey = (pathname: string) => changesPath.exec(pathname)?.[0].replace(/\/changes\/?$/, '')

export const pullRequestOf = (pathname: string) => pullRequestPagePath.exec(pathname)?.[0]

export const selectors = {
  progressiveList: '[data-testid="progressive-diffs-list"]',
  virtualizedList: '[data-testid="virtualized-diffs-list"]',
  fileBlock: ':scope > * > [role="region"][id^="diff-"]',
  fileTree: '[role="tree"][aria-label="File Tree"]',
  treeFile: '[role="treeitem"]:not([aria-expanded])',
  treeFilter: '#diff-file-tree-filter',
  fileHeader: '[data-diff-header-wrapper]',
  hiddenText: '.sr-only',
  diffstat: '[data-testid="addition diffstat"], [data-testid="deletion diffstat"], [data-testid="neutral diffstat"]',
  collapseButton:
    'button[data-telemetry-action="shared.file_header.collapse"], button[data-telemetry-action="shared.file_header.expand"]',
  loadedDiff: '[data-diff-anchor]',
  diffTable: 'table[role="grid"]',
  hunkHeaderRow: 'tr:has(> td[data-diff-cell="hunk"])',
  lineRow: 'tr:has(> td[data-diff-cell="line-number"])',
  lineNumberCell: {
    left: ':scope > td[data-diff-cell="line-number"][data-diff-side="left"]',
    right: ':scope > td[data-diff-cell="line-number"][data-diff-side="right"]',
  },
  textCell: {
    left: ':scope > td[data-diff-cell="text"][data-diff-side="left"]',
    right: ':scope > td[data-diff-cell="text"][data-diff-side="right"]',
  },
  splitRow:
    'tr:has(> td[data-diff-cell="line-number"][data-diff-side="left"] + td[data-diff-cell="text"][data-diff-side="left"] + td[data-diff-cell="line-number"][data-diff-side="right"])',
  twoSidedRow:
    'tr:has(> td[data-diff-cell="line-number"][data-diff-side="left"]):has(> td[data-diff-cell="line-number"][data-diff-side="right"])',
  pullRequestTitle: '[data-component="PageHeader"] h1',
  pullRequestLineCounts: '[data-component="PageHeader"] .sr-only',
  pullRequestDescription: 'section[data-hpc] .markdown-body',
  embeddedData: 'react-app[app-name="repo"] script[type="application/json"][data-target="react-app.embeddedData"]',
  statusIcon: {
    added: '.octicon-file-added',
    modified: '.octicon-file-diff',
    renamed: '.octicon-file-moved',
    removed: '.octicon-file-removed',
  } satisfies Record<FileStatus, string>,
}

export const lineCountsPattern = /^Lines changed: ([\d,]+) additions? & ([\d,]+) deletions?$/

export const observedAttributes = ['data-testid', 'role', 'id', 'aria-label', 'aria-expanded', 'data-telemetry-action']

export const collapsedAction = 'shared.file_header.expand'

export const lineBarClass = 'prr-line-bar'

export const fileBlockSelector = (pathDigest: string) => `:scope > * > [role="region"][id="diff-${pathDigest}"]`

export const fileWrapperSelector = (blockId: string) =>
  `${selectors.progressiveList} > :has(> [role="region"][id="${blockId}"])`

const quoted = (text: string) => `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

export const treeFileSelector = (path: string) => `${selectors.fileTree} [role="treeitem"][id=${quoted(path)}]`

export const fileHeaderSelector = (blockId: string) => `[id="${blockId}"] > ${selectors.fileHeader}`

const lineNumbers = (start: number, length: number) => Array.from({ length }, (_, index) => start + index)

export const hunkRowsSelector = (
  blockId: string,
  barSelector: string,
  range: HunkRange,
) => {
  const lineCells = [
    ...lineNumbers(range.oldStart, range.oldLength).map((line) => ['left', line] as const),
    ...lineNumbers(range.newStart, range.newLength).map((line) => ['right', line] as const),
  ].map(
    ([side, line]) =>
      `:has(> td[data-diff-cell="line-number"][data-diff-side="${side}"][data-line-number="${String(line)}"])`,
  )
  return `[id="${blockId}"] table:has(${barSelector}) tr:is(${lineCells.join(', ')})`
}
