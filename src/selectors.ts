import type { FileStatus } from './reader.ts'

export const changesPath = /^\/[^/]+\/[^/]+\/pull\/\d+\/changes(\/|$)/

export const selectors = {
  progressiveList: '[data-testid="progressive-diffs-list"]',
  virtualizedList: '[data-testid="virtualized-diffs-list"]',
  fileBlock: ':scope > * > [role="region"][id^="diff-"]',
  fileTree: '[role="tree"][aria-label="File Tree"]',
  treeFile: '[role="treeitem"]:not([aria-expanded])',
  fileHeader: '[data-diff-header-wrapper]',
  hiddenText: '.sr-only',
  diffstat: '[data-testid="addition diffstat"], [data-testid="deletion diffstat"], [data-testid="neutral diffstat"]',
  collapseButton:
    'button[data-telemetry-action="shared.file_header.collapse"], button[data-telemetry-action="shared.file_header.expand"]',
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

export const fileBlockSelector = (pathDigest: string) => `:scope > * > [role="region"][id="diff-${pathDigest}"]`

export const fileWrapperSelector = (blockId: string) =>
  `${selectors.progressiveList} > :has(> [role="region"][id="${blockId}"])`
