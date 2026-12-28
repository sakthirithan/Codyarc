import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateRoute, validateSubjects } from './delivery.mjs'
const route = (head, base, source = 'owner/Codyarc') =>
  validateRoute({ PR_BASE: base, PR_HEAD: head, PR_SOURCE: source, PR_DESTINATION: 'owner/Codyarc' })
test('topic and maintenance branches go through develop', () => {
  for (const head of ['feature/offline-shell', 'fix/save-race', 'hotfix/critical-rollback']) {
    route(head, 'develop')
    assert.throws(() => route(head, 'main'))
  }
  route('develop', 'main')
})
test('no workspace refs, invalid names or lookalike release sources', () => {
  for (const head of [
    'arc',
    'collab',
    'main',
    'feature/',
    'feature/x/y',
    'feature/invalid_name',
    'feature/Bad',
    'fix/a;echo',
  ]) {
    for (const base of ['develop', 'main']) assert.throws(() => route(head, base))
  }
  assert.throws(() => route('develop', 'main', 'fork/Codyarc'))
})
test('validate every non-merge subject', () => {
  validateSubjects([
    'ci: verify checkout',
    'feat(api)!: require verified access',
    'fix(save): serialize document writes',
  ])
  for (const subjects of [[], ['feat: ok', 'WIP'], ['docs: '], ['chore(missing: scope']])
    assert.throws(() => validateSubjects(subjects))
})
