import { describe, expect, test } from 'vitest'
import { COLOR_KEYS, parseTheme } from '../src/theme'

const themeJson = (extra: Record<string, unknown>): string =>
  JSON.stringify({
    name: 'Test',
    colors: Object.fromEntries(COLOR_KEYS.map((k) => [k, '#112233'])),
    ...extra,
  })

describe('parseTheme radius', () => {
  test('falls back to the default radius when it is not numeric', () => {
    expect(parseTheme(themeJson({ radius: 'big' }))?.radius).toBe(6)
  })

  test('keeps a valid radius, including zero, and clamps out-of-range values', () => {
    expect(parseTheme(themeJson({ radius: 0 }))?.radius).toBe(0)
    expect(parseTheme(themeJson({ radius: 12 }))?.radius).toBe(12)
    expect(parseTheme(themeJson({ radius: 99 }))?.radius).toBe(18)
  })

  test('uses the default radius when it is missing', () => {
    expect(parseTheme(themeJson({}))?.radius).toBe(6)
  })
})
