<p align="center">
  <img src="static/icons/icon128.png" width="96" height="96" alt="Limelight icon: a slice of lime">
</p>

<h1 align="center">Limelight</h1>

<p align="center">
  Puts the changes that matter in a pull request in the limelight.
</p>

<p align="center">
  <a href="https://github.com/mskonovalov/pr-review-tool/releases/latest"><img src="https://img.shields.io/github/v/release/mskonovalov/pr-review-tool?label=release&color=65a30d" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white" alt="Chrome extension, Manifest V3">
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript, strict">
  <img src="https://img.shields.io/badge/WebAssembly-Rust-654FF0?logo=webassembly&logoColor=white" alt="WebAssembly module built from Rust">
  <img src="https://img.shields.io/github/last-commit/mskonovalov/pr-review-tool?color=65a30d" alt="Last commit">
</p>

Limelight is a Chrome extension that rearranges GitHub's pull request "Files changed" page so that review time goes to the changes that matter. Files are grouped, ordered and folded by importance, and changes that need no close reading are hidden behind bars that open with a click.

GitHub keeps ownership of comments, suggestions and viewed marks. A "Show all" switch restores its own view at any time.

<p align="center">
  <img src="docs/images/overview.png" width="900" alt="A pull request with Limelight's toolbar, the file tree by group and the changed parts of the first file">
</p>

## What it does

### On every pull request

- **Groups and folds files.** Each changed file gets a group (infra, production, tests, docs, tooling, generated) and a priority of `review` or `skim`. The `skim` files are folded. Every label can be changed per file from its header, and the path rules and the catalogue of descriptions from the options page.
- **Orders by focus.** A toolbar holds the pull request's focus (`feature/fix`, `refactor`, `docs`, `tests`), which decides the order of the groups.
- **Lists what changed.** Under each open file: the functions, classes and other named parts that changed, for TypeScript, JavaScript, Python, Go, Bash and Terraform.
- **Counts what is left to read.** The line counter in the pull request's header shows the added and deleted lines that are not skimmed, with GitHub's own count in brackets: "+96 -23 (+264 -143)". When signed in, the pull request's other pages show it too.
- **Hides moved and deleted code.** Code that was moved unchanged, to another file or within its file, and the body of a deleted function or class, sit behind a bar.

Files that need no close reading are folded, with their labels still in reach:

<p align="center">
  <img src="docs/images/folded.png" width="700" alt="Three generated files, folded, each with its group, description and priority">
</p>

Code moved to another file is hidden behind a bar, and the changed parts are listed under each file header:

<p align="center">
  <img src="docs/images/bars.png" width="900" alt="A file whose moved code sits behind a bar, and the next file with its list of changed parts">
</p>

A bar opens with a click:

<p align="center">
  <img src="docs/images/bar.gif" width="700" alt="A bar over code moved within a hunk is clicked and shows the hidden lines">
</p>

### With an AI gateway (optional)

- **Picks the focus** from the title and the description.
- **Finds generated files** from their content.
- **Describes each run of changed lines** and hides the ones whose description is `skim`, such as imports, wiring or mechanical test updates. A file whose changes are all hidden is folded.
- **Names the intent.** With a chat model chosen on the options page, it says in one sentence what the pull request sets out to do, from its title, its description and the Linear ticket it names, if any, and scores each file against it. Where no code is left to read, the files that carry that change are opened, whatever their group: the manifest in a dependency update, the test in a test fix. A pull request never has every file folded.

The sign-in is optional. Without it, everything under "On every pull request" works and no request for a model is made. Nothing leaves the browser except the requests to GitHub and, when signed in, to the gateway.

## Install

### From a release

1. Download `limelight-<version>.zip` from the [latest release](https://github.com/mskonovalov/pr-review-tool/releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on "Developer mode".
3. Choose "Load unpacked" and pick the unzipped folder.

### From source

Node.js 24 is needed.

```bash
npm install
```

```bash
npm run build
```

Then load the `dist` folder as above.

### Model features

Open the extension's options page, enter the gateway's URL and choose "Sign in". The key is kept in memory only and is gone when the browser closes. To get the intent named, also pick a model there.

## Develop

- `npm run check` type-checks, lints, runs the unit tests and builds.
- `npm run check:extension` loads the build in Chromium and exercises the options page, the sign-in against a local gateway and the background worker.
- `npm run build:dev` makes a build that reloads itself, and the open pull request tabs, after each new build.
- `npm run package` builds and zips `dist` into `limelight-<version>.zip`, the file to upload to the Chrome Web Store.
- `npm run case:capture -- <owner/repo> <number> <name>` writes a test case from a public pull request, and `npm run case:refresh` rewrites what the cases expect; see [Test cases](docs/architecture.md#test-cases).
- `npm run build:icons` renders `scripts/icon.svg` into the icons in `static/icons`.
- `npm run build:sem` rebuilds the semantic diff module in `sem-diff/out` from the Rust crate in `sem-diff`. It needs Docker, and only has to be run after a change to that crate: the built module is committed.

## Layout

- `src/core/`: decides what to show and what to hide, and asks the language models (`models/`). No page, no network, no browser API.
- `src/github/input/`: reads GitHub into the plain data the core takes.
- `src/github/view/`: draws the core's plan on GitHub's page.
- `src/extension/`: the Chrome extension around them: content script, background worker, options page with the settings, storage and sign-in.
- `src/contract/`: the data the parts pass each other. `src/github/page/`: what GitHub's page looks like, for input and view.
- [`docs/architecture.md`](docs/architecture.md) says what each part may know and where a change goes; lint enforces it.
- `static/`: the manifest, the stylesheet and the options page.
- `sem-diff/`: the Rust crate that wraps [sem](https://github.com/Ataraxy-Labs/sem), and its build as WebAssembly in `out/`.
- `scripts/`: the builds and the browser checks.
- `tests/`: unit tests, and in `tests/cases/` whole pull requests with the plan the core makes of each.
- `UI-PLAN.md`: what the extension does, in detail. `docs/github-page.md`: the facts about GitHub's page it relies on.
