import type { FileStatus } from './reader.ts'

export const changesPath = /^\/[^/]+\/[^/]+\/pull\/\d+\/changes(\/|$)/

export const selectors = {
  progressiveList: '[data-testid="progressive-diffs-list"]',
  virtualizedList: '[data-testid="virtualized-diffs-list"]',
  fileTree: '[role="tree"][aria-label="File Tree"]',
  treeFile: '[role="treeitem"]:not([aria-expanded])',
  fileHeader: '[data-diff-header-wrapper]',
  hiddenText: '.sr-only',
  collapseButton:
    'button[data-telemetry-action="shared.file_header.collapse"], button[data-telemetry-action="shared.file_header.expand"]',
  statusIcon: {
    added: '.octicon-file-added',
    modified: '.octicon-file-diff',
    renamed: '.octicon-file-moved',
    removed: '.octicon-file-removed',
  } satisfies Record<FileStatus, string>,
}

export const lineCountsPrefix = 'Lines changed:'

export const fileBlockSelector = (pathDigest: string) => `:scope > * > [role="region"][id="diff-${pathDigest}"]`
