import { describe, expect, it } from 'vitest'

import { wrap } from '../../../plugin/core/render/format'

// Mirrors internal/render/wrap_test.go case for case.
describe('wrap', () => {
  it.each([
    ['fits', 'short line', 20, 20, '  ', ['short line']],
    ['breaks at a space', 'one two three four', 9, 12, '  ', ['one two', '  three four']],
    ['keeps aligned spacing', 'a    b    c d', 11, 11, ' ', ['a    b    c', ' d']],
    ['keeps leading spaces', '   lead text here', 12, 12, '   ', ['   lead text', '   here']],
    ['cuts a long word', 'abcdefghijklmnop', 6, 6, '', ['abcde…']],
    ['cuts only the word that cannot break', 'ok abcdefghijk', 6, 6, '', ['ok', 'abcde…']],
  ] as const)('%s', (_, text, first, rest, indent, want) => {
    expect(wrap(text, first, rest, indent, '…')).toEqual(want)
  })
})
