import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// 20/12: in dark mode a light area (.keep-light) wrote its own dark text over «text-white» — the passport cover was black on navy
describe('dark theme: light areas keep their own white text', () => {
  const css = readFileSync('app/dark-theme.generated.css', 'utf8')
  it('the dark text of a light area skips an element that is text-white', () => {
    expect(css).toMatch(/:not\(\.text-white\)\{color:hsl\(222\.2 84% 4\.9%\)\}/)
    expect(css).not.toMatch(/#challan-container\)\{[^}]*[;{]color:hsl\(222/)
  })
})
