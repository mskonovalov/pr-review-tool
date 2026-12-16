# UI plan — Limelight

## What this is

A Chrome extension that changes GitHub's own pull request "Files changed" page so that files are grouped, ordered and folded by importance. Labels come from path rules, from the user's own choice and, with a sign-in to an AI gateway, from the Jev model.

## Scope

In:

- The extension shell and build.
- Reading GitHub's Files changed page and changing it in place.
- Grouping, ordering and folding files; a toolbar; per-file badges and dropdowns.
- Manual recategorisation, stored locally.
- The mechanism for folding hunks inside a file, driven by labels supplied as data.
- A list of what changed in each unfolded file, from a semantic diff that runs inside the extension.
- Hiding runs of changed lines behind a bar, by the description Jev gives them.
- Labelling parts moved between files, and hiding the ones moved unchanged behind a bar.
- A second view of the file panel that lists files by category.

Out (later work, do not build): correcting a hunk's description, checking Jev's answers against labelled hunks, learning from corrections beyond storing them, other browsers, a standalone app.

GitHub keeps ownership of comments, suggestions, viewed marks and commit-range selection. The extension never clicks "Viewed" and never changes what GitHub stores.

## How the page is changed

- **Reordering** uses CSS ordering on the container of file blocks. Elements are not moved, so GitHub's renderer keeps its own order.
- **Hiding hunks** uses an injected stylesheet keyed on stable attributes of the rows. GitHub's elements are not edited.
- **Folding a file** presses GitHub's own collapse control.
- **Colour and dimming** use the same injected stylesheet. Each group has a colour: one of GitHub's theme colours, which follows the light or dark theme, unless the reviewer picked a fixed colour for the group on the options page. It colours the file's name in GitHub's file tree and in the file header, and the group's count in the toolbar; a bar of the same colour marks the file's row in the tree and the extension's row under the file header. The name of a `review` file is bold and that of a `skim` file is not. A `skim` file is dimmed in the file tree, and its header is dimmed while the file is folded.
- **Selectors** for everything on GitHub's page live in one module. When a required selector matches nothing, the extension shows "page layout not recognised", changes nothing, and leaves GitHub's default view.
- **The page is drawn once.** On opening a pull request the extension changes nothing but its toolbar, which shows a spinner and "Limelight is reading the pull request…". Meanwhile it reads the files and asks every question it has: the sign-in state, the semantic changes, and with a valid key the focus, the generated files, the descriptions of changed lines and the intent with its scores. Files that will be folded are treated as folded already, so nothing is asked about them. When no answer is outstanding, everything is applied in one step: order, folds, bars, the file panel and the toolbar. An answer that takes more than ten seconds from opening the page is not waited for: the page is drawn without it and changed when it arrives. After the first draw, later changes, such as the bars of a file the reviewer opens, are applied as they arrive, with the spinner shown in the toolbar while an answer is outstanding.
- **The questions start on any page of the pull request.** With a valid key, opening the Conversation, Commits or Checks page already fetches a copy of the Files changed page and reads from its data the list of changed files and the two commits (`parseFileList` in `src/github/input/reader.ts`). With those it reads the files and asks for the intent and its scores, the focus and the generated files. Nothing on that page is changed. The answers are kept for the pull request, so Files changed, opened from there, does not ask again. Without a valid key nothing is fetched or asked early.
- **The changed lines are described from there too.** Once every file is read, the files that Files changed will show open are taken from the same labels, focus and scores. Their diffs come from the copy's data, and those it leaves out from GitHub's own request for diffs, ten files at a time. The lines of each diff are laid out as the rows of the split view (`copiedRows` in `src/github/input/copied.ts`), so the runs, their ranges and the text sent to Jev are those the page gives. A run in a hunk that only moves lines within itself is left for the page, as is a file whose diff GitHub does not send, such as a large lock file.
- The answers kept are for one pair of commits. Files changed, reached without a page load, still fetches its own address to learn the commits it shows; when they differ, as after a push or in a view of some commits only, the answers are dropped and asked again. Until it knows them, an address is taken to show the commits it showed before, on an earlier visit or in the copy, so nothing waits for that check. A pull request that was drawn once is drawn at once, without the spinner, each time Files changed is opened again from another of its pages. Requests still running when another page of the same pull request opens carry on and are not asked twice.
- The two commits of the diff, of the whole pull request or of a view of some of its commits, are read from the page data, or, when GitHub left the diffs out of it, from GitHub's own request for the diff of the first file (`readCommitRangeOf` in `src/github/input/reader.ts`). When neither gives them, the page is drawn at once with what needs no file contents: nothing waits for them.
- **What could not be done is said.** A line in the toolbar, in the attention colour, names each thing the page is missing (`problemNote` in `src/core/problems.ts`): the commits of the diff could not be read, so no file was read and nothing was asked; some changed files could not be read, with their number; some questions to Jev in the queue got no answer, with their number. The focus and the intent report their own failures next to their answers.
- Elements the extension adds (toolbar, group headings, per-file dropdowns, fold bars) are its own nodes with its own class prefix, so they can be removed cleanly and never confused with GitHub's.

Breakage when GitHub changes its page is accepted and fixed when it happens. It must fail open: nothing hidden, nothing reordered.

## Labels model

Every changed file has:

- **group** — `infra`, `infra tests`, `production`, `e2e/integration tests`, `unit tests`, `docs`, `tooling`, `generated`. From path rules, first match wins.
- **description** — one entry of a catalogue (label + default priority). In this UI-only stage it is unset until the user picks one, except that a deleted file starts as `file deleted` and a renamed file as `file renamed`, both `skim`.
- **priority** — `review` or `skim`. This alone decides folding.

Priority is resolved in this order: the user's stored choice for this file in this PR; `skim` when every changed line of the file is hidden (see "Files whose changes are all hidden"); the description's default, when a description is set; the group's default (`production` and `infra` → `review`, everything else → `skim`). In a pull request about docs, `docs` defaults to `review` too: one whose goal, as Jev sees it, is docs (see "PR focus"), or whose changed files are all docs. Without an answer from Jev, the title decides in its place: it is about docs when it contains the word doc, docs, documentation or readme.

Labels come from one function, `labelsFor(files, stored, title, goal) → labels`, where `stored` holds this pull request's choices, the path rules and the catalogue, `title` is the pull request's title and `goal` is Jev's answer, if any. Today it applies path rules and stored choices. A model-backed version replaces it later without touching the UI.

Default path rules, in the default order (first match wins):

| Group | Rules |
|---|---|
| infra tests | test file pattern under an infra path |
| generated | lockfiles, snapshots, generated code |
| tooling | package manifests such as `package.json`, `pyproject.toml`, `go.mod`; config files of compilers, linters, formatters, bundlers, test runners, git hooks, editors and version managers, each by its own name, such as `tsconfig*.json`, `.eslintrc*`, `.prettierrc*`, `vite.config.*`; `Makefile` |
| infra | `**/infrastructure/**`, `*.tf`, `Dockerfile*`, `docker-compose*`, `.buildkite/**`, `.github/workflows/**`, helm/k8s manifests |
| e2e / integration tests | `**/e2e/**`, `**/integration/**`, `*.e2e-spec.*`, `*.integration.*` |
| unit tests | `*.spec.*`, `*.test.*`, `__tests__/**`, `__mocks__/**` |
| docs | `*.md`, `docs/**` |
| production | everything else |

Generated and tooling come before infra so that a lockfile or a `package.json` under an infra folder is not listed as infra. A YAML file is tooling only when a tool's own pattern names it; any other YAML file follows the remaining rules.

The full default lists are `defaultPathRules` in `src/core/labels.ts`. The options page shows them, one pattern per line for each group, and stores what the reviewer changes; stored rules then replace the defaults until "Restore defaults" is pressed. The groups are listed in the order they are tried, and ↑ and ↓ on a group move it; the infra tests rule always comes first. The same page has a colour picker for each group.

Starting catalogue of descriptions: behaviour change (`review`), config value change (`review`), pass-through wrapper, wiring, type declarations, moved code, rename or signature, dead code removal, file deleted, file renamed, comments only, imports, new dependency, dependency update, tests for new behaviour, mechanical test update (all `skim`).

## Semantic change list

Under the header of each unfolded file whose diff GitHub has loaded, the extension lists the functions, classes, methods and other named parts that changed: `+` added, `−` deleted, `~` modified, `→` renamed, `⇄` moved within the file, `↕` reordered, and `≈` for a change to comments or formatting only. Hovering an entry shows its kind and lines. Changed lines outside any named part are listed as "top-level code".

- The diff comes from [sem](https://github.com/Ataraxy-Labs/sem)'s core, wrapped by the crate in `sem-diff/` and compiled to WebAssembly. It covers TypeScript, JavaScript, Python, Go, Bash and Terraform. A file whose extension belongs to another language is not read and gets no list; a file without an extension is read, because it may be a script.
- `npm run build:sem` builds it in Docker into `sem-diff/out/`, which is committed, so type-checking and both builds need no Docker. The component file `sem_diff.wasm`, from which the committed files are made, is not committed.
- The content script fetches both versions of the file from GitHub and sends them to the extension's background worker, which runs the diff. Nothing leaves the browser.
- Every such file is read, the folded ones too, so that a part moved into or out of a folded file can be paired. Files are read eight at a time, the unfolded ones first. A folded `skim` file's list is hidden while it is folded.

## Line bars

In an unfolded file, some diff rows are replaced by a bar that says why they are hidden: a part moved to or from another file, a block of lines moved within the file, the body of a deleted part, or a run of changed lines that Jev described (see the sections below). Clicking a bar shows the rows again. The extension itself does not tell imports or comments from code; that is left to Jev, so it happens only with a valid key.

- A row is hidden only when every changed line on it, old and new, belongs to what the bar names. Changed blank lines that follow such rows are hidden with them; a blank line is read from the row's text on the page.
- When every changed line of a hunk is hidden behind such bars, the hunk's unchanged lines are hidden with them, so the hunk shows only its header and the bars. A hunk with any other change keeps its unchanged lines.
- The rows are hidden the way a `skim` hunk is, by a stylesheet rule that applies only while the bar is in the table.
- A row with a line number on one side only is a changed line. A row with a number on both sides is read in split view only, where the two texts can be compared; in another layout a file with such rows gets no bars.
- A renamed file gets no list.
- After an in-page navigation, such as a click on the Files changed tab, the page's own data still describes the earlier page. The extension then fetches a copy of the current page once and reads the commits of the diff from that copy, so the lists and bars appear without a reload.

## Moved parts

The semantic diff matches parts within one file, so a part moved to another file comes out as deleted in one file and added in the other. The extension pairs them across all files read so far, and pairs again each time more files have been read.

- A deleted part and an added part in different files with the same text are a move, "unchanged".
- Of the rest, a deleted and an added part with the same name and kind that share more than half of their lines are a move, "edited".
- A part is paired once. Top-level code is never paired.
- In both files' lists the pair shows as `⇄ name (to file)` and `⇄ name (from file)` in place of the `−` and `+` entries; hovering shows the full path and whether it was edited.
- The rows of a part moved unchanged are hidden behind a bar: "… moved from path, unchanged …" in the file it went to and "… moved to path …" in the file it left. A row is hidden only when every line on it belongs to a moved part. An edited part keeps its rows.

## Moved blocks of lines

A line diff shows lines moved within a file as removed in one place and added in another, and the semantic diff says only that the part around them was modified. The extension pairs such lines itself, from the rows of the diff, signed in or not.

- A block is a run of consecutive removed lines that comes back, in the same order and with the same indentation, as consecutive added lines elsewhere in the same file.
- A block needs at least three lines that hold a letter or a digit, with at least 20 letters and digits between them, so closing brackets, blank lines and short lists of names are not paired.
- Lines indented differently are not paired: they were changed where they are, as when a condition is put around them.
- Lines are paired once, the longest block first. Of two copies of what was removed, the first is the move and the other stays shown as new code.
- Both places are hidden behind a bar: "… moved to line N …" where the lines were, and "… moved from line N, unchanged …" where they are now. A row is hidden only when every changed line on it belongs to the block, so in split view a moved line that shares its row with another removed line stays shown.
- The blocks are "moved code" and are hidden only while that description is `skim`.
- A hunk that is a move within itself is left to its own bar, which covers the whole hunk (see "Lines left to read").

## Deleted parts

- When the semantic diff reports a whole part deleted (a function, method or class), the lines between its signature and its closing line are hidden behind a bar "… deleted body of <name> …"; the signature and the closing line stay shown. The signature ends at the part's first line that ends with `{` or `:`. A part without a closing line of brackets, as in Python, is hidden to its end.
- A body of fewer than two lines is not hidden, nor is a part that moved unchanged to another file, which is hidden whole as a moved part.
- A hunk that holds such a body is not folded whole, whatever its hunk label says.

## Files whose changes are all hidden

- When every run of changed lines in an open file is hidden, behind line bars or a hunk bar, the file's priority becomes `skim` for the page: it moves to its group's `skim` section and is folded like any other `skim` file. A file with no run, or with any run still shown, is left alone; so is one with a deleted body, whose signature and closing line stay shown.
- The file's row of dropdowns then reads, for example, "all changes skimmed: imports 2 · wiring 1": each run counted under what hid it (the bar's description or "moved code").
- Without a key this happens only to a file whose runs are all moved code. With a key it happens once Jev has answered for the file's last run, so the file folds some seconds after the page loads, or at once when the answers are stored.
- A file the reviewer opened by hand is never left with every change hidden. Opening a file folded this way shows every change in it: its bars are removed and do not come back on that page. The same happens to a file that was folded for another reason, such as a `skim` group, and opened by hand, once its last run is hidden; it is not folded again.

## Lines left to read

GitHub's counter in the pull request's header, such as "+853 -824", counts every changed line. The extension puts before it the lines left once what it skims is taken out, and GitHub's own count in brackets: "+96 -23 (+264 -143)" (`src/github/view/diffstat.ts`).

- A file the arrangement folds counts for nothing. Of an open file, the added and deleted lines behind bars are taken out (`hiddenLines` in `src/core/linefolds.ts`): a row changed on both sides is one line deleted and one added. A bar the reviewer opened by hand still counts as skimmed.
- A file shown without its bars, because it was opened by hand or for the intent with every change hidden, counts in full. So does a file shown in unified view, where no bars are placed.
- A file the page shows no rows of, because the reviewer marked it as viewed or collapsed it, or because GitHub has not loaded its diff, is counted from its copied diff when another page of the pull request fetched one, so that both pages show the same number. Without a copied diff it counts in full.
- GitHub's count in the brackets keeps its green and red, in normal weight; the lines left are bold.
- The other pages of the pull request (Conversation, Commits, Checks) show the same counter, with a valid key only, since without one nothing is read there. The count is worked out from the copied diffs (`hiddenInRows` in `src/core/rows.ts`): the same bars, and a hunk that only moves lines hidden whole. It is shown once nothing that changes it is outstanding: the focus, the scores, the copied diffs and every description asked for. A file found there to hide every change is noted as skimmed, as Files changed would note it. Hunk labels loaded from a file on the options page are not counted there.
- GitHub's two numbers are not edited. They are hidden by the stylesheet while the extension's element stands before them, and the squares after them stay as they are. When nothing is skimmed, with "Show all", and before the page is drawn, GitHub's counter is left alone.

## File panel by category

An icon button at the end of GitHub's file filter row, above the tree, switches the panel between the tree and a list of files by group. The choice is stored once for the browser and applies to every pull request.

- The groups appear in this order: infra, production, tooling, generated, infra tests, e2e/integration tests, unit tests, docs. A group without files is left out.
- Each group is a folder that a click on its heading opens or closes. Infra and production start open and the rest closed; what the reviewer opens or closes lasts until the page is reloaded.
- Inside a group, `review` files come before `skim` files. A file shows its name in the group's colour, bold for `review` and dimmed for `skim`, then its folder; `+`, `−` or `→` in front marks an added, removed or renamed file. A click goes to the file.
- GitHub's tree is hidden by a stylesheet rule and stays in the page, because the extension reads the files from it.
- With "show all" on, the button and the list are removed.

## PR focus

One value per PR, chosen in the toolbar: `feature/fix`, `refactor`, `docs`, `tests`.

- Default: the goal Jev sees in the pull request. Once the semantic changes of every parsed file are read, the extension asks Jev once per page, through the gateway (`src/core/models/jev.ts`), to choose one of the four values, by what the author says the change is: title first, then description, then files. Jev is given the title, the description (read from the Conversation page, cut to 4,000 characters) and every changed file with its group, line counts and semantic changes, cut to 40,000 characters in all. The toolbar shows the answer next to the selector, for example "Jev: refactor 0.95".
- An answer with confidence under 0.5 is shown as "Jev: unsure (docs 0.41)" and not used. A failed call is shown with its reason, for example "Jev: HTTP 403", and is not repeated until the page is reloaded. Without a valid key Jev is not asked at all (see "AI Gateway sign-in").
- Without a usable answer the default is `feature/fix` if any `production` or `infra` file has priority `review`; otherwise the group with the most changed lines.
- `feature/fix`: `review` files in production and infra first and expanded; then `skim` files in production/infra; e2e; unit tests; docs; generated.
- `refactor`: files whose description is moved code, rename or signature, wiring or type declarations are promoted next to the `review` files and expanded.
- `docs`: docs first and expanded.
- `tests`: e2e/integration, then unit, then infra tests, first and expanded.

Invariant in every focus: a production or infra file with priority `review` is never folded by the extension.

## AI Gateway sign-in

- The options page has an "AI Gateway" section with the gateway's URL, "Sign in", "Sign out" and the sign-in's state. The URL is typed in and stored in the browser; it is not part of the repository.
- "Sign in" runs the gateway's own browser sign-in, LiteLLM's native client contract (OAuth authorization code with PKCE): the extension reads `<gateway>/.well-known/litellm-cli-auth`, registers itself as a public client, and opens the gateway's sign-in page in a new tab. There the reviewer signs in through the gateway's identity provider, picks a team and approves.
- The gateway only redirects such a client to a loopback address, where nothing listens. The extension registers `http://127.0.0.1:<random port>/callback`, reads the code from the tab's address when the tab is sent there, and closes the tab. That is what the `http://127.0.0.1/*` host permission is for.
- The extension exchanges the code for a key and a refresh token and keeps both, with the client ID, in memory only (`chrome.storage.session`): nothing of the sign-in is written to disk, and it is gone when the browser closes or the extension reloads. The key is the bearer token for the gateway's routes. A key with less than five minutes left is renewed when the options page opens; each renewal replaces the refresh token. If the gateway refuses the renewal, the sign-in is forgotten.
- "Sign out" revokes the refresh token at the gateway and forgets the stored key. Signing in again revokes the refresh token of the sign-in it replaces.
- Any part of the extension calls the gateway with `callGateway({ path, method, body })`. The request goes over a port named `gateway` to the background worker, which adds the key, renewing one with less than a minute left, and answers with the HTTP status and the body text. Only a path on the gateway's own origin is sent. A refresh token works once, so renewals in the options page and in the worker take turns through a Web Lock.
- The sign-in is optional. A pull request page asks the background worker once whether it holds a valid key. Without one the page makes no request for a model, including the read of the Conversation page, and keeps its model-free behaviour. A pop-up in the top right corner of the page then shows "Sign in to the LLM provider for all features.", a "Sign in" button and a "×" that hides it until the page is reloaded.
- That button has the background worker run the sign-in with the saved gateway URL; with no URL saved, it opens the options page. While the sign-in is open the worker calls an extension API every 20 seconds, because Chrome stops a worker that is idle for 30 seconds. Once signed in, the page asks Jev.
- "Test" lists the gateway's models, sends a one-line chat completion to the first one the gateway marks as a chat model, and shows both HTTP statuses. It also asks the gateway for its MCP tools (`/mcp-rest/tools/list`) and shows, per MCP server, whether the gateway reaches it with this key (`ok`) or the server still needs this user's approval (`auth_required`).
- No host permission is needed for the gateway itself: it answers any origin with CORS headers (seen with curl on 1 December 2026 for the sign-in metadata, the registration, token and revocation endpoints, and for requests carrying an `Authorization` header to `/v1/models` and `/v1/chat/completions`).

## Phases

Each phase ends with the extension loadable in Chrome, its checks passing, and a commit on `main`.

**Phase 1 — shell and page reading**

- Manifest V3 extension, TypeScript, one build command producing a loadable folder.
- Content script that runs on a pull request's Files changed page, including after GitHub's in-page navigation between tabs.
- The selectors module, and a page reader that returns the changed files (path, additions, deletions, status, the file block element).
- The "page layout not recognised" banner.
- Before writing the reader: inspect the real page and write down, in `docs/github-page.md`, what was found — the file container, the file block, the collapse control, the file path, the diff rows and their attributes, whether CSS ordering on the container works, and how large PRs that load files lazily behave. That note is the reference for every later phase.

**Phase 2 — group, order, fold**

- Path rules → group. Group headings between file blocks.
- Reordering by focus and priority.
- Folding `skim` files through GitHub's collapse control; a one-line summary in the folded header (group, description if set, `+/−`).
- Toolbar: focus selector, per-group counts with how much is folded, "show all" switch that restores GitHub's default view.
- A group without files has no count. The "infra tests" count is flagged.

**Phase 3 — recategorise**

- Dropdowns in each file header for group, description and priority. A change applies at once.
- Choices stored locally per repository, PR and file path; exportable and importable as a file.
- Options page: edit path rules and the catalogue (labels and default priorities).

**Phase 4 — hunk folding**

- Labels may also be given per hunk (file path + hunk position → description, priority, reason).
- A `skim` hunk inside an expanded file is hidden behind a bar showing its reason and size; click to expand.
- Hunk labels come from a developer-only source (a JSON file loaded from the options page), or from a move found within the hunk.

## Intent of the pull request

Jev describes each change on its own, so in a pull request whose point is a dependency update, a document or a test, the very change it is about gets hidden with the rest. A chat model says what the pull request sets out to do, Jev scores each file against that, and the scores open files only where no code is left to read.

- The options page has a "Model" list, filled from the gateway's chat models once signed in, and stored in the browser. With "None", the default, nothing in this section happens.
- With a valid key and a model chosen, the extension asks that model once per pull request page, through the gateway's `/v1/chat/completions`, for the intent: one sentence saying what the pull request sets out to do, without what was changed only to make that possible, such as a dependency upgraded for it (`src/core/models/intent.ts`). The model is given the title and the description in full, and nothing of the files.
- When the pull request names a ticket, the model is also given that ticket (`src/core/models/ticket.ts`). Ticket ids are looked for in the title, then the branch name, then the description: an upper-case key and a number such as `ABC-12` in the text, any such pair in the branch. The first three are asked for, through the gateway, from its MCP server whose name contains "linear" (`/v1/mcp/server` to find it, `/mcp-rest/tools/call` with `get_issue` for each id), and the first one that exists is used: its title and its description, cut at 8,000 characters. The ticket is read again on every page load and is not stored. Without a ticket, or when the gateway does not reach that server for this user, the model gets the title and the description alone.
- The sentence is shown on its own line in the toolbar, followed by "(with ticket ABC-12)" when a ticket was given. A failed call is shown there as "Intent not found: …" and is not repeated until the page is reloaded.
- Jev is then asked about every changed file, sixteen at a time with its other questions: is the intended change itself made in this file? It is given the intent and the file's path, group, line counts and, for a parsed file, its semantic changes. The probability is the file's score. No diff text is sent.
- The scores change nothing about Jev's bars or about a file folded for having all changes hidden: both apply to every open file, whatever its score.
- The scores are combined with the labels the files have without them (`openedByIntent` in `src/core/focus.ts`):
  - While a production or infra file with priority `review` scores 0.8 or more, the scores open nothing. Tests, tooling and generated files stay folded, as in a pull request that changes code and updates a dependency for it.
  - Without such a file, every file scoring 0.5 or more is opened, whatever its group: the manifest in a pull request that only updates a dependency, the test in one that only fixes a test. A production or infra file folded for having all changes hidden does not count as such a file, so it is opened this way too.
  - If no file scores 0.5 and none has priority `review`, the file with the highest score is opened, so that a pull request never has every file folded. Without scores (signed out, no model chosen, or the intent not found) that is the first file on the page.
- The toolbar says what was decided, on a line under the sentence (`intentDecision` in `src/core/focus.ts`): "Core: src/upload.ts 0.96. Other files fold by group.", "No core code. Opened for the intent: package.json 0.95." or "Every file would be folded. Opened: yarn.lock 0.40.". It names three files and counts the rest. Each file's row of dropdowns shows its score, for example "intent 0.17", before "all changes skimmed: …" when it has both.
- A file opened this way has priority `review`, unless the reviewer chose a priority for it. Like a file opened by hand, it is never left with every change hidden: once its last run is hidden, its bars are removed.
- The model is asked for the intent as soon as the page is opened, and Jev for the scores once the semantic changes of every parsed file are read. From the moment the page knows it will ask until every file is answered, nothing is opened this way, so that no file is opened and then folded again.
- The request to the model is a stream, because Chrome stops a background worker whose request gets no response within 30 seconds, and the worker calls an extension API every 20 seconds while a gateway request runs. Its answer is stored like Jev's, under a digest of the request, as the model's text only, so the model is asked again only when the title, the description, the ticket or the model changes. An intent made with a ticket is also kept under a digest of the request without the ticket's text, with the ticket ids in its place (`keptIntentRequest` in `src/core/models/intent.ts`), so a visit within ten minutes finds it without reading the ticket. After that the ticket is read again: unchanged, it leads to the same request and the answer stored for it; edited, to a new one. An intent made without a ticket it could not read is not kept that way, so the ticket is tried again on the next visit.

## Generated files from Jev

- With a valid key, the extension asks Jev once per page about every changed file that the path rules did not put in `generated` and whose group the reviewer has not chosen: was this file generated by a tool? Jev is given the path and the file's first 40 lines (4,000 characters at most), read from the head commit, or from the base commit for a deleted file. A renamed file is not asked about.
- At a probability of 0.8 or more the file is treated as if its group were `generated`, with that group's priority and folding. The reviewer's own choice of group for the file still wins.
- These questions go through the same queue as the hunk questions, sixteen at a time, and ahead of them; the hunks of a file found generated are not asked about.
- Every other question names the file's group, so it waits for this answer: the goal and the scores against the intent until every file has one, the runs of a file until that file has one.

## Descriptions of changed lines from Jev

- A diff, for Jev, is a run of consecutive changed lines. With a valid key, the extension asks Jev about each run in every file that is not folded, once per page and run, eight requests at a time. The runs are asked about once the semantic changes of every parsed file are read: a question names the parts that moved between files, so asked earlier the same run would be worded differently from one visit to the next, and its stored answer not found again.
- A run that is already hidden without Jev is not asked about: a part moved to another file, a block of lines moved within the file, a deleted body, and the runs of a hunk that is a move within itself.
- Jev is given the title, the file with its group, line counts and semantic changes, the hunk's header and the run with up to three unchanged lines of its hunk on each side, read from the page's rows (cut to 20,000 characters). It chooses one description from the catalogue. The two file-status descriptions and "moved code" are not offered: Jev sees one run, so it can only guess that deleted lines went elsewhere. A description added by the reviewer is offered with its label as its definition; the built-in ones have a definition in `src/core/models/jev.ts`.
- A run can hold an import change next to a comment change, which is neither "imports" nor "comments only". The catalogue's "imports and comments" is for that run. A catalogue saved without that entry still gets it offered to Jev while it has both "imports" and "comments only", and it is then `skim` when both of those are.
- A run is hidden when the description Jev chose is `skim` and the descriptions that are `skim` reach a probability of 0.8 together. The sum is used because Jev can be split between two `skim` descriptions. It hides behind its own bar, of the kind used for moved parts, which reads for example "… wiring · Jev 0.99 …"; a click shows that run only. When every run of a hunk is hidden, the hunk's unchanged lines are hidden with them.
- A move is found without Jev, signed in or not: a hunk whose removed lines come back, in the same order and whatever their indentation, as added lines elsewhere in the same hunk is "moved code", with that description's priority. Its bar covers the whole hunk and reads "moved code: the same lines, moved within this hunk".
- A run Jev could not describe, or one below 0.8, stays shown.

## Stored answers from Jev

- Every answer from Jev (goal, generated file, run) is stored in the browser under a SHA-256 digest of the request that produced it, so the store holds Jev's answers and none of the pull request's text. Before asking, the page looks the request up there; a reload, or another tab on the same pull request, asks Jev only about requests whose text has changed. A different catalogue, title or diff is a different request.
- Only answers with HTTP status 200 are stored. A stored answer is read with a valid key only, like a question to Jev.
- Answers older than fourteen days are removed when the browser starts. When the browser's storage is full, an answer is used on its page and not stored.

## Checks

- Pure logic (path rules, priority resolution, ordering, focus default) has unit tests.
- The page-changing code is exercised in a real browser against a real public pull request: files reordered as expected, `skim` files collapsed, "show all" restores the default, the banner appears when selectors are broken on purpose.
- Lint and type-check pass with no suppressions.
- Risk to settle in phase 1: a signed-out browser may get a different Files changed page from a signed-in one. If the automated browser cannot see the page the user sees, say so and stop; do not build against the wrong page.

## Rules for the work

- Commit to `main` and push; no pull requests.
- Company code, internal hostnames and credentials never go into this repository. Use public pull requests for fixtures and tests.
- `PLAN.md` and `probe/` in the working folder are local background and are not committed.
