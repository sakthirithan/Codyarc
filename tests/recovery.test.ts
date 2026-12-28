// @vitest-environment node
import { expect, it } from 'vitest'
import { recoveryFile } from '../src/services/recovery'

it('uses only a bounded basename, with a plain text extension', () => {
  const file = recoveryFile('private/..\\CON:\u202E.js', '123', false)
  expect(file.name).toBe('CodyArc-CON__.js.recovery.txt')
  expect(file.type).toBe('text/plain;charset=utf-8')
  expect(recoveryFile('../..', '', false).name).toBe('CodyArc-draft.recovery.txt')
  expect(Buffer.byteLength(recoveryFile('字'.repeat(500), '', false).name)).toBeLessThan(255)
})

it.each([true, false])('preserves editor bytes including CRLF and optional BOM %s', async (bom) => {
  const value = 'αβ\r\n🚲\r\n'
  const file = recoveryFile('sample.md', value, bom)
  expect(Buffer.from(await file.arrayBuffer())).toEqual(Buffer.from((bom ? '\uFEFF' : '') + value))
})
