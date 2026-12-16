// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { config, proxy } from './proxy'

const UI = 'http://ui.local:3000'
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']

function run(method: string, rawPath: string) {
  return proxy(new NextRequest(`${UI}/v1/${rawPath}`, { method }))
}

describe('proxy: bad percent-encoding in /v1 paths', () => {
  const bad = [
    ['lone %', '%'],
    ['one hex digit', '%f'],
    ['invalid UTF-8 byte', '%ff'],
    ['R3-5 repro', 'workflows/%ff%ff/history'],
    ['lone % after a name', 'repos/x%'],
    ['overlong UTF-8 dot', '%C0%AE'],
    ['overlong 3-byte dot', '%E0%80%AE'],
    ['UTF-16 surrogate', '%ED%A0%80'],
    ['non-hex digits', '%zz'],
    ['long path ending in a bad byte', 'a'.repeat(5000) + '%ff'],
  ]

  it.each(METHODS.flatMap(m => bad.map(([name, path]) => [m, name, path])))(
    '%s %s (%s) -> 400 without internals',
    async (method, _name, path) => {
      const res = run(method, path)
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'Invalid path' })
      expect(res.headers.get('x-middleware-next')).toBeNull()
    },
  )

  // Well-formed encodings pass on to the route, whose own guard decides.
  it.each(METHODS.flatMap(m => ['repos', 'repos/my-repo', '%2F', '%252e', '%00', '%2e%2e', 'a'.repeat(5000)].map(p => [m, p])))(
    '%s %s passes to the route',
    (method, path) => {
      const res = run(method, path)
      expect(res.headers.get('x-middleware-next')).toBe('1')
    },
  )

  it('runs for every /v1 path', () => {
    expect(config.matcher).toBe('/v1/:path*')
  })
})
