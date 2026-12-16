import assert from 'node:assert/strict'
import { test } from 'node:test'
import { problemNote } from '../src/logic/problems.ts'

test('nothing is said when everything was read and answered', () => {
  assert.equal(problemNote({ commitsUnread: false, unreadFiles: 0, unanswered: 0 }), '')
})

test('says that nothing was read or asked when the commits of the diff could not be read', () => {
  assert.equal(
    problemNote({ commitsUnread: true, unreadFiles: 0, unanswered: 0 }),
    'Limelight could not read the commits of this diff, so it read no file and asked nothing: files are only grouped by path.',
  )
})

test('counts the files that could not be read and the questions that got no answer', () => {
  assert.equal(
    problemNote({ commitsUnread: false, unreadFiles: 1, unanswered: 12 }),
    'Limelight could not read 1 changed file: changed parts and moved code are missing there. 12 questions to Jev got no answer.',
  )
  assert.equal(
    problemNote({ commitsUnread: false, unreadFiles: 3, unanswered: 1 }),
    'Limelight could not read 3 changed files: changed parts and moved code are missing there. 1 question to Jev got no answer.',
  )
})
