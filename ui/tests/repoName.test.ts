import { describe, expect, it } from 'vitest'
import { isValidRepoName, suggestRepoName } from '../src/repoName'

describe('suggestRepoName', () => {
  it('slugifies a normal name', () => {
    expect(suggestRepoName('Core UI')).toBe('core-ui')
  })

  it('does not end in a separator after cutting to 100 characters', () => {
    const name = `${'a'.repeat(99)} b`
    const out = suggestRepoName(name)
    expect(out).toBe('a'.repeat(99))
    expect(isValidRepoName(out)).toBe(true)
  })

  it('trims several separators exposed by the cut', () => {
    expect(suggestRepoName(`${'a'.repeat(98)}.-x`)).toBe('a'.repeat(98))
  })

  it('falls back when nothing usable is left', () => {
    for (const n of ['日本語', '', '---', '...']) {
      const out = suggestRepoName(n)
      expect(out).toBe('new-repo')
      expect(isValidRepoName(out)).toBe(true)
    }
  })
})
