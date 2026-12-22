import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { publicPages } from './sitemap.ts'
import type { PublicPage } from './sitemap.ts'

/**
 * Post-build guard for the prerendered public pages.
 *
 * When server rendering throws during the prerender, React does not fail
 * the build: it writes the page with its content replaced by a
 * client-rendered Suspense boundary and carries on. The site still looks
 * right in a browser, so the only casualty is what a crawler sees, which
 * is nothing. A TanStack version skew did exactly this once, so the
 * build now refuses to publish it. Run after `vite build` (see the
 * package.json build script).
 */

/**
 * What React leaves behind when a Suspense boundary fell back to the
 * client: the boundary comment, and the digest attribute it writes on
 * the template carrying the error. Either one alone means the content
 * is missing.
 */
const CLIENT_RENDERED_MARKERS = ['<!--$!-->', 'data-dgst']

/**
 * Where the prerender writes a page inside the published directory.
 */
function prerenderedFile(publicDir: string, path: string): string {
  return path === '/'
    ? join(publicDir, 'index.html')
    : join(publicDir, path, 'index.html')
}

/**
 * Lists every public page that did not prerender cleanly.
 *
 * @param publicDir The directory the build publishes.
 * @returns One human-readable problem per broken page, empty when all
 *   pages are fine.
 */
export function prerenderProblems(
  publicDir: string,
  pages: Array<PublicPage> = publicPages,
): Array<string> {
  const problems: Array<string> = []

  for (const page of pages) {
    const file = prerenderedFile(publicDir, page.path)
    if (!existsSync(file)) {
      problems.push(`${page.path}: no prerendered file at ${file}`)
      continue
    }
    const html = readFileSync(file, 'utf8')
    if (CLIENT_RENDERED_MARKERS.some((marker) => html.includes(marker))) {
      problems.push(
        `${page.path}: server rendering failed during the prerender, so the page ships without its content`,
      )
    }
  }

  return problems
}

if (import.meta.main) {
  const publicDir = join(import.meta.dirname, '.output', 'public')
  const problems = prerenderProblems(publicDir)

  if (problems.length > 0) {
    console.error('Prerender check failed:')
    for (const problem of problems) {
      console.error(`  ${problem}`)
    }
    console.error(
      'Serve the build (node .output/server/index.mjs) and request the page to see the server-side error.',
    )
    process.exit(1)
  }

  console.log(`Prerender check: ${publicPages.length} public pages rendered`)
}
