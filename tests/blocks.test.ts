import assert from 'node:assert/strict'
import { test } from 'node:test'
import { movedBlocks } from '../src/core/blocks.ts'
import { copiedRows, type DiffLine } from '../src/github/input/copied.ts'
import { lineFolds } from '../src/core/linefolds.ts'
import { rowsOf as rowsWithChanges } from '../src/core/rows.ts'

type Read = { left: number; right: number; lines: DiffLine[] }

const rowsOf = (diff: string) =>
  rowsWithChanges(
    copiedRows(
    diff.split('\n').reduce<Read>(
      ({ left, right, lines }, text) => {
        const header = /^@@ -(\d+),\d+ \+(\d+)/.exec(text)
        if (header !== null)
          return {
            left: Number(header[1]),
            right: Number(header[2]),
            lines: [...lines, { type: 'HUNK', text, left: undefined, right: undefined }],
          }
        if (text.startsWith('-'))
          return { left: left + 1, right, lines: [...lines, { type: 'DELETION', text, left, right: undefined }] }
        if (text.startsWith('+'))
          return { left, right: right + 1, lines: [...lines, { type: 'ADDITION', text, left: undefined, right }] }
        return { left: left + 1, right: right + 1, lines: [...lines, { type: 'CONTEXT', text, left, right }] }
      },
      { left: 0, right: 0, lines: [] },
    ).lines,
    ),
  )

const movedUp = rowsOf(`@@ -1,4 +1,7 @@
 const config = load()
-const legacy = connect(config.legacyUrl)
-legacy.authenticate(config.legacyKey)
+const queue = new Queue(config.queueUrl, {
+  retries: config.retries,
+  timeout: config.timeout,
+  onError: report,
+})
 const server = createServer(config)
@@ -20,8 +23,2 @@
 server.listen(config.port)
-legacy.close()
-const queue = new Queue(config.queueUrl, {
-  retries: config.retries,
-  timeout: config.timeout,
-  onError: report,
-})
 queue.start()`)

test('finds a block removed in one hunk and added in another, next to other changes', () => {
  assert.deepEqual(movedBlocks(movedUp), [
    { side: 'before', start: 22, end: 26, other: 'line 2' },
    { side: 'after', start: 2, end: 6, other: 'line 22' },
  ])
})

test('hides the rows that hold nothing but the moved block', () => {
  assert.deepEqual(
    lineFolds(movedUp, movedBlocks(movedUp)).map(({ range }) => range),
    [
      { oldStart: 0, oldLength: 0, newStart: 4, newLength: 3 },
      { oldStart: 22, oldLength: 5, newStart: 0, newLength: 0 },
    ],
  )
})

test('lines indented differently are not a move', () => {
  const wrapped = rowsOf(`@@ -1,5 +1,7 @@
 const start = () => {
-  const server = createServer(config)
-  server.use(logRequests)
-  server.listen(config.port)
+  if (config.enabled) {
+    const server = createServer(config)
+    server.use(logRequests)
+    server.listen(config.port)
+  }
 }`)
  assert.deepEqual(movedBlocks(wrapped), [])
})

test('fewer than three lines of code are not a move, whatever brackets and blank lines come with them', () => {
  const short = rowsOf(`@@ -1,6 +1,2 @@
 const first = () => {
-  return createServer(config)
-}
-
-const second = () => {
 }
@@ -10,2 +6,6 @@
 const third = () => {
+  return createServer(config)
+}
+
+const second = () => {
 }`)
  assert.deepEqual(movedBlocks(short), [])
})

test('three lines of a few characters are not a move', () => {
  const names = rowsOf(`@@ -1,5 +1,2 @@
 const {
-  id,
-  name,
-  email,
 } = user
@@ -10,2 +7,5 @@
 return {
+  id,
+  name,
+  email,
 }`)
  assert.deepEqual(movedBlocks(names), [])
})

test('a block added twice is paired with what was removed once', () => {
  const copied = rowsOf(`@@ -1,5 +1,2 @@
 describe('load', () => {
-  const store = createStore(config)
-  await store.connect(config.url)
-  await store.clear()
 })
@@ -10,2 +7,5 @@
 describe('save', () => {
+  const store = createStore(config)
+  await store.connect(config.url)
+  await store.clear()
 })
@@ -20,2 +20,5 @@
 describe('remove', () => {
+  const store = createStore(config)
+  await store.connect(config.url)
+  await store.clear()
 })`)
  assert.deepEqual(movedBlocks(copied), [
    { side: 'before', start: 2, end: 4, other: 'line 8' },
    { side: 'after', start: 8, end: 10, other: 'line 2' },
  ])
})

test('lines that an unchanged line splits are not one block', () => {
  const split = rowsOf(`@@ -1,7 +1,2 @@
 const start = () => {
-  const server = createServer(config)
-  server.use(logRequests)
   server.use(readBody)
-  server.use(checkSession)
-  server.listen(config.port)
 }
@@ -10,2 +5,6 @@
 const restart = () => {
+  const server = createServer(config)
+  server.use(logRequests)
+  server.use(checkSession)
+  server.listen(config.port)
 }`)
  assert.deepEqual(movedBlocks(split), [])
})

test('leaves a hunk that is a move within itself to its own bar', () => {
  const swapped = rowsOf(`@@ -1,8 +1,8 @@
 const start = () => {
-  const server = createServer(config)
-  server.use(logRequests)
-  server.listen(config.port)
   const queue = createQueue(config)
+  const server = createServer(config)
+  server.use(logRequests)
+  server.listen(config.port)
 }`)
  assert.deepEqual(movedBlocks(swapped), [])
})
