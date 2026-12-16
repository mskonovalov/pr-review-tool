# Architecture

The extension is four parts and the data they pass each other. A part knows that data and nothing of another part, so each can be changed, and the core can be tested, without the rest.

```
GitHub page ──▶ input ──(PullRequest)──▶ core ──(Plan)──▶ view ──▶ GitHub page
                  ▲                       │  ▲
                  └────(Plan.wanted)──────┘  └── models (language models, through a gateway)

                      extension: starts the parts and passes the data along
```

## The parts

| Part | Folder | Does | Never does |
|---|---|---|---|
| Input | `src/github/input/` | Reads GitHub: the page, its embedded data, the diffs, the files at each commit. Hands over a `PullRequest`. | Decides anything about what is read. |
| Core | `src/core/` | Decides what to show and what to hide, and why. Asks the language models. Hands over a `Plan`. | Touches a page, the network or a browser API. |
| View | `src/github/view/` | Draws a `Plan` on GitHub's page, and reports what the reviewer did there. | Decides what to hide, or reads a diff to decide. |
| Extension | `src/extension/` | The Chrome packaging: content script, background worker, options page with the settings, storage, sign-in. | Holds any logic of the three parts above. |

Two more folders hold what parts share:

- `src/contract/`: the data passed between parts, and the words they have in common (groups, priorities, focuses). Types, constants and the reading and writing of a hunk header; no decisions.
- `src/github/page/`: what GitHub's page looks like: its selectors and the reading of a diff's rows. Input and view both stand on GitHub's page, so when GitHub changes it, this is the one place to change.

## The data between the parts

- **`PullRequest`** (`src/contract/pullrequest.ts`), from input to core: title, description and branch, and each changed file with its status, its line counts, its diff as rows, its semantic changes and its text. Each of these is undefined until it is read; the core plans from what there is.
- **`Plan`** (`src/contract/plan.ts`), from core to view: the sections and their order, each file's group, priority and whether it is folded, the bars that hide lines with their text, the note in each file's header, the lines left to read, the notes for the toolbar. It also says what the core wants read next (`wanted`): input reads only that.
- **`Reviewer`** (`src/core/review.ts`), from view to core: the focus and Show all the reviewer chose, the files they opened by hand, the files they or GitHub collapsed.

All three are plain data. A `PullRequest` can be written to a file and given to the core in a test; a `Plan` can be compared with an expected one.

## The language models

Everything about the models is in the core, under `src/core/models/`: which questions are asked, how each is worded, how an answer is read, and that answers are kept between visits.

- The core asks through one interface, `Models` (`src/core/models/models.ts`): the intent, the goal, a file's score against the intent, the description of a run of lines, whether a file is generated.
- `gatewayModels` (`src/core/models/gateway.ts`) answers it through a gateway. It is given two functions by the extension, one that sends a request to the gateway and one that keeps answers; it knows nothing of Chrome.
- A test gives the core a `Models` made of plain functions (`tests/review.test.ts`).

## How a page is drawn

The content script (`src/extension/content.ts`) runs this each time the page or an answer changes:

1. Input reads the page and what was fetched so far into a `PullRequest`.
2. The view reports the `Reviewer`.
3. The core's review (`startReview` in `src/core/review.ts`) returns a `Plan`. As a side effect it asks the models whatever it can now ask; each answer triggers another round.
4. Input starts reading what `Plan.wanted` names; each thing read triggers another round.
5. The view draws the `Plan`.

A review holds the answers for one pull request at one pair of commits. Other commits get a new review.

## Rules

Lint fails the build when one is broken (`eslint.config.js`):

- `src/contract/` imports nothing outside itself.
- `src/core/` imports only the contract, and uses no `document`, `window`, `location`, `chrome` or `fetch`.
- `src/github/page/` imports only the contract.
- `src/github/input/` and `src/github/view/` import only the contract and `src/github/page/`: neither imports the other, and neither imports the core.
- Only `src/extension/` imports from every part, and only to start them and pass data between them.

## Where a change goes

- A new rule for what is folded, hidden or asked: the core, with a test in `tests/` that gives it a `PullRequest` and mocked models.
- A new question to a model: the `Models` interface and `gatewayModels`, both in `src/core/models/`.
- GitHub changed its page: `src/github/page/`, or input when it is the page's data that changed.
- Something new to read from GitHub: a field of `PullRequest`, filled by input, and, when it costs a request, named in `Plan.wanted` by the core.
- Something new to show: a field of `Plan`, filled by the core, drawn by the view.
- A new setting: the options page and the storage in `src/extension/`, passed to the core in its `Context`.
