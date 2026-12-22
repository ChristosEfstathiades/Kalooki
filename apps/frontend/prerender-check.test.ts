import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prerenderProblems } from './prerender-check'
import type { PublicPage } from './sitemap'

const pages: Array<PublicPage> = [
  { path: '/', priority: 1, changefreq: 'weekly' },
  { path: '/rules', priority: 0.9, changefreq: 'monthly' },
]

const RENDERED = '<html><body><h1>How to play Kalooki</h1></body></html>'
const FELL_BACK =
  '<html><body><!--$!--><template></template><!--/$--></body></html>'

let publicDir: string

/** Writes a prerendered page where the build would put it. */
function writePage(path: string, html: string): void {
  const directory = path === '/' ? publicDir : join(publicDir, path)
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, 'index.html'), html)
}

describe('prerenderProblems', () => {
  beforeEach(() => {
    publicDir = mkdtempSync(join(tmpdir(), 'prerender-check-'))
  })

  afterEach(() => {
    rmSync(publicDir, { recursive: true, force: true })
  })

  it('passes when every page rendered on the server', () => {
    writePage('/', RENDERED)
    writePage('/rules', RENDERED)

    expect(prerenderProblems(publicDir, pages)).toEqual([])
  })

  it('flags a page whose server render fell back to the client', () => {
    writePage('/', RENDERED)
    writePage('/rules', FELL_BACK)

    const problems = prerenderProblems(publicDir, pages)

    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(/^\/rules: server rendering failed/)
  })

  it('flags a fallback that carries only the error digest', () => {
    writePage(
      '/',
      '<html><body><template data-dgst="1"></template></body></html>',
    )
    writePage('/rules', RENDERED)

    expect(prerenderProblems(publicDir, pages)[0]).toMatch(
      /^\/: server rendering failed/,
    )
  })

  it('flags a page that was never written', () => {
    writePage('/', RENDERED)

    const problems = prerenderProblems(publicDir, pages)

    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(/^\/rules: no prerendered file/)
  })
})
