const tokenPattern = /[A-Za-z_$][\w$]*|\S/g
const namePattern = /^[A-Za-z_$]/

const kinds = new Map([
  ['const', 'const'],
  ['let', 'let'],
  ['var', 'var'],
  ['function', 'function'],
  ['def', 'function'],
  ['func', 'function'],
  ['fn', 'function'],
  ['class', 'class'],
  ['interface', 'interface'],
  ['type', 'type'],
  ['enum', 'enum'],
])

const namedRenames = 2

const sideOf = (diff: string, marker: '-' | '+') =>
  diff
    .split('\n')
    .filter((line) => line.startsWith(marker))
    .map((line) => line.slice(1))

const tokensOf = (lines: string[]) => lines.join('\n').match(tokenPattern) ?? []

// A rename leaves every token in place but the names, and an old name always gives way to the same new one.
const renamesIn = (removed: string[], added: string[]) => {
  const before = tokensOf(removed)
  const after = tokensOf(added)
  if (before.length !== after.length) return []
  const pairs = before.flatMap((old, index) => {
    const now = after[index]
    return now === undefined || now === old ? [] : [{ old, now }]
  })
  const renames = new Map(pairs.map(({ old, now }) => [old, now]))
  const consistent = pairs.every(
    ({ old, now }) => namePattern.test(old) && namePattern.test(now) && renames.get(old) === now,
  )
  return consistent ? [...renames].map(([old, now]) => ({ old, now })) : []
}

const escaped = (name: string) => name.replaceAll('$', '\\$')

const kindOf = (name: string, lines: string[]) => {
  const declaration = new RegExp(`\\b(${[...kinds.keys()].join('|')})\\s+${escaped(name)}(?![\\w$])`)
  const keyword = lines.flatMap((line) => declaration.exec(line)?.[1] ?? [])[0]
  return keyword === undefined ? undefined : kinds.get(keyword)
}

const functionPattern =
  /\b(?:function|def|func|fn)\s+([A-Za-z_$][\w$]*)|\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/

const methodPattern =
  /^\s*(?:(?:export|public|private|protected|static|async|override|abstract)\s+)*([A-Za-z_$][\w$]*)\s*\(.*\{\s*$/

const notMethods = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return'])

const declaredIn = (line: string) => {
  const named = functionPattern.exec(line)
  const method = methodPattern.exec(line)?.[1]
  return named?.[1] ?? named?.[2] ?? (method !== undefined && !notMethods.has(method) ? method : undefined)
}

// A signature changed when both sides declare the same function and the two declarations differ.
const signatureIn = (removed: string[], added: string[]) => {
  const declarations = (lines: string[]) =>
    lines.flatMap((line) => {
      const name = declaredIn(line)
      return name === undefined ? [] : [{ name, line: line.replaceAll(/\s+/g, '') }]
    })
  const after = declarations(added)
  return declarations(removed).find(({ name, line }) =>
    after.some((other) => other.name === name && other.line !== line),
  )?.name
}

// What a run described as a rename or a signature change renames or re-signs, when its lines show it.
export const renameDetail = (diff: string) => {
  const removed = sideOf(diff, '-')
  const added = sideOf(diff, '+')
  const renames = renamesIn(removed, added)
  const [first] = renames
  if (first === undefined) {
    const signature = signatureIn(removed, added)
    return signature === undefined ? undefined : `signature of ${signature}`
  }
  const kind = kindOf(first.now, added)
  const named = renames.slice(0, namedRenames).map(({ old, now }) => `${old} → ${now}`)
  const rest = renames.length > named.length ? ` and ${String(renames.length - named.length)} more` : ''
  return `${kind === undefined ? '' : `${kind} `}rename ${named.join(', ')}${rest}`
}
