import { describe, expect, test } from 'vitest'
import { editorLabel, programName } from '../src/editor'

describe('programName', () => {
  test('strips quotes, folders and .exe from a quoted Windows path', () => {
    expect(programName('"C:\\Program Files\\Ed\\ed.exe" {path}')).toBe('ed')
  })
  test('strips the folder from a unix path', () => {
    expect(programName('/usr/bin/nvim-qt {path}')).toBe('nvim-qt')
  })
  test('handles single quotes and uppercase .EXE', () => {
    expect(programName("'/opt/My Ed/ed' {path}")).toBe('ed')
    expect(programName('C:\\Ed\\ED.EXE {path}')).toBe('ED')
  })
  test('keeps a bare command name', () => {
    expect(programName('  code {path}')).toBe('code')
  })
  test('is empty for blank input', () => {
    expect(programName('   ')).toBe('')
  })
})

describe('editorLabel', () => {
  test('uses the program base name for a custom editor', () => {
    expect(editorLabel({ id: 'custom', custom: '"C:\\Program Files\\Ed\\ed.exe" {path}' })).toBe('ed')
  })
  test('falls back to "editor" when the custom command is empty', () => {
    expect(editorLabel({ id: 'custom', custom: '' })).toBe('editor')
  })
  test('uses the preset label otherwise', () => {
    expect(editorLabel({ id: 'zed', custom: '' })).toBe('Zed')
  })
})
