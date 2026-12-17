# Architecture

The extension is four parts and the data they pass each other. A part knows that data and nothing of another part, so each can be changed, and the core can be tested, without the rest.

```mermaid
flowchart LR
  page[("GitHub's<br/>Files changed page")]
  subgraph ext["extension: starts the parts and passes the data along"]
    direction LR
    input["input<br/><code>src/github/input</code>"]
    core["core<br/><code>src/core</code>"]
    view["view<br/><code>src/github/view</code>"]
  end
  models["models<br/><code>src/core/models</code>"]
  gw[("AI gateway")]

  page -- "page, embedded data,<br/>diffs, file texts" --> input
  input -- PullRequest --> core
  view -- Reviewer --> core
  core -- Plan --> view
  core -. "Plan.wanted" .-> input
  core <--> models
  models <-- "requests, through the extension" --> gw
  view -- draws --> page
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

## Diagrams

### Modules and imports

Each box is a file; an arrow is an import between parts. Imports inside a part are left out. The contract is imported by everything and has its own box only once.

```mermaid
flowchart TB
  subgraph contract["src/contract: shared data"]
    pullrequest["pullrequest.ts<br/>PullRequest, ReviewFile, SemanticChange"]
    plan["plan.ts<br/>Plan, FilePlan, Bar"]
    vocab["vocabulary.ts<br/>Group, Priority, Focus"]
    hunk["hunk.ts · json.ts"]
  end

  subgraph page["src/github/page: GitHub's page"]
    selectors["selectors.ts"]
    dom["dom.ts"]
  end

  subgraph input["src/github/input"]
    source["source.ts<br/>Read, request*, pullRequestRead"]
    reader["reader.ts<br/>readPage, readRows"]
    pagedata["pagedata.ts<br/>routes, commit range"]
    copied["copied.ts<br/>diff entries to rows"]
    changes["changes.ts<br/>readChanges via a Differ"]
  end

  subgraph core["src/core"]
    review["review.ts<br/>startReview, plan()"]
    rules["labels · choices · focus"]
    lines["rows · hunks · linefolds<br/>moves · semantic · blocks · bars"]
    problems["problems.ts"]
    subgraph modelsdir["models/"]
      modelsts["models.ts<br/>Models interface"]
      gatewayts["gateway.ts<br/>gatewayModels"]
      prompts["intent.ts · jev.ts · ticket.ts<br/>requests and parsing"]
    end
  end

  subgraph view["src/github/view"]
    draw["draw.ts<br/>drawPlan"]
    viewparts["layout · toolbar · treeview<br/>hunkfold · linefold · diffstat"]
    folds["folds.ts<br/>observeFolds, applyFolds"]
    banner["banner.ts"]
  end

  subgraph extension["src/extension"]
    content["content.ts<br/>content script"]
    background["background.ts<br/>service worker"]
    signin["signin.ts"]
    egateway["gateway.ts<br/>sign-in and ports"]
    storage["storage.ts"]
    options["options.ts"]
  end

  sem[["sem-diff WASM<br/><code>sem-diff/out</code>"]]

  input --> page
  view --> page
  review --> rules & lines & problems & modelsts
  gatewayts --> modelsts & prompts

  content --> source & reader & pagedata
  content --> review & gatewayts
  content --> draw & folds & banner
  content --> signin & storage
  background --> sem
  background --> signin & storage
  signin --> egateway
  options --> storage & signin
```

### One round of drawing

`content.ts` runs a round whenever the page changes, something is read, a model answers or a setting is saved. Each answer or read calls `onChange`, which schedules the next round, so the plan improves as answers come in.

```mermaid
sequenceDiagram
  autonumber
  participant C as extension: content.ts
  participant I as input
  participant V as view
  participant R as core: Review
  participant M as core: Models
  participant B as extension: background.ts
  participant G as AI gateway

  C->>I: readPage(document), pullRequestRead(read, …)
  I-->>C: PullRequest
  C->>V: observeFolds(…)
  V-->>C: Reviewer
  C->>R: review.plan(PullRequest, Context, Reviewer)
  R--)M: intent, goal, core, run, generated (queued, in the background)
  M--)B: Gateway request over a port
  B--)G: HTTPS with the signed-in key
  G--)B: answer
  B--)M: answer
  M--)R: answer kept, onChange()
  R-->>C: Plan
  C->>I: requestChanges / requestTexts / requestDiffs / requestConversation (Plan.wanted)
  I--)B: files at both commits, for the Differ
  B--)I: semantic changes from sem-diff
  I--)C: read stored, onChange()
  C->>V: applyFolds, drawPlan(Plan)
  Note over C,V: The page is revealed once Plan.waiting is false,<br/>or after a deadline, so it is drawn once behind the spinner.
```

### Inside the core: from PullRequest to Plan

What `plan()` in `src/core/review.ts` does with each round's `PullRequest`. Grey boxes are answers from the models, kept in the review between rounds.

```mermaid
flowchart TD
  pr[/"PullRequest"/] --> rows["rowsOf: page rows to diff rows"]
  pr --> moves["pairMoves, describeChanges<br/>moves.ts, semantic.ts"]
  ctx[/"Context: settings, choices,<br/>stored hunk labels, signed in"/] --> labels
  rows --> labels
  moves --> labels["labelsFor: group and priority<br/>by path rules, choices, answers<br/>labels.ts, choices.ts"]
  gen(["generated?"]):::answer --> labels
  skimmed(["file all skimmed"]):::answer --> labels
  intent(["intent + core score per file"]):::answer --> opened["openedByIntent<br/>focus.ts"]
  opened --> labels
  goal(["goal: focus"]):::answer --> arrange
  rev[/"Reviewer: focus, Show all,<br/>opened, closed"/] --> arrange
  labels --> arrange["arrange: sections and folds<br/>focus.ts"]
  arrange --> parts["line parts of each open file:<br/>moved lines, deleted bodies,<br/>moved blocks, described runs<br/>moves.ts, blocks.ts"]
  runs(["run descriptions"]):::answer --> parts
  arrange --> hunklabels["hunk labels: moved within a hunk,<br/>stored labels<br/>hunks.ts"]
  parts --> hidden["hiddenInRows: lines left, all-skimmed summary<br/>rows.ts, linefolds.ts"]
  hunklabels --> hidden
  hidden --> bars["hunkBars, lineBars<br/>bars.ts"]
  arrange --> planout
  bars --> planout[/"Plan: sections, files, bars, notes,<br/>linesLeft, waiting, problem, wanted"/]
  hidden --> planout
  classDef answer fill:#eee,stroke:#999,color:#333
```

A question is only asked once what it names is known: the goal and the core scores wait until every file's semantic changes are read and its group is settled, and a run is described only once moves between files are known, so the same run is worded the same on every visit.

### The language models

```mermaid
flowchart LR
  subgraph core["src/core (no browser, no network)"]
    review["review.ts"] -- "asks through" --> Models{{"Models<br/>intent · goal · core · run · generated"}}
    Models -. "implemented by" .- gm["gatewayModels(call, store, chatModel)<br/>models/gateway.ts"]
    gm --> intentts["intent.ts<br/>chat request, streamed text"]
    gm --> jevts["jev.ts<br/>Jev requests, answer keys"]
    gm --> ticketts["ticket.ts<br/>ticket ids, MCP calls"]
  end
  subgraph tests["tests"]
    fake["Models of plain functions<br/>or recorded answers in tests/cases"]
  end
  fake -. "implements" .- Models
  subgraph extension["src/extension"]
    callgw["callGateway<br/>signin.ts"]
    store["AnswerStore<br/>storage.ts, chrome.storage.local"]
    model["loadGatewayModel<br/>storage.ts"]
    bg["background.ts<br/>answerGatewayRequest, adds the key"]
  end
  gm -- "call" --> callgw
  gm -- "store" --> store
  gm -- "chatModel" --> model
  callgw -- "port 'gateway'" --> bg
  bg --> gw[("AI gateway")]
  gw --> chat["chat model: intent"]
  gw --> jev["Jev: goal, core score,<br/>run description, generated"]
  gw --> mcp["MCP: the Linear ticket"]
```

| Question | Asked when | Answer used for |
|---|---|---|
| `intent` | the conversation is read and a chat model is chosen | the intent each file is scored against, and the intent note |
| `core` | the intent is known, every file is read and grouped | files scoring high stay open (`openedByIntent`) |
| `goal` | every file is read and grouped | the focus, when its confidence is at least 0.5 |
| `generated` | a file's text is read and its group is not set by a rule or choice | the file moves to the generated group |
| `run` | a run of changed lines in an open file is not already behind a bar | a skim run of probability 0.8 or more goes behind a bar |

Answers are kept by a key made from the request, so a second visit asks nothing again. A question that fails counts as unanswered, and the toolbar says so.

## Rules

Lint fails the build when one is broken (`eslint.config.js`):

- `src/contract/` imports nothing outside itself.
- `src/core/` imports only the contract, and uses no `document`, `window`, `location`, `chrome` or `fetch`.
- `src/github/page/` imports only the contract.
- `src/github/input/` and `src/github/view/` import only the contract and `src/github/page/`: neither imports the other, and neither imports the core.
- Only `src/extension/` imports from every part, and only to start them and pass data between them.

## Test cases

The core is tested on whole pull requests, with no browser, no GitHub and no model. A case is one file in `tests/cases/`:

```json
{
  "source": "https://github.com/owner/repo/pull/123 at <commit>",
  "input": {
    "pullRequest": { "title": "…", "conversation": { … }, "commits": "read", "files": [ … ] },
    "models": { "intent": { … }, "goal": { … }, "core": { … }, "generated": { … }, "runs": { … } }
  },
  "expected": { "focus": "…", "sections": [ … ], "files": [ … ], "linesLeft": { … }, … }
}
```

- `input.pullRequest` is the `PullRequest` the input would hand over: each file's diff rows, semantic changes and text.
- `input.models` is what the models answered, by question. A case without it is a reviewer who is not signed in.
- `expected` is the `Plan` the core made. A section lists the paths of its files, since `files` describes each in full.

`tests/cases.test.ts` gives each input to the core, answers the models' interface from the recorded answers, and compares the plan with `expected`. A question the case holds no answer for counts as unanswered, so the plan says so and the case fails.

- **A new case:** `npm run case:capture -- <owner/repo> <number> <name>` reads a pull request through GitHub's API and writes the case. With `--models` it also asks the models and keeps their answers; the script says which environment variables that needs. The repository is public, so cases come from public pull requests.
- **A change of behaviour that is meant:** `npm run case:refresh` rewrites `expected` in every case from the answers already recorded; the diff of the case files is then the change to review. A change in how a question is worded is not covered by the recorded answers: capture the case again.

## Where a change goes

- A new rule for what is folded, hidden or asked: the core, with a test in `tests/` that gives it a `PullRequest` and mocked models.
- A new question to a model: the `Models` interface and `gatewayModels`, both in `src/core/models/`.
- GitHub changed its page: `src/github/page/`, or input when it is the page's data that changed.
- Something new to read from GitHub: a field of `PullRequest`, filled by input, and, when it costs a request, named in `Plan.wanted` by the core.
- Something new to show: a field of `Plan`, filled by the core, drawn by the view.
- A new setting: the options page and the storage in `src/extension/`, passed to the core in its `Context`.
