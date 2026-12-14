import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renameDetail } from '../src/rename.ts'

const diff = (...lines: string[]) => lines.join('\n')

test('names a renamed constant and a renamed function by what declares them', () => {
  assert.equal(
    renameDetail(
      diff(' const a = 1', '-const NAME_1 = 5', '+const NAME_2 = 5', ' send(a)', '-send(NAME_1)', '+send(NAME_2)'),
    ),
    'const rename NAME_1 → NAME_2',
  )
  assert.equal(
    renameDetail(diff('-export function funcA(a: number) {', '+export function func2(a: number) {')),
    'function rename funcA → func2',
  )
  assert.equal(
    renameDetail(diff('-def load_user(id):', '+def load_account(id):')),
    'function rename load_user → load_account',
  )
  assert.equal(renameDetail(diff('-class $Store {', '+class $Cache {')), 'class rename $Store → $Cache')
})

test('names a rename seen only where the name is used', () => {
  const used = diff('-  return funcA(1) + funcA(2)', '+  return func2(1) + func2(2)')
  assert.equal(renameDetail(used), 'rename funcA → func2')
})

test('a longer name that wraps the line is still a rename', () => {
  assert.equal(
    renameDetail(diff('-const total = sum(a, b)', '+const total = sumOfEverything(', '+  a,', '+  b)')),
    'rename sum → sumOfEverything',
  )
})

test('names two renames and counts the rest', () => {
  assert.equal(renameDetail(diff('-use(a, b)', '+use(x, y)')), 'rename a → x, b → y')
  assert.equal(renameDetail(diff('-use(a, b, c, d)', '+use(w, x, y, z)')), 'rename a → w, b → x and 2 more')
})

test('names the function whose signature changed', () => {
  assert.equal(
    renameDetail(
      diff('-export function send(event: Event) {', '+export function send(event: Event, retries: number) {'),
    ),
    'signature of send',
  )
  assert.equal(
    renameDetail(diff('-const load = async (id: string) => {', '+const load = async (id: string, fresh = false) => {')),
    'signature of load',
  )
  assert.equal(
    renameDetail(
      diff(
        '-  private async publish(event: Event): Promise<void> {',
        '+  private async publish(event: Event, key: string): Promise<void> {',
      ),
    ),
    'signature of publish',
  )
})

test('says nothing when the lines show neither', () => {
  assert.equal(renameDetail(diff('-send(event)', '+send(event, 3)')), undefined)
  assert.equal(renameDetail(diff('-const a = 1', '+const a = 2')), undefined)
  assert.equal(renameDetail(diff('-use(a, a)', '+use(x, y)')), undefined)
  assert.equal(renameDetail(diff('+const added = 1')), undefined)
  assert.equal(renameDetail(diff('-  if (ready) {', '+  if (ready && open) {')), undefined)
})
