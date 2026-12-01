import type { FileStatus } from './reader.ts'

export const groups = [
  'infra',
  'infra tests',
  'production',
  'e2e/integration tests',
  'unit tests',
  'docs',
  'tooling',
  'generated',
] as const

export type Group = (typeof groups)[number]

const groupNames: Record<Group, string> = {
  infra: 'Infra',
  'infra tests': 'Infra tests',
  production: 'Production',
  'e2e/integration tests': 'E2E / integration tests',
  'unit tests': 'Unit tests',
  docs: 'Docs',
  tooling: 'Tooling',
  generated: 'Generated',
}

export const groupName = (group: Group) => groupNames[group]

export const groupColors: Record<Group, string> = {
  infra: 'var(--fgColor-done, #8250df)',
  'infra tests': 'var(--fgColor-attention, #9a6700)',
  production: 'var(--fgColor-accent, #0969da)',
  'e2e/integration tests': 'var(--fgColor-severe, #bc4c00)',
  'unit tests': 'var(--fgColor-attention, #9a6700)',
  docs: 'var(--fgColor-success, #1a7f37)',
  tooling: 'var(--fgColor-sponsors, #bf3989)',
  generated: 'var(--fgColor-muted, #59636e)',
}

export const priorities = ['review', 'skim'] as const

export type Priority = (typeof priorities)[number]

export type Description = { label: string; priority: Priority }

export type FileLabels = { group: Group; description: Description | undefined; priority: Priority }

export const ruleGroups = ['generated', 'tooling', 'infra', 'e2e/integration tests', 'unit tests', 'docs'] as const

export type PathRules = Record<(typeof ruleGroups)[number], string[]>

export const defaultPathRules: PathRules = {
  infra: [
    '**/infrastructure/**',
    '*.tf',
    'Dockerfile*',
    'docker-compose*',
    '.buildkite/**',
    '.github/workflows/**',
    '**/helm/**',
    '**/k8s/**',
    '**/kubernetes/**',
    'Chart.yaml',
  ],
  'e2e/integration tests': ['**/e2e/**', '**/integration/**', '*.e2e-spec.*', '*.integration.*'],
  'unit tests': ['*.spec.*', '*.test.*', '__tests__/**', '__mocks__/**'],
  docs: ['*.md', 'docs/**'],
  tooling: [
    'package.json', 'pnpm-workspace.yaml', 'lerna.json', 'nx.json', 'turbo.json', 'workspace.json', 'bower.json',
    'deno.json', 'deno.jsonc', 'bunfig.toml', '.npmrc', '.npmignore', '.yarnrc*', '.pnpmfile.*',
    '.nvmrc', '.node-version', '.python-version', '.ruby-version', '.tool-versions', 'rust-toolchain*',
    'tsconfig*.json', 'jsconfig*.json', '.swcrc', '.babelrc*', 'babel.config.*', '.browserslist*',
    '.eslintrc*', '.eslintignore', 'eslint.config.*', 'tslint.json', '.oxlintrc*', 'oxlint.config.*',
    '.prettierrc*', '.prettierignore', 'prettier.config.*', 'biome.json', 'biome.jsonc', 'dprint.json*',
    '.stylelintrc*', '.stylelintignore', 'stylelint.config.*', '.editorconfig', '.markdownlint*', '.yamllint*',
    '.cspell*', 'cspell*', '.shellcheckrc', 'knip.*', '.knip.*', 'sonar-project.properties',
    '.lintstagedrc*', 'lint-staged.config.*', '.commitlintrc*', 'commitlint.config.*', '.huskyrc*', '.husky/**',
    'lefthook.*', '.simple-git-hooks*', 'renovate.json*', '.renovaterc*', '.releaserc*', 'release.config.*',
    '.release-please*.json', 'release-please*.json', '.versionrc*',
    'vite.config.*', 'vitest.config.*', 'vitest.workspace.*', 'jest.config.*', '.mocharc*', 'karma.conf.*',
    '.nycrc*', 'playwright.config.*', 'cypress.config.*', 'webpack.config.*', 'rollup.config.*',
    'rolldown.config.*', 'rspack.config.*', 'tsup.config.*', 'tsdown.config.*', 'esbuild.config.*',
    'postcss.config.*', 'tailwind.config.*', 'next.config.*', 'nuxt.config.*', 'svelte.config.*',
    'astro.config.*', 'nest-cli.json', 'nodemon.json', '.nodemon*', 'typedoc.json', 'typedoc.config.*',
    'api-extractor.json', 'Makefile', '*.mk', 'justfile', 'gulpfile.*', 'Gruntfile.*',
    '.gitignore', '.gitattributes', '.gitmodules', 'CODEOWNERS', '.dockerignore', '.vscode/**', '.idea/**',
    '*.code-workspace', 'pyproject.toml', 'setup.py', 'setup.cfg', 'tox.ini', 'pytest.ini', 'mypy.ini',
    '.flake8', '.pylintrc', 'ruff.toml', '.ruff.toml', 'pyrightconfig.json', 'Pipfile', 'requirements*.txt',
    'MANIFEST.in', 'noxfile.py', 'go.mod', 'go.work', '.golangci.*', 'Cargo.toml', 'rustfmt.toml',
    '.rustfmt.toml', 'clippy.toml', 'deny.toml', 'Gemfile', '.rubocop*', 'pom.xml', 'build.gradle*',
    'settings.gradle*', 'gradle.properties', 'composer.json', 'phpcs.xml*', 'phpunit.xml*', '.tflint.hcl',
    '.pre-commit-config.yaml', 'codecov.y*ml', '.codecov.y*ml', '.github/dependabot.y*ml', '.goreleaser.y*ml',
    '.mergify.yml', 'buf*.yaml', 'mkdocs.yml',
  ],
  generated: [
    'package-lock.json',
    'npm-shrinkwrap.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'bun.lock',
    'bun.lockb',
    'Cargo.lock',
    'go.sum',
    'poetry.lock',
    'uv.lock',
    'Gemfile.lock',
    'composer.lock',
    'Podfile.lock',
    'flake.lock',
    '*.snap',
    '__snapshots__/**',
    '*.generated.*',
    '*.pb.go',
    '*_pb2.py',
  ],
}

const deletedFileLabel = 'file deleted'
const renamedFileLabel = 'file renamed'

export const catalogue: Description[] = [
  { label: 'behaviour change', priority: 'review' },
  { label: 'config value change', priority: 'review' },
  { label: 'pass-through wrapper', priority: 'skim' },
  { label: 'wiring', priority: 'skim' },
  { label: 'type declarations', priority: 'skim' },
  { label: 'moved code', priority: 'skim' },
  { label: 'rename or signature', priority: 'skim' },
  { label: 'dead code removal', priority: 'skim' },
  { label: deletedFileLabel, priority: 'skim' },
  { label: renamedFileLabel, priority: 'skim' },
  { label: 'comments only', priority: 'skim' },
  { label: 'imports', priority: 'skim' },
  { label: 'new dependency', priority: 'skim' },
  { label: 'dependency update', priority: 'skim' },
  { label: 'tests for new behaviour', priority: 'skim' },
  { label: 'mechanical test update', priority: 'skim' },
]

const escapeRegExp = (text: string) => text.replace(/[.+^${}()|[\]\\]/g, '\\$&')

const globSource = (glob: string) =>
  glob
    .split('**/')
    .map((part) =>
      part
        .split('**')
        .map((piece) => escapeRegExp(piece).replaceAll('*', '[^/]*').replaceAll('?', '[^/]'))
        .join('.*'),
    )
    .join('(?:.*/)?')

export const matchesGlob = (path: string, glob: string) => new RegExp(`^(?:.*/)?${globSource(glob)}$`).test(path)

const matchesAny = (path: string, globs: string[]) => globs.some((glob) => matchesGlob(path, glob))

export const groupFor = (path: string, rules: PathRules): Group => {
  const isTest = matchesAny(path, rules['e2e/integration tests']) || matchesAny(path, rules['unit tests'])
  if (isTest && matchesAny(path, rules.infra)) return 'infra tests'
  return ruleGroups.find((group) => matchesAny(path, rules[group])) ?? 'production'
}

const groupPriority = (group: Group): Priority => (group === 'production' || group === 'infra' ? 'review' : 'skim')

export const resolvePriority = (
  group: Group,
  description: Description | undefined,
  storedPriority: Priority | undefined,
): Priority => storedPriority ?? description?.priority ?? groupPriority(group)

export type Choice = { group?: Group; description?: string; priority?: Priority }

export type StoredLabels = {
  choices: Record<string, Choice>
  pathRules: PathRules
  catalogue: Description[]
}

const statusLabels: Record<FileStatus, string | undefined> = {
  added: undefined,
  modified: undefined,
  renamed: renamedFileLabel,
  removed: deletedFileLabel,
}

export const labelsFor = <F extends { path: string; status: FileStatus }>(
  files: F[],
  stored: StoredLabels,
): (F & FileLabels)[] =>
  files.map((file) => {
    const choice = stored.choices[file.path]
    const group = choice?.group ?? groupFor(file.path, stored.pathRules)
    const label = choice?.description ?? statusLabels[file.status]
    const description = stored.catalogue.find((entry) => entry.label === label)
    return { ...file, group, description, priority: resolvePriority(group, description, choice?.priority) }
  })
