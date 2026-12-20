import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'

// 20/12: the dialog's own «sm:max-w-lg» wins over a plain «max-w-3xl», so every wide window was 512 px on a computer
// (the minutes of a template piece could not be read). A wide window must say «sm:max-w-…».
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []))

describe('wide dialogs', () => {
  it('are really wide on a computer', () => {
    const bad = [...files('app'), ...files('components')].filter((f) => /<DialogContent[^>]*className="(?![^"]*(sm|md):max-w)[^"]*(?<![\w:-])max-w-(xl|[2-7]xl)\b/.test(readFileSync(f, 'utf8')))
    expect(bad).toEqual([])
  })
})
