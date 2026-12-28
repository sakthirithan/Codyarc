import { execFileSync } from 'node:child_process'
import { env } from 'node:process'
import { validateRoute, validateSubjects } from './delivery.mjs'
validateRoute(env)
const { PR_BASE_SHA: base, PR_HEAD_SHA: head } = env
if (![base, head].every((sha) => /^[0-9a-f]{40}$/.test(sha))) throw new Error('Invalid revision range.')
// GitHub tests a synthetic merge. Review only the actual topic commits.
const log = execFileSync('git', ['log', '--no-merges', '--format=%s', base + '..' + head], {
  encoding: 'utf8',
})
validateSubjects(log ? log.trimEnd().split('\n') : [])
