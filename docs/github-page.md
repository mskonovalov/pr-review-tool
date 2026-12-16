# GitHub's Files changed page

What the extension relies on, as observed on 30 November 2026 in a signed-in Chrome on public pull requests in `vitejs/vite` (#24206: 12 files, #8478: 93, #16129: 121, #12165: 143, #16471: 165). Every selector the extension uses lives in `src/github/page/selectors.ts`.

## Which page is served

- Signed in, `/<owner>/<repo>/pull/<n>/changes` is a React page inside `<react-app app-name="repo">`. `/pull/<n>/files` redirects to `/changes`.
- Signed out, `/changes` redirects to `/files`, which serves the older server-rendered page (`copilot-diff-entry`, `.js-file`). None of the selectors below match it, so the extension does nothing there. Automated checks therefore need a signed-in browser.
- Moving from the Conversation tab to Files changed is an in-page navigation: the document and its globals survive, and the diff list is rendered afterwards.

## Pull request title

- The pull request's line counter is inside `[data-component="PageHeader"]`, in an element with a generated class name. Its children are two `span[aria-hidden="true"]` ("+264" and "-143"), a `.sr-only` `span` reading "Lines changed: 264 additions & 143 deletions", and a `div` of five squares (seen on #23877 on 15 December 2026). The extension finds the counter by that hidden text. The Conversation page has the same counter.
- The page's only `h1` sits inside `[data-component="PageHeader"]`. It holds the title in a `span` and, in a `.sr-only` `span`, " - #<number>" (seen on a private pull request on 1 December 2026).

## Pull request description

- The Files changed page does not hold the description: its embedded data has the title only, and its `og:description` meta tag stops at 200 characters.
- The Conversation page, `/<owner>/<repo>/pull/<n>`, has it as the `.markdown-body` inside `section[data-hpc]`, in the HTML the server sends (seen on vitejs/vite#20373 on 1 December 2026; that HTML held no other `.markdown-body`).

## File container

There are two layouts, picked by GitHub per pull request.

- `[data-testid="progressive-diffs-list"]` (seen up to 143 files and 8,272 changed lines). A flex column. Its children are one wrapper `div` per file, with an inline `content-visibility: auto; contain-intrinsic-size` style, then a trailing placeholder `svg`. All files were in the DOM about four seconds after load, including the 143-file PR.
- `[data-testid="virtualized-diffs-list"]` (seen at 165 files and 12,480 changed lines). One child of fixed height (252,302 px for #16471) holds absolutely positioned rows `div[data-index][data-path-digest]` with an inline `top`. Only the files near the viewport exist in the DOM; scrolling mounts and unmounts them.

CSS ordering works on the progressive list: a stylesheet rule `[data-testid="progressive-diffs-list"] > :has(> #diff-<digest>) { order: -1 }` moved the last file visually to the top. It cannot work on the virtualized list, where position comes from each row's `top` and most files are not in the DOM. On a virtualized list the extension changes nothing and shows a notice that the pull request is too large to group.

A `div` the extension inserted as a child of the progressive list survived collapsing and expanding files. The extension's toolbar and group headings are such children, placed with negative `order` so GitHub's trailing placeholder stays last; its per-file group, description and priority dropdowns sit in a `div` appended to each file's `[data-diff-header-wrapper]`, as a row under GitHub's header. Placed next to the `h3` instead, they squeezed the file name to zero width (seen at a 1272 px viewport). On #24206 all three survived collapsing files through GitHub's control, and the visual order of the file blocks followed the extension's order.

## File block

- `div[role="region"][id="diff-<digest>"]`, the direct child of each wrapper (or of each virtualized row). `<digest>` is the lowercase hex SHA-256 of the file path; the virtualized row's `data-path-digest` is the same value.
- The region's `aria-labelledby` points to an `h3` whose `a > code` holds the path, wrapped in U+200E marks. For a renamed file (#16137) the heading holds both paths, truncated with "…", plus visually hidden "<old> renamed to <new>". The extension therefore finds each block from the file tree's path (see below) rather than from the heading. For all 35 files of #16137, 14 of them renamed, `#diff-<sha256(tree path)>` found the block.
- The header is `[data-diff-header-wrapper]` inside the region. Its text includes `+46`, `-3` and visually hidden `.sr-only` "Lines changed: 46 additions & 3 deletions" (singular "addition"/"deletion" for one). A file without changed lines (a rename without content changes; binary and empty files in #12165) has neither this text nor the diffstat boxes (`[data-testid="addition diffstat"]`, `"deletion diffstat"`, `"neutral diffstat"`) that every other header shows; the extension counts such a file as 0/0. Summed over #16137 these counts equal the REST API's totals (+298 / −324).
- The file's status is not shown in the header.

## Collapse control

- The first button in the header. It carries `data-telemetry-action="shared.file_header.collapse"` while the file is expanded and `"shared.file_header.expand"` while collapsed; it is the same element in both states. Its tooltip reads "Collapse file" / "Expand file", and its icon is `octicon-chevron-down` / `octicon-chevron-right`.
- Collapsing removes the diff table from the DOM; the region keeps only its header.
- Collapse state is not kept across a reload.
- A click on the control does nothing until the file's diff has loaded. On #16129 (121 files) the diffs loaded a few at a time over more than a minute; until then the file's body is a nested `div[role="region"][aria-label="Loading <path>"]` with the same `id` and skeleton bars. A loaded body contains an element with `data-diff-anchor` (the diff table, "File renamed without changes.", or the "Load Diff" notice); the extension folds a file only once that element is there. A collapsed file has neither.
- A click that lands shows in the DOM after a delay (361 ms measured on #16129), longer than the extension's 250 ms settle delay, so the extension remembers its own clicks until they show.

## File tree

- `[role="tree"][aria-label="File Tree"]`. Leaf items are `[role="treeitem"]` without `aria-expanded`; their `id` is the full file path.
- It lists every file, also on the virtualized layout, but only while every folder in it is expanded: collapsing a folder removes its files from the DOM. The extension then cannot read every file's status, treats the page as not recognised, and recovers when the folder is expanded again.
- Each leaf holds a link to `#diff-<digest>`. A link of the extension's own with the same address scrolled to the file as GitHub's does (file top at 119 px against 118 px on #24206).
- The tree's parent holds a heading, a `span` and the tree. A list placed after the tree was still in the page after the extension had collapsed files (seen on #24206).
- Above the tree, `#diff-file-tree-filter` is a flex row with the filter input and GitHub's "Filter options" button. A 32 px button appended to it took its width from the input and stayed in the row (seen on #16137).
- The leaf's icon gives the status: `octicon-file-added`, `octicon-file-diff` (modified), `octicon-file-moved` (renamed), `octicon-file-removed`. For #16471 the counts (43 added, 101 modified, 18 renamed, 3 removed) matched GitHub's REST API.

## Diff rows

Observed in split view.

- Rows are `tr` elements with only a generated class.
- Cells carry `data-diff-cell` (`hunk`, `line-number`, `text`, `empty`), `data-diff-side` (`left`, `right`), `data-line-number`, and `data-diff-line-key="b:<n>-l:<left line>-r:<right line>"`.
- An unchanged line's row has a `line-number` and a `text` cell on each side, with the same text in both `text` cells. A row that only adds a line has two `empty` cells with `data-diff-side="left"` in place of the left pair. Nothing but generated class names marks a row as changed, so the extension treats a row as changed when a side is missing or the two texts differ.
- In an added file's table every row has three cells: one `empty` cell with `data-diff-side="left"`, then the right `line-number` and `text` cells (seen on #20373 on 1 December 2026). No row has a line number on both sides.
- A hunk starts with a row holding `td[data-diff-cell="hunk"]` whose text is the hunk header, for example `@@ -26,13 +26,7 @@ export class ViteRuntime {`. The rows up to the next hunk row belong to it.

## Comparison endpoints

- `react-app[app-name="repo"] script[data-target="react-app.embeddedData"]` holds the server-rendered page data. Its `payload.pullRequestsChangesRoute.comparison.fullDiff.baseOid` and `headOid` matched the REST API's base and head for #24206.
- `fullDiff.baseOid` is the base branch's commit, not the commit the diff starts from. On #24166 (seen on 1 December 2026) it was `c732677` while the merge base was `9a8d1a9`.
- `payload.pullRequestsChangesRoute.diffContents` holds the diffs of the first files only (5 of 12 on #24166). Each entry's `oldCommitOid` and `newCommitOid` are the two commits of the diff shown; on #24166 `oldCommitOid` was the merge base. The extension reads the semantic diff's commits from the first entry.
- `diffContents` can be empty. On a pull request of a private repository (8 files, seen on 14 December 2026) the page and its copy held none, while each `diffSummaries` entry carried a `diffContentCacheKey` and the page's feature list named `prs_files_changed_persist_diff_entries`: GitHub keeps the diff entries in the browser (IndexedDB `offline_cache_v2::<login>::pull-request-diff-entries`) and expanding a file made no request. Three other pull requests still had `diffContents` the same day.
- `/<owner>/<repo>/pull/<n>/page_data/diff_entries?paths=<path>&w=0&range=<head commit>`, fetched from the page with the header `x-requested-with: XMLHttpRequest`, returns an array with that file's entry in the shape of `diffContents`, `oldCommitOid` and `newCommitOid` included (0.5 s; 406 without the header, 400 without parameters). GitHub's own code encodes each path before joining them with commas, and sends `<base>..<head>` as `range` for a view of some commits. Asked for all 24 files of #23877 at once (seen on 14 December 2026) it returned 24 entries in 0.7 s, 22 of them with lines; the lock file's entry had none. `comparison.fullDiff.headOid` is the head commit.
- A view of some commits (`/pull/<n>/changes/<commit>` or `/changes/<commit>..<commit>`) has no `pullRequestsChangesRoute`: the same data is under `payload.pullRequestsChangesWithRangeRoute` (seen on #23877 on 14 December 2026). Its `comparison.selectedRange` holds the `baseOid` and `headOid` shown, next to `fullDiff`; for the whole pull request `selectedRange` is `null`. Its `diffContents` entries name the two commits of that view.
- `payload.pullRequestsChangesRoute.diffSummaries` lists every changed file, in the order of the file tree: `path`, `changeType` (`ADDED`, `MODIFIED`, `RENAMED`, `REMOVED`), `linesAdded` and `linesDeleted`. On #23877 (24 files, seen on 9 December 2026) the statuses and the counts were those the page shows. The copy of the Files changed page fetched from the Conversation page holds it too, with `diffContents` for 22 of the 24 files; each entry's `diffLines` are the unified diff's lines (`type` `HUNK`, `CONTEXT`, `ADDITION` or `DELETION`, `text` with its leading marker, `left` and `right` line numbers). In an added file `left` is `null` on every line. Laid out as split-view rows, the 25 runs of changed lines of #23877 had the ranges, hunk headers and text read from the page's rows (seen on 14 December 2026).
- `payload.pullRequestsChangesRoute.virtualizeDiffEntries` was `false` on #23877 and on #23319 (246 files, shown as a progressive list). It has not been seen `true`; the extension takes `true` to mean the virtualized list.
- `payload.pullRequestsLayoutRoute.pullRequest.headBranch` is the pull request's branch name, without the owner. It is in the data of the Files changed page and of the Conversation page (seen on #20373 on 4 December 2026).
- In-page navigation does not refresh this data: after Conversation → Files changed it still described the first page load. The extension therefore trusts it only until the first in-page navigation of the document. After that it fetches the page's own address and reads the same data from the copy: on #20373 (seen on 1 December 2026) the copy, about 900 kB, held the changes route with its commits while the page's data held none.

## File contents

- `/<owner>/<repo>/raw/<commit>/<path>`, fetched from the page, redirects to `raw.githubusercontent.com` and returns the file at that commit. It worked for a public and for a private repository.

## Hunk folding

- Clicking GitHub's "Expand file from line … to line …" in a hunk header re-renders the diff table (on #16129 it replaced the table) and can merge neighbouring hunks into a new header, such as `@@ -45,30 +45,30 @@`. A hunk label whose range no longer matches a header then folds nothing.
- The extension hides a hunk's rows with a stylesheet rule that applies only inside the table containing that hunk's own bar row, so a table re-rendered without the bar shows every row.
- Verified in split view only; in other layouts no hunk is folded.

## Unstable parts

Class names carry generated suffixes (`diffEntry__YLOXdm`, `diffHeaderWrapper__INiK1j`) and are not used.
