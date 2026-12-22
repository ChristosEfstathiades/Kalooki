import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { securityHeaders } from './security-headers'

/**
 * The deployed sites are static on Render, so the headers Nitro would
 * send (security-headers.ts) never run there: render.yaml restates them.
 * The CSP also names the API host, which render.yaml sets separately as
 * VITE_API_URL. These tests keep the copies from drifting apart, which
 * would otherwise only surface as a blocked API call in production.
 */

interface BlueprintHeader {
  path: string
  name: string
  value: string
}

interface BlueprintRoute {
  type: string
  source: string
  destination: string
}

interface BlueprintService {
  name: string
  runtime: string
  staticPublishPath?: string
  envVars?: Array<{ key: string; value?: string }>
  headers?: Array<BlueprintHeader>
  routes?: Array<BlueprintRoute>
}

interface Blueprint {
  services: Array<BlueprintService>
}

const blueprintPath = fileURLToPath(
  new URL('../../render.yaml', import.meta.url),
)
const blueprint = parse(readFileSync(blueprintPath, 'utf8')) as Blueprint

/**
 * One service from the blueprint, failing the test when it is missing.
 */
function service(name: string): BlueprintService {
  const found = blueprint.services.find((entry) => entry.name === name)
  if (!found) {
    throw new Error(`render.yaml has no service named ${name}`)
  }
  return found
}

/**
 * A build-time variable a service sets literally.
 */
function envValue(entry: BlueprintService, key: string): string {
  const variable = entry.envVars?.find((candidate) => candidate.key === key)
  if (!variable?.value) {
    throw new Error(`${entry.name} in render.yaml sets no literal ${key}`)
  }
  return variable.value
}

/**
 * The headers a service sends on every path, keyed by lowercased name.
 */
function headersOnEveryPath(entry: BlueprintService): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const header of entry.headers ?? []) {
    if (header.path === '/*') {
      headers[header.name.toLowerCase()] = header.value
    }
  }
  return headers
}

/**
 * The URL other blueprint values must agree with: the API's own.
 */
function apiUrl(): string {
  return envValue(service('kalooki-online-api'), 'APP_URL')
}

describe('render.yaml static sites', () => {
  for (const name of ['kalooki-online', 'kalooki-online-admin']) {
    describe(name, () => {
      it('is built against the API the blueprint deploys', () => {
        expect(envValue(service(name), 'VITE_API_URL')).toBe(apiUrl())
      })

      it('sends every header the Nitro-served build would', () => {
        const sent = headersOnEveryPath(service(name))

        for (const [header, value] of Object.entries(
          securityHeaders(apiUrl()),
        )) {
          expect(sent[header], header).toBe(value)
        }
      })

      it('serves client-side routes through a rewrite to a published file', () => {
        const routes = service(name).routes ?? []

        expect(routes).toContainEqual(
          expect.objectContaining({ type: 'rewrite', source: '/*' }),
        )
      })
    })
  }

  it('falls back to the SPA shell, not the prerendered home page', () => {
    const fallback = service('kalooki-online').routes?.find(
      (route) => route.source === '/*',
    )

    expect(fallback?.destination).toBe('/_shell.html')
  })

  it('points the API at both sites', () => {
    const api = service('kalooki-online-api')
    const site = envValue(service('kalooki-online'), 'VITE_SITE_URL')

    expect(envValue(api, 'FRONTEND_URL')).toBe(site)
    expect(envValue(api, 'CORS_ORIGIN').split(',')).toContain(site)
  })
})
