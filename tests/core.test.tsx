import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { valid, parts, within, sort, join } from '../src/services/filesystem'
import { language, debounce, Queue, dirty } from '../src/services/queue'
import { reason, validate, settings, layout } from '../src/stores'
import { commands, keys, menus } from '../src/commands'
import { Preferences } from '../src/features/Tools'
vi.mock('idb', () => ({ openDB: () => Promise.resolve({}) }))
vi.mock('../src/services/monaco', () => ({ m: {} }))
describe('paths', () => {
  it.each(['', ' ', '.', '..', 'con.txt', 'AUX', 'a/b', 'a\\b', 'bad.', 'x?', 'c:', '\0'])(
    'rejects %s',
    (n) => expect(() => valid(n)).toThrow(),
  )
  it.each(['.gitignore', 'main.c', 'Dockerfile', 'résumé.txt'])('accepts %s', (n) =>
    expect(join('src', n)).toBe('src/' + n),
  )
  it('rejects noncanonical paths', () => {
    for (const p of ['../a', '/a', 'a//b', 'a/../x', 'a/']) expect(() => parts(p)).toThrow()
    expect(parts('src/app.js')).toEqual(['src', 'app.js'])
  })
  it('matches path segments', () => {
    expect(within('src2', 'src')).toBe(false)
    expect(within('src/a', 'src')).toBe(true)
  })
  it('sorts directories first', () =>
    expect(
      [
        { path: 'b', dir: false },
        { path: 'z', dir: true },
        { path: 'a', dir: false },
      ]
        .sort(sort)
        .map((e) => e.path),
    ).toEqual(['z', 'a', 'b']))
})
it.each([
  ['hello.TSX', 'typescript'],
  ['x.rs', 'rust'],
  ['file.zz', 'plaintext'],
  ['x.h', 'c'],
  ['a.mjs', 'javascript'],
])('language %s', (name, id) => expect(language(name)).toBe(id))
it('normalizes permission failures', () =>
  expect(reason(new DOMException('private', 'NotAllowedError'))).toContain('Permission denied'))
it('tracks saved content after undo', () => {
  expect(dirty('x', '')).toBe(true)
  expect(dirty('x', 'x')).toBe(false)
})
it('debounces files independently', () => {
  vi.useFakeTimers()
  const fn = vi.fn(),
    a = debounce(fn),
    b = debounce(fn)
  a(100)
  b(100)
  vi.advanceTimersByTime(50)
  a(100)
  vi.advanceTimersByTime(50)
  expect(fn).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(50)
  expect(fn).toHaveBeenCalledTimes(2)
  b(100)
  b()
  vi.runAllTimers()
  expect(fn).toHaveBeenCalledTimes(2)
  vi.useRealTimers()
})
it('orders writes even after rejection', async () => {
  const q = new Queue(),
    log: number[] = []
  const one = q.run(async () => {
    await Promise.resolve()
    log.push(1)
    throw Error('fail')
  })
  const two = q.run(async () => log.push(2))
  await expect(one).rejects.toThrow()
  await two
  expect(log).toEqual([1, 2])
})
it('validates settings', () =>
  expect(validate({ fontSize: -5, theme: 'foo', tabSize: 2 })).toMatchObject({
    fontSize: 14,
    theme: 'dark',
    tabSize: 2,
  }))
it('binds settings controls', () => {
  render(<Preferences />)
  fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'light' } })
  expect(settings.getState().theme).toBe('light')
})
it('registers all menu commands', () =>
  Object.values(menus)
    .flat()
    .forEach((n) => expect(commands[n]).toBeTypeOf('function')))
it('matches mac and ctrl shortcuts', () => {
  for (const mod of ['ctrlKey', 'metaKey']) {
    layout.setState({ popup: undefined })
    const e = new KeyboardEvent('keydown', { key: 'p', shiftKey: true, [mod]: true })
    Object.defineProperty(e, 'target', { value: document.body })
    keys(e)
    expect(layout.getState().popup).toBe('Command Palette')
  }
})
