import type { Focus } from './focus.ts'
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

export const defaultColors: Record<Group, string> = {
  infra: '#8250df',
  'infra tests': '#9a6700',
  production: '#0969da',
  'e2e/integration tests': '#bc4c00',
  'unit tests': '#9a6700',
  docs: '#1a7f37',
  tooling: '#bf3989',
  generated: '#59636e',
}

const themeColors: Record<Group, string> = {
  infra: '--fgColor-done',
  'infra tests': '--fgColor-attention',
  production: '--fgColor-accent',
  'e2e/integration tests': '--fgColor-severe',
  'unit tests': '--fgColor-attention',
  docs: '--fgColor-success',
  tooling: '--fgColor-sponsors',
  generated: '--fgColor-muted',
}

export type ChosenColors = Partial<Record<Group, string>>

const colorVariable = (group: Group) => `--prr-group-${String(groups.indexOf(group))}`

export const groupColor = (group: Group) => `var(${colorVariable(group)})`

const colorValue = (group: Group, chosen: ChosenColors) =>
  chosen[group] ?? `var(${themeColors[group]}, ${defaultColors[group]})`

export const colorRules = (chosen: ChosenColors) =>
  `:root { ${groups.map((group) => `${colorVariable(group)}: ${colorValue(group, chosen)};`).join(' ')} }`

export const priorities = ['review', 'skim'] as const

export type Priority = (typeof priorities)[number]

export type Description = { label: string; priority: Priority }

export type FileLabels = { group: Group; description: Description | undefined; priority: Priority }

export const ruleGroups = ['generated', 'tooling', 'infra', 'e2e/integration tests', 'unit tests', 'docs'] as const

export type RuleGroup = (typeof ruleGroups)[number]

export type PathRules = Record<RuleGroup, string[]>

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
  'unit tests': ['*.spec.*', '*.test.*', '__tests__/**', '__mocks__/**', '*Test.php'],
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

export const movedCodeLabel = 'moved code'
export const renameLabel = 'rename or signature'
const deletedFileLabel = 'file deleted'
const renamedFileLabel = 'file renamed'

export const catalogue: Description[] = [
  { label: 'behaviour change', priority: 'review' },
  { label: 'config value change', priority: 'review' },
  { label: 'pass-through wrapper', priority: 'skim' },
  { label: 'wiring', priority: 'skim' },
  { label: 'type declarations', priority: 'skim' },
  { label: movedCodeLabel, priority: 'skim' },
  { label: renameLabel, priority: 'skim' },
  { label: 'dead code removal', priority: 'skim' },
  { label: deletedFileLabel, priority: 'skim' },
  { label: renamedFileLabel, priority: 'skim' },
  { label: 'comments only', priority: 'skim' },
  { label: 'imports', priority: 'skim' },
  { label: 'imports and comments', priority: 'skim' },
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

export const groupFor = (path: string, rules: PathRules, order: readonly RuleGroup[]): Group => {
  const isTest = matchesAny(path, rules['e2e/integration tests']) || matchesAny(path, rules['unit tests'])
  if (isTest && matchesAny(path, rules.infra)) return 'infra tests'
  return order.find((group) => matchesAny(path, rules[group])) ?? 'production'
}

const docsTitle = /\b(?:docs?|documentation|readme)\b/i

const groupPriority = (group: Group, aboutDocs: boolean): Priority =>
  group === 'production' || group === 'infra' || (group === 'docs' && aboutDocs) ? 'review' : 'skim'

export const resolvePriority = (
  group: Group,
  description: Description | undefined,
  storedPriority: Priority | undefined,
  aboutDocs: boolean,
): Priority => storedPriority ?? description?.priority ?? groupPriority(group, aboutDocs)

export type Choice = { group?: Group; description?: string; priority?: Priority }

export type StoredLabels = {
  choices: Record<string, Choice>
  pathRules: PathRules
  ruleOrder: RuleGroup[]
  catalogue: Description[]
}

export const statusLabels: Record<FileStatus, string | undefined> = {
  added: undefined,
  modified: undefined,
  renamed: renamedFileLabel,
  removed: deletedFileLabel,
}

export const labelsFor = <F extends { path: string; status: FileStatus }>(
  files: F[],
  stored: StoredLabels,
  title: string,
  goal?: Focus,
): (F & FileLabels)[] => {
  const grouped = files.map((file) => {
    const choice = stored.choices[file.path]
    return { file, choice, group: choice?.group ?? groupFor(file.path, stored.pathRules, stored.ruleOrder) }
  })
  const docsGoal = goal === undefined ? docsTitle.test(title) : goal === 'docs'
  const aboutDocs = docsGoal || grouped.every(({ group }) => group === 'docs')
  return grouped.map(({ file, choice, group }) => {
    const label = choice?.description ?? statusLabels[file.status]
    const description = stored.catalogue.find((entry) => entry.label === label)
    return { ...file, group, description, priority: resolvePriority(group, description, choice?.priority, aboutDocs) }
  })
}
