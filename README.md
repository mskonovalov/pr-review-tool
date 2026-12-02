# Limelight

Puts the changes that matter in a pull request in the limelight. A Chrome extension that rearranges GitHub's pull request "Files changed" page so that review time goes to the changes that matter. Files are grouped, ordered and folded by importance, and changes that need no close reading are hidden behind bars that open with a click.

## What it does

- Groups the changed files (infra, production, tests, docs, tooling, generated), gives each a priority of `review` or `skim`, and folds the `skim` ones. Every label can be changed per file from its header, and the path rules and the catalogue of descriptions from the options page.
- Adds a toolbar with the pull request's focus (`feature/fix`, `refactor`, `docs`, `tests`), which decides the order of the groups, and a "show all" switch that restores GitHub's own view.
- Lists the functions, classes and other named parts that changed in each open file, for TypeScript, JavaScript, Python, Go, Bash and Terraform.
- Hides code that was moved unchanged, to another file or within a hunk, and the body of a deleted function or class.
- With a sign-in to an AI gateway that serves the Jev model, also: picks the focus from the title and description, finds generated files from their content, and describes each run of changed lines, hiding the ones whose description is `skim`. A file whose changes are all hidden is folded.
- With a chat model chosen on the options page, also: says in one sentence what the pull request changes, and keeps the files that carry that change open, whatever their group.

The sign-in is optional. Without it, everything in the first four points works and no request for a model is made. Nothing leaves the browser except the requests to GitHub and, when signed in, to the gateway.

## Install

Node.js 24 is needed.

```bash
npm install
```

```bash
npm run build
```

Then open `chrome://extensions`, turn on "Developer mode", choose "Load unpacked" and pick the `dist` folder.

To use the model features, open the extension's options page, enter the gateway's URL and choose "Sign in". The key is kept in memory only and is gone when the browser closes.

## Develop

- `npm run check` type-checks, lints, runs the unit tests and builds.
- `npm run check:extension` loads the build in Chromium and exercises the options page, the sign-in against a local gateway and the background worker.
- `npm run build:dev` makes a build that reloads itself, and the open pull request tabs, after each new build.
- `npm run package` builds and zips `dist` into `limelight-<version>.zip`, the file to upload to the Chrome Web Store.
- `npm run build:icons` renders `scripts/icon.svg` into the icons in `static/icons`.
- `npm run build:sem` rebuilds the semantic diff module in `sem-diff/out` from the Rust crate in `sem-diff`. It needs Docker, and only has to be run after a change to that crate: the built module is committed.

## Layout

- `src/`: the extension. `content.ts` runs on the page, `background.ts` is the worker, `options.ts` is the options page.
- `static/`: the manifest, the stylesheet and the options page.
- `sem-diff/`: the Rust crate that wraps [sem](https://github.com/Ataraxy-Labs/sem), and its build as WebAssembly in `out/`.
- `scripts/`: the builds and the browser checks.
- `tests/`: unit tests of the pure logic.
- `UI-PLAN.md`: what the extension does, in detail. `docs/github-page.md`: the facts about GitHub's page it relies on.
